import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Fast100View } from '../../src/components/fast/Fast100View';
import { TrophiesView } from '../../src/components/trophies/TrophiesView';
import { CHECKLIST_ITEMS } from '../../src/data/checklist';
import { findPinIdForTrophy } from '../../src/data/pinLinks';
import { TROPHIES, TROPHY_MAP } from '../../src/data/trophies';
import { TROPHY_SUB_CHECKLISTS } from '../../src/data/trophySubChecklists';
import type { TrackerState } from '../../src/types';
import { dailySeed } from '../../src/utils/fastScheduler';
import { computeAnalytics, PLATINUM_TROPHY_ID } from '../../src/utils/progress';
import { createInitialState } from '../../src/utils/storage';

/* QA Area C (2/3): TrophiesView + Fast100View extra branches.
 * Only browser APIs are mocked (localStorage, wakeLock,
 * navigator.share/clipboard, scrollIntoView, timers). */

function completeState(): TrackerState {
  const st = createInitialState();
  for (const item of CHECKLIST_ITEMS) {
    st.checklist[item.id] = {
      current: item.requiredCount, completed: true, subChecked: [], customStatus: 'default', note: '',
    };
  }
  for (const t of TROPHIES) {
    st.trophies[t.id] = {
      status: 'completed', unlocked: true, currentCount: t.targetCount, subChecked: [],
      note: '', spoilerRevealed: true, unlockedAt: '2026-12-20T10:00:00.000Z',
    };
  }
  return st;
}

function trophiesProps(state: TrackerState, over: Record<string, unknown> = {}) {
  return {
    state,
    analytics: computeAnalytics(state),
    highlightedId: null,
    onClearHighlight: vi.fn(),
    onSetUnlocked: vi.fn(),
    onSetStatus: vi.fn(),
    onToggleSubItem: vi.fn(),
    onSetNote: vi.fn(),
    onToggleSpoiler: vi.fn(),
    onJumpToChecklist: vi.fn(),
    onShowOnMap: vi.fn(),
    ...over,
  };
}

function fastProps(state: TrackerState, over: Record<string, unknown> = {}) {
  return {
    state,
    analytics: computeAnalytics(state),
    onToggleChecklistComplete: vi.fn(),
    onSetValue: vi.fn(),
    onToggleSnoozeTask: vi.fn(),
    onClearSnoozed: vi.fn(),
    onSetCurrentRegion: vi.fn(),
    onShowOnMap: vi.fn(),
    onJumpToChecklist: vi.fn(),
    canUndo: false,
    onUndo: vi.fn(),
    ...over,
  };
}

const trophyRows = () =>
  screen.getAllByRole('button', { name: /^(Toggle |Platinum trophy status)/ });
const skipButton = () => screen.getByRole('button', { name: /^Skip .* for now$/ });
const currentTaskName = () =>
  skipButton().getAttribute('aria-label')!.replace(/^Skip /, '').replace(/ for now$/, '');

vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  window.localStorage.clear();
  // Deterministic Fast pick: fixed coach session seed.
  window.localStorage.setItem('fast-coach-v1', JSON.stringify({ sessionSeed: 'qa-seed' }));
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (window as unknown as Record<string, unknown>).SpeechRecognition;
  delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
});

describe('TrophiesView — empty / banners / grade & chip filters', () => {
  it('empty with deadline on (default): banner, counts, all rows, deadline sort preselected', () => {
    render(<TrophiesView {...trophiesProps(createInitialState())} />);
    expect(screen.getByText(new RegExp(`${TROPHIES.length} of ${TROPHIES.length} trophies`))).toBeInTheDocument();
    expect(trophyRows()).toHaveLength(TROPHIES.length);
    expect(screen.getByText(/trophies\/day/)).toBeInTheDocument();
    expect(screen.getByText(/0\.0% unlocked · 0 in progress · 0 online/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Filters ?\d*$/ }));
    const dialog = screen.getByRole('dialog', { name: 'Filter & Sort Trophies' });
    expect(within(dialog).getByLabelText('Sort trophies')).toHaveValue('deadline');
    expect(within(dialog).getByRole('option', { name: 'Deadline Priority' })).toBeInTheDocument();
  });

  it('deadline off + completion focus: no banners, recommended order, no deadline sort option', () => {
    const st = createInitialState();
    st.settings.deadlinePlanEnabled = false;
    render(<TrophiesView {...trophiesProps(st)} />);
    expect(screen.queryByText(/trophies\/day/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Platinum roadmap ·/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Filters ?\d*$/ }));
    const dialog = screen.getByRole('dialog', { name: 'Filter & Sort Trophies' });
    expect(within(dialog).getByLabelText('Sort trophies')).toHaveValue('order');
    expect(within(dialog).queryByRole('option', { name: 'Deadline Priority' })).not.toBeInTheDocument();
  });

  it('platinum focus + deadline off: roadmap banner and roadmap sort; both-on shows both banners', () => {
    const st = createInitialState();
    st.settings.focusMode = 'platinum';
    st.settings.deadlinePlanEnabled = false;
    const { rerender } = render(<TrophiesView {...trophiesProps(st)} />);
    expect(screen.getByText(/Platinum roadmap · 0\.0% · 54 left/)).toBeInTheDocument();
    expect(screen.getByText(/missable-risk trophies/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Filters ?\d*$/ }));
    expect(within(screen.getByRole('dialog')).getByLabelText('Sort trophies')).toHaveValue('roadmap');
    fireEvent.click(screen.getByRole('button', { name: /Show .* Trophies/ }));

    st.settings.deadlinePlanEnabled = true;
    rerender(<TrophiesView {...trophiesProps(st)} />);
    expect(screen.getByText(/Platinum roadmap ·/)).toBeInTheDocument();
    expect(screen.getByText(/trophies\/day/)).toBeInTheDocument();
  });

  it('grade boxes toggle grade filter on/off for each grade', () => {
    render(<TrophiesView {...trophiesProps(createInitialState())} />);
    for (const grade of ['platinum', 'gold', 'silver', 'bronze'] as const) {
      const label = grade[0].toUpperCase() + grade.slice(1);
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${label} ?\\d`) }));
      expect(trophyRows()).toHaveLength(TROPHIES.filter((t) => t.grade === grade).length);
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${label} ?\\d`) }));
      expect(trophyRows()).toHaveLength(TROPHIES.length);
    }
  });

  it('no local search or missable chip; empty filter shows no-match and Reset Filters restores', () => {
    render(<TrophiesView {...trophiesProps(createInitialState())} />);
    // Searching lives in global search; missable risk is a row badge only.
    expect(screen.queryByLabelText('Search trophies')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Search .* trophies/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Missable', exact: true })).not.toBeInTheDocument();
    expect(trophyRows()).toHaveLength(TROPHIES.length);
    fireEvent.click(screen.getByRole('button', { name: 'Unlocked' }));
    expect(screen.getByText('No trophies match the current filters.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset Filters' }));
    expect(trophyRows()).toHaveLength(TROPHIES.length);
  });

  it('status/hidden/hide-done chips with partial state, then Reset chip', () => {
    const st = createInitialState();
    const unlocked = TROPHIES.filter((t) => t.id !== PLATINUM_TROPHY_ID).slice(0, 3);
    for (const t of unlocked) {
      st.trophies[t.id].unlocked = true;
      st.trophies[t.id].status = 'completed';
    }
    const inProgress = TROPHIES[10];
    st.trophies[inProgress.id].status = 'in_progress';
    render(<TrophiesView {...trophiesProps(st)} />);
    expect(screen.getAllByText(/5\.5% unlocked · 1 in progress/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Unlocked' }));
    expect(trophyRows()).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'In Progress' }));
    expect(trophyRows()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Remaining' }));
    expect(trophyRows()).toHaveLength(TROPHIES.length - 4);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));

    const hiddenCount = TROPHIES.filter((t) => t.hidden).length;
    fireEvent.click(screen.getByRole('button', { name: /^Hidden/ }));
    expect(trophyRows()).toHaveLength(hiddenCount);
    fireEvent.click(screen.getByRole('button', { name: /^Hidden/ }));

    expect(screen.queryByRole('button', { name: 'Missable', exact: true })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Hide Done/ }));
    expect(trophyRows()).toHaveLength(TROPHIES.length - 3);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(trophyRows()).toHaveLength(TROPHIES.length);
  });

  it('row toggle unlocks/locks via onSetUnlocked; platinum row reports auto status', () => {
    const st = createInitialState();
    const t = TROPHIES.find((x) => x.id !== PLATINUM_TROPHY_ID)!;
    const props = trophiesProps(st);
    const { rerender } = render(<TrophiesView {...props} />);
    fireEvent.click(screen.getByRole('button', { name: `Toggle ${t.name}` }));
    expect(props.onSetUnlocked).toHaveBeenCalledWith(t.id, true);

    st.trophies[t.id].unlocked = true;
    st.trophies[t.id].status = 'completed';
    rerender(<TrophiesView {...props} />);
    fireEvent.click(screen.getByRole('button', { name: `Toggle ${t.name}` }));
    expect(props.onSetUnlocked).toHaveBeenLastCalledWith(t.id, false);
  });

  it('complete state: 55/55, platinum unlocked, Hide Done empties list', () => {
    render(<TrophiesView {...trophiesProps(completeState())} />);
    expect(screen.getByText(/100\.0% unlocked/)).toBeInTheDocument();
    expect(trophyRows()).toHaveLength(TROPHIES.length);
    fireEvent.click(screen.getByRole('button', { name: /Hide Done/ }));
    expect(screen.getByText('No trophies match the current filters.')).toBeInTheDocument();
  });

  it('spoiler masking: hidden description masked, revealed/unlocked/compact variants', () => {
    const hidden = TROPHIES.find((t) => t.hidden && t.id !== PLATINUM_TROPHY_ID)!;
    const st = createInitialState();
    const { rerender } = render(<TrophiesView {...trophiesProps(st)} />);
    const row = () => screen.getByRole('button', { name: `Toggle ${hidden.name}` }).parentElement!;
    expect(within(row()).getByText('Hidden description — tap to reveal')).toBeInTheDocument();
    expect(within(row()).getAllByText('Hidden').length).toBeGreaterThan(0);
    expect(within(row()).queryByText(hidden.officialDescription)).not.toBeInTheDocument();

    st.trophies[hidden.id].spoilerRevealed = true;
    rerender(<TrophiesView {...trophiesProps(st)} />);
    expect(within(row()).queryByText('Hidden description — tap to reveal')).not.toBeInTheDocument();
    expect(within(row()).getByText(hidden.officialDescription)).toBeInTheDocument();

    st.settings.compactMode = true;
    rerender(<TrophiesView {...trophiesProps(st)} />);
    expect(within(row()).queryByText(hidden.officialDescription)).not.toBeInTheDocument();

    st.settings.compactMode = false;
    st.trophies[hidden.id].unlocked = true;
    st.trophies[hidden.id].status = 'completed';
    rerender(<TrophiesView {...trophiesProps(st)} />);
    expect(within(row()).getByText(hidden.officialDescription)).toBeInTheDocument();
  });

  it('target-count progress shows plain and currency formats only when started and locked', () => {
    const plain = TROPHIES.find((t) => (t.targetCount ?? 0) > 1 && t.unitLabel !== '$')!;
    const money = TROPHIES.find((t) => t.unitLabel === '$' && (t.targetCount ?? 0) > 1);
    const st = createInitialState();
    st.trophies[plain.id].currentCount = 1;
    if (money) st.trophies[money.id].currentCount = 1000;
    render(<TrophiesView {...trophiesProps(st)} />);
    const rowFor = (name: string) =>
      screen.getByRole('button', { name: `Toggle ${name}` }).parentElement!;
    expect(within(rowFor(plain.name)).getByText(new RegExp(`1 / ${plain.targetCount}`))).toBeInTheDocument();
    if (money) {
      expect(within(rowFor(money.name)).getByText(/\$1,000 \//)).toBeInTheDocument();
    }
  });

  it('no local search to leak hidden trophy spoiler text; description stays masked', () => {
    const hidden = TROPHIES.find(
      (t) => t.hidden && t.id !== PLATINUM_TROPHY_ID && t.unlockExplanation.length > 20,
    )!;
    render(<TrophiesView {...trophiesProps(createInitialState())} />);
    expect(screen.queryByLabelText('Search trophies')).not.toBeInTheDocument();
    const row = screen.getByRole('button', { name: `Toggle ${hidden.name}` }).parentElement!;
    expect(within(row).getByText('Hidden description — tap to reveal')).toBeInTheDocument();
    expect(screen.queryByText(hidden.officialDescription)).not.toBeInTheDocument();
  });
});

describe('TrophiesView — filter sheet & sorts', () => {
  it('category select, sort, story/post-game-only toggles, Show, header Reset', () => {
    const st = createInitialState();
    st.settings.deadlinePlanEnabled = false;
    render(<TrophiesView {...trophiesProps(st)} />);
    fireEvent.click(screen.getByRole('button', { name: /^Filters ?\d*$/ }));
    const dialog = screen.getByRole('dialog', { name: 'Filter & Sort Trophies' });

    fireEvent.change(within(dialog).getByLabelText('Trophy category'), { target: { value: 'Story' } });
    const story = TROPHIES.filter((t) => t.category === 'Story').length;
    expect(within(dialog).getByRole('button', { name: `Show ${story} Trophies` })).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Trophy category'), { target: { value: 'All' } });

    // Sheet is category/sort + Story/Post-Game only: Hidden, Hide Done and
    // status are page chips; there is no missable toggle anywhere.
    expect(within(dialog).getByLabelText('Sort trophies')).toBeInTheDocument();
    for (const gone of ['Hidden (28)', 'Missable Only', 'Hide Unlocked']) {
      expect(within(dialog).queryByRole('button', { name: gone, exact: true })).not.toBeInTheDocument();
    }
    const toggles: [string, number][] = [
      ['Story Only', story],
      ['Post-Game Safe', TROPHIES.filter((t) => t.postGameAvailable).length],
    ];
    for (const [label, count] of toggles) {
      fireEvent.click(within(dialog).getByRole('button', { name: label }));
      expect(within(dialog).getByRole('button', { name: `Show ${count} Trophies` })).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: label }));
    }

    fireEvent.click(within(dialog).getByRole('button', { name: 'Story Only' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset' }));
    expect(within(dialog).getByRole('button', {
      name: `Show ${TROPHIES.length} Trophies`,
    })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Show .* Trophies/ }));
    expect(screen.queryByRole('dialog', { name: 'Filter & Sort Trophies' })).not.toBeInTheDocument();
  });

  it('every sort mode is selectable and reorders (alpha/grade/missable/status/roadmap/deadline)', () => {
    const st = createInitialState();
    const firstByOrder = [...TROPHIES].sort((a, b) => a.order - b.order)[0];
    const unlockedTrophy = [...TROPHIES]
      .sort((a, b) => a.order - b.order)
      .find((t) => t.id !== PLATINUM_TROPHY_ID)!;
    st.trophies[unlockedTrophy.id].unlocked = true;
    st.trophies[unlockedTrophy.id].status = 'completed';
    render(<TrophiesView {...trophiesProps(st)} />);
    const firstRowName = () => {
      const label = trophyRows()[0].getAttribute('aria-label')!;
      return label === 'Platinum trophy status'
        ? TROPHY_MAP[PLATINUM_TROPHY_ID].name
        : label.replace(/^Toggle /, '');
    };
    const setSort = (value: string) => {
      fireEvent.click(screen.getByRole('button', { name: /^Filters ?\d*$/ }));
      const dialog = screen.getByRole('dialog', { name: 'Filter & Sort Trophies' });
      fireEvent.change(within(dialog).getByLabelText('Sort trophies'), { target: { value } });
      expect(within(dialog).getByLabelText('Sort trophies')).toHaveValue(value);
      fireEvent.click(within(dialog).getByRole('button', { name: /Show .* Trophies/ }));
    };

    setSort('alpha');
    expect(firstRowName()).toBe([...TROPHIES].sort((a, b) => a.name.localeCompare(b.name))[0].name);
    setSort('grade');
    expect(TROPHIES.find((t) => t.name === firstRowName())!.grade).toBe('platinum');
    setSort('missable');
    const risk: Record<string, number> = {
      confirmed_missable: 0, story_decision: 1, disputed_potential: 2, time_sensitive: 3, safe_post_game: 4,
    };
    expect(risk[TROPHIES.find((t) => t.name === firstRowName())!.missableRisk])
      .toBe(Math.min(...TROPHIES.map((t) => risk[t.missableRisk])));
    setSort('completed_first');
    expect(firstRowName()).toBe(unlockedTrophy.name);
    setSort('incomplete_first');
    expect(firstRowName()).not.toBe(unlockedTrophy.name);
    setSort('roadmap');
    expect(trophyRows()).toHaveLength(TROPHIES.length);
    // Platinum is last on the roadmap.
    expect(trophyRows().at(-1)).toHaveAttribute('aria-label', 'Platinum trophy status');
    setSort('deadline');
    expect(trophyRows()).toHaveLength(TROPHIES.length);
    setSort('order');
    expect(firstRowName()).toBe(firstByOrder.name);
  });

  // BUG: clearFilters() forces sort back to 'order' even in Platinum focus
  // (roadmap) / Deadline mode, contradicting the roadmap/deadline banners
  // that claim the list is sorted that way. The mode effect only re-runs
  // when focus/deadline toggles change, so the wrong sort sticks.
  it('Reset keeps roadmap sort in platinum focus', () => {
    const st = createInitialState();
    st.settings.focusMode = 'platinum';
    st.settings.deadlinePlanEnabled = false;
    render(<TrophiesView {...trophiesProps(st)} />);
    fireEvent.click(screen.getByRole('button', { name: /^Hidden/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    fireEvent.click(screen.getByRole('button', { name: /^Filters ?\d*$/ }));
    expect(within(screen.getByRole('dialog')).getByLabelText('Sort trophies')).toHaveValue('roadmap');
  });
});

describe('TrophiesView — detail sheet', () => {
  it('masked hidden detail: Reveal Details calls onToggleSpoiler and hides walkthrough', () => {
    const hidden = TROPHIES.find((t) => t.hidden && t.id !== PLATINUM_TROPHY_ID)!;
    const props = trophiesProps(createInitialState(), { highlightedId: hidden.id });
    render(<TrophiesView {...props} />);
    const dialog = screen.getByRole('dialog', { name: hidden.name });
    expect(within(dialog).getByText(/blurred while Spoiler-Free/)).toBeInTheDocument();
    expect(within(dialog).queryByText('How to Unlock')).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reveal Details' }));
    expect(props.onToggleSpoiler).toHaveBeenCalledWith(hidden.id);
  });

  it('full detail: status segmented, badges, walkthrough, sub-checklist, tips, note, related checklist', () => {
    const withSub = TROPHIES.find(
      (t) => (TROPHY_SUB_CHECKLISTS[t.id]?.length ?? 0) > 0 && !t.hidden
        && t.relatedChecklistIds.length > 0 && t.tips.length > 0,
    ) ?? TROPHIES.find((t) => (TROPHY_SUB_CHECKLISTS[t.id]?.length ?? 0) > 0 && !t.hidden)!;
    const st = createInitialState();
    st.settings.spoilerFree = false;
    const subs = TROPHY_SUB_CHECKLISTS[withSub.id];
    st.trophies[withSub.id].subChecked = [subs[0].id];
    st.trophies[withSub.id].note = 'save slot 3';
    const props = trophiesProps(st, { highlightedId: withSub.id });
    render(<TrophiesView {...props} />);
    const dialog = screen.getByRole('dialog', { name: withSub.name });
    expect(within(dialog).getByText(withSub.officialDescription)).toBeInTheDocument();
    expect(within(dialog).getByText('How to Unlock')).toBeInTheDocument();
    expect(within(dialog).getByText('Walkthrough')).toBeInTheDocument();
    expect(within(dialog).getByText(`1 / ${subs.length}`)).toBeInTheDocument();
    expect(within(dialog).getByText('Tips')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('tab', { name: 'In Progress' }));
    expect(props.onSetStatus).toHaveBeenCalledWith(withSub.id, 'in_progress');
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Unlocked' }));
    expect(props.onSetStatus).toHaveBeenCalledWith(withSub.id, 'completed');
    // (Clicking the already-selected 'Not Started' tab is a no-op in the
    // segmented control, so that transition is covered via rerender in
    // the earned-date test's completed state.)

    fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(subs[0].label) }));
    expect(props.onToggleSubItem).toHaveBeenCalledWith(withSub.id, subs[0].id);
    if (subs[1]) {
      fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(subs[1].label) }));
      expect(props.onToggleSubItem).toHaveBeenCalledWith(withSub.id, subs[1].id);
    }

    const note = within(dialog).getByPlaceholderText(/Save slot, location reminder/);
    expect(note).toHaveValue('save slot 3');
    fireEvent.change(note, { target: { value: 'slot 4' } });
    expect(props.onSetNote).toHaveBeenCalledWith(withSub.id, 'slot 4');

    if (withSub.relatedChecklistIds.length > 0) {
      const cid = withSub.relatedChecklistIds[0];
      const cname = CHECKLIST_ITEMS.find((c) => c.id === cid)!.name;
      fireEvent.click(within(dialog).getAllByRole('button', { name: new RegExp(cname) }).at(-1)!);
      expect(props.onJumpToChecklist).toHaveBeenCalledWith(cid);
      expect(screen.queryByRole('dialog', { name: withSub.name })).not.toBeInTheDocument();
    }
  });

  it('earned date, no missable warning, known bug, counts-for-100% and confidence badges', () => {
    const st = createInitialState();
    st.settings.spoilerFree = false;
    const candidates = [
      TROPHIES.find((t) => t.missableNote && !t.hidden),
      TROPHIES.find((t) => t.knownBugs && !t.hidden),
      TROPHIES.find((t) => t.contributesTo100 && !t.hidden),
      TROPHIES.find((t) => t.confidence !== 'confirmed' && !t.hidden),
    ].filter(Boolean);
    expect(candidates.length).toBeGreaterThan(0);
    for (const t of candidates) {
      st.trophies[t!.id].unlocked = true;
      st.trophies[t!.id].status = 'completed';
      st.trophies[t!.id].unlockedAt = '2026-12-20T10:00:00.000Z';
      const { unmount } = render(<TrophiesView {...trophiesProps(st, { highlightedId: t!.id })} />);
      const dialog = screen.getByRole('dialog', { name: t!.name });
      expect(within(dialog).getByText(/Earned Dec 20/)).toBeInTheDocument();
      if (t!.missableNote) {
        expect(within(dialog).queryByText(/Missable Warning:/)).not.toBeInTheDocument();
        expect(within(dialog).queryByText(t!.missableNote)).not.toBeInTheDocument();
      }
      if (t!.knownBugs) expect(within(dialog).getByText(/Known Bug:/)).toBeInTheDocument();
      if (t!.contributesTo100) expect(within(dialog).getByText('Counts for 100%')).toBeInTheDocument();
      expect(within(dialog).getByText(t!.postGameAvailable ? 'Post-game safe' : 'Story progression')).toBeInTheDocument();
      unmount();
    }
  });

  it('platinum detail (locked and unlocked) and Show-on-Map forwarding where a pin exists', () => {
    const props = trophiesProps(createInitialState(), { highlightedId: PLATINUM_TROPHY_ID });
    const { unmount } = render(<TrophiesView {...props} />);
    let dialog = screen.getByRole('dialog', { name: TROPHY_MAP[PLATINUM_TROPHY_ID].name });
    fireEvent.click(within(dialog).getByRole('button', { name: /Auto-unlocks once the other 54/ }));
    expect(props.onSetUnlocked).toHaveBeenCalledWith(PLATINUM_TROPHY_ID, true);
    unmount();

    const done = completeState();
    const props2 = trophiesProps(done, { highlightedId: PLATINUM_TROPHY_ID });
    render(<TrophiesView {...props2} />);
    dialog = screen.getByRole('dialog', { name: TROPHY_MAP[PLATINUM_TROPHY_ID].name });
    expect(within(dialog).getByRole('button', { name: 'Platinum Unlocked!' })).toBeInTheDocument();
  });

  // BUG: TrophyDetailSheet passes {source, label} focus to onShowOnMap, but
  // TrophiesView's wrapper forwards only the pinId, dropping the focus
  // context App.showOnMap expects (same pattern in ChecklistView).
  it('trophy detail Show on Map forwards pin + focus and closes the sheet', () => {
    const withPin = TROPHIES.find((t) => findPinIdForTrophy(t.id))!;
    expect(withPin).toBeTruthy();
    const st = createInitialState();
    st.settings.spoilerFree = false;
    const props = trophiesProps(st, { highlightedId: withPin.id });
    render(<TrophiesView {...props} />);
    const dialog = screen.getByRole('dialog', { name: withPin.name });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show on Map' }));
    expect(props.onShowOnMap).toHaveBeenCalledWith(
      findPinIdForTrophy(withPin.id),
      expect.objectContaining({ label: withPin.name }),
    );
    expect(screen.queryByRole('dialog', { name: withPin.name })).not.toBeInTheDocument();
  });

  it('highlightedId timer clears highlight; unknown id opens nothing', () => {
    vi.useFakeTimers();
    const t = TROPHIES[5];
    const props = trophiesProps(createInitialState(), { highlightedId: t.id });
    const { unmount } = render(<TrophiesView {...props} />);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2500); });
    expect(props.onClearHighlight).toHaveBeenCalledTimes(1);
    unmount();
    const props2 = trophiesProps(createInitialState(), { highlightedId: 'nope' });
    render(<TrophiesView {...props2} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2500); });
    expect(props2.onClearHighlight).toHaveBeenCalledTimes(1);
  });
});

describe('Fast100View — core extra branches', () => {
  it('default: session/mix/burnout/deadline, no Coach card/voice/reshuffle, mood, shuffle, region, jumps', () => {
    const props = fastProps(createInitialState());
    render(<Fast100View {...props} />);
    expect(screen.getByText(/DO THIS NEXT/)).toBeInTheDocument();
    expect(screen.getAllByText(/Burnout meter/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Mix:/)).toBeInTheDocument();
    expect(screen.getAllByText(/Deadline Plan/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Undo last action' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Coach')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Voice check-off/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reshuffle session mix' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Not .* today$/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /I'm stuck/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Chill' }));
    expect(screen.getByRole('tab', { name: 'Chill' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Grind' }));
    expect(screen.getByRole('tab', { name: 'Grind' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Shuffle next task' }));

    fireEvent.change(screen.getByLabelText('Current region'), { target: { value: 'Vice City' } });
    expect(props.onSetCurrentRegion).toHaveBeenCalledWith('Vice City');

    const name = currentTaskName();
    const item = CHECKLIST_ITEMS.find((i) => i.name === name)!;
    const titleBtn = screen.getAllByRole('button').find(
      (b) => b.className.includes('text-lg'),
    );
    if (titleBtn) {
      fireEvent.click(titleBtn);
      expect(props.onJumpToChecklist).toHaveBeenCalledWith(item.id);
    }
    const mapBtn = screen.queryByRole('button', { name: `Open ${name} on map` });
    if (mapBtn) {
      fireEvent.click(mapBtn);
      expect(props.onShowOnMap).toHaveBeenCalledTimes(1);
      expect(props.onShowOnMap.mock.calls[0][1]).toMatchObject({ checklistId: item.id });
    }
  });

  it('Done writes checklist value and increments session; one bottom undo only when canUndo', () => {
    const props = fastProps(createInitialState(), { canUndo: true });
    render(<Fast100View {...props} />);
    expect(screen.getAllByText(/0 chunks/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Done — next task/ }));
    expect(props.onSetValue).toHaveBeenCalledTimes(1);
    const [id, value] = props.onSetValue.mock.calls[0];
    expect(CHECKLIST_ITEMS.some((i) => i.id === id)).toBe(true);
    expect(value).toBeGreaterThan(0);
    expect(screen.getAllByText(/1 chunks/).length).toBeGreaterThan(0);
    // No top undo: the single bottom Undo is the only one.
    expect(screen.queryByRole('button', { name: 'Undo last action' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Undo (Done|Partial|last)$/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /^Undo (Done|Partial|last)$/ }));
    expect(props.onUndo).toHaveBeenCalledTimes(1);
  });

  it('partial steppers clamp to [0, chunk] and save writes the partial amount', () => {
    const props = fastProps(createInitialState());
    render(<Fast100View {...props} />);
    // Ensure a multi-count chunk: Grind mood makes chunk > 1 for collectibles;
    // if this pick is a single, Partial is absent and Done is the only path.
    const partialBtn = screen.queryByRole('button', { name: 'Partial' });
    if (!partialBtn) {
      expect(screen.getByRole('button', { name: /Done — next task/ })).toBeInTheDocument();
      return;
    }
    fireEvent.click(partialBtn);
    const counter = () => screen.getByText(/^[\d,]+ \/ [\d,]+$/).textContent!;
    const [start, chunk] = counter().split('/').map((x) => Number(x.replace(/,/g, '').trim()));
    expect(start).toBeGreaterThanOrEqual(1);
    // Bounded clicks: a currency chunk can be six figures, so only walk to
    // the cap when the chunk is small; otherwise just verify monotonicity.
    const stepSize = chunk > 1000 ? 25000 : 1;
    if (chunk <= 12) {
      for (let i = 0; i < chunk + 2; i++) {
        fireEvent.click(screen.getByRole('button', { name: 'Increase partial count' }));
      }
      expect(counter()).toBe(`${chunk.toLocaleString()} / ${chunk.toLocaleString()}`);
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'Increase partial count' }));
      const [after] = counter().split('/').map((x) => Number(x.replace(/,/g, '').trim()));
      expect(after).toBe(Math.min(chunk, start + stepSize));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Decrease partial count' }));
    fireEvent.click(screen.getByRole('button', { name: /Save partial & next/ }));
    expect(props.onSetValue).toHaveBeenCalledTimes(1);
    expect(props.onSetValue.mock.calls[0][1]).toBeGreaterThan(0);
  });

  // BUG: decreasing Partial to 0 and tapping "Save partial & next" advances
  // to the next task without writing anything — a silent skip disguised as
  // saving progress. It should stay (or the button should be disabled).
  it('saving a zero partial does not advance to another task', () => {
    render(<Fast100View {...fastProps(createInitialState())} />);
    const partialBtn = screen.queryByRole('button', { name: 'Partial' });
    expect(partialBtn).not.toBeNull();
    const before = currentTaskName();
    fireEvent.click(partialBtn!);
    for (let i = 0; i < 10; i++) {
      fireEvent.click(screen.getByRole('button', { name: 'Decrease partial count' }));
    }
    expect(screen.getByText(/^0 \/ /)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Save partial & next/ }));
    // Still on the same task AND still in partial mode (nothing was saved,
    // so the chunk should not be consumed).
    expect(currentTaskName()).toBe(before);
    expect(screen.getByRole('button', { name: /Save partial & next/ })).toBeInTheDocument();
  });

  it('Skip, then the one Not-today parks the category for today and Restore clears it', () => {
    const props = fastProps(createInitialState());
    render(<Fast100View {...props} />);
    fireEvent.click(skipButton());
    expect(props.onSetValue).not.toHaveBeenCalled();
    expect(screen.getByText(/DO THIS NEXT/)).toBeInTheDocument();

    // Merged avoidance: no stuck/mute pair, exactly one Not-today.
    expect(screen.queryByRole('button', { name: /I'm stuck/ })).not.toBeInTheDocument();
    const notToday = screen.getAllByRole('button', { name: /^Not .* today$/ });
    expect(notToday).toHaveLength(1);
    const category = notToday[0].textContent!.match(/Not (.+) today/)![1];
    fireEvent.click(notToday[0]);
    expect(screen.getByText(new RegExp(`Not today: ${category}`))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`No ${category} today — Fast will mix other types`))).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Restore/ })[0]);
    expect(screen.queryByText(/Not today:/)).not.toBeInTheDocument();
  });

  it('exclusions-only sheet: no chunk-size/mood inside, every toggle persists to coach state', () => {
    render(<Fast100View {...fastProps(createInitialState())} />);
    fireEvent.click(screen.getByRole('button', { name: 'Filters', exact: true }));
    const dialog = screen.getByRole('dialog', { name: 'Fast Exclusions' });
    // Mood/chunk size lives above the chunk, not in this sheet.
    expect(within(dialog).queryByText(/Chunk size/)).not.toBeInTheDocument();
    for (const mood of ['Chill', 'Mixed', 'Grind']) {
      expect(within(dialog).queryByRole('tab', { name: mood })).not.toBeInTheDocument();
    }
    const labels = [
      'Exclude cars & races',
      'Exclude hunting & wildlife',
      'Exclude weapons & robberies',
      'Exclude main story',
      'Nearby only (From county)',
      'Finish-it hunt (nearly done first)',
    ];
    labels.forEach((label, i) => {
      const sw = within(dialog).getByRole('switch', { name: label });
      expect(sw).toHaveAttribute('aria-checked', 'false');
      fireEvent.click(sw);
      expect(sw).toHaveAttribute('aria-checked', 'true');
      if (i > 0) {
        fireEvent.click(sw);
        expect(sw).toHaveAttribute('aria-checked', 'false');
      }
    });
    const saved = JSON.parse(window.localStorage.getItem('fast-coach-v1')!);
    expect(saved.excludeCars).toBe(true);
    expect(saved.intensity).toBe('balanced');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close Fast Exclusions' }));
    expect(screen.queryByRole('dialog', { name: 'Fast Exclusions' })).not.toBeInTheDocument();
  });

  it('queue clear when complete and when everything snoozed; snoozed restore banner', () => {
    const done = completeState();
    const { unmount } = render(<Fast100View {...fastProps(done)} />);
    expect(screen.getByText('Queue clear!')).toBeInTheDocument();
    expect(screen.queryByText(/DO THIS NEXT/)).not.toBeInTheDocument();
    unmount();

    const st = createInitialState();
    st.snoozedTaskIds = CHECKLIST_ITEMS.map((i) => i.id);
    const props = fastProps(st);
    render(<Fast100View {...props} />);
    expect(screen.getByText(`${CHECKLIST_ITEMS.length} snoozed hidden`)).toBeInTheDocument();
    expect(screen.getByText('Queue clear!')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Restore all/ }));
    expect(props.onClearSnoozed).toHaveBeenCalledTimes(1);
  });

  it('platinum focus + deadline off + coach off variants', () => {
    const st = createInitialState();
    st.settings.focusMode = 'platinum';
    st.settings.deadlinePlanEnabled = false;
    st.settings.coachEnabled = false;
    render(<Fast100View {...fastProps(st)} />);
    expect(screen.getByText(/Platinum focus · 54 trophies left/)).toBeInTheDocument();
    expect(screen.queryByText(/Deadline Plan ·/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Coach')).not.toBeInTheDocument();
    expect(screen.getByText(/DO THIS NEXT/)).toBeInTheDocument();
  });

  it('seeded coach state: session totals, muted/stuck banners, corrupt storage falls back', () => {
    window.localStorage.setItem('fast-coach-v1', JSON.stringify({
      sessionChunks: 4, sessionGain: 1.25, sessionSeed: 'seed1',
      mutedToday: { date: dailySeed(), categories: ['Races'] },
      stuckCategories: ['Collectibles'],
      todayPlan: { date: dailySeed(), chunks: 2, gain: 0.5 },
      history: [{ itemId: 'x', category: 'Races', kind: 'race', gainPercent: 0.1, at: Date.now() }],
    }));
    const { unmount } = render(<Fast100View {...fastProps(createInitialState())} />);
    expect(screen.getAllByText(/4 chunks/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Not today: Races/)).toBeInTheDocument();
    expect(screen.getByText(/Parked this session: Collectibles/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset session rhythm' }));
    expect(screen.getAllByText(/0 chunks/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Parked this session:/)).not.toBeInTheDocument();
    unmount();

    window.localStorage.setItem('fast-coach-v1', '{broken');
    render(<Fast100View {...fastProps(createInitialState())} />);
    expect(screen.getByText(/DO THIS NEXT/)).toBeInTheDocument();
  });

  it('celebration when Done finishes the last remaining item, dismissible', () => {
    const st = completeState();
    const last = CHECKLIST_ITEMS.find((i) => i.requiredCount > 1)!;
    st.checklist[last.id] = {
      current: last.requiredCount - 1, completed: false, subChecked: [], customStatus: 'default', note: '',
    };
    const props = fastProps(st);
    render(<Fast100View {...props} />);
    fireEvent.click(screen.getByRole('button', { name: /Done — next task/ }));
    expect(props.onSetValue).toHaveBeenCalledWith(last.id, last.requiredCount);
    expect(screen.getByText(/complete!/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Nice — keep going/ }));
    expect(screen.queryByText(/complete!/)).not.toBeInTheDocument();
  });

  it('partial-progress state shows current/target on the chunk', () => {
    const st = createInitialState();
    for (const item of CHECKLIST_ITEMS) {
      st.checklist[item.id].current = Math.min(1, item.requiredCount - 1);
    }
    render(<Fast100View {...fastProps(st)} />);
    expect(screen.getByText(/DO THIS NEXT/)).toBeInTheDocument();
    expect(screen.getAllByText(/→/).length).toBeGreaterThan(0);
  });
});

describe('Fast100View — wake lock, no voice, ShareSheet (browser APIs)', () => {
  it('wake lock supported: request on Wake, release on Awake', async () => {
    const release = vi.fn(async () => undefined);
    const request = vi.fn(async () => ({ release }));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    try {
      render(<Fast100View {...fastProps(createInitialState())} />);
      fireEvent.click(screen.getByRole('button', { name: /^Wake$/ }));
      await waitFor(() => expect(request).toHaveBeenCalledWith('screen'));
      expect(screen.getByRole('button', { name: /^Awake$/ })).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(screen.getByRole('button', { name: /^Awake$/ }));
      await waitFor(() => expect(release).toHaveBeenCalled());
      expect(screen.getByRole('button', { name: /^Wake$/ })).toHaveAttribute('aria-pressed', 'false');
    } finally {
      delete (navigator as unknown as Record<string, unknown>).wakeLock;
    }
  });

  it('wake lock request rejection resets the toggle', async () => {
    const request = vi.fn(async () => { throw new Error('denied'); });
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    try {
      render(<Fast100View {...fastProps(createInitialState())} />);
      fireEvent.click(screen.getByRole('button', { name: /^Wake$/ }));
      await waitFor(() =>
        expect(screen.getByRole('button', { name: /^Wake$/ })).toHaveAttribute('aria-pressed', 'false'));
    } finally {
      delete (navigator as unknown as Record<string, unknown>).wakeLock;
    }
  });

  // BUG: with no Wake Lock API (e.g. older Safari), tapping Wake still flips
  // to "Awake" (aria-pressed=true) although nothing keeps the screen on —
  // the optional-chained request silently no-ops and never resets state.
  it('wake toggle does not claim Awake when Wake Lock API is unavailable', () => {
    delete (navigator as unknown as Record<string, unknown>).wakeLock;
    render(<Fast100View {...fastProps(createInitialState())} />);
    fireEvent.click(screen.getByRole('button', { name: /^Wake$/ }));
    expect(screen.getByRole('button', { name: /^Wake$/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('no voice check-off, even when SpeechRecognition exists', () => {
    (window as unknown as Record<string, unknown>).SpeechRecognition = class {};
    render(<Fast100View {...fastProps(createInitialState())} />);
    expect(screen.queryByRole('button', { name: /Voice check-off/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Done — next task/ })).toBeInTheDocument();
  });

  it('Share opens ShareSheet; session recap via navigator.share and via clipboard fallback', async () => {
    const share = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const { unmount } = render(<Fast100View {...fastProps(createInitialState())} />);
    // No direct Session recap button: Share opens the one share sheet.
    expect(screen.queryByRole('button', { name: 'Session recap', exact: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Share', exact: true }));
    const dialog = screen.getByRole('dialog', { name: 'Share' });
    expect(within(dialog).getByRole('button', { name: 'Share progress card', exact: true })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share session recap', exact: true }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0][0].text).toMatch(/GTA 6 Tracker session: 0 chunks/);
    expect(await within(dialog).findByText('Session recap ready to share.')).toBeInTheDocument();
    unmount();
    delete (navigator as unknown as Record<string, unknown>).share;

    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<Fast100View {...fastProps(createInitialState())} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share', exact: true }));
    const dialog2 = screen.getByRole('dialog', { name: 'Share' });
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Share session recap', exact: true }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(await within(dialog2).findByText('Session recap ready to share.')).toBeInTheDocument();
  });

  it('ShareSheet session recap failure tells the user something went wrong', async () => {
    delete (navigator as unknown as Record<string, unknown>).share;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async () => { throw new Error('denied'); }) },
    });
    render(<Fast100View {...fastProps(createInitialState())} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share', exact: true }));
    const dialog = screen.getByRole('dialog', { name: 'Share' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share session recap', exact: true }));
    expect(await within(dialog).findByText(/could not|failed|try again/i)).toBeInTheDocument();
  });
});
