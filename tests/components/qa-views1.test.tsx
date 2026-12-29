import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChecklistView } from '../../src/components/checklist/ChecklistView';
import {
  DroneRaceMatrix,
  ShootingRangeMatrix,
  WainkCategoryCounters,
} from '../../src/components/checklist/GranularTrackers';
import { DashboardView } from '../../src/components/dashboard/DashboardView';
import { CHECKLIST_ITEMS, CHECKLIST_MAP } from '../../src/data/checklist';
import { DRONE_VANS, SHOOTING_COURSES, WAINK_CATEGORIES } from '../../src/data/companion';
import { MANUAL_SAVE_PLAN } from '../../src/data/missables';
import { TROPHIES } from '../../src/data/trophies';
import type { TrackerState } from '../../src/types';
import { MISSABLE_META } from '../../src/utils/format';
import { characterTag } from '../../src/utils/playPlus';
import { computeAnalytics } from '../../src/utils/progress';
import { createInitialState } from '../../src/utils/storage';

/* QA Area C (1/3): DashboardView, ChecklistView, GranularTrackers.
 * State variants are built from createInitialState(); only browser APIs
 * (localStorage, canvas, URL, scrollIntoView, timers) are mocked/stubbed. */

function completeState(): TrackerState {
  const st = createInitialState();
  for (const item of CHECKLIST_ITEMS) {
    st.checklist[item.id] = {
      current: item.requiredCount,
      completed: true,
      subChecked: (item.subItems ?? []).map((s) => s.id),
      customStatus: 'default',
      note: '',
    };
  }
  for (const t of TROPHIES) {
    st.trophies[t.id] = {
      status: 'completed',
      unlocked: true,
      currentCount: t.targetCount,
      subChecked: [],
      note: '',
      spoilerRevealed: true,
      unlockedAt: '2026-12-20T10:00:00.000Z',
    };
  }
  st.settings.manualSavesCreated = MANUAL_SAVE_PLAN.map((s) => s.slotRange);
  return st;
}

function dashboardProps(state: TrackerState, over: Record<string, unknown> = {}) {
  return {
    state,
    analytics: computeAnalytics(state),
    onNavigate: vi.fn(),
    onChangeChapter: vi.fn(),
    onJumpToChecklist: vi.fn(),
    onJumpToTrophy: vi.fn(),
    onToggleChecklistComplete: vi.fn(),
    onShowOnMap: vi.fn(),
    onNotify: vi.fn(),
    onAddJournal: vi.fn(),
    onDeleteJournal: vi.fn(),
    onJumpToGuide: vi.fn(),
    ...over,
  };
}

function checklistProps(state: TrackerState, over: Record<string, unknown> = {}) {
  return {
    state,
    analytics: computeAnalytics(state),
    highlightedId: null,
    onClearHighlight: vi.fn(),
    onSetValue: vi.fn(),
    onToggleComplete: vi.fn(),
    onToggleSubItem: vi.fn(),
    onToggleDroneCell: vi.fn(),
    onToggleShootingCell: vi.fn(),
    onSetWainkCategory: vi.fn(),
    onToggleFocusItem: vi.fn(),
    onSetNote: vi.fn(),
    onSetCustomStatus: vi.fn(),
    onJumpToTrophy: vi.fn(),
    onShowOnMap: vi.fn(),
    ...over,
  };
}

const openDetailButtons = () =>
  screen.getAllByRole('button', { name: /^Open details for / });

vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  window.localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('DashboardView — empty state & navigation', () => {
  it('renders hero, one Do-this-next, Pacing (daily/deadline/coach), chapter, save link, breakdown, empty journal; merged-away sections absent', async () => {
    const st = createInitialState();
    const props = dashboardProps(st);
    render(<DashboardView {...props} />);

    expect(screen.getByRole('heading', { name: /Road to 100% & Platinum/ })).toBeInTheDocument();
    expect(screen.getAllByText('0.0%').length).toBeGreaterThan(0);
    expect(screen.getByText(/0 of 35 done/)).toBeInTheDocument();
    expect(screen.getByText(/54 remaining/)).toBeInTheDocument();
    expect(screen.getByText(/3 ticks to go today/)).toBeInTheDocument();
    expect(screen.getByText(/Tick 3 things to start a streak/)).toBeInTheDocument();
    // Exactly one Do-this-next pick (Fast/platinum/deadline/coach feed it).
    expect(screen.getAllByLabelText('Do this next')).toHaveLength(1);
    expect(within(screen.getByLabelText('Do this next')).getByRole('button', { name: /Start chunk/ })).toBeInTheDocument();
    // One Pacing card holds daily goal + Deadline Plan + Coach.
    const pacing = screen.getByLabelText('Pacing');
    expect(within(pacing).getByText('Daily goal')).toBeInTheDocument();
    // Merged away: Today/daily-challenge/money, Up Next, Recommended,
    // rings/Overall Index, Platinum Hunt, Recent history.
    for (const gone of [
      'Today in Leonida', 'Daily challenge', 'Money fenced', 'Lucia / Jason',
      'Up Next · Best Value', 'Recommended Next', 'Overall Index',
      'Platinum Hunt', 'Completion and next chunk',
    ]) {
      expect(screen.queryByText(gone)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(gone)).not.toBeInTheDocument();
    }
    expect(screen.queryByText(/No progress logged yet/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Current Chapter').length).toBeGreaterThan(0);
    // Save Strategy is a one-line link into Guides, not slot cards.
    const saveLink = screen.getByRole('button', { name: 'Save Strategy in Guides' });
    expect(within(saveLink).getByText('Save Strategy')).toBeInTheDocument();
    expect(within(saveLink).getByText(new RegExp(`0 / ${MANUAL_SAVE_PLAN.length} manual saves`))).toBeInTheDocument();
    expect(screen.getByText('Trophy Breakdown')).toBeInTheDocument();
    expect(screen.getByText(/hidden/)).toBeInTheDocument();
    expect(screen.getByText(/No journal entries yet/)).toBeInTheDocument();
    // Deadline Plan + Coach are lazy, embedded in Pacing; both default on.
    expect((await within(pacing).findAllByText(/Deadline Plan/, {}, { timeout: 10000 })).length).toBeGreaterThan(0);
    expect(await within(pacing).findByLabelText('Coach')).toBeInTheDocument();
    // No platinum-focus section in completion focus, no backup reminder when not local-only.
    expect(screen.queryByLabelText('Platinum focus')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Backup reminder')).not.toBeInTheDocument();
  });

  it('every hero/stat/shortcut button navigates to its section', () => {
    const props = dashboardProps(createInitialState());
    render(<DashboardView {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Continue 100%/ }));
    fireEvent.click(screen.getByRole('button', { name: /Open Map/ }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Fast$/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Start chunk/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Story 100%/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Trophies/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Strategy in Guides' }));
    fireEvent.click(screen.getByRole('button', { name: 'Challenges progress' }));
    const calls = props.onNavigate.mock.calls.map((c: unknown[]) => c[0]);
    expect(calls).toEqual([
      'checklist', 'map', 'fast', 'fast', 'checklist', 'trophies', 'guides',
    ]);
    expect(props.onJumpToChecklist).toHaveBeenCalledWith('challenges');
  });

  it('chapter select and roadmap steps call onChangeChapter; current step is aria-current', () => {
    const st = createInitialState();
    st.settings.currentChapter = 2;
    const props = dashboardProps(st);
    render(<DashboardView {...props} />);
    fireEvent.change(screen.getByLabelText('Select current chapter'), { target: { value: '4' } });
    expect(props.onChangeChapter).toHaveBeenCalledWith(4);
    const roadmap = screen.getByLabelText('Chapter roadmap');
    const current = within(roadmap).getByRole('button', { name: /current chapter/ });
    expect(current).toHaveAttribute('aria-current', 'step');
    const steps = within(roadmap).getAllByRole('button');
    expect(steps.length).toBeGreaterThanOrEqual(6);
    fireEvent.click(steps[steps.length - 1]);
    expect(props.onChangeChapter).toHaveBeenLastCalledWith(6);
  });

  it('Save Strategy one-line link reflects created saves and navigates to guides (no slot cards)', () => {
    const st = createInitialState();
    st.settings.manualSavesCreated = [MANUAL_SAVE_PLAN[0].slotRange];
    const props = dashboardProps(st);
    render(<DashboardView {...props} />);
    const link = screen.getByRole('button', { name: 'Save Strategy in Guides' });
    expect(within(link).getByText(new RegExp(`1 / ${MANUAL_SAVE_PLAN.length} manual saves · full plan in Guides`))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: new RegExp(MANUAL_SAVE_PLAN[1].label) })).not.toBeInTheDocument();
    fireEvent.click(link);
    expect(props.onNavigate).toHaveBeenCalledWith('guides');
  });

  it('isHydrating shows skeletons instead of hero numbers', () => {
    const { container } = render(
      <DashboardView {...dashboardProps(createInitialState(), { isHydrating: true })} />,
    );
    expect(container.querySelectorAll('.hud-skeleton')).toHaveLength(4);
    expect(screen.queryByText(/0 of 35 done/)).not.toBeInTheDocument();
  });

  it('daily goal done + streak from localStorage activity', () => {
    const day = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    window.localStorage.setItem(
      'gta6-daily-activity-v1',
      JSON.stringify({ [day(0)]: 5, [day(1)]: 3, [day(2)]: 4 }),
    );
    render(<DashboardView {...dashboardProps(createInitialState())} />);
    expect(screen.getByText('Done today — nice')).toBeInTheDocument();
    expect(screen.getByText(/3-day streak/)).toBeInTheDocument();
  });

  it('corrupt daily-activity / fast-coach localStorage does not crash', () => {
    window.localStorage.setItem('gta6-daily-activity-v1', '{nope');
    window.localStorage.setItem('fast-coach-v1', 'not json');
    render(<DashboardView {...dashboardProps(createInitialState())} />);
    expect(screen.getByText(/3 ticks to go today/)).toBeInTheDocument();
  });
});

describe('DashboardView — partial / complete / focus / deadline variants', () => {
  it('partial: no Recent history or Recommended; almost-there trophy chip jumps', () => {
    const st = createInitialState();
    const nearTrophy = TROPHIES.find((t) => (t.targetCount ?? 0) > 2 && t.id !== 'vice-got-a-price')!;
    st.trophies[nearTrophy.id].currentCount = (nearTrophy.targetCount ?? 2) - 1;
    st.trophies[nearTrophy.id].status = 'in_progress';
    st.history = Array.from({ length: 8 }, (_, i) => ({
      id: `h${i}`,
      timestamp: new Date(Date.now() - i * 60_000).toISOString(),
      type: 'checklist' as const,
      title: `History entry ${i}`,
      detail: `detail ${i}`,
    }));
    const props = dashboardProps(st);
    render(<DashboardView {...props} />);
    // Recent/history and Recommended are merged away, even with history data.
    expect(screen.queryByText('History entry 0')).not.toBeInTheDocument();
    expect(screen.queryByText('Recommended Next')).not.toBeInTheDocument();
    expect(screen.queryByText('Close to Unlocking')).not.toBeInTheDocument();
    // Almost-there chips live inside the one Do-this-next card.
    const next = screen.getByLabelText('Do this next');
    expect(within(next).getByText('Almost there')).toBeInTheDocument();
    fireEvent.click(within(next).getByRole('button', { name: new RegExp(`${nearTrophy.name}.*1 left`) }));
    expect(props.onJumpToTrophy).toHaveBeenCalledWith(nearTrophy.id);
  });

  it('no Recommended section surfaces a hidden trophy, spoiler-free or not', () => {
    const st = createInitialState();
    // Unlock everything except one hidden trophy so it becomes the recommendation.
    const hidden = TROPHIES.find((t) => t.hidden && t.id !== 'vice-got-a-price')!;
    for (const t of TROPHIES) {
      if (t.id !== hidden.id && t.id !== 'vice-got-a-price') {
        st.trophies[t.id].unlocked = true;
        st.trophies[t.id].status = 'completed';
      }
    }
    const { rerender } = render(<DashboardView {...dashboardProps(st)} />);
    expect(screen.queryByText('Recommended Next')).not.toBeInTheDocument();
    expect(screen.queryByText('Hidden trophy — open to reveal details.')).not.toBeInTheDocument();
    st.settings.spoilerFree = false;
    rerender(<DashboardView {...dashboardProps(st)} />);
    expect(screen.queryByText('Recommended Next')).not.toBeInTheDocument();
    expect(screen.queryByText('Hidden trophy — open to reveal details.')).not.toBeInTheDocument();
  });

  it('complete: queue clear in Do-this-next, platinum earned, no Up Next / Mark Done', async () => {
    const st = completeState();
    render(<DashboardView {...dashboardProps(st)} />);
    expect(screen.getAllByText('100.0%').length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText('Do this next')).toHaveLength(1);
    expect(screen.getByText('Queue clear — nice work!')).toBeInTheDocument();
    expect(screen.queryByText('Everything Completed')).not.toBeInTheDocument();
    expect(screen.getByText('Platinum earned')).toBeInTheDocument();
    expect(screen.queryByText('Up Next · Best Value')).not.toBeInTheDocument();
    expect(screen.queryByText('Recommended Next')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mark Done/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole('button', { name: 'Save Strategy in Guides' }))
      .getByText(new RegExp(`${MANUAL_SAVE_PLAN.length} / ${MANUAL_SAVE_PLAN.length} manual saves`))).toBeInTheDocument();
  });

  it('platinum focus is a line inside Do-this-next, not its own section', () => {
    const st = createInitialState();
    st.settings.focusMode = 'platinum';
    const props = dashboardProps(st);
    render(<DashboardView {...props} />);
    expect(screen.queryByLabelText('Platinum focus')).not.toBeInTheDocument();
    const next = screen.getByLabelText('Do this next');
    expect(within(next).getByText(/Platinum focus · .*% · \d+ trophies left/)).toBeInTheDocument();
    expect(screen.queryByText(/missable-risk trophies remaining/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trophy roadmap' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next trophy chunk' })).not.toBeInTheDocument();
    fireEvent.click(within(next).getByRole('button', { name: /Start chunk/ }));
    expect(props.onNavigate.mock.calls.map((c: unknown[]) => c[0])).toEqual(['fast']);
  });

  it('deadline off + coach off: no deadline card, no coach card (after lazy flush)', async () => {
    const st = createInitialState();
    st.settings.deadlinePlanEnabled = false;
    st.settings.coachEnabled = false;
    render(<DashboardView {...dashboardProps(st)} />);
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const pacing = screen.getByLabelText('Pacing');
    expect(within(pacing).getByText('Daily goal')).toBeInTheDocument();
    expect(within(pacing).queryByText(/Deadline Plan ·/)).not.toBeInTheDocument();
    expect(within(pacing).queryByLabelText('Coach')).not.toBeInTheDocument();
  });

  it('Do-this-next: one chunk pick with gain/region; Start chunk opens Fast; no Next/Mark Done/Details/Map', () => {
    const props = dashboardProps(createInitialState());
    render(<DashboardView {...props} />);
    expect(screen.getAllByLabelText('Do this next')).toHaveLength(1);
    const next = screen.getByLabelText('Do this next');
    expect(within(next).getByText(/\+\d+\.\d+% · /)).toBeInTheDocument();
    expect(within(next).queryByRole('button', { name: 'Show next suggestion' })).not.toBeInTheDocument();
    expect(within(next).queryByRole('button', { name: /Mark Done/ })).not.toBeInTheDocument();
    expect(within(next).queryByRole('button', { name: /Details/ })).not.toBeInTheDocument();
    expect(within(next).queryByRole('button', { name: /^Map$/ })).not.toBeInTheDocument();
    fireEvent.click(within(next).getByRole('button', { name: /Start chunk/ }));
    expect(props.onNavigate).toHaveBeenCalledWith('fast');
    expect(props.onToggleChecklistComplete).not.toHaveBeenCalled();
  });

  it('Do-this-next without optional callbacks still offers Start chunk only', () => {
    const props = dashboardProps(createInitialState(), {
      onToggleChecklistComplete: undefined,
      onShowOnMap: undefined,
      onNotify: undefined,
    });
    render(<DashboardView {...props} />);
    const next = screen.getByLabelText('Do this next');
    expect(within(next).queryByRole('button', { name: /Mark Done/ })).not.toBeInTheDocument();
    expect(within(next).queryByRole('button', { name: /^Map$/ })).not.toBeInTheDocument();
    expect(within(next).queryByRole('button', { name: /Details/ })).not.toBeInTheDocument();
    expect(within(next).getByRole('button', { name: /Start chunk/ })).toBeInTheDocument();
  });

  it('no Today card / daily challenge / tracker pick; Pacing carries the daily goal', () => {
    const props = dashboardProps(createInitialState());
    render(<DashboardView {...props} />);
    expect(screen.queryByLabelText('Today in Leonida')).not.toBeInTheDocument();
    expect(screen.queryByText('Daily challenge')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tracker pick:/ })).not.toBeInTheDocument();
    expect(within(screen.getByLabelText('Pacing')).getByText('Daily goal')).toBeInTheDocument();
  });
});

describe('DashboardView — backup reminder & ShareSheet', () => {
  const withProgress = () => {
    const st = createInitialState();
    st.checklist[CHECKLIST_ITEMS[0].id].current = 1;
    return st;
  };

  it('shows when local-only with progress and no export; Back up navigates, Later dismisses for a week', () => {
    const props = dashboardProps(withProgress(), { isLocalOnly: true });
    render(<DashboardView {...props} />);
    const note = screen.getByLabelText('Backup reminder');
    expect(within(note).getByText(/not exported a backup yet/)).toBeInTheDocument();
    fireEvent.click(within(note).getByRole('button', { name: 'Back up' }));
    expect(props.onNavigate).toHaveBeenCalledWith('settings');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss backup reminder for a week' }));
    expect(screen.queryByLabelText('Backup reminder')).not.toBeInTheDocument();
    expect(Number(window.localStorage.getItem('gta6-backup-reminder-dismissed'))).toBeGreaterThan(0);
  });

  it('old export wording; hidden when recently dismissed, reminder disabled, synced, or no progress', () => {
    const old = withProgress();
    old.settings.lastExportedAt = new Date(Date.now() - 30 * 86400_000).toISOString();
    const { unmount } = render(<DashboardView {...dashboardProps(old, { isLocalOnly: true })} />);
    expect(screen.getByText(/last backup export is over a week old/)).toBeInTheDocument();
    unmount();

    window.localStorage.setItem('gta6-backup-reminder-dismissed', String(Date.now()));
    const a = render(<DashboardView {...dashboardProps(withProgress(), { isLocalOnly: true })} />);
    expect(screen.queryByLabelText('Backup reminder')).not.toBeInTheDocument();
    a.unmount();
    window.localStorage.clear();

    const disabled = withProgress();
    disabled.settings.backupReminderEnabled = false;
    const b = render(<DashboardView {...dashboardProps(disabled, { isLocalOnly: true })} />);
    expect(screen.queryByLabelText('Backup reminder')).not.toBeInTheDocument();
    b.unmount();

    const c = render(<DashboardView {...dashboardProps(withProgress(), { isLocalOnly: false })} />);
    expect(screen.queryByLabelText('Backup reminder')).not.toBeInTheDocument();
    c.unmount();

    render(<DashboardView {...dashboardProps(createInitialState(), { isLocalOnly: true })} />);
    expect(screen.queryByLabelText('Backup reminder')).not.toBeInTheDocument();
  });

  it('Share button opens ShareSheet; Share progress card success notifies and re-enables', async () => {
    const gradient = { addColorStop: vi.fn() };
    const ctx = new Proxy({}, {
      get: (_t, p) => {
        if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => gradient;
        return vi.fn();
      },
      set: () => true,
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb: BlobCallback) {
      cb(new Blob(['png'], { type: 'image/png' }));
    } as never);
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const props = dashboardProps(createInitialState(), { handleName: '@tester' });
    render(<DashboardView {...props} />);
    // Sheet is closed until the hero Share button opens it.
    expect(screen.queryByRole('dialog', { name: 'Share' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Share progress card$/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Share$/ }));
    const sheet = screen.getByRole('dialog', { name: 'Share' });
    expect(within(sheet).getByRole('button', { name: /^Share session recap$/ })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Share progress card$/ }));
    await waitFor(() => expect(props.onNotify).toHaveBeenCalled());
    expect(props.onNotify).toHaveBeenCalledWith(
      'Progress card ready', expect.any(String), 'success',
    );
    expect(within(sheet).getByRole('button', { name: /^Share progress card$/ })).toBeEnabled();
    expect(within(sheet).getByText(/Progress card ready/)).toBeInTheDocument();
  });

  it('ShareSheet progress-card failure notifies warning, not success', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const props = dashboardProps(createInitialState());
    render(<DashboardView {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /^Share$/ }));
    const sheet = screen.getByRole('dialog', { name: 'Share' });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Share progress card$/ }));
    await waitFor(() => expect(props.onNotify).toHaveBeenCalled());
    expect(props.onNotify).toHaveBeenCalledWith(
      'Could not create card', expect.any(String), 'warning',
    );
    expect(within(sheet).getByText(/Could not create card/)).toBeInTheDocument();
  });

  it('no nested buttons anywhere on the dashboard', () => {
    const { container } = render(<DashboardView {...dashboardProps(createInitialState())} />);
    expect(container.querySelectorAll('button button')).toHaveLength(0);
  });
});

describe('ChecklistView — list & chips (no local search, no missable chip)', () => {
  it('empty state renders every requirement card with group headers and summary', () => {
    render(<ChecklistView {...checklistProps(createInitialState())} />);
    expect(openDetailButtons()).toHaveLength(CHECKLIST_ITEMS.length);
    expect(screen.getByText(`0 / ${CHECKLIST_ITEMS.length} complete`)).toBeInTheDocument();
    expect(screen.getByText(/Story & Tasks 77%/)).toBeInTheDocument();
    // Local search is gone (global search only); Filters + chips remain.
    expect(screen.queryByPlaceholderText(/Search .* requirements/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Filter Story 100% checklist')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Filters ?\d*$/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Missable' })).not.toBeInTheDocument();
  });

  it('complete state summary and Done chip shows all, Remaining shows empty state', () => {
    render(<ChecklistView {...checklistProps(completeState())} />);
    expect(screen.getByText(`${CHECKLIST_ITEMS.length} / ${CHECKLIST_ITEMS.length} complete`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(openDetailButtons()).toHaveLength(CHECKLIST_ITEMS.length);
    fireEvent.click(screen.getByRole('button', { name: 'Remaining' }));
    expect(screen.getByText('No requirements match your filters.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset Filters' }));
    expect(openDetailButtons()).toHaveLength(CHECKLIST_ITEMS.length);
  });

  it('no local search; empty filter result resets to all cards', () => {
    render(<ChecklistView {...checklistProps(createInitialState())} />);
    expect(screen.queryByLabelText('Filter Story 100% checklist')).not.toBeInTheDocument();
    // Nothing pinned in a fresh state, so the Pinned chip empties the list.
    fireEvent.click(screen.getByRole('button', { name: 'Pinned' }));
    expect(screen.getByText('No requirements match your filters.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset Filters' }));
    expect(openDetailButtons()).toHaveLength(CHECKLIST_ITEMS.length);
  });

  it('no checklist search input, clear button, or Missable chip on the list', () => {
    render(<ChecklistView {...checklistProps(createInitialState())} />);
    // (The embedded 80-challenges dropdown keeps its own search.)
    expect(screen.queryByPlaceholderText(/Search .* requirements/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Filter Story 100% checklist')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear checklist search' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Missable' })).not.toBeInTheDocument();
    expect(openDetailButtons()).toHaveLength(CHECKLIST_ITEMS.length);
  });

  it('status chips: Done / Remaining / Pinned / Post-Game / Hide Done (no Missable chip)', () => {
    const st = createInitialState();
    const doneItems = CHECKLIST_ITEMS.slice(0, 2);
    for (const i of doneItems) {
      st.checklist[i.id].completed = true;
      st.checklist[i.id].current = i.requiredCount;
    }
    const pinned = CHECKLIST_ITEMS[5];
    st.checklist[pinned.id].customStatus = 'pinned';
    render(<ChecklistView {...checklistProps(st)} />);

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(openDetailButtons()).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Remaining' }));
    expect(openDetailButtons()).toHaveLength(CHECKLIST_ITEMS.length - 2);
    fireEvent.click(screen.getByRole('button', { name: 'Pinned' }));
    expect(openDetailButtons()).toHaveLength(1);
    expect(screen.getByRole('button', { name: `Open details for ${pinned.name}` })).toBeInTheDocument();
    expect(screen.getAllByText('Pinned').length).toBeGreaterThanOrEqual(2); // chip + card badge

    const postGame = CHECKLIST_ITEMS.filter(
      (i) => i.chapter === 6 && !st.checklist[i.id].completed,
    ).length;
    fireEvent.click(screen.getByRole('button', { name: 'Post-Game' }));
    expect(openDetailButtons()).toHaveLength(postGame);

    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    fireEvent.click(screen.getByRole('button', { name: /Hide Done/ }));
    expect(openDetailButtons()).toHaveLength(CHECKLIST_ITEMS.length - 2);
    fireEvent.click(screen.getByRole('button', { name: /Hide Done/ }));

    // Missable filtering is gone; risk is a card badge only.
    expect(screen.queryByRole('button', { name: 'Missable' })).not.toBeInTheDocument();
    expect(screen.getAllByText(MISSABLE_META.time_sensitive.shortLabel).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(openDetailButtons()).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(openDetailButtons()).toHaveLength(CHECKLIST_ITEMS.length);
  });

  it('character chips filter and toggle off; Up-to-my-chapter hides future chapters', () => {
    const st = createInitialState();
    st.settings.currentChapter = 1;
    render(<ChecklistView {...checklistProps(st)} />);
    for (const [label, tag] of [['Lucia', 'lucia'], ['Jason', 'jason'], ['Both', 'both']] as const) {
      fireEvent.click(screen.getByRole('button', { name: label }));
      const expected = CHECKLIST_ITEMS.filter((i) => characterTag(i) === tag).length;
      if (expected === 0) {
        expect(screen.getByText('No requirements match your filters.')).toBeInTheDocument();
      } else {
        expect(openDetailButtons()).toHaveLength(expected);
      }
      fireEvent.click(screen.getByRole('button', { name: label })); // toggle off
      expect(openDetailButtons()).toHaveLength(CHECKLIST_ITEMS.length);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Up to my chapter' }));
    const expected = CHECKLIST_ITEMS.filter((i) => i.chapter <= 1 || i.chapter === 0).length;
    expect(openDetailButtons()).toHaveLength(expected);
  });

  it('card stepper: increase/decrease/max/toggle-complete callbacks; done card hides Max', () => {
    const st = createInitialState();
    const item = CHECKLIST_ITEMS.find((i) => i.requiredCount > 5 && !i.isCurrency)!;
    st.checklist[item.id].current = 2;
    const props = checklistProps(st);
    const { rerender } = render(<ChecklistView {...props} />);
    const step = item.stepSize ?? 1;
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Increase ${item.name}`) }));
    expect(props.onSetValue).toHaveBeenLastCalledWith(item.id, 2 + step);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Decrease ${item.name}`) }));
    expect(props.onSetValue).toHaveBeenLastCalledWith(item.id, 2 - step);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Set ${item.name} to maximum`) }));
    expect(props.onSetValue).toHaveBeenLastCalledWith(item.id, item.requiredCount);
    fireEvent.click(screen.getByRole('button', { name: `Mark ${item.name} complete` }));
    expect(props.onToggleComplete).toHaveBeenCalledWith(item.id);
    expect(screen.getByRole('status', { name: new RegExp(`${item.name} progress`) })).toBeInTheDocument();

    st.checklist[item.id].current = item.requiredCount;
    st.checklist[item.id].completed = true;
    rerender(<ChecklistView {...checklistProps(st)} />);
    expect(screen.queryByRole('button', { name: new RegExp(`^Set ${item.name} to maximum`) })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Mark ${item.name} incomplete` })).toBeInTheDocument();
  });

  it('compact mode hides one-liners; missable badge remains on risky cards', () => {
    const st = createInitialState();
    st.settings.compactMode = true;
    const risky = CHECKLIST_ITEMS.find((i) => i.missableRisk !== 'safe_post_game')!;
    render(<ChecklistView {...checklistProps(st)} />);
    expect(screen.queryByText(risky.oneLiner)).not.toBeInTheDocument();
    expect(screen.getAllByText(MISSABLE_META[risky.missableRisk].shortLabel).length).toBeGreaterThan(0);
  });
});

describe('ChecklistView — filter sheet, sorts, mirror mode', () => {
  it('filter sheet: category/region/chapter/sort selects + Numerical Only only + Show results + header Reset', () => {
    const st = createInitialState();
    render(<ChecklistView {...checklistProps(st)} />);
    fireEvent.click(screen.getByRole('button', { name: /^Filters ?\d*$/ }));
    const dialog = screen.getByRole('dialog', { name: 'Filter & Sort' });
    expect(within(dialog).getByText(new RegExp(`${CHECKLIST_ITEMS.length} of ${CHECKLIST_ITEMS.length} shown`))).toBeInTheDocument();
    for (const label of ['Category', 'Region', 'Chapter', 'Sort By']) {
      expect(within(dialog).getByLabelText(label)).toBeInTheDocument();
    }
    // Hide Completed / Missable Only toggles are merged away.
    expect(within(dialog).queryByRole('button', { name: 'Hide Completed' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Missable Only' })).not.toBeInTheDocument();

    const category = CHECKLIST_ITEMS[0].category;
    fireEvent.change(within(dialog).getByLabelText('Category'), { target: { value: category } });
    const inCategory = CHECKLIST_ITEMS.filter((i) => i.category === category).length;
    expect(within(dialog).getByRole('button', { name: `Show ${inCategory} Results` })).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Category'), { target: { value: 'All' } });

    const region = 'Vice City';
    fireEvent.change(within(dialog).getByLabelText('Region'), { target: { value: region } });
    const inRegion = CHECKLIST_ITEMS.filter((i) => i.regions.includes(region)).length;
    expect(within(dialog).getByRole('button', { name: `Show ${inRegion} Results` })).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Region'), { target: { value: 'All' } });

    fireEvent.change(within(dialog).getByLabelText('Chapter'), { target: { value: '6' } });
    const inChapter = CHECKLIST_ITEMS.filter((i) => i.chapter === 6).length;
    expect(within(dialog).getByRole('button', { name: `Show ${inChapter} Results` })).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Chapter'), { target: { value: 'all' } });

    const numerical = CHECKLIST_ITEMS.filter((i) => i.isNumerical).length;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Numerical Only' }));
    expect(within(dialog).getByRole('button', { name: `Show ${numerical} Results` })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Numerical Only' }));

    // Header Reset appears once a filter is active and clears everything.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Numerical Only' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset' }));
    expect(within(dialog).getByRole('button', {
      name: `Show ${CHECKLIST_ITEMS.length} Results`,
    })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Show .* Results/ }));
    expect(screen.queryByRole('dialog', { name: 'Filter & Sort' })).not.toBeInTheDocument();
    expect(openDetailButtons()).toHaveLength(CHECKLIST_ITEMS.length);
  });

  it('each sort mode reorders cards (alpha / order / priority / missable / status sorts)', () => {
    const st = createInitialState();
    const firstDone = [...CHECKLIST_ITEMS].sort((a, b) => a.officialOrder - b.officialOrder)[0];
    st.checklist[firstDone.id].completed = true;
    st.checklist[firstDone.id].current = firstDone.requiredCount;
    render(<ChecklistView {...checklistProps(st)} />);
    const firstCardName = () =>
      openDetailButtons()[0].getAttribute('aria-label')!.replace('Open details for ', '');
    const setSort = (value: string) => {
      fireEvent.click(screen.getByRole('button', { name: /^Filters ?\d*$/ }));
      const dialog = screen.getByRole('dialog', { name: 'Filter & Sort' });
      fireEvent.change(within(dialog).getByLabelText('Sort By'), { target: { value } });
      fireEvent.click(within(dialog).getByRole('button', { name: /Show .* Results/ }));
    };

    setSort('alpha');
    expect(firstCardName()).toBe([...CHECKLIST_ITEMS].sort((a, b) => a.name.localeCompare(b.name))[0].name);
    setSort('order');
    expect(firstCardName()).toBe([...CHECKLIST_ITEMS].sort((a, b) => a.order - b.order)[0].name);
    setSort('completed_first');
    expect(firstCardName()).toBe(firstDone.name);
    setSort('incomplete_first');
    expect(firstCardName()).not.toBe(firstDone.name);
    setSort('priority');
    const prio: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    expect(prio[CHECKLIST_MAP[CHECKLIST_ITEMS.find((i) => i.name === firstCardName())!.id].priority])
      .toBe(Math.min(...CHECKLIST_ITEMS.map((i) => prio[i.priority])));
    setSort('missable');
    const risk: Record<string, number> = {
      confirmed_missable: 0, story_decision: 1, disputed_potential: 2, time_sensitive: 3, safe_post_game: 4,
    };
    expect(risk[CHECKLIST_ITEMS.find((i) => i.name === firstCardName())!.missableRisk])
      .toBe(Math.min(...CHECKLIST_ITEMS.map((i) => risk[i.missableRisk])));
    setSort('official');
    expect(firstCardName()).toBe(firstDone.name);
  });

  it('mirror mode: official-order rows, numeric input (incl. empty→0), toggle, open detail, back to cards', () => {
    const st = createInitialState();
    const props = checklistProps(st);
    render(<ChecklistView {...props} />);
    fireEvent.click(screen.getByRole('tab', { name: /Game Mirror/ }));
    expect(screen.getByText(/PS5 Stats → 100% Completion order/)).toBeInTheDocument();
    const item = [...CHECKLIST_ITEMS].sort((a, b) => a.officialOrder - b.officialOrder)[2];
    const input = screen.getByLabelText(`${item.name} value`);
    fireEvent.change(input, { target: { value: '3' } });
    expect(props.onSetValue).toHaveBeenLastCalledWith(item.id, 3);
    fireEvent.change(input, { target: { value: '' } });
    expect(props.onSetValue).toHaveBeenLastCalledWith(item.id, 0);
    fireEvent.click(screen.getByRole('button', { name: `Mark ${item.name} complete` }));
    expect(props.onToggleComplete).toHaveBeenCalledWith(item.id);
    // Row name opens the detail sheet.
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${item.officialOrder}\\s*${item.name}$`) }));
    expect(screen.getByRole('dialog', { name: item.name })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `Close ${item.name}` }));
    fireEvent.click(screen.getByRole('tab', { name: /Cards/ }));
    expect(screen.queryByLabelText('Filter Story 100% checklist')).not.toBeInTheDocument();
    expect(openDetailButtons()).toHaveLength(CHECKLIST_ITEMS.length);
  });
});

describe('ChecklistView — detail sheet branches', () => {
  const richItem = () =>
    CHECKLIST_ITEMS.find(
      (i) => (i.subItems?.length ?? 0) > 1 && i.relatedTrophyIds.length > 0 && i.tips.length > 0
        && i.id !== 'waink-locations',
    )!;

  it('opens via card, counter/input/steppers, session, sub-items, priority, note, related trophy, close', () => {
    const item = richItem();
    const st = createInitialState();
    st.checklist[item.id].current = 1;
    st.checklist[item.id].subChecked = [item.subItems![0].id];
    st.checklist[item.id].note = 'old note';
    const props = checklistProps(st);
    render(<ChecklistView {...props} />);
    fireEvent.click(screen.getByRole('button', { name: `Open details for ${item.name}` }));
    const dialog = screen.getByRole('dialog', { name: item.name });
    expect(within(dialog).getByText('How to Complete')).toBeInTheDocument();
    expect(within(dialog).getByText(/Sub-Checklist/)).toBeInTheDocument();
    expect(within(dialog).getByText(`1 / ${item.subItems!.length}`)).toBeInTheDocument();
    expect(within(dialog).getByText('Tips')).toBeInTheDocument();
    expect(within(dialog).getByText('Related Trophies')).toBeInTheDocument();

    const step = item.stepSize ?? 1;
    fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(`^Decrease ${item.name}`) }));
    expect(props.onSetValue).toHaveBeenLastCalledWith(item.id, 1 - step);
    fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(`^\\+`) }));
    expect(props.onSetValue).toHaveBeenLastCalledWith(item.id, 1 + step);
    const count = within(dialog).getByLabelText(new RegExp(`^${item.name} count`));
    fireEvent.change(count, { target: { value: '7' } });
    expect(props.onSetValue).toHaveBeenLastCalledWith(item.id, 7);
    fireEvent.change(count, { target: { value: '' } });
    expect(props.onSetValue).toHaveBeenLastCalledWith(item.id, 0);

    fireEvent.click(within(dialog).getByRole('button', { name: /Add to Session/ }));
    expect(props.onToggleFocusItem).toHaveBeenCalledWith(item.id);

    const checkedSub = item.subItems![0];
    fireEvent.click(within(dialog).getByRole('button', { name: `Untick ${checkedSub.label}` }));
    expect(props.onToggleSubItem).toHaveBeenCalledWith(item.id, checkedSub.id);
    const uncheckedSub = item.subItems![1];
    fireEvent.click(within(dialog).getByRole('button', { name: `Tick ${uncheckedSub.label}` }));
    expect(props.onToggleSubItem).toHaveBeenCalledWith(item.id, uncheckedSub.id);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Pinned' }));
    expect(props.onSetCustomStatus).toHaveBeenCalledWith(item.id, 'pinned');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Deferred' }));
    expect(props.onSetCustomStatus).toHaveBeenCalledWith(item.id, 'deferred');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Default' }));
    expect(props.onSetCustomStatus).toHaveBeenCalledWith(item.id, 'default');

    const note = within(dialog).getByLabelText('Personal Note');
    expect(note).toHaveValue('old note');
    fireEvent.change(note, { target: { value: 'new note' } });
    expect(props.onSetNote).toHaveBeenCalledWith(item.id, 'new note');

    const trophyId = item.relatedTrophyIds[0];
    const trophyName = TROPHIES.find((t) => t.id === trophyId)!.name;
    fireEvent.click(within(dialog).getAllByRole('button', { name: new RegExp(trophyName) }).at(-1)!);
    expect(props.onJumpToTrophy).toHaveBeenCalledWith(trophyId);
    expect(screen.queryByRole('dialog', { name: item.name })).not.toBeInTheDocument();
  });

  it('in-session + pinned + done detail variants; Show on Map forwards pin and closes', () => {
    const item = CHECKLIST_ITEMS.find((i) => i.id === 'drone-time-trials')!;
    const st = createInitialState();
    st.session.focusChecklistIds = [item.id];
    st.checklist[item.id].customStatus = 'pinned';
    const props = checklistProps(st);
    render(<ChecklistView {...props} />);
    fireEvent.click(screen.getByRole('button', { name: `Open details for ${item.name}` }));
    const dialog = screen.getByRole('dialog', { name: item.name });
    expect(within(dialog).getByRole('button', { name: /In Session/ })).toBeInTheDocument();
    const mapBtn = within(dialog).queryByRole('button', { name: /Show on Map/ });
    if (mapBtn) {
      fireEvent.click(mapBtn);
      expect(props.onShowOnMap).toHaveBeenCalledTimes(1);
      expect(typeof props.onShowOnMap.mock.calls[0][0]).toBe('string');
      expect(screen.queryByRole('dialog', { name: item.name })).not.toBeInTheDocument();
    }
  });

  // BUG: ChecklistDetailSheet passes {checklistId, source, label} focus to
  // onShowOnMap, but ChecklistView's wrapper forwards only the pinId.
  it('checklist detail Show on Map forwards pin + focus context', () => {
    const item = CHECKLIST_ITEMS.find((i) => i.id === 'drone-time-trials')!;
    const props = checklistProps(createInitialState(), { highlightedId: item.id });
    render(<ChecklistView {...props} />);
    const dialog = screen.getByRole('dialog', { name: item.name });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show on Map' }));
    expect(props.onShowOnMap).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ checklistId: item.id, label: item.name }),
    );
  });

  it('detail missable warning gone but card badge remains; disputed/confidence notes still render', () => {
    const withNote = CHECKLIST_ITEMS.find((i) => i.missableNote && i.missableRisk !== 'safe_post_game');
    const withDispute = CHECKLIST_ITEMS.find((i) => i.disputedNote);
    const unconfirmed = CHECKLIST_ITEMS.find((i) => i.confidence !== 'confirmed');
    if (withNote) {
      const { unmount } = render(
        <ChecklistView {...checklistProps(createInitialState(), { highlightedId: withNote.id })} />,
      );
      const dialog = screen.getByRole('dialog', { name: withNote.name });
      expect(within(dialog).queryByText(/Warning:/)).not.toBeInTheDocument();
      expect(within(dialog).queryByText(withNote.missableNote!)).not.toBeInTheDocument();
      // The risk badge stays on the card behind the sheet.
      expect(screen.getAllByText(MISSABLE_META[withNote.missableRisk].shortLabel).length).toBeGreaterThan(0);
      unmount();
    }
    if (withDispute) {
      const { unmount } = render(
        <ChecklistView {...checklistProps(createInitialState(), { highlightedId: withDispute.id })} />,
      );
      expect(screen.getByText(/Note:/)).toBeInTheDocument();
      unmount();
    }
    if (unconfirmed) {
      render(<ChecklistView {...checklistProps(createInitialState(), { highlightedId: unconfirmed.id })} />);
      expect(screen.getByRole('dialog', { name: unconfirmed.name })).toBeInTheDocument();
    }
    // At least one of these data branches must exist in the shipped data.
    expect(Boolean(withNote || withDispute || unconfirmed)).toBe(true);
  });

  it('highlightedId opens detail, scrolls, and clears highlight after 2.5s; unknown id opens nothing', () => {
    vi.useFakeTimers();
    const item = CHECKLIST_ITEMS[0];
    const props = checklistProps(createInitialState(), { highlightedId: item.id });
    const { unmount } = render(<ChecklistView {...props} />);
    expect(screen.getByRole('dialog', { name: item.name })).toBeInTheDocument();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2499); });
    expect(props.onClearHighlight).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(props.onClearHighlight).toHaveBeenCalledTimes(1);
    unmount();

    const props2 = checklistProps(createInitialState(), { highlightedId: 'no-such-item' });
    render(<ChecklistView {...props2} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2500); });
    expect(props2.onClearHighlight).toHaveBeenCalledTimes(1);
  });

  it('granular integration: drone / shooting / waink detail sheets embed their trackers', () => {
    const cases = [
      ['drone-time-trials', /14 × 3 Drone Race Matrix/, 'onToggleDroneCell'],
      ['shooting-range', /42 Gold Medal Tiers/, 'onToggleShootingCell'],
      ['waink-locations', /5 WAiNK Categories/, 'onSetWainkCategory'],
    ] as const;
    for (const [id, pattern] of cases) {
      const item = CHECKLIST_MAP[id];
      const { unmount } = render(
        <ChecklistView {...checklistProps(createInitialState(), { highlightedId: id })} />,
      );
      const dialog = screen.getByRole('dialog', { name: item.name });
      expect(within(dialog).getByText(pattern)).toBeInTheDocument();
      unmount();
    }
  });
});

describe('GranularTrackers — direct', () => {
  it('DroneRaceMatrix empty/partial/full totals and cell callbacks', () => {
    const onToggleCell = vi.fn();
    const { rerender } = render(<DroneRaceMatrix matrix={{}} onToggleCell={onToggleCell} />);
    expect(screen.getByText('R1: 0/14 · Total: 0/42')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^R1★$/ })).toHaveLength(DRONE_VANS.length);
    fireEvent.click(screen.getAllByRole('button', { name: /^R1★$/ })[0]);
    expect(onToggleCell).toHaveBeenCalledWith(DRONE_VANS[0].id, 1);
    fireEvent.click(screen.getAllByRole('button', { name: /^R3$/ })[1]);
    expect(onToggleCell).toHaveBeenCalledWith(DRONE_VANS[1].id, 3);

    const full: Record<string, boolean> = {};
    for (const v of DRONE_VANS) for (const r of [1, 2, 3]) full[`${v.id}-${r}`] = true;
    rerender(<DroneRaceMatrix matrix={full} onToggleCell={onToggleCell} />);
    expect(screen.getByText('R1: 14/14 · Total: 42/42')).toBeInTheDocument();

    const partial = { [`${DRONE_VANS[0].id}-1`]: true, [`${DRONE_VANS[0].id}-2`]: false };
    rerender(<DroneRaceMatrix matrix={partial} onToggleCell={onToggleCell} />);
    expect(screen.getByText('R1: 1/14 · Total: 1/42')).toBeInTheDocument();
  });

  it('ShootingRangeMatrix venue totals, tier callbacks, full state', () => {
    const onToggleCell = vi.fn();
    const { rerender } = render(<ShootingRangeMatrix matrix={{}} onToggleCell={onToggleCell} />);
    expect(screen.getByText('0 / 42 Golds')).toBeInTheDocument();
    expect(screen.getByText('Griffin Shooting Range')).toBeInTheDocument();
    expect(screen.getByText('Rodgers Ranch')).toBeInTheDocument();
    const totalTiers = SHOOTING_COURSES.reduce((s, c) => s + c.tiers, 0);
    expect(totalTiers).toBe(42);
    fireEvent.click(screen.getAllByRole('button', { name: /^T1$/ })[0]);
    expect(onToggleCell).toHaveBeenCalledWith(SHOOTING_COURSES[0].id, 1);

    const full: Record<string, boolean> = {};
    for (const c of SHOOTING_COURSES) for (let t = 1; t <= c.tiers; t++) full[`${c.id}-${t}`] = true;
    rerender(<ShootingRangeMatrix matrix={full} onToggleCell={onToggleCell} />);
    expect(screen.getByText('42 / 42 Golds')).toBeInTheDocument();
  });

  it('WainkCategoryCounters totals, steppers and input clamping at both bounds', () => {
    const onSetCategory = vi.fn();
    const cat = WAINK_CATEGORIES[0];
    const counts = { [cat.id]: cat.total };
    const { rerender } = render(<WainkCategoryCounters counts={counts} onSetCategory={onSetCategory} />);
    expect(screen.getByText(`${cat.total} / 108`)).toBeInTheDocument();
    // Increase at max stays at max; decrease steps down.
    fireEvent.click(screen.getByRole('button', { name: `Increase ${cat.label}` }));
    expect(onSetCategory).toHaveBeenLastCalledWith(cat.id, cat.total);
    fireEvent.click(screen.getByRole('button', { name: `Decrease ${cat.label}` }));
    expect(onSetCategory).toHaveBeenLastCalledWith(cat.id, cat.total - 1);
    const input = screen.getByLabelText(`${cat.label} count, out of ${cat.total}`);
    fireEvent.change(input, { target: { value: '9999' } });
    expect(onSetCategory).toHaveBeenLastCalledWith(cat.id, cat.total);
    fireEvent.change(input, { target: { value: '-5' } });
    expect(onSetCategory).toHaveBeenLastCalledWith(cat.id, 0);
    fireEvent.change(input, { target: { value: '' } });
    expect(onSetCategory).toHaveBeenLastCalledWith(cat.id, 0);

    rerender(<WainkCategoryCounters counts={{}} onSetCategory={onSetCategory} />);
    expect(screen.getByText('0 / 108')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `Decrease ${cat.label}` }));
    expect(onSetCategory).toHaveBeenLastCalledWith(cat.id, 0);
    fireEvent.click(screen.getByRole('button', { name: `Increase ${cat.label}` }));
    expect(onSetCategory).toHaveBeenLastCalledWith(cat.id, 1);
  });

  // BUG: matrix totals count every truthy value in the record, including
  // keys that are not real cells. Imported/synced state can carry such keys
  // (sanitizeAndMergeState keeps arbitrary boolean keys), inflating totals
  // beyond the ticked cells — e.g. "Total: 1/42" with nothing ticked.
  it('drone/shooting totals ignore unknown matrix keys', () => {
    const { unmount } = render(
      <DroneRaceMatrix matrix={{ 'bogus-cell': true }} onToggleCell={vi.fn()} />,
    );
    expect(screen.getByText('R1: 0/14 · Total: 0/42')).toBeInTheDocument();
    unmount();
    render(<ShootingRangeMatrix matrix={{ 'bogus-cell': true }} onToggleCell={vi.fn()} />);
    expect(screen.getByText('0 / 42 Golds')).toBeInTheDocument();
  });
});
