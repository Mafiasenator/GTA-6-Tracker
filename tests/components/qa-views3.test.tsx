import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuidesView } from '../../src/components/guides/GuidesView';
import { JournalView } from '../../src/components/journal/JournalView';
import { MissablesView } from '../../src/components/missables/MissablesView';
import { CloudSyncCard, GoogleGLogo } from '../../src/components/settings/CloudSyncCard';
import { SettingsView } from '../../src/components/settings/SettingsView';
import { CHECKLIST_ITEMS } from '../../src/data/checklist';
import { CHEAT_SHEET_CARDS } from '../../src/data/companion';
import { COMMUNITY_DISCOVERIES, PLATINUM_GUIDE, STORY_100_GUIDE } from '../../src/data/guides';
import { MANUAL_SAVE_PLAN, MISSABLE_ENTRIES } from '../../src/data/missables';
import { TROPHIES } from '../../src/data/trophies';
import { VISUAL_THEMES } from '../../src/constants/themes';
import type { TrackerState } from '../../src/types';
import { encodeTransferCode } from '../../src/utils/playPlus';
import { computeAnalytics } from '../../src/utils/progress';
import { createInitialState } from '../../src/utils/storage';

/* QA Area C (3/3): GuidesView, JournalView, MissablesView,
 * SettingsView + CloudSyncCard. Only browser APIs are mocked
 * (localStorage, clipboard, caches, serviceWorker,
 * URL.createObjectURL, Image/canvas, timers). */

vi.setConfig({ testTimeout: 30_000 });

function guidesProps(state: TrackerState, over: Record<string, unknown> = {}) {
  return {
    state,
    initialTrack: 'story_100' as const,
    highlightedGuideId: null,
    onClearHighlight: vi.fn(),
    onToggleBookmark: vi.fn(),
    onJumpToTrophy: vi.fn(),
    onJumpToChecklist: vi.fn(),
    analytics: computeAnalytics(state),
    onToggleSaveSlot: vi.fn(),
    ...over,
  };
}

function journalProps(state: TrackerState, over: Record<string, unknown> = {}) {
  return {
    state,
    onAddJournal: vi.fn(),
    onDeleteJournal: vi.fn(),
    onJumpToChecklist: vi.fn(),
    onJumpToTrophy: vi.fn(),
    onJumpToGuide: vi.fn(),
    ...over,
  };
}

function missablesProps(state: TrackerState, over: Record<string, unknown> = {}) {
  return {
    state,
    analytics: computeAnalytics(state),
    onToggleSaveSlot: vi.fn(),
    onJumpToTrophy: vi.fn(),
    onJumpToChecklist: vi.fn(),
    ...over,
  };
}

function settingsProps(state: TrackerState, over: Record<string, unknown> = {}) {
  return {
    state,
    onUpdateSettings: vi.fn(),
    onRunAutoSync: vi.fn(),
    onMarkExported: vi.fn(),
    onImportState: vi.fn(),
    onResetSection: vi.fn(),
    onNotify: vi.fn(),
    cloudUser: null,
    cloudStatus: 'signed_out' as const,
    cloudLastSyncedAt: null,
    cloudError: null,
    onCloudSignIn: vi.fn(),
    onCloudSignOut: vi.fn(),
    onCloudSyncNow: vi.fn(),
    onCloudDeleteCopy: vi.fn(),
    onNavigate: vi.fn(),
    onReplayTour: vi.fn(),
    ...over,
  };
}

const clickGuideCard = (title: string) => {
  const btn = screen.getAllByRole('button', { name: new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })
    .find((b) => !b.getAttribute('aria-label')?.startsWith('Explain'))!;
  fireEvent.click(btn);
};

beforeEach(() => {
  window.localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('GuidesView', () => {
  it('story track default: all sections, bookmark toggle, Saved filter empty→populated', () => {
    const st = createInitialState();
    const props = guidesProps(st);
    const { rerender } = render(<GuidesView {...props} />);
    for (const s of STORY_100_GUIDE) {
      expect(screen.getByRole('heading', { name: s.title })).toBeInTheDocument();
    }
    // Phase-order list: cards label the phase, not a step count.
    expect(screen.getAllByText('Phase order')).toHaveLength(STORY_100_GUIDE.length);
    expect(screen.queryByText(/^\d+ steps$/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Bookmark guide' })).toHaveLength(STORY_100_GUIDE.length);
    fireEvent.click(screen.getAllByRole('button', { name: 'Bookmark guide' })[0]);
    expect(props.onToggleBookmark).toHaveBeenCalledWith(STORY_100_GUIDE[0].id, STORY_100_GUIDE[0].title);

    fireEvent.click(screen.getByRole('button', { name: /^Saved/ }));
    expect(screen.getByText(/No saved guide sections yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Saved/ }));

    st.bookmarkedGuideIds = [STORY_100_GUIDE[1].id];
    rerender(<GuidesView {...guidesProps(st)} />);
    expect(screen.getByRole('button', { name: 'Remove bookmark' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Saved/ }));
    expect(screen.getByRole('heading', { name: STORY_100_GUIDE[1].title })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: STORY_100_GUIDE[0].title })).not.toBeInTheDocument();
  });

  it('platinum initial track, tab switching to community/reference/saves, initialTrack prop change', () => {
    const st = createInitialState();
    const props = guidesProps(st, { initialTrack: 'platinum' });
    const { rerender } = render(<GuidesView {...props} />);
    for (const s of PLATINUM_GUIDE) {
      expect(screen.getByRole('heading', { name: s.title })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('tab', { name: 'Community' }));
    for (const d of COMMUNITY_DISCOVERIES) {
      expect(screen.getByRole('heading', { name: d.title })).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: /^Saved/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Reference' }));
    for (const card of CHEAT_SHEET_CARDS) {
      expect(screen.getByRole('heading', { name: card.title })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('tab', { name: 'Saves' }));
    expect(screen.getByText('15-Slot Manual Save Plan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `Toggle save slot ${MANUAL_SAVE_PLAN[0].label}` }));
    expect(props.onToggleSaveSlot).toHaveBeenCalledWith(MANUAL_SAVE_PLAN[0].slotRange);

    rerender(<GuidesView {...guidesProps(st, { initialTrack: 'story_100' })} />);
    expect(screen.getByRole('heading', { name: STORY_100_GUIDE[0].title })).toBeInTheDocument();
  });

  it('guide reader: phase-order summary + linked items only (no steps/warnings/tips), bookmark, jumps close sheet', () => {
    const guide = [...STORY_100_GUIDE, ...PLATINUM_GUIDE].find(
      (g) => g.warnings?.length && g.tips?.length
        && g.relatedChecklistIds?.length && g.relatedTrophyIds?.length,
    ) ?? STORY_100_GUIDE.find((g) => g.relatedChecklistIds?.length)!;
    const track = guide.track;
    const st = createInitialState();
    st.bookmarkedGuideIds = [guide.id];
    const props = guidesProps(st, { initialTrack: track });
    render(<GuidesView {...props} />);
    clickGuideCard(guide.title);
    const dialog = screen.getByRole('dialog', { name: guide.title });
    // Summary + phase label remain; per-item steps live on the linked
    // checklist/trophy details, so steps/warnings/tips are not repeated here.
    expect(within(dialog).getByText(guide.summary)).toBeInTheDocument();
    expect(dialog).toHaveTextContent(guide.phaseLabel);
    expect(within(dialog).queryByText('Steps')).not.toBeInTheDocument();
    for (const step of guide.steps) {
      expect(within(dialog).queryByText(step)).not.toBeInTheDocument();
    }
    if (guide.warnings?.length) {
      expect(within(dialog).queryByText(guide.warnings[0])).not.toBeInTheDocument();
    }
    if (guide.tips?.length) {
      expect(within(dialog).queryByText('Tips')).not.toBeInTheDocument();
      expect(within(dialog).queryByText(new RegExp(guide.tips[0].slice(0, 24).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))).not.toBeInTheDocument();
    }
    fireEvent.click(within(dialog).getByRole('button', { name: 'Toggle bookmark' }));
    expect(props.onToggleBookmark).toHaveBeenCalledWith(guide.id, guide.title);

    if (guide.relatedTrophyIds?.length) {
      const tid = guide.relatedTrophyIds[0];
      const tname = TROPHIES.find((t) => t.id === tid)!.name;
      fireEvent.click(within(dialog).getAllByRole('button', { name: new RegExp(tname) }).at(-1)!);
      expect(props.onJumpToTrophy).toHaveBeenCalledWith(tid);
      expect(screen.queryByRole('dialog', { name: guide.title })).not.toBeInTheDocument();
      // Reopen for the checklist jump.
      clickGuideCard(guide.title);
    }
    const cid = guide.relatedChecklistIds![0];
    const cname = CHECKLIST_ITEMS.find((c) => c.id === cid)!.name;
    const dialog2 = screen.getByRole('dialog', { name: guide.title });
    fireEvent.click(within(dialog2).getAllByRole('button', { name: new RegExp(cname) }).at(-1)!);
    expect(props.onJumpToChecklist).toHaveBeenCalledWith(cid);
    expect(screen.queryByRole('dialog', { name: guide.title })).not.toBeInTheDocument();
  });

  it('highlighted guide opens reader and clears after 2.5s; unknown id opens nothing', () => {
    vi.useFakeTimers();
    const guide = PLATINUM_GUIDE[0];
    const props = guidesProps(createInitialState(), {
      initialTrack: 'story_100', highlightedGuideId: guide.id,
    });
    const { unmount } = render(<GuidesView {...props} />);
    expect(screen.getByRole('dialog', { name: guide.title })).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2500); });
    expect(props.onClearHighlight).toHaveBeenCalledTimes(1);
    unmount();
    const props2 = guidesProps(createInitialState(), { highlightedGuideId: 'nope' });
    render(<GuidesView {...props2} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2500); });
    expect(props2.onClearHighlight).toHaveBeenCalledTimes(1);
  });
});

describe('JournalView', () => {
  it('empty journal: free-entry form + photo attach only, no history/dual/bookmarks tabs', () => {
    render(<JournalView {...journalProps(createInitialState())} />);
    expect(screen.getByText(/No journal entries yet/)).toBeInTheDocument();
    // Photos/free notes are the whole Journal now.
    expect(screen.getByLabelText('Journal entry title')).toBeInTheDocument();
    expect(screen.getByLabelText('Journal entry notes')).toBeInTheDocument();
    expect(screen.getByLabelText('Attach photo proof')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Entry' })).toBeInTheDocument();
    for (const tab of ['Journal', 'History', 'Dual', 'Saved']) {
      expect(screen.queryByRole('tab', { name: tab })).not.toBeInTheDocument();
    }
    expect(screen.queryByText(/No activity yet/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No saved guides yet/)).not.toBeInTheDocument();
  });

  it('submit trims, parses tags, uses chosen chapter, clears form; whitespace-only is rejected', () => {
    const st = createInitialState();
    st.settings.currentChapter = 2;
    const props = journalProps(st);
    const { container } = render(<JournalView {...props} />);
    const form = container.querySelector('form')!;
    fireEvent.change(screen.getByLabelText('Journal entry title'), { target: { value: '   ' } });
    fireEvent.change(screen.getByLabelText('Journal entry notes'), { target: { value: '  ' } });
    fireEvent.submit(form);
    expect(props.onAddJournal).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Journal entry title'), { target: { value: '  Cleared bowling  ' } });
    fireEvent.change(screen.getByLabelText('Journal entry notes'), { target: { value: '  Slot 4 saved.  ' } });
    fireEvent.change(screen.getByLabelText('Journal entry tags'), { target: { value: 'save-slot, , money ,' } });
    fireEvent.change(screen.getByLabelText('Journal entry chapter'), { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Entry' }));
    expect(props.onAddJournal).toHaveBeenCalledWith({
      title: 'Cleared bowling',
      body: 'Slot 4 saved.',
      chapter: 6,
      tags: ['save-slot', 'money'],
      imageDataUrl: undefined,
    });
    expect(screen.getByLabelText('Journal entry title')).toHaveValue('');
    expect(screen.getByLabelText('Journal entry notes')).toHaveValue('');
    expect(screen.getByLabelText('Journal entry tags')).toHaveValue('');
  });

  it('entries render chapter badges/tags/photo and delete forwards id', () => {
    const st = createInitialState();
    st.journal = [
      { id: 'j1', createdAt: '2026-12-20T10:00:00.000Z', chapter: 0, title: 'General note', body: 'body one', tags: ['a'] },
      { id: 'j2', createdAt: '2026-12-21T10:00:00.000Z', chapter: 6, title: 'Endgame', body: 'body two', tags: [], imageDataUrl: 'data:image/jpeg;base64,AAAA' },
      { id: 'j3', createdAt: '2026-12-22T10:00:00.000Z', chapter: 3, title: 'Vice City', body: 'body three', tags: ['x', 'y'] },
    ];
    const props = journalProps(st);
    render(<JournalView {...props} />);
    expect(screen.getByText('General')).toBeInTheDocument();
    expect(screen.getByText('Post-Game')).toBeInTheDocument();
    expect(screen.getAllByText('Chapter 3').length).toBeGreaterThan(0);
    expect(screen.getByText('#a')).toBeInTheDocument();
    expect(screen.getByAltText('Photo proof for Endgame')).toBeInTheDocument();
    const deletes = screen.getAllByRole('button', { name: 'Delete journal entry' });
    expect(deletes).toHaveLength(3);
    fireEvent.click(deletes[1]);
    expect(props.onDeleteJournal).toHaveBeenCalledWith('j2');
  });

  it('history/bookmarks in state render no tabs or rows; free entries still show', () => {
    const st = createInitialState();
    st.history = (['trophy', 'checklist', 'journal', 'milestone'] as const).map((type, i) => ({
      id: `h${i}`, timestamp: '2026-12-20T10:00:00.000Z', type,
      title: `${type} event`, detail: `${type} detail`,
    }));
    st.bookmarkedGuideIds = [STORY_100_GUIDE[0].id, PLATINUM_GUIDE[0].id];
    st.journal = [{
      id: 'j1', createdAt: '2026-12-20T10:00:00.000Z', chapter: 1,
      title: 'Free note', body: 'slot 4 saved', tags: [],
      imageDataUrl: 'data:image/jpeg;base64,AAAA',
    }];
    const props = journalProps(st);
    render(<JournalView {...props} />);
    // The free entry (with its photo) is the Journal; history/dual/saved
    // surfaces were merged out, so their data renders nothing here.
    expect(screen.getByText('Free note')).toBeInTheDocument();
    expect(screen.getByAltText('Photo proof for Free note')).toBeInTheDocument();
    for (const tab of ['History', 'Dual', 'Saved']) {
      expect(screen.queryByRole('tab', { name: tab })).not.toBeInTheDocument();
    }
    for (const type of ['trophy', 'checklist', 'journal', 'milestone']) {
      expect(screen.queryByText(`${type} event`)).not.toBeInTheDocument();
    }
    expect(screen.queryByText(STORY_100_GUIDE[0].title)).not.toBeInTheDocument();
    expect(screen.queryByText(PLATINUM_GUIDE[0].title)).not.toBeInTheDocument();
    expect(props.onJumpToChecklist).not.toHaveBeenCalled();
    expect(props.onJumpToTrophy).not.toHaveBeenCalled();
    expect(props.onJumpToGuide).not.toHaveBeenCalled();
  });

  it('photo proof attach (Image/canvas mocked) previews and is included on submit; non-image ignored', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:photo');
    URL.revokeObjectURL = vi.fn();
    class FakeImage {
      naturalWidth = 100; naturalHeight = 50;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) { queueMicrotask(() => this.onload?.()); }
    }
    vi.stubGlobal('Image', FakeImage);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      { drawImage: vi.fn() } as never,
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/jpeg;base64,QUJD',
    );
    const props = journalProps(createInitialState());
    render(<JournalView {...props} />);
    const input = screen.getByLabelText('Attach photo proof');
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'note.txt', { type: 'text/plain' })] },
    });
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByAltText('Photo proof preview')).not.toBeInTheDocument();

    fireEvent.change(input, {
      target: { files: [new File(['x'], 'proof.png', { type: 'image/png' })] },
    });
    expect(await screen.findByAltText('Photo proof preview')).toBeInTheDocument();
    expect(screen.getByText(/Photo proof attached/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Journal entry title'), { target: { value: 'Proof' } });
    fireEvent.change(screen.getByLabelText('Journal entry notes'), { target: { value: 'done' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Entry' }));
    expect(props.onAddJournal).toHaveBeenCalledWith(
      expect.objectContaining({ imageDataUrl: 'data:image/jpeg;base64,QUJD' }),
    );
    vi.unstubAllGlobals();
  });

  // BUG: the entry chapter is initialised once from settings. On the
  // dashboard the chapter selector sits above the journal, so changing
  // chapter there leaves new entries defaulting to the old chapter.
  it('entry chapter follows settings.currentChapter changes', () => {
    const st = createInitialState();
    st.settings.currentChapter = 1;
    const { rerender } = render(<JournalView {...journalProps(st)} />);
    expect(screen.getByLabelText('Journal entry chapter')).toHaveValue('1');
    st.settings.currentChapter = 4;
    rerender(<JournalView {...journalProps(st)} />);
    expect(screen.getByLabelText('Journal entry chapter')).toHaveValue('4');
  });
});

describe('MissablesView', () => {
  it('deadline on/off banner, save plan count, row/check/keyboard toggling (single call each)', () => {
    const st = createInitialState();
    st.settings.manualSavesCreated = [MANUAL_SAVE_PLAN[0].slotRange, MANUAL_SAVE_PLAN[2].slotRange];
    const props = missablesProps(st);
    const { rerender } = render(<MissablesView {...props} />);
    expect(screen.getByText(/current-chapter missables first/)).toBeInTheDocument();
    expect(screen.getByText(`2 / ${MANUAL_SAVE_PLAN.length} saved`)).toBeInTheDocument();

    // CheckBounce inside the clickable row must not double-toggle.
    fireEvent.click(screen.getByRole('button', { name: `Toggle save slot ${MANUAL_SAVE_PLAN[1].label}` }));
    expect(props.onToggleSaveSlot).toHaveBeenCalledTimes(1);
    expect(props.onToggleSaveSlot).toHaveBeenLastCalledWith(MANUAL_SAVE_PLAN[1].slotRange);

    const row = screen.getByText(MANUAL_SAVE_PLAN[3].label).closest('[role="button"]')!;
    fireEvent.click(row);
    expect(props.onToggleSaveSlot).toHaveBeenLastCalledWith(MANUAL_SAVE_PLAN[3].slotRange);
    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyDown(row, { key: ' ' });
    fireEvent.keyDown(row, { key: 'Tab' });
    expect(props.onToggleSaveSlot).toHaveBeenCalledTimes(4);

    st.settings.deadlinePlanEnabled = false;
    rerender(<MissablesView {...missablesProps(st)} />);
    expect(screen.queryByText(/current-chapter missables first/)).not.toBeInTheDocument();
  });

  it('classification filters show exactly the matching entries', () => {
    const st = createInitialState();
    st.settings.deadlinePlanEnabled = false;
    render(<MissablesView {...missablesProps(st)} />);
    const headings = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings()).toHaveLength(MISSABLE_ENTRIES.length);
    const cases: [string, string][] = [
      ['Story Decisions', 'story_decision'],
      ['Safeguards', 'disputed_potential'],
      ['Time-Sensitive', 'time_sensitive'],
      ['Post-Game Safe', 'safe_post_game'],
    ];
    for (const [label, classification] of cases) {
      fireEvent.click(screen.getByRole('button', { name: label }));
      const expected = MISSABLE_ENTRIES.filter((m) => m.classification === classification);
      expect(headings()).toHaveLength(expected.length);
      for (const e of expected) expect(headings()).toContain(e.title);
    }
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(headings()).toHaveLength(MISSABLE_ENTRIES.length);
  });

  it('entry cards: chapter/save/dispute/recoverable variants and related jumps', () => {
    const st = createInitialState();
    st.settings.deadlinePlanEnabled = false;
    const props = missablesProps(st);
    render(<MissablesView {...props} />);
    expect(screen.getAllByText('What Can Be Missed')).toHaveLength(MISSABLE_ENTRIES.length);
    expect(screen.getAllByText('When Unavailable')).toHaveLength(MISSABLE_ENTRIES.length);
    expect(screen.getAllByText('How To Prevent')).toHaveLength(MISSABLE_ENTRIES.length);
    if (MISSABLE_ENTRIES.some((m) => m.manualSaveRecommended)) {
      expect(screen.getAllByText('Save Recommended').length).toBeGreaterThan(0);
    }
    if (MISSABLE_ENTRIES.some((m) => m.disputeExplanation)) {
      expect(screen.getAllByText(/Community Context:/).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText(/Post-game recoverable:/).length).toBe(MISSABLE_ENTRIES.length);

    const withTrophy = MISSABLE_ENTRIES.find((m) => m.relatedTrophyIds.length > 0)!;
    const trophyName = TROPHIES.find((t) => t.id === withTrophy.relatedTrophyIds[0])!.name;
    fireEvent.click(screen.getByRole('button', { name: trophyName }));
    expect(props.onJumpToTrophy).toHaveBeenCalledWith(withTrophy.relatedTrophyIds[0]);
    const withChecklist = MISSABLE_ENTRIES.find((m) => m.relatedChecklistIds.length > 0)!;
    const checklistName = CHECKLIST_ITEMS.find(
      (c) => c.id === withChecklist.relatedChecklistIds[0],
    )!.name;
    fireEvent.click(screen.getAllByRole('button', { name: new RegExp(checklistName) }).at(-1)!);
    expect(props.onJumpToChecklist).toHaveBeenCalledWith(withChecklist.relatedChecklistIds[0]);
  });

  it('complete saves state shows full count', () => {
    const st = createInitialState();
    st.settings.manualSavesCreated = MANUAL_SAVE_PLAN.map((s) => s.slotRange);
    render(<MissablesView {...missablesProps(st)} />);
    expect(
      screen.getByText(`${MANUAL_SAVE_PLAN.length} / ${MANUAL_SAVE_PLAN.length} saved`),
    ).toBeInTheDocument();
  });
});

describe('CloudSyncCard', () => {
  const user = (over: Record<string, unknown> = {}) => ({
    displayName: 'Test User', email: 'test@example.com', photoURL: null, ...over,
  }) as never;

  it('signed out + connecting states and sign-in callback/disabled', () => {
    const onSignIn = vi.fn();
    const { rerender } = render(
      <CloudSyncCard user={null} status="signed_out" lastSyncedAt={null} errorMsg={null}
        onSignIn={onSignIn} onSignOut={vi.fn()} onSyncNow={vi.fn()} onDeleteCloudCopy={vi.fn()} />,
    );
    expect(screen.getAllByText('Not signed in').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
    rerender(
      <CloudSyncCard user={null} status="connecting" lastSyncedAt={null} errorMsg={null}
        onSignIn={onSignIn} onSignOut={vi.fn()} onSyncNow={vi.fn()} onDeleteCloudCopy={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: /Opening Google/ })).toBeDisabled();
    expect(screen.getByText('Connecting…')).toBeInTheDocument();
  });

  it('every status badge + error message', () => {
    const statuses: [string, string][] = [
      ['synced', 'Synced'], ['syncing', 'Syncing…'], ['offline', 'Offline'], ['error', 'Error'],
    ];
    for (const [status, label] of statuses) {
      const { unmount } = render(
        <CloudSyncCard user={user()} status={status as never} lastSyncedAt="2026-12-20T10:00:00.000Z"
          errorMsg={status === 'error' ? 'Sync blew up' : null}
          onSignIn={vi.fn()} onSignOut={vi.fn()} onSyncNow={vi.fn()} onDeleteCloudCopy={vi.fn()} />,
      );
      expect(screen.getByText(label)).toBeInTheDocument();
      if (status === 'error') expect(screen.getByText('Sync blew up')).toBeInTheDocument();
      unmount();
    }
  });

  it('signed in: avatar fallback/photo, sync (disabled while syncing), sign out, delete confirm cancel/confirm', () => {
    const onSyncNow = vi.fn(); const onSignOut = vi.fn(); const onDelete = vi.fn();
    const { rerender } = render(
      <CloudSyncCard user={user()} status="synced" lastSyncedAt="2026-12-20T10:00:00.000Z" errorMsg={null}
        onSignIn={vi.fn()} onSignOut={onSignOut} onSyncNow={onSyncNow} onDeleteCloudCopy={onDelete} />,
    );
    expect(screen.getByText('Test User')).toBeInTheDocument();
    expect(screen.getByText(/test@example\.com/)).toBeInTheDocument();
    expect(screen.getByText('T')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sync Now' }));
    expect(onSyncNow).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Delete cloud save' }));
    expect(screen.getByText(/Permanently delete your synced cloud save/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete cloud save' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Permanently delete/)).not.toBeInTheDocument();

    rerender(
      <CloudSyncCard user={user({ photoURL: 'https://example.com/p.png', displayName: null })}
        status="syncing" lastSyncedAt={null} errorMsg={null}
        onSignIn={vi.fn()} onSignOut={onSignOut} onSyncNow={onSyncNow} onDeleteCloudCopy={onDelete} />,
    );
    expect(screen.getByText('Google Account')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sync Now' })).toBeDisabled();
    expect(document.querySelector('img[src="https://example.com/p.png"]')).not.toBeNull();
  });

  it('GoogleGLogo renders an svg with the given class', () => {
    const { container } = render(<GoogleGLogo className="h-9 w-9" />);
    expect(container.querySelector('svg.h-9')).not.toBeNull();
  });

  // BUG: avatar initial does (displayName ?? email ?? 'U')[0].toUpperCase();
  // an empty-string displayName with no email/photo crashes the card.
  it('empty displayName with no email/photo does not crash', () => {
    render(
      <CloudSyncCard user={user({ displayName: '', email: null, photoURL: null })}
        status="synced" lastSyncedAt={null} errorMsg={null}
        onSignIn={vi.fn()} onSignOut={vi.fn()} onSyncNow={vi.fn()} onDeleteCloudCopy={vi.fn()} />,
    );
    expect(screen.getByText('Google Account')).toBeInTheDocument();
  });
});

describe('SettingsView — focus/coach/deadline/appearance', () => {
  it('focus + coach toggles update settings and notify both ways', () => {
    const st = createInitialState();
    const props = settingsProps(st);
    const { rerender } = render(<SettingsView {...props} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Platinum Trophy focus' }));
    expect(props.onUpdateSettings).toHaveBeenCalledWith({ focusMode: 'platinum' });
    expect(props.onNotify).toHaveBeenCalledWith('Platinum focus on', expect.any(String), 'info');
    fireEvent.click(screen.getByRole('switch', { name: 'Coach engine' }));
    expect(props.onUpdateSettings).toHaveBeenCalledWith({ coachEnabled: false });
    expect(props.onNotify).toHaveBeenCalledWith('Coach off', expect.any(String), 'info');

    st.settings.focusMode = 'platinum';
    st.settings.coachEnabled = false;
    rerender(<SettingsView {...props} />);
    expect(screen.getByRole('switch', { name: 'Platinum Trophy focus' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/On: Home, Fast, Map & Trophies/)).toBeInTheDocument();
    expect(screen.getByText(/Off: no Coach analysis/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Platinum Trophy focus' }));
    expect(props.onUpdateSettings).toHaveBeenLastCalledWith({ focusMode: 'completion' });
    fireEvent.click(screen.getByRole('switch', { name: 'Coach engine' }));
    expect(props.onUpdateSettings).toHaveBeenLastCalledWith({ coachEnabled: true });
  });

  it('deadline toggle hides/shows date+hours; date and hours edits clamp', () => {
    const st = createInitialState();
    const props = settingsProps(st);
    const { rerender } = render(<SettingsView {...props} />);
    expect(screen.getByLabelText('Deadline date')).toHaveValue('2027-01-03');
    expect(screen.getByLabelText('Hours per day')).toHaveValue(7);
    fireEvent.change(screen.getByLabelText('Deadline date'), { target: { value: '2027-02-01' } });
    expect(props.onUpdateSettings).toHaveBeenCalledWith({ deadlineDate: '2027-02-01' });
    fireEvent.change(screen.getByLabelText('Deadline date'), { target: { value: '' } });
    expect(props.onUpdateSettings).not.toHaveBeenCalledWith({ deadlineDate: '' });
    fireEvent.change(screen.getByLabelText('Hours per day'), { target: { value: '99' } });
    expect(props.onUpdateSettings).toHaveBeenLastCalledWith({ deadlineHoursPerDay: 16 });
    fireEvent.change(screen.getByLabelText('Hours per day'), { target: { value: '0' } });
    // 0 is falsy, so the `|| 7` fallback kicks in before clamping.
    expect(props.onUpdateSettings).toHaveBeenLastCalledWith({ deadlineHoursPerDay: 7 });
    fireEvent.change(screen.getByLabelText('Hours per day'), { target: { value: '8.6' } });
    expect(props.onUpdateSettings).toHaveBeenLastCalledWith({ deadlineHoursPerDay: 9 });

    fireEvent.click(screen.getByRole('switch', { name: 'Deadline Plan' }));
    expect(props.onUpdateSettings).toHaveBeenLastCalledWith({ deadlinePlanEnabled: false });
    expect(props.onNotify).toHaveBeenCalledWith('Deadline Plan off', expect.any(String), 'info');
    st.settings.deadlinePlanEnabled = false;
    rerender(<SettingsView {...props} />);
    expect(screen.queryByLabelText('Deadline date')).not.toBeInTheDocument();
    expect(screen.getByText(/Off: older UI restored/)).toBeInTheDocument();
  });

  // BUG: clearing Hours-per-day fires onUpdateSettings({deadlineHoursPerDay: 7})
  // (Number('') || 7), so the field can never be cleared to type a new value.
  it('clearing hours-per-day does not immediately reset it to 7', () => {
    const props = settingsProps(createInitialState());
    render(<SettingsView {...props} />);
    fireEvent.change(screen.getByLabelText('Hours per day'), { target: { value: '' } });
    expect(props.onUpdateSettings).not.toHaveBeenCalledWith({ deadlineHoursPerDay: 7 });
  });

  it('help replay, theme segmented, accent radios, text size, legal/test-sound/sync actions, no undo', () => {
    const props = settingsProps(createInitialState());
    render(<SettingsView {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Replay app tour' }));
    expect(props.onReplayTour).toHaveBeenCalledTimes(1);
    // Undo was merged out of Settings.
    expect(screen.queryByRole('button', { name: /Undo/ })).not.toBeInTheDocument();

    for (const [label, value] of [['Light', 'light'], ['Dark', 'dark'], ['System', 'system']] as const) {
      fireEvent.click(screen.getByRole('tab', { name: new RegExp(label) }));
      if (value !== 'system') {
        expect(props.onUpdateSettings).toHaveBeenCalledWith({ theme: value });
      }
    }
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(VISUAL_THEMES.length);
    expect(radios.filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(1);
    fireEvent.click(radios[1]);
    expect(props.onUpdateSettings).toHaveBeenCalledWith({ visualTheme: VISUAL_THEMES[1].id });

    for (const [label, value] of [['S', 'sm'], ['L', 'lg'], ['XL', 'xl']] as const) {
      fireEvent.click(screen.getByRole('tab', { name: label }));
      expect(props.onUpdateSettings).toHaveBeenCalledWith({ fontSize: value });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Legal & Privacy' }));
    expect(props.onNavigate).toHaveBeenCalledWith('legal');
    fireEvent.click(screen.getByRole('button', { name: 'Test Sound' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sync Trophies' }));
    expect(props.onRunAutoSync).toHaveBeenCalledTimes(1);
  });

  it('every preference toggle flips its setting; absent optional callbacks do not crash', () => {
    const st = createInitialState();
    const props = settingsProps(st, { onNavigate: undefined, onReplayTour: undefined });
    render(<SettingsView {...props} />);
    expect(screen.queryByRole('button', { name: 'Legal & Privacy' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Replay app tour' }));
    expect(screen.queryByRole('button', { name: /Undo/ })).not.toBeInTheDocument();

    const cases: [string, string, boolean][] = [
      ['Checklist ↔ Trophy Auto-Sync', 'autoSyncEnabled', false],
      ['Spoiler-Free Mode', 'spoilerFree', false],
      ['Compact Mode', 'compactMode', true],
      ['Celebrations', 'celebrationsEnabled', false],
      ['Sound Effects', 'soundEnabled', false],
      ['Vibration', 'vibrationEnabled', false],
      ['Backup Reminder', 'backupReminderEnabled', false],
      ['High Contrast', 'highContrast', true],
      ['Reduced Transparency', 'reducedTransparency', true],
    ];
    for (const [label, key, value] of cases) {
      fireEvent.click(screen.getByRole('switch', { name: label }));
      expect(props.onUpdateSettings).toHaveBeenCalledWith({ [key]: value });
    }
  });

  it('feedback + footer links are external with noopener', () => {
    render(<SettingsView {...settingsProps(createInitialState())} />);
    for (const name of [/Report a bug/, /Report a wrong pin/, /Suggest a feature/, /What's new/, 'Instagram', 'GitHub']) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
      expect(link.getAttribute('href')).toMatch(/^https:\/\//);
    }
    expect(screen.getByText(/GTA VI Tracker · v/)).toBeInTheDocument();
  });
});

describe('SettingsView — backups, import/export, cache (no print)', () => {
  const mockDownload = () => {
    URL.createObjectURL = vi.fn(() => 'blob:backup');
    URL.revokeObjectURL = vi.fn();
    return vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  };

  it('export JSON downloads, marks exported, notifies; unsaved banner Export now does the same', () => {
    mockDownload();
    const st = createInitialState();
    st.history = [{
      id: 'h', timestamp: new Date().toISOString(), type: 'checklist', title: 'x', detail: 'y',
    }];
    const props = settingsProps(st);
    render(<SettingsView {...props} />);
    expect(screen.getByText('New changes since your last JSON export.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Export now' }));
    expect(props.onMarkExported).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
    expect(props.onMarkExported).toHaveBeenCalledTimes(2);
    expect(props.onNotify).toHaveBeenCalledWith('Backup exported', expect.any(String), 'success');
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
  });

  it('no unsaved banner without history or when export is fresh; sync-issue badge with cloud error', () => {
    const fresh = createInitialState();
    fresh.settings.lastExportedAt = fresh.lastSavedAt;
    fresh.history = [{
      id: 'h', timestamp: new Date().toISOString(), type: 'checklist', title: 'x', detail: 'y',
    }];
    const { unmount } = render(<SettingsView {...settingsProps(fresh)} />);
    expect(screen.queryByText('New changes since your last JSON export.')).not.toBeInTheDocument();
    expect(screen.getByText(/Saved /)).toBeInTheDocument();
    unmount();
    render(<SettingsView {...settingsProps(createInitialState(), { cloudError: 'boom' })} />);
    expect(screen.getByText('Sync issue')).toBeInTheDocument();
    expect(screen.getByText('boom')).toBeInTheDocument();
  });

  // BUG: exportStateAsJson can throw (e.g. URL.createObjectURL unavailable);
  // the click handler has no try/catch, so it crashes instead of notifying.
  it('export failure notifies a warning instead of throwing', () => {
    URL.createObjectURL = vi.fn(() => { throw new Error('no blob urls'); });
    const props = settingsProps(createInitialState());
    render(<SettingsView {...props} />);
    const swallow = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener('error', swallow);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
    } catch { /* currently throws — that is the bug under test */ } finally {
      window.removeEventListener('error', swallow);
    }
    expect(props.onNotify).toHaveBeenCalledWith(
      expect.stringMatching(/could not|failed/i), expect.anything(), 'warning',
    );
    expect(props.onMarkExported).not.toHaveBeenCalled();
  });

  it('import: valid backup shows summary and Restore/Cancel; invalid and oversized are rejected', async () => {
    const backup = createInitialState();
    backup.checklist[CHECKLIST_ITEMS[0].id].completed = true;
    backup.checklist[CHECKLIST_ITEMS[0].id].current = CHECKLIST_ITEMS[0].requiredCount;
    backup.journal = [{
      id: 'j', createdAt: '2026-12-20T10:00:00.000Z', chapter: 1, title: 't', body: 'b', tags: [],
    }];
    const props = settingsProps(createInitialState());
    const { container } = render(<SettingsView {...props} />);
    const input = container.querySelector('input[type="file"]')!;
    const file = new File([JSON.stringify(backup)], 'backup.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [file] } });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Restore backup\?/)).toBeInTheDocument();
    expect(within(dialog).getByText(/1 journal entries/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(props.onImportState).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.change(input, { target: { files: [file] } });
    const dialog2 = await screen.findByRole('dialog');
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Restore' }));
    expect(props.onImportState).toHaveBeenCalledTimes(1);
    expect(props.onImportState.mock.calls[0][0].journal).toHaveLength(1);

    const bad = new File(['{"hello":true}'], 'bad.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [bad] } });
    await waitFor(() => expect(props.onNotify).toHaveBeenCalledWith(
      'Invalid backup file', expect.any(String), 'warning',
    ));

    const big = new File(['{}'], 'big.json', { type: 'application/json' });
    Object.defineProperty(big, 'size', { value: 3 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [big] } });
    await waitFor(() => expect(props.onNotify).toHaveBeenCalledWith(
      'File too large', expect.any(String), 'warning',
    ));
    expect(props.onImportState).toHaveBeenCalledTimes(1);
  });

  it('no Print PDF / Undo: backups card offers export/import/transfer instead', () => {
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
    const st = createInitialState();
    st.checklist[CHECKLIST_ITEMS[0].id].completed = true;
    render(<SettingsView {...settingsProps(st)} />);
    expect(screen.getByText('Export, import or transfer your progress, or reset.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Print PDF' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Undo/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export JSON' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import JSON' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy my code' })).toBeInTheDocument();
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('clear map cache without SW (caches API) and failure path', async () => {
    const del = vi.fn(async () => true);
    Object.defineProperty(window, 'caches', { configurable: true, value: { delete: del } });
    const props = settingsProps(createInitialState());
    render(<SettingsView {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear Map Cache' }));
    await waitFor(() => expect(props.onNotify).toHaveBeenCalledWith(
      'Map cache cleared', expect.any(String), 'info',
    ));
    expect(del).toHaveBeenCalledWith('gta6-tiles-v1');
    expect(screen.getByRole('button', { name: 'Clear Map Cache (0)' })).toBeInTheDocument();

    del.mockRejectedValueOnce(new Error('nope'));
    fireEvent.click(screen.getByRole('button', { name: 'Clear Map Cache (0)' }));
    await waitFor(() => expect(props.onNotify).toHaveBeenCalledWith(
      'Could not clear cache', expect.any(String), 'warning',
    ));
    delete (window as unknown as Record<string, unknown>).caches;
  });

  it('tile cache stats from service worker controller are shown', async () => {
    const controller = {
      postMessage: vi.fn((_msg: unknown, ports: MessagePort[]) => {
        ports[0].postMessage({ ok: true, count: 123, max: 2500 });
      }),
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true, value: { controller },
    });
    try {
      render(<SettingsView {...settingsProps(createInitialState())} />);
      expect(await screen.findByRole('button', { name: 'Clear Map Cache (123)' })).toBeInTheDocument();
      expect(controller.postMessage).toHaveBeenCalledWith(
        { type: 'GET_TILE_CACHE_STATS' }, expect.anything(),
      );
    } finally {
      delete (navigator as unknown as Record<string, unknown>).serviceWorker;
    }
  });
});

describe('SettingsView — transfer code, friend race, resets', () => {
  it('copy my code: clipboard success and failure both fill the box', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const st = createInitialState();
    st.checklist[CHECKLIST_ITEMS[0].id].current = 2;
    const props = settingsProps(st);
    render(<SettingsView {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy my code' }));
    await waitFor(() => expect(props.onNotify).toHaveBeenCalledWith(
      'Transfer code copied', expect.any(String), 'success',
    ));
    const box = screen.getByLabelText('Transfer code') as HTMLTextAreaElement;
    expect(box.value).toMatch(/^GTA6-/);
    expect(writeText).toHaveBeenCalledWith(box.value);

    writeText.mockRejectedValueOnce(new Error('denied'));
    fireEvent.click(screen.getByRole('button', { name: 'Copy my code' }));
    await waitFor(() => expect(props.onNotify).toHaveBeenCalledWith(
      'Transfer code ready', expect.any(String), 'info',
    ));
  });

  it('apply code: invalid rejected; valid only raises counts, unlocks trophies, unions pins, raises chapter', () => {
    const mine = createInitialState();
    mine.settings.currentChapter = 2;
    const highItem = CHECKLIST_ITEMS[0];
    mine.checklist[highItem.id].current = highItem.requiredCount; // already max
    mine.hiddenPinIds = ['pin-a'];
    const friend = createInitialState();
    friend.settings.currentChapter = 5;
    friend.checklist[highItem.id].current = 1; // lower — must not decrease mine
    const raiseItem = CHECKLIST_ITEMS[1];
    friend.checklist[raiseItem.id].current = raiseItem.requiredCount;
    const trophy = TROPHIES.find((t) => t.id !== 'vice-got-a-price')!;
    friend.trophies[trophy.id].unlocked = true;
    friend.hiddenPinIds = ['pin-b'];
    const props = settingsProps(mine);
    render(<SettingsView {...props} />);
    const box = screen.getByLabelText('Transfer code');
    fireEvent.change(box, { target: { value: 'GTA6-garbage!!!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply code' }));
    expect(props.onNotify).toHaveBeenCalledWith('Code not recognised', expect.any(String), 'warning');
    expect(props.onImportState).not.toHaveBeenCalled();

    fireEvent.change(box, { target: { value: encodeTransferCode(friend) } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply code' }));
    expect(props.onImportState).toHaveBeenCalledTimes(1);
    const imported = props.onImportState.mock.calls[0][0] as TrackerState;
    expect(imported.checklist[highItem.id].current).toBe(highItem.requiredCount);
    expect(imported.checklist[raiseItem.id].current).toBe(raiseItem.requiredCount);
    expect(imported.checklist[raiseItem.id].completed).toBe(true);
    expect(imported.trophies[trophy.id].unlocked).toBe(true);
    expect(imported.hiddenPinIds).toEqual(expect.arrayContaining(['pin-a', 'pin-b']));
    expect(imported.settings.currentChapter).toBe(5);
    expect(props.onNotify).toHaveBeenCalledWith('Transfer applied', expect.any(String), 'success');
  });

  it('compare with friend: invalid, tied, you-lead and friend-lead outcomes', () => {
    const mine = createInitialState();
    const props = settingsProps(mine);
    const { rerender } = render(<SettingsView {...props} />);
    const box = screen.getByLabelText('Transfer code');
    fireEvent.change(box, { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Compare with friend (race %)' }));
    expect(props.onNotify).toHaveBeenCalledWith('Code not recognised', expect.any(String), 'warning');
    expect(screen.queryByText(/Dead tied|You lead|Friend leads/)).not.toBeInTheDocument();

    fireEvent.change(box, { target: { value: encodeTransferCode(createInitialState()) } });
    fireEvent.click(screen.getByRole('button', { name: 'Compare with friend (race %)' }));
    expect(screen.getByText(/Dead tied/)).toBeInTheDocument();

    const ahead = createInitialState();
    for (const item of CHECKLIST_ITEMS.slice(0, 5)) {
      ahead.checklist[item.id].current = item.requiredCount;
      ahead.checklist[item.id].completed = true;
    }
    fireEvent.change(box, { target: { value: encodeTransferCode(ahead) } });
    fireEvent.click(screen.getByRole('button', { name: 'Compare with friend (race %)' }));
    expect(screen.getByText(/Friend leads by/)).toBeInTheDocument();

    rerender(<SettingsView {...settingsProps(ahead)} />);
    const box2 = screen.getByLabelText('Transfer code');
    fireEvent.change(box2, { target: { value: encodeTransferCode(createInitialState()) } });
    fireEvent.click(screen.getByRole('button', { name: 'Compare with friend (race %)' }));
    expect(screen.getByText(/You lead by/)).toBeInTheDocument();
    expect(props.onImportState).not.toHaveBeenCalled();
  });

  it('each reset target confirms/cancels correctly', () => {
    const props = settingsProps(createInitialState());
    render(<SettingsView {...props} />);
    const cases: [string, string][] = [
      ['Story 100%', 'checklist'],
      ['Trophies', 'trophies'],
      ['Journal', 'journal'],
      ['Reset Everything', 'all'],
    ];
    for (const [label, section] of cases) {
      fireEvent.click(screen.getByRole('button', { name: label }));
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByRole('heading', { name: /Reset/ })).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      expect(props.onResetSection).not.toHaveBeenCalledWith(section);
      fireEvent.click(screen.getByRole('button', { name: label }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Yes, Reset' }));
      expect(props.onResetSection).toHaveBeenCalledWith(section);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    }
    expect(props.onResetSection).toHaveBeenCalledTimes(4);
  });
});
