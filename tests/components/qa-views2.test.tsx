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
 * Only browser APIs are mocked (localStorage, wakeLock, SpeechRecognition,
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

  it('search narrows, clear button restores, no-match empties and Reset Filters restores', () => {
    render(<TrophiesView {...trophiesProps(createInitialState())} />);
    const target = TROPHIES[10];
    const input = screen.getByLabelText('Search trophies');
    fireEvent.change(input, { target: { value: target.name } });
    expect(screen.getByRole('button', { name: `Toggle ${target.name}` })).toBeInTheDocument();
    expect(trophyRows().length).toBeLessThan(TROPHIES.length);
    fireEvent.click(screen.getByRole('button', { name: 'Clear trophy search' }));
    expect(input).toHaveValue('');
    expect(trophyRows()).toHaveLength(TROPHIES.length);
    fireEvent.change(input, { target: { value: 'zzz-no-trophy-zzz' } });
    expect(screen.getByText('No trophies match the current filters.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset Filters' }));
    expect(trophyRows()).toHaveLength(TROPHIES.length);
  });

  it('status/hidden/missable/hide-done chips with partial state, then Reset chip', () => {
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

    const missable = TROPHIES.filter((t) => t.missableRisk !== 'safe_post_game').length;
    fireEvent.click(screen.getByRole('button', { name: 'Missable' }));
    expect(trophyRows()).toHaveLength(missable);
    fireEvent.click(screen.getByRole('button', { name: 'Missable' }));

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
    fireEvent.change(screen.getByLabelText('Search trophies'), { target: { value: t.name } });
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
    fireEvent.change(screen.getByLabelText('Search trophies'), { target: { value: hidden.name } });
    expect(screen.getByText('Hidden description — tap to reveal')).toBeInTheDocument();
    expect(screen.getAllByText('Hidden').length).toBeGreaterThan(0);

    st.trophies[hidden.id].spoilerRevealed = true;
    rerender(<TrophiesView {...trophiesProps(st)} />);
    expect(screen.queryByText('Hidden description — tap to reveal')).not.toBeInTheDocument();
    expect(screen.getByText(hidden.officialDescription)).toBeInTheDocument();

    st.settings.compactMode = true;
    rerender(<TrophiesView {...trophiesProps(st)} />);
    expect(screen.queryByText(hidden.officialDescription)).not.toBeInTheDocument();

    st.settings.compactMode = false;
    st.trophies[hidden.id].unlocked = true;
    st.trophies[hidden.id].status = 'completed';
    rerender(<TrophiesView {...trophiesProps(st)} />);
    expect(screen.getByText(hidden.officialDescription)).toBeInTheDocument();
  });

  it('target-count progress shows plain and currency formats only when started and locked', () => {
    const plain = TROPHIES.find((t) => (t.targetCount ?? 0) > 1 && t.unitLabel !== '$')!;
    const money = TROPHIES.find((t) => t.unitLabel === '$' && (t.targetCount ?? 0) > 1);
    const st = createInitialState();
    st.trophies[plain.id].currentCount = 1;
    if (money) st.trophies[money.id].currentCount = 1000;
    render(<TrophiesView {...trophiesProps(st)} />);
    fireEvent.change(screen.getByLabelText('Search trophies'), { target: { value: plain.name } });
    expect(screen.getByText(new RegExp(`1 / ${plain.targetCount}`))).toBeInTheDocument();
    if (money) {
      fireEvent.change(screen.getByLabelText('Search trophies'), { target: { value: money.name } });
      expect(screen.getByText(/\$1,000 \//)).toBeInTheDocument();
    }
  });

  // BUG (spoiler leak): search matches officialDescription/unlockExplanation/
  // walkthrough/tips even for hidden trophies masked by Spoiler-Free mode,
  // so searching a spoiler phrase reveals which hidden trophy it belongs to.
  it.fails('spoiler-free search does not match hidden trophy spoiler text', () => {
    const hidden = TROPHIES.find(
      (t) => t.hidden && t.id !== PLATINUM_TROPHY_ID && t.unlockExplanation.length > 20,
    )!;
    render(<TrophiesView {...trophiesProps(createInitialState())} />);
    fireEvent.change(screen.getByLabelText('Search trophies'), {
      target: { value: hidden.unlockExplanation },
    });
    expect(screen.queryByRole('button', { name: `Toggle ${hidden.name}` })).not.toBeInTheDocument();
  });
});

describe('TrophiesView — filter sheet & sorts', () => {
  it('category select, story/post-game/hidden/missable/hide toggles, Show, header Reset', () => {
    const st = createInitialState();
    st.settings.deadlinePlanEnabled = false;
    render(<TrophiesView {...trophiesProps(st)} />);
    fireEvent.click(screen.getByRole('button', { name: /^Filters ?\d*$/ }));
    const dialog = screen.getByRole('dialog', { name: 'Filter & Sort Trophies' });

    fireEvent.change(within(dialog).getByLabelText('Trophy category'), { target: { value: 'Story' } });
    const story = TROPHIES.filter((t) => t.category === 'Story').length;
    expect(within(dialog).getByRole('button', { name: `Show ${story} Trophies` })).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Trophy category'), { target: { value: 'All' } });

    const toggles: [string, number][] = [
      ['Story Only', story],
      ['Post-Game Safe', TROPHIES.filter((t) => t.postGameAvailable).length],
      ['Hidden (28)', TROPHIES.filter((t) => t.hidden).length],
      ['Missable Only', TROPHIES.filter((t) => t.missableRisk !== 'safe_post_game').length],
      ['Hide Unlocked', TROPHIES.length],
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
  it.fails('Reset keeps roadmap sort in platinum focus', () => {
    const st = createInitialState();
    st.settings.focusMode = 'platinum';
    st.settings.deadlinePlanEnabled = false;
    render(<TrophiesView {...trophiesProps(st)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Missable' }));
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

  it('earned date, missable warning, known bug, counts-for-100% and confidence badges', () => {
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
      if (t!.missableNote) expect(within(dialog).getByText(/Missable Warning:/)).toBeInTheDocument();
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
  it.fails('trophy detail Show on Map forwards pin + focus and closes the sheet', () => {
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
  it('default: session/mix/burnout/deadline/coach, mood change, shuffle, region, title & map jumps', () => {
    const props = fastProps(createInitialState());
    render(<Fast100View {...props} />);
    expect(screen.getByText(/DO THIS NEXT/)).toBeInTheDocument();
    expect(screen.getAllByText(/Burnout meter/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Mix:/)).toBeInTheDocument();
    expect(screen.getAllByText(/Deadline Plan/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Undo last action' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Chill' }));
    expect(screen.getByRole('tab', { name: 'Chill' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Grind' }));
    expect(screen.getByRole('tab', { name: 'Grind' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Shuffle next task' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reshuffle session mix' }));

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

  it('Done writes checklist value and increments session; undo appears only when canUndo', () => {
    const props = fastProps(createInitialState(), { canUndo: true });
    render(<Fast100View {...props} />);
    expect(screen.getAllByText(/0 chunks/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Done — next task/ }));
    expect(props.onSetValue).toHaveBeenCalledTimes(1);
    const [id, value] = props.onSetValue.mock.calls[0];
    expect(CHECKLIST_ITEMS.some((i) => i.id === id)).toBe(true);
    expect(value).toBeGreaterThan(0);
    expect(screen.getAllByText(/1 chunks/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Undo last action' }));
    expect(props.onUndo).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /^Undo (Done|Partial|last)$/ }));
    expect(props.onUndo).toHaveBeenCalledTimes(2);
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
  it.fails('saving a zero partial does not advance to another task', () => {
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

  it('Skip, stuck-category park/restore, mute-type-today/restore', () => {
    const props = fastProps(createInitialState());
    render(<Fast100View {...props} />);
    fireEvent.click(skipButton());
    expect(props.onSetValue).not.toHaveBeenCalled();
    expect(screen.getByText(/DO THIS NEXT/)).toBeInTheDocument();

    const stuckBtn = screen.getByRole('button', { name: /I'm stuck — skip .* this session/ });
    const category = stuckBtn.textContent!.match(/skip (.+) this session/)![1];
    fireEvent.click(stuckBtn);
    expect(screen.getByText(new RegExp(`Parked this session: ${category}`))).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Parked ${category} for this session`))).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Restore/ })[0]);
    expect(screen.queryByText(/Parked this session:/)).not.toBeInTheDocument();

    const muteBtn = screen.getByRole('button', { name: /^Not .* today$/ });
    const muteCat = muteBtn.textContent!.match(/Not (.+) today/)![1];
    fireEvent.click(muteBtn);
    expect(screen.getByText(new RegExp(`Not today: ${muteCat}`))).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Restore/ })[0]);
    expect(screen.queryByText(/Not today:/)).not.toBeInTheDocument();
  });

  it('filters sheet: chunk size + every exclusion toggle persists to localStorage coach state', () => {
    render(<Fast100View {...fastProps(createInitialState())} />);
    fireEvent.click(screen.getByRole('button', { name: 'Filters', exact: true }));
    const dialog = screen.getByRole('dialog', { name: 'Fast 100% Filters' });
    fireEvent.click(within(dialog).getByRole('tab', { name: 'Chill' }));
    for (const label of [
      'Exclude cars & races',
      'Exclude hunting & wildlife',
      'Exclude weapons & robberies',
      'Exclude main story',
      'Nearby only (From county)',
      'Finish-it hunt (nearly done first)',
    ]) {
      const sw = within(dialog).getByRole('switch', { name: label });
      expect(sw).toHaveAttribute('aria-checked', 'false');
      fireEvent.click(sw);
      expect(sw).toHaveAttribute('aria-checked', 'true');
      fireEvent.click(sw);
      expect(sw).toHaveAttribute('aria-checked', 'false');
    }
    const saved = JSON.parse(window.localStorage.getItem('fast-coach-v1')!);
    expect(saved.intensity).toBe('chill');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close Fast 100% Filters' }));
    expect(screen.queryByRole('dialog', { name: 'Fast 100% Filters' })).not.toBeInTheDocument();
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

describe('Fast100View — wake lock, voice, share (browser APIs)', () => {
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
  it.fails('wake toggle does not claim Awake when Wake Lock API is unavailable', () => {
    delete (navigator as unknown as Record<string, unknown>).wakeLock;
    render(<Fast100View {...fastProps(createInitialState())} />);
    fireEvent.click(screen.getByRole('button', { name: /^Wake$/ }));
    expect(screen.getByRole('button', { name: /^Wake$/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('voice unavailable in this browser shows guidance note', () => {
    render(<Fast100View {...fastProps(createInitialState())} />);
    fireEvent.click(screen.getByRole('button', { name: /Voice check-off/ }));
    expect(screen.getByText(/Voice is not available in this browser/)).toBeInTheDocument();
  });

  it('voice commands: done / partial / skip / unknown / error / start-throws', () => {
    const instances: Record<string, unknown>[] = [];
    class FakeRecognition {
      lang = ''; interimResults = false; maxAlternatives = 0;
      onresult: ((e: unknown) => void) | null = null;
      onerror: (() => void) | null = null;
      start = vi.fn();
      constructor() { instances.push(this as unknown as Record<string, unknown>); }
    }
    (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
    const props = fastProps(createInitialState(), { canUndo: true });
    render(<Fast100View {...props} />);
    const speak = (transcript: string) => {
      fireEvent.click(screen.getByRole('button', { name: /Voice check-off/ }));
      const rec = instances.at(-1)!;
      expect(rec.lang).toBe('en-IN');
      act(() => {
        (rec.onresult as (e: unknown) => void)({
          results: [[{ transcript }]],
        });
      });
    };
    speak('done');
    expect(props.onSetValue).toHaveBeenCalledTimes(1);
    speak('blah blah');
    expect(screen.getByText(/try done, partial, skip or map/)).toBeInTheDocument();
    speak('skip');
    expect(screen.getByText(/DO THIS NEXT/)).toBeInTheDocument();
    // partial only opens the stepper when the chunk is multi-count; either way no crash.
    speak('partial');
    speak('undo');
    expect(props.onUndo).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Voice check-off/ }));
    act(() => { (instances.at(-1)!.onerror as () => void)(); });
    expect(screen.getByText(/Did not catch that/)).toBeInTheDocument();
  });

  it('voice recognition constructor/start failure is reported', () => {
    class ThrowingRecognition {
      lang = ''; interimResults = false; maxAlternatives = 0;
      onresult = null; onerror = null;
      start() { throw new Error('no mic'); }
    }
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = ThrowingRecognition;
    render(<Fast100View {...fastProps(createInitialState())} />);
    fireEvent.click(screen.getByRole('button', { name: /Voice check-off/ }));
    expect(screen.getByText(/Voice could not start/)).toBeInTheDocument();
  });

  it('share recap via navigator.share and via clipboard fallback', async () => {
    const share = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const { unmount } = render(<Fast100View {...fastProps(createInitialState())} />);
    fireEvent.click(screen.getByRole('button', { name: /Session recap/ }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0][0].text).toMatch(/GTA 6 Tracker session: 0 chunks/);
    expect(await screen.findByText('Session recap ready to share.')).toBeInTheDocument();
    unmount();
    delete (navigator as unknown as Record<string, unknown>).share;

    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<Fast100View {...fastProps(createInitialState())} />);
    fireEvent.click(screen.getByRole('button', { name: /Session recap/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(await screen.findByText('Session recap ready to share.')).toBeInTheDocument();
  });

  // BUG: shareRecap swallows clipboard/share failures with no feedback at
  // all — tapping Session recap appears to do nothing.
  it.fails('share recap failure tells the user something went wrong', async () => {
    delete (navigator as unknown as Record<string, unknown>).share;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async () => { throw new Error('denied'); }) },
    });
    render(<Fast100View {...fastProps(createInitialState())} />);
    fireEvent.click(screen.getByRole('button', { name: /Session recap/ }));
    expect(await screen.findByText(/could not|failed|try again/i)).toBeInTheDocument();
  });
});
