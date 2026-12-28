/**
 * QA Area D — hooks: useTrackerState, useCloudSync (firebase mocked at the
 * module boundary ../../src/lib/firebase), useSwipeTabs.
 * Lives in tests/components because vitest only includes
 * tests/unit/**\/*.test.ts and tests/components/**\/*.test.tsx.
 */
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrackerState } from '../../src/types';
import { createInitialState, STORAGE_KEY } from '../../src/utils/storage';
import { GUEST_STORAGE_KEY, writeGuestState } from '../../src/utils/guestStorage';
import { writeSwrCache } from '../../src/utils/swrCache';
import { CHECKLIST_ITEMS, CHECKLIST_MAP } from '../../src/data/checklist';
import { TROPHIES } from '../../src/data/trophies';
import { TROPHY_SUB_CHECKLISTS } from '../../src/data/trophySubChecklists';
import { PLATINUM_TROPHY_ID } from '../../src/utils/progress';

const fb = vi.hoisted(() => ({
  authCb: null as null | ((u: unknown) => void),
  subCb: null as null | ((p: unknown) => void),
  subErr: null as null | ((e: Error) => void),
  watchAuthState: vi.fn(),
  subscribeCloudState: vi.fn(),
  pushCloudState: vi.fn(),
  pullCloudState: vi.fn(),
  signInWithGoogle: vi.fn(),
  signOutGoogle: vi.fn(),
  deleteCloudState: vi.fn(),
}));

vi.mock('../../src/lib/firebase', () => ({
  watchAuthState: fb.watchAuthState,
  subscribeCloudState: fb.subscribeCloudState,
  pushCloudState: fb.pushCloudState,
  pullCloudState: fb.pullCloudState,
  signInWithGoogle: fb.signInWithGoogle,
  signOutGoogle: fb.signOutGoogle,
  deleteCloudState: fb.deleteCloudState,
}));

import { useTrackerState } from '../../src/hooks/useTrackerState';
import { useCloudSync } from '../../src/hooks/useCloudSync';
import { resolveSwipeTarget, SWIPE_TAB_ORDER, useSwipeTabs } from '../../src/hooks/useSwipeTabs';

const firstChecklist = CHECKLIST_ITEMS[0];
const aTrophy = TROPHIES.find((t) => t.id !== PLATINUM_TROPHY_ID)!;

function progressState(savedAt = '2026-12-28T00:00:00.000Z'): TrackerState {
  const s = createInitialState();
  s.lastSavedAt = savedAt;
  s.checklist[firstChecklist.id] = { ...s.checklist[firstChecklist.id], current: 1 };
  return s;
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  fb.authCb = null; fb.subCb = null; fb.subErr = null;
  fb.watchAuthState.mockImplementation((cb: (u: unknown) => void) => { fb.authCb = cb; return vi.fn(); });
  fb.subscribeCloudState.mockImplementation((_uid: string, cb: (p: unknown) => void, err: (e: Error) => void) => {
    fb.subCb = cb; fb.subErr = err; return vi.fn();
  });
  fb.pushCloudState.mockImplementation(async (_uid: string, s: TrackerState) => s.lastSavedAt);
  fb.pullCloudState.mockResolvedValue(null);
  fb.signInWithGoogle.mockResolvedValue(null);
  fb.signOutGoogle.mockResolvedValue(undefined);
  fb.deleteCloudState.mockResolvedValue(undefined);
  Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
});
afterEach(() => vi.restoreAllMocks());

/* ============================ useTrackerState ============================ */

describe('useTrackerState boot + persistence', () => {
  it('boots empty, persists guest edits, and reload restores them', () => {
    const first = renderHook(() => useTrackerState());
    expect(first.result.current.analytics.trophiesUnlocked).toBe(0);
    expect(first.result.current.hasSwrCache).toBe(false);
    act(() => first.result.current.setChecklistValue(firstChecklist.id, 3));
    expect(JSON.parse(localStorage.getItem(GUEST_STORAGE_KEY)!).checklist[firstChecklist.id].current).toBe(3);
    first.unmount();
    const second = renderHook(() => useTrackerState());
    expect(second.result.current.state.checklist[firstChecklist.id].current).toBe(3);
  });

  it('corrupted guest save is ignored, not a crash', () => {
    localStorage.setItem(GUEST_STORAGE_KEY, '{corrupt');
    const { result } = renderHook(() => useTrackerState());
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(0);
  });

  it('legacy STORAGE_KEY save migrates to guest storage and is removed', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progressState()));
    const { result } = renderHook(() => useTrackerState());
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(1);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(GUEST_STORAGE_KEY)).not.toBeNull();
  });

  it('SWR mirror boots signed-in state and guest storage is not written', () => {
    writeSwrCache('uid-1', progressState());
    const { result } = renderHook(() => useTrackerState());
    expect(result.current.hasSwrCache).toBe(true);
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(1);
    act(() => result.current.setChecklistValue(firstChecklist.id, 5));
    expect(localStorage.getItem(GUEST_STORAGE_KEY)).toBeNull();
  });

  it('clearSessionState wipes guest + SWR and resets progress', () => {
    writeSwrCache('uid-1', progressState());
    writeGuestState(progressState());
    const { result } = renderHook(() => useTrackerState());
    act(() => result.current.clearSessionState());
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(0);
    expect(result.current.hasSwrCache).toBe(false);
    // Fresh state is then persisted as the new guest save.
    expect(JSON.parse(localStorage.getItem(GUEST_STORAGE_KEY)!).checklist[firstChecklist.id].current).toBe(0);
  });
});

describe('useTrackerState checklist + trophies', () => {
  it('setChecklistValue clamps, rounds, completes; toggle flips; unknown id no-ops', () => {
    const { result } = renderHook(() => useTrackerState());
    act(() => result.current.setChecklistValue(firstChecklist.id, 999999));
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(firstChecklist.requiredCount);
    expect(result.current.state.checklist[firstChecklist.id].completed).toBe(true);
    act(() => result.current.toggleChecklistComplete(firstChecklist.id));
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(0);
    act(() => result.current.setChecklistValue(firstChecklist.id, 2.6));
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(3);
    act(() => result.current.setChecklistValue(firstChecklist.id, -10));
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(0);
    const before = result.current.state;
    act(() => result.current.setChecklistValue('no-such-item', 5));
    expect(result.current.state.checklist).toEqual(before.checklist);
  });

  // BUG (useTrackerState.ts:493): NaN slips through Math.max/min clamp and
  // poisons current + analytics + the persisted guest save.
  it.fails('setChecklistValue rejects NaN/Infinity', () => {
    const { result } = renderHook(() => useTrackerState());
    act(() => result.current.setChecklistValue(firstChecklist.id, Number.NaN));
    expect(Number.isFinite(result.current.state.checklist[firstChecklist.id].current)).toBe(true);
    act(() => result.current.setChecklistValue(firstChecklist.id, Number.POSITIVE_INFINITY));
    expect(result.current.state.checklist[firstChecklist.id].current).toBeLessThanOrEqual(firstChecklist.requiredCount);
  });

  it('trophy unlock/lock/status/note/spoiler; platinum direct unlock refused', () => {
    const { result } = renderHook(() => useTrackerState());
    act(() => result.current.setTrophyUnlocked(aTrophy.id, true));
    expect(result.current.state.trophies[aTrophy.id].unlocked).toBe(true);
    expect(result.current.state.trophies[aTrophy.id].status).toBe('completed');
    act(() => result.current.setTrophyUnlocked(aTrophy.id, false));
    expect(result.current.state.trophies[aTrophy.id].status).toBe('not_started');
    act(() => result.current.setTrophyStatus(aTrophy.id, 'in_progress'));
    expect(result.current.state.trophies[aTrophy.id].status).toBe('in_progress');
    act(() => result.current.setTrophyNote(aTrophy.id, 'nearly'));
    expect(result.current.state.trophies[aTrophy.id].note).toBe('nearly');
    act(() => result.current.toggleTrophySpoiler(aTrophy.id));
    expect(result.current.state.trophies[aTrophy.id].spoilerRevealed).toBe(true);
    act(() => result.current.setTrophyUnlocked(PLATINUM_TROPHY_ID, true));
    expect(result.current.state.trophies[PLATINUM_TROPHY_ID].unlocked).toBe(false);
    expect(result.current.toasts.some((t) => /Platinum unlocks automatically/.test(t.title))).toBe(true);
    act(() => result.current.setTrophyUnlocked('no-such-trophy', true)); // no-op, no throw
  });

  // BUG (useTrackerState.ts:475 toggleTrophySpoiler, :603
  // toggleChecklistSubItem): unknown ids throw TypeError inside the state
  // updater instead of no-opping like setTrophyUnlocked/setChecklistValue.
  it.fails('unknown trophy/checklist ids no-op instead of throwing', () => {
    const { result } = renderHook(() => useTrackerState());
    expect(() => act(() => result.current.toggleTrophySpoiler('nope'))).not.toThrow();
    expect(() => act(() => result.current.toggleChecklistSubItem('nope', 'x'))).not.toThrow();
  });

  it('real trophy sub-items auto-unlock when all ticked; untick keeps unlock', () => {
    const { result } = renderHook(() => useTrackerState());
    const subs = TROPHY_SUB_CHECKLISTS['little-boxes'];
    for (const sub of subs) act(() => result.current.toggleTrophySubItem('little-boxes', sub.id));
    expect(result.current.state.trophies['little-boxes'].unlocked).toBe(true);
    act(() => result.current.toggleTrophySubItem('little-boxes', subs[0].id));
    expect(result.current.state.trophies['little-boxes'].subChecked).not.toContain(subs[0].id);
  });

  // BUG (useTrackerState.ts:418): allSubDone is length-based, so ticking
  // N bogus sub ids auto-unlocks the trophy without any real sub-item.
  it.fails('bogus trophy sub-item ids do not auto-unlock', () => {
    const { result } = renderHook(() => useTrackerState());
    const n = TROPHY_SUB_CHECKLISTS['little-boxes'].length;
    for (let i = 0; i < n; i++) act(() => result.current.toggleTrophySubItem('little-boxes', `bogus-${i}`));
    expect(result.current.state.trophies['little-boxes'].unlocked).toBe(false);
  });

  it('checklist sub-item bumps linked count; drone/shooting/waink matrices sync counts', () => {
    const { result } = renderHook(() => useTrackerState());
    const vaultSub = CHECKLIST_MAP['vaults-hit'].subItems![0];
    act(() => result.current.toggleChecklistSubItem('vaults-hit', vaultSub.id));
    expect(result.current.state.checklist['vaults-hit'].current).toBeGreaterThanOrEqual(1);
    act(() => result.current.toggleDroneCell('tf-1', 1));
    expect(result.current.state.checklist['drone-time-trials'].current).toBe(1);
    act(() => result.current.toggleDroneCell('tf-1', 1));
    expect(result.current.state.checklist['drone-time-trials'].current).toBe(0);
    act(() => result.current.toggleShootingCell('course-a', 1));
    expect(result.current.state.checklist['shooting-range'].current).toBe(1);
    act(() => result.current.setWainkCategory('waink-a', 4));
    expect(result.current.state.wainkCounts['waink-a']).toBe(4);
  });

  it('unlocking the last trophy auto-unlocks Platinum + celebration; unmarking revokes it', () => {
    const { result } = renderHook(() => useTrackerState());
    const almost = createInitialState();
    for (const t of TROPHIES) {
      if (t.id !== PLATINUM_TROPHY_ID && t.id !== aTrophy.id) {
        almost.trophies[t.id] = { ...almost.trophies[t.id], unlocked: true, status: 'completed' };
      }
    }
    act(() => result.current.importFullState(almost));
    act(() => result.current.setTrophyUnlocked(aTrophy.id, true));
    expect(result.current.state.trophies[PLATINUM_TROPHY_ID].unlocked).toBe(true);
    expect(result.current.celebration?.title).toMatch(/PLATINUM/);
    act(() => result.current.dismissCelebration());
    expect(result.current.celebration).toBeNull();
    act(() => result.current.setTrophyUnlocked(aTrophy.id, false));
    expect(result.current.state.trophies[PLATINUM_TROPHY_ID].unlocked).toBe(false);
  });
});

describe('useTrackerState pins / journal / session / misc', () => {
  it('custom pin lifecycle: add, move, done, migrate, import-sanitise, clear, undo', () => {
    const { result } = renderHook(() => useTrackerState());
    act(() => result.current.addCustomPin({ title: 'Stash', category: 'custom', x: 10, y: 20 }));
    const id = result.current.state.customPins[0].id;
    expect(id).toMatch(/^pin-/);
    act(() => result.current.movePin(id, 30.04, 40.06));
    expect(result.current.state.customPins[0]).toMatchObject({ x: 30, y: 40.1 });
    act(() => result.current.movePin('builtin-1', 1, 2));
    expect(result.current.state.pinOverrides['builtin-1']).toEqual({ x: 1, y: 2 });
    act(() => result.current.toggleCustomPinDone(id));
    expect(result.current.state.hiddenPinIds).toContain(id);
    act(() => result.current.migratePinIds({ [id]: 'pin-new', 'builtin-1': 'builtin-2' }));
    expect(result.current.state.hiddenPinIds).toContain('pin-new');
    expect(result.current.state.pinOverrides['builtin-2']).toEqual({ x: 1, y: 2 });
    act(() => result.current.resetPinPositions());
    expect(result.current.state.pinOverrides).toEqual({});
    act(() => result.current.importPins(
      [{ id: 'x', title: 'Ok', category: 'custom', x: 1, y: 1, isCustom: true } as never,
       { id: 'y', title: '', category: 'bogus', x: Number.NaN, y: 1 } as never],
      { z: { x: 3, y: 4 }, bad: { x: Number.NaN, y: 1 } },
    ));
    expect(result.current.state.customPins.every((p) => Number.isFinite(p.x))).toBe(true);
    expect(result.current.state.pinOverrides.bad).toBeUndefined();
    act(() => result.current.clearAllCustomPins());
    expect(result.current.state.customPins).toEqual([]);
    expect(result.current.canUndo).toBe(true);
    act(() => result.current.undoLastAction());
    expect(result.current.state.customPins.length).toBeGreaterThan(0);
  });

  // BUG (useTrackerState.ts:888 movePin / :824 addCustomPin): no clamping
  // or finiteness check — NaN/off-map coords persist (MapView clamps its
  // own taps, but the hook is the shared write path).
  it.fails('movePin/addCustomPin clamp coords into the map and reject NaN', () => {
    const { result } = renderHook(() => useTrackerState());
    act(() => result.current.movePin('builtin-1', Number.NaN, 99999));
    const ov = result.current.state.pinOverrides['builtin-1'];
    expect(Number.isFinite(ov.x)).toBe(true);
    expect(ov.y).toBeLessThanOrEqual(1024);
  });

  // BUG (useTrackerState.ts:842 deleteCustomPin, :983 endSession): success
  // toasts fire even when nothing was deleted / no session was active.
  it.fails('deleting a missing pin / ending a non-session does not claim success', () => {
    const { result } = renderHook(() => useTrackerState());
    act(() => result.current.deleteCustomPin('missing'));
    act(() => result.current.endSession());
    expect(result.current.toasts.map((t) => t.title)).not.toContain('Pin removed');
    expect(result.current.toasts.map((t) => t.title)).not.toContain('Session logged');
  });

  it('journal add/delete, session start/end logs entry, settings/bookmark/snooze/region', () => {
    const { result } = renderHook(() => useTrackerState());
    act(() => result.current.addJournalEntry({ title: 'Day 1', body: 'hi', chapter: 1, tags: [] }));
    expect(result.current.state.journal[0].title).toBe('Day 1');
    const jid = result.current.state.journal[0].id;
    act(() => result.current.deleteJournalEntry(jid));
    expect(result.current.state.journal).toEqual([]);
    act(() => result.current.startSession());
    expect(result.current.state.session.activeStartedAt).toBeTruthy();
    act(() => result.current.endSession());
    expect(result.current.state.session.activeStartedAt).toBeUndefined();
    expect(result.current.state.journal[0].title).toMatch(/Session/);
    act(() => result.current.updateSettings({ spoilerFree: true }));
    expect(result.current.state.settings.spoilerFree).toBe(true);
    act(() => result.current.setCurrentChapter(3));
    expect(result.current.state.settings.currentChapter).toBe(3);
    act(() => result.current.toggleBookmarkGuide('g1', 'Guide'));
    expect(result.current.state.bookmarkedGuideIds).toContain('g1');
    act(() => result.current.toggleManualSaveSlot('slot-1'));
    expect(result.current.state.settings.manualSavesCreated).toContain('slot-1');
    act(() => result.current.toggleSnoozeTask(firstChecklist.id));
    expect(result.current.state.snoozedTaskIds).toContain(firstChecklist.id);
    act(() => result.current.clearSnoozedTasks());
    expect(result.current.state.snoozedTaskIds).toEqual([]);
    act(() => result.current.toggleCompletedRegion('vice-city'));
    expect(result.current.state.completedRegions).toContain('vice-city');
    act(() => result.current.autoFillSessionBatch());
    expect(result.current.state.session.focusChecklistIds.length).toBe(5);
    act(() => result.current.markExported());
    expect(result.current.state.settings.lastExportedAt).toBeTruthy();
  });

  it('resetSection scopes + undo; importFullState + undo; applyCloudState keeps savedAt', () => {
    const { result } = renderHook(() => useTrackerState());
    act(() => result.current.setChecklistValue(firstChecklist.id, 2));
    act(() => result.current.setTrophyUnlocked(aTrophy.id, true));
    act(() => result.current.resetSection('checklist'));
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(0);
    expect(result.current.state.trophies[aTrophy.id].unlocked).toBe(true);
    act(() => result.current.undoLastAction());
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(2);
    act(() => result.current.resetSection('trophies'));
    expect(result.current.state.trophies[aTrophy.id].unlocked).toBe(false);
    const cloud = progressState('2026-01-01T00:00:00.000Z');
    act(() => result.current.applyCloudState(cloud));
    expect(result.current.state.lastSavedAt).toBe('2026-01-01T00:00:00.000Z');
    act(() => result.current.importFullState(createInitialState()));
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(0);
    act(() => result.current.undoLastAction());
    expect(result.current.state.checklist[firstChecklist.id].current).toBe(1);
  });

  it('notify caps the toast stack at 3 and dismiss removes one', () => {
    const { result } = renderHook(() => useTrackerState());
    for (let i = 0; i < 5; i++) act(() => result.current.notify(`T${i}`));
    expect(result.current.toasts.length).toBe(3);
    const id = result.current.toasts[0].id;
    act(() => result.current.dismissToast(id));
    expect(result.current.toasts.some((t) => t.id === id)).toBe(false);
  });
});

/* ============================ useCloudSync ============================ */

function cloudProps(state: TrackerState) {
  return {
    state,
    onApplyCloudState: vi.fn(),
    onResetSessionState: vi.fn(),
    onSetGuestMode: vi.fn(),
    onNotify: vi.fn(),
  };
}
function payload(state: TrackerState) {
  return {
    state,
    summary: { trophies: 0, checklist: 0, journal: 0, storyPercent: 12.5, savedAt: state.lastSavedAt },
  };
}
const userA = { uid: 'uid-a', email: 'a@example.com', displayName: 'A' };
const userB = { uid: 'uid-b', email: 'b@example.com', displayName: 'B' };

async function signedInHydrated(props = cloudProps(progressState())) {
  const hook = renderHook((p: ReturnType<typeof cloudProps>) => useCloudSync(p as never), { initialProps: props });
  act(() => fb.authCb!(userA));
  act(() => fb.subCb!(payload(progressState('2026-12-27T00:00:00.000Z'))));
  await waitFor(() => expect(hook.result.current.status).toBe('synced'));
  return { hook, props };
}

describe('useCloudSync auth + hydration', () => {
  it('signed-out boot keeps guest save, sets guest mode', () => {
    writeGuestState(progressState());
    const props = cloudProps(createInitialState());
    const { result } = renderHook(() => useCloudSync(props as never));
    act(() => fb.authCb!(null));
    expect(result.current.authReady).toBe(true);
    expect(result.current.status).toBe('signed_out');
    expect(props.onSetGuestMode).toHaveBeenCalledWith(true);
    expect(localStorage.getItem(GUEST_STORAGE_KEY)).not.toBeNull();
    expect(props.onResetSessionState).not.toHaveBeenCalled();
  });

  it('cloud empty + guest progress: uploads guest, applies it, clears guest', async () => {
    writeGuestState(progressState());
    const props = cloudProps(createInitialState());
    const { result } = renderHook(() => useCloudSync(props as never));
    act(() => fb.authCb!(userA));
    act(() => fb.subCb!(null));
    await waitFor(() => expect(fb.pushCloudState).toHaveBeenCalledWith('uid-a', expect.objectContaining({
      checklist: expect.objectContaining({ [firstChecklist.id]: expect.objectContaining({ current: 1 }) }),
    })));
    expect(props.onApplyCloudState).toHaveBeenCalled();
    expect(props.onNotify).toHaveBeenCalledWith('Guest progress synced', expect.any(String), 'success');
    expect(localStorage.getItem(GUEST_STORAGE_KEY)).toBeNull();
    expect(result.current.cloudHydrated).toBe(true);
  });

  it('cloud exists, no guest: applies cloud and writes SWR mirror', async () => {
    const props = cloudProps(createInitialState());
    const { result } = renderHook(() => useCloudSync(props as never));
    act(() => fb.authCb!(userA));
    const cloud = progressState('2026-12-27T00:00:00.000Z');
    act(() => fb.subCb!(payload(cloud)));
    expect(props.onApplyCloudState).toHaveBeenCalledWith(cloud);
    expect(result.current.status).toBe('synced');
    expect(localStorage.getItem('gta6_swr_state_v1:uid-a')).not.toBeNull();
  });

  it('both sides have differing progress: merge conflict, no push until resolved (merge)', async () => {
    writeGuestState(progressState());
    const props = cloudProps(createInitialState());
    const { result } = renderHook(() => useCloudSync(props as never));
    act(() => fb.authCb!(userA));
    const cloud = createInitialState();
    cloud.trophies[aTrophy.id] = { ...cloud.trophies[aTrophy.id], unlocked: true, status: 'completed' };
    act(() => fb.subCb!(payload(cloud)));
    expect(result.current.mergeConflict).not.toBeNull();
    expect(fb.pushCloudState).not.toHaveBeenCalled();
    await act(async () => result.current.resolveMergeConflict('merge'));
    expect(result.current.mergeConflict).toBeNull();
    expect(fb.pushCloudState).toHaveBeenCalledWith('uid-a', expect.anything());
    const merged = props.onApplyCloudState.mock.calls.at(-1)![0] as TrackerState;
    expect(merged.checklist[firstChecklist.id].current).toBe(1);
    expect(merged.trophies[aTrophy.id].unlocked).toBe(true);
  });

  it('merge conflict resolved as cloud: no push; as guest: pushes guest', async () => {
    for (const choice of ['cloud', 'guest'] as const) {
      localStorage.clear(); vi.clearAllMocks();
      fb.watchAuthState.mockImplementation((cb: (u: unknown) => void) => { fb.authCb = cb; return vi.fn(); });
      fb.subscribeCloudState.mockImplementation((_u: string, cb: (p: unknown) => void, e: (x: Error) => void) => { fb.subCb = cb; fb.subErr = e; return vi.fn(); });
      fb.pushCloudState.mockImplementation(async (_u: string, s: TrackerState) => s.lastSavedAt);
      writeGuestState(progressState());
      const props = cloudProps(createInitialState());
      const { result, unmount } = renderHook(() => useCloudSync(props as never));
      act(() => fb.authCb!(userA));
      const cloud = createInitialState();
      cloud.journal = [{ id: 'j1', createdAt: cloud.lastSavedAt, chapter: 1, title: 'x', body: '', tags: [] }];
      act(() => fb.subCb!(payload(cloud)));
      expect(result.current.mergeConflict).not.toBeNull();
      await act(async () => result.current.resolveMergeConflict(choice));
      if (choice === 'cloud') expect(fb.pushCloudState).not.toHaveBeenCalled();
      else expect(fb.pushCloudState).toHaveBeenCalled();
      unmount();
    }
  });

  it('later cloud snapshot applies + notifies; same savedAt and null are ignored', async () => {
    const { hook, props } = await signedInHydrated();
    props.onApplyCloudState.mockClear();
    act(() => fb.subCb!(payload(progressState('2026-12-27T00:00:00.000Z')))); // same as applied
    act(() => fb.subCb!(null));
    expect(props.onApplyCloudState).not.toHaveBeenCalled();
    const newer = progressState('2026-12-29T00:00:00.000Z');
    act(() => fb.subCb!(payload(newer)));
    expect(props.onApplyCloudState).toHaveBeenCalledWith(newer);
    expect(props.onNotify).toHaveBeenCalledWith('Synced from cloud', expect.stringContaining('12.5%'), 'info');
    expect(hook.result.current.status).toBe('synced');
  });

  it('sign-out wipes SWR, resets session, reports signed_out', async () => {
    const { hook, props } = await signedInHydrated();
    act(() => fb.authCb!(null));
    expect(props.onResetSessionState).toHaveBeenCalled();
    expect(hook.result.current.status).toBe('signed_out');
    expect(localStorage.getItem('gta6_swr_state_v1:uid-a')).toBeNull();
  });

  // BUG (useCloudSync.ts:135-152): direct account switch A->B clears the
  // SWR mirror but never resets in-memory state, so if B's cloud is empty
  // the seed pushed to B is A's local state (cross-account data leak).
  it.fails('account switch A->B never pushes A state into B', async () => {
    const { hook } = await signedInHydrated();
    fb.pushCloudState.mockClear();
    act(() => fb.authCb!(userB));
    act(() => fb.subCb!(null)); // B has no cloud save
    await waitFor(() => expect(hook.result.current.cloudHydrated).toBe(true));
    const pushedToB = fb.pushCloudState.mock.calls.filter((c) => c[0] === 'uid-b');
    for (const [, s] of pushedToB) {
      expect((s as TrackerState).checklist[firstChecklist.id].current).toBe(0);
    }
  });

  it('watchAuthState throwing surfaces error status', () => {
    fb.watchAuthState.mockImplementation(() => { throw Object.assign(new Error('boom'), { code: 'permission-denied' }); });
    const { result } = renderHook(() => useCloudSync(cloudProps(createInitialState()) as never));
    expect(result.current.status).toBe('error');
    expect(result.current.errorMsg).toMatch(/permission denied/i);
  });

  it('subscription error: online -> error, offline -> offline', async () => {
    const { hook } = await signedInHydrated();
    act(() => fb.subErr!(Object.assign(new Error('nope'), { code: 'auth/network-request-failed' })));
    expect(hook.result.current.status).toBe('error');
    expect(hook.result.current.errorMsg).toMatch(/Network error/);
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    act(() => fb.subErr!(new Error('offline')));
    expect(hook.result.current.status).toBe('offline');
  });
});

describe('useCloudSync push queue + actions', () => {
  it('edit after hydration pushes; unchanged savedAt does not', async () => {
    const { hook, props } = await signedInHydrated();
    fb.pushCloudState.mockClear();
    hook.rerender({ ...props });
    expect(fb.pushCloudState).not.toHaveBeenCalled();
    const edited = progressState('2026-12-30T00:00:00.000Z');
    hook.rerender({ ...props, state: edited });
    await waitFor(() => expect(fb.pushCloudState).toHaveBeenCalledWith('uid-a', edited));
    await waitFor(() => expect(hook.result.current.status).toBe('synced'));
    expect(hook.result.current.lastSyncedAt).toBeTruthy();
  });

  it('rapid edits serialise: second edit queues behind in-flight push', async () => {
    const { hook, props } = await signedInHydrated();
    let resolveFirst!: (v: string) => void;
    fb.pushCloudState.mockClear()
      .mockImplementationOnce(() => new Promise<string>((r) => { resolveFirst = r; }))
      .mockImplementation(async (_u: string, s: TrackerState) => s.lastSavedAt);
    const e1 = progressState('2026-12-30T00:00:00.000Z');
    const e2 = progressState('2026-12-31T00:00:00.000Z');
    hook.rerender({ ...props, state: e1 });
    hook.rerender({ ...props, state: e2 });
    expect(fb.pushCloudState).toHaveBeenCalledTimes(1);
    await act(async () => { resolveFirst(e1.lastSavedAt); });
    await waitFor(() => expect(fb.pushCloudState).toHaveBeenCalledTimes(2));
    expect(fb.pushCloudState.mock.calls[1][1]).toBe(e2);
  });

  // BUG (useCloudSync.ts:176-205 doPush): if the in-flight push fails, a
  // queued newer edit is silently dropped (finally clears in-flight but
  // never retries queuedPushStateRef) until the next edit.
  it.fails('queued edit is retried after the in-flight push fails', async () => {
    const { hook, props } = await signedInHydrated();
    let rejectFirst!: (e: Error) => void;
    fb.pushCloudState.mockClear()
      .mockImplementationOnce(() => new Promise<string>((_r, rej) => { rejectFirst = rej; }))
      .mockImplementation(async (_u: string, s: TrackerState) => s.lastSavedAt);
    hook.rerender({ ...props, state: progressState('2026-12-30T00:00:00.000Z') });
    const e2 = progressState('2026-12-31T00:00:00.000Z');
    hook.rerender({ ...props, state: e2 });
    await act(async () => { rejectFirst(new Error('network')); });
    await waitFor(() => expect(fb.pushCloudState).toHaveBeenCalledWith('uid-a', e2));
  });

  it('offline edit is held, cloud snapshot ignored, reconnect pushes', async () => {
    const { hook, props } = await signedInHydrated();
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    act(() => { window.dispatchEvent(new Event('offline')); });
    expect(hook.result.current.isOnline).toBe(false);
    expect(hook.result.current.status).toBe('offline');
    fb.pushCloudState.mockClear();
    const edited = progressState('2026-12-30T00:00:00.000Z');
    hook.rerender({ ...props, state: edited });
    expect(fb.pushCloudState).not.toHaveBeenCalled();
    props.onApplyCloudState.mockClear();
    act(() => fb.subCb!(payload(progressState('2026-12-29T00:00:00.000Z'))));
    expect(props.onApplyCloudState).not.toHaveBeenCalled(); // dirty offline wins
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
    act(() => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(fb.pushCloudState).toHaveBeenCalledWith('uid-a', edited));
  });

  it('signIn success/failure messages; signOut success/failure', async () => {
    const props = cloudProps(createInitialState());
    const { result } = renderHook(() => useCloudSync(props as never));
    act(() => fb.authCb!(null));
    fb.signInWithGoogle.mockResolvedValueOnce(userA);
    await act(async () => result.current.signIn());
    expect(props.onNotify).toHaveBeenCalledWith('Signed in with Google', 'a@example.com', 'success');
    fb.signInWithGoogle.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'auth/popup-closed-by-user' }));
    await act(async () => result.current.signIn());
    expect(result.current.errorMsg).toMatch(/window was closed/);
    expect(result.current.status).toBe('error');
    fb.signInWithGoogle.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'auth/unauthorized-domain' }));
    await act(async () => result.current.signIn());
    expect(result.current.errorMsg).toMatch(/not authorized/);
    await act(async () => result.current.signOut());
    expect(props.onNotify).toHaveBeenCalledWith('Signed out', expect.any(String), 'info');
    fb.signOutGoogle.mockRejectedValueOnce(new Error('nope'));
    await act(async () => result.current.signOut());
    expect(props.onNotify).toHaveBeenCalledWith('Sign-out failed', 'nope', 'warning');
  });

  it('syncNow: newer cloud pulls, older cloud pushes, error surfaces, signed-out no-ops', async () => {
    const signedOut = renderHook(() => useCloudSync(cloudProps(createInitialState()) as never));
    act(() => fb.authCb!(null));
    await act(async () => signedOut.result.current.syncNow());
    expect(fb.pullCloudState).not.toHaveBeenCalled();
    signedOut.unmount();

    const { hook, props } = await signedInHydrated();
    const newer = progressState('2027-01-05T00:00:00.000Z');
    fb.pullCloudState.mockResolvedValueOnce(payload(newer));
    await act(async () => hook.result.current.syncNow());
    expect(props.onApplyCloudState).toHaveBeenCalledWith(newer);
    fb.pushCloudState.mockClear();
    fb.pullCloudState.mockResolvedValueOnce(payload(progressState('2026-01-01T00:00:00.000Z')));
    await act(async () => hook.result.current.syncNow());
    expect(fb.pushCloudState).toHaveBeenCalled();
    fb.pullCloudState.mockRejectedValueOnce(new Error('pull failed'));
    await act(async () => hook.result.current.syncNow());
    expect(hook.result.current.status).toBe('error');
    expect(hook.result.current.errorMsg).toBe('pull failed');
  });

  it('deleteCloudCopy success/failure; no-op signed out', async () => {
    const { hook, props } = await signedInHydrated();
    await act(async () => hook.result.current.deleteCloudCopy());
    expect(fb.deleteCloudState).toHaveBeenCalledWith('uid-a');
    expect(props.onNotify).toHaveBeenCalledWith('Cloud save deleted', expect.any(String), 'info');
    fb.deleteCloudState.mockRejectedValueOnce(new Error('denied'));
    await act(async () => hook.result.current.deleteCloudCopy());
    expect(props.onNotify).toHaveBeenCalledWith('Delete failed', 'denied', 'warning');
  });
});

/* ============================ useSwipeTabs ============================ */

describe('useSwipeTabs', () => {
  it('resolveSwipeTarget boundary matrix', () => {
    expect(SWIPE_TAB_ORDER).toEqual(['dashboard', 'fast', 'checklist', 'trophies', 'map']);
    expect(resolveSwipeTarget('dashboard', -68, 0, 520)).toBe('fast'); // exact thresholds pass
    expect(resolveSwipeTarget('dashboard', -67, 0, 100)).toBeNull();
    expect(resolveSwipeTarget('dashboard', -100, 0, 521)).toBeNull();
    expect(resolveSwipeTarget('fast', 100, 0, 100)).toBe('dashboard');
    expect(resolveSwipeTarget('dashboard', 100, 0, 100)).toBeNull(); // before first
    expect(resolveSwipeTarget('trophies', -100, 0, 100)).toBe('map');
    expect(resolveSwipeTarget('map', 100, 0, 100)).toBeNull(); // never steal map pans
    expect(resolveSwipeTarget('settings' as never, -100, 0, 100)).toBeNull();
    expect(resolveSwipeTarget('fast', -90, 50, 100)).toBe('checklist'); // ratio exactly 1.8
    expect(resolveSwipeTarget('fast', -89, 50, 100)).toBeNull(); // too vertical
  });

  function swipe(target: EventTarget, fromX = 300, toX = 180, fromY = 100, toY = 100) {
    fireEvent.touchStart(target, { touches: [{ clientX: fromX, clientY: fromY }] });
    fireEvent.touchEnd(target, { changedTouches: [{ clientX: toX, clientY: toY }] });
  }

  it('hook navigates on swipe, ignores small/vertical/multi-touch/cancelled', () => {
    const onNavigate = vi.fn();
    renderHook(() => useSwipeTabs('dashboard', onNavigate));
    swipe(window);
    expect(onNavigate).toHaveBeenCalledWith('fast');
    onNavigate.mockClear();
    swipe(window, 300, 280); // too small
    swipe(window, 300, 180, 100, 300); // too vertical
    fireEvent.touchStart(window, { touches: [{ clientX: 300, clientY: 100 }, { clientX: 200, clientY: 100 }] });
    fireEvent.touchEnd(window, { changedTouches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchStart(window, { touches: [{ clientX: 300, clientY: 100 }] });
    fireEvent.touchCancel(window);
    fireEvent.touchEnd(window, { changedTouches: [{ clientX: 100, clientY: 100 }] });
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('ignores swipes starting in inputs, dialogs, leaflet, chip rails; disabled + map sections inert', () => {
    const onNavigate = vi.fn();
    const { container } = render(
      <div>
        <input aria-label="field" />
        <div role="dialog"><span>sheet</span></div>
        <div className="leaflet-container"><span>map</span></div>
        <div className="overflow-x-auto"><span>rail</span></div>
        <div data-no-swipe><span>locked</span></div>
      </div>,
    );
    const { rerender, unmount } = renderHook(
      ({ section, enabled }: { section: never; enabled: boolean }) => useSwipeTabs(section, onNavigate, enabled),
      { initialProps: { section: 'fast' as never, enabled: true } },
    );
    for (const el of container.querySelectorAll('input, [role="dialog"] span, .leaflet-container span, .overflow-x-auto span, [data-no-swipe] span')) {
      swipe(el);
    }
    expect(onNavigate).not.toHaveBeenCalled();
    swipe(window); // plain swipe still works from fast
    expect(onNavigate).toHaveBeenCalledWith('checklist');
    onNavigate.mockClear();
    rerender({ section: 'map' as never, enabled: true });
    swipe(window, 100, 300);
    rerender({ section: 'fast' as never, enabled: false });
    swipe(window);
    expect(onNavigate).not.toHaveBeenCalled();
    rerender({ section: 'fast' as never, enabled: true });
    unmount();
    swipe(window);
    expect(onNavigate).not.toHaveBeenCalled();
  });
});
