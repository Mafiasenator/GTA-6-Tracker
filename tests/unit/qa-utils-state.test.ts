/**
 * QA Area A — stateful/domain utils.
 * Covers: storage, guestStorage, swrCache, merge, sync, progress, focus,
 * coach, nextPack, playPlus, fastQueue, fastScheduler, deadlinePlan.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHECKLIST_ITEMS, CHECKLIST_MAP } from '../../src/data/checklist';
import { TROPHIES } from '../../src/data/trophies';
import type { ChecklistItem, MapPin, TrackerState } from '../../src/types';
import {
  analyseCoach, EMPTY_COACH_MEMORY, fatigueFromHistory, loadCoachMemory,
  recordCoachCompletion, recordCoachSkip, saveCoachMemory, type CoachMemory,
} from '../../src/utils/coach';
import {
  chapterPace, computeDeadlinePlan, daysLeftToDeadline, deadlinePhase,
  DEFAULT_DEADLINE_DATE, DEFAULT_DEADLINE_HOURS, DEFAULT_PLAN_START, PHASE_LABEL,
  sortDeadlineTrophies, todayStatus, TOTAL_MAP_PINS, totalChunksRemaining,
  type DeadlinePlan,
} from '../../src/utils/deadlinePlan';
import { buildFastTaskQueue, groupFastQueue, type FastFilterOptions, type FastTaskEntry } from '../../src/utils/fastQueue';
import {
  activityKind, burnoutMeter, CHUNK_CAPS_BY_MOOD, chunkCap, chunkForTask, dailySeed,
  FAST_SKIP_COOLDOWN_STEPS, pickNextChunk, previewMix, recentSkipPenalty, seededRng,
  skipCooldownUntil, type ActivityKind, type FastHistoryEntry, type FastIntensity,
} from '../../src/utils/fastScheduler';
import {
  focusMode, isPlatinumFocus, isPlatinumPin, platinumChecklistIds, platinumStats,
  ROADMAP_STAGE_LABEL, roadmapStage, sortRoadmap,
} from '../../src/utils/focus';
import {
  clearGuestState, GUEST_STORAGE_KEY, hasMeaningfulProgress, readGuestState, writeGuestState,
} from '../../src/utils/guestStorage';
import { mergeTrackerStates, statesHaveProgressDiff, summarizeState } from '../../src/utils/merge';
import {
  backupReminderDue, BACKUP_REMINDER_DAYS, chapterRoadmap, clusterBadgeRadius,
  compareWithFriend, shouldClusterPins,
} from '../../src/utils/nextPack';
import {
  categoryProgress, characterSummary, characterTag, dailyChallenge, decodeTransferCode,
  encodeTransferCode, heatmapCells, missableWarnings, moneySummary, nearlyDoneItems,
  nearestRoute, parseVoiceCommand, trophyForChecklist, trophyProximity,
} from '../../src/utils/playPlus';
import {
  computeAnalytics, computeAnalyticsMemoized, getChecklistItemFraction, isPlatinumReady,
  PLATINUM_TROPHY_ID, type TrackerAnalytics,
} from '../../src/utils/progress';
import {
  createInitialState, exportStateAsJson, sanitizeAndMergeState, sanitizeCustomPins,
  sanitizePinOverrides, SCHEMA_VERSION, STORAGE_KEY, validateBackupJson,
} from '../../src/utils/storage';
import { clearSwrCache, readSwrCache, writeSwrCache } from '../../src/utils/swrCache';
import { applyChecklistToTrophySync, AUTO_SYNC_RULES } from '../../src/utils/sync';

beforeEach(() => localStorage.clear());
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); localStorage.clear(); });

const pin = (over: Partial<MapPin> = {}): MapPin => ({
  id: 'p1', title: 'Pin', category: 'vault', x: 100, y: 200, ...over,
});

function task(id: string, over: Partial<FastTaskEntry> = {}, itemOver: Partial<ChecklistItem> = {}): FastTaskEntry {
  const item = { ...CHECKLIST_MAP[id], ...itemOver };
  const current = over.current ?? 0;
  return {
    item, current,
    remainingFraction: Math.max(0, 1 - current / item.requiredCount),
    remainingCount: Math.max(0, item.requiredCount - current),
    gainPercent: item.weightPercent,
    tags: [], primaryRegion: item.regions[0] ?? 'Statewide', proximity: 1,
    linkedPin: null, ...over,
  };
}
const hist = (kind: ActivityKind, category = 'Robberies', at = 0, itemId = 'x'): FastHistoryEntry =>
  ({ itemId, category, kind, gainPercent: 0.5, at });

/* ----------------------------------------------------------------- storage */
describe('storage: createInitialState', () => {
  it('blank state covers every trophy/checklist id exactly once with defaults', () => {
    const s = createInitialState();
    expect(s.schemaVersion).toBe(SCHEMA_VERSION);
    expect(STORAGE_KEY).toBe('gta6_platinum_tracker_v1');
    expect(Object.keys(s.trophies).sort()).toEqual(TROPHIES.map((t) => t.id).sort());
    expect(Object.keys(s.checklist).sort()).toEqual(CHECKLIST_ITEMS.map((c) => c.id).sort());
    for (const t of TROPHIES) {
      expect(s.trophies[t.id]).toMatchObject({ status: 'not_started', unlocked: false, note: '' });
      expect(s.trophies[t.id].currentCount).toBe(t.targetCount ? 0 : undefined);
    }
    for (const c of CHECKLIST_ITEMS) {
      expect(s.checklist[c.id]).toEqual(
        { current: 0, completed: false, subChecked: [], customStatus: 'default', note: '' });
    }
    expect(s.settings).toMatchObject({
      theme: 'system', spoilerFree: true, focusMode: 'completion', currentChapter: 1,
      deadlineDate: '2027-01-03', deadlineHoursPerDay: 7, autoSyncEnabled: true,
    });
    expect(s.wainkCounts).toEqual({ landmarks: 0, curiosities: 0, sculptures: 0, billboards: 0, tags: 0 });
    expect(s.fastCurrentRegion).toBe('Leonida Keys');
    expect(Number.isNaN(Date.parse(s.lastSavedAt))).toBe(false);
    // Two calls are independent objects (no shared mutable arrays).
    const s2 = createInitialState();
    s.hiddenPinIds.push('x'); s.checklist['vaults-hit'].subChecked.push('y');
    expect(s2.hiddenPinIds).toEqual([]);
    expect(s2.checklist['vaults-hit'].subChecked).toEqual([]);
  });
});

describe('storage: sanitizeAndMergeState', () => {
  it('rejects non-objects, bad schema versions, missing sections', () => {
    for (const bad of [null, undefined, 42, 'x', true]) {
      expect(() => sanitizeAndMergeState(bad)).toThrow(/Invalid backup/);
    }
    for (const v of [0, -1, 11, 1.5, NaN, '1']) {
      expect(() => sanitizeAndMergeState({ schemaVersion: v, checklist: {} })).toThrow(/unsupported/);
    }
    expect(() => sanitizeAndMergeState({ schemaVersion: 1 })).toThrow(/unsupported/);
    expect(sanitizeAndMergeState({ schemaVersion: 10, trophies: {} }).schemaVersion).toBe(1);
    expect(sanitizeAndMergeState({ schemaVersion: 1, checklist: {} }).checklist['vaults-hit'].current).toBe(0);
  });

  it('settings: every field validated/clamped, junk falls back to defaults', () => {
    const s = sanitizeAndMergeState({
      schemaVersion: 1, checklist: {},
      settings: {
        theme: 'neon', visualTheme: 'bogus', spoilerFree: 'yes', compactMode: true,
        focusMode: 'platinum', coachEnabled: false, currentChapter: 99,
        manualSavesCreated: ['a', 5, 'b'.repeat(200)], celebrationsEnabled: false,
        autoSyncEnabled: false, soundEnabled: false, fontSize: 'xxl',
        vibrationEnabled: false, backupReminderEnabled: false, deadlinePlanEnabled: false,
        deadlineDate: '28/12/2026', deadlineHoursPerDay: 99, highContrast: true,
        reducedTransparency: true, onboardingCompleted: true, lastExportedAt: 'junk',
      },
    });
    expect(s.settings.theme).toBe('system');
    expect(s.settings.compactMode).toBe(true);
    expect(s.settings.focusMode).toBe('platinum');
    expect(s.settings.coachEnabled).toBe(false);
    expect(s.settings.currentChapter).toBe(1);
    expect(s.settings.manualSavesCreated).toEqual(['a', 'b'.repeat(80)]);
    expect(s.settings.fontSize).toBe('md');
    expect(s.settings.deadlineDate).toBe('2027-01-03');
    expect(s.settings.deadlineHoursPerDay).toBe(16);
    expect(s.settings.lastExportedAt).toBeUndefined();
    const lo = sanitizeAndMergeState({
      schemaVersion: 1, checklist: {},
      settings: { currentChapter: 0, deadlineHoursPerDay: 0.2, deadlineDate: '2027-02-01', fontSize: 'xl' },
    });
    expect(lo.settings.currentChapter).toBe(0);
    expect(lo.settings.deadlineHoursPerDay).toBe(1);
    expect(lo.settings.deadlineDate).toBe('2027-02-01');
    expect(lo.settings.fontSize).toBe('xl');
    const frac = sanitizeAndMergeState({
      schemaVersion: 1, checklist: {}, settings: { currentChapter: 2.5 },
    });
    expect(frac.settings.currentChapter).toBe(1);
  });

  it('trophies/checklist: clamps, unknown ids dropped, notes capped, XSS kept as text', () => {
    const s = sanitizeAndMergeState({
      schemaVersion: 1,
      trophies: {
        'top-fun': {
          status: 'bogus', unlocked: true, currentCount: 9999,
          subChecked: ['a', 7, 'b'], unlockedAt: '2026-12-01T00:00:00Z',
          note: '<script>alert(1)</script>', spoilerRevealed: 1,
        },
        'not-a-trophy': { unlocked: true },
      },
      checklist: {
        'vaults-hit': {
          current: 999, completed: false, subChecked: ['v1', null],
          customStatus: 'pinned', note: 'n'.repeat(5000), updatedAt: 'bad',
        },
        'main-story': { current: -5, completed: false, subChecked: 'nope', customStatus: 'weird' },
        'ghost-item': { current: 5, completed: true },
      },
    });
    expect(s.trophies['top-fun']).toMatchObject({
      status: 'completed', unlocked: true, currentCount: 14, subChecked: ['a', 'b'],
      note: '<script>alert(1)</script>', spoilerRevealed: true,
    });
    expect('not-a-trophy' in s.trophies).toBe(false);
    expect(s.checklist['vaults-hit'].current).toBe(8); // clamped to requiredCount
    expect(s.checklist['vaults-hit'].completed).toBe(true); // current >= required
    expect(s.checklist['vaults-hit'].subChecked).toEqual(['v1']);
    expect(s.checklist['vaults-hit'].note).toHaveLength(2000);
    expect(s.checklist['vaults-hit'].updatedAt).toBeUndefined();
    expect(s.checklist['main-story']).toMatchObject({ current: 0, completed: false, subChecked: [], customStatus: 'default' });
    expect('ghost-item' in s.checklist).toBe(false);
    // Non-finite counts fall back instead of poisoning state.
    const inf = sanitizeAndMergeState({
      schemaVersion: 1,
      checklist: { 'vaults-hit': { current: Infinity, completed: false, subChecked: [], note: '' } },
      trophies: { 'top-fun': { status: 'in_progress', unlocked: false, currentCount: NaN, note: '' } },
    });
    expect(inf.checklist['vaults-hit'].current).toBe(0);
    expect(inf.trophies['top-fun'].currentCount).toBe(0);
  });

  it('collections: history/journal/matrices/waink/progress/session sanitised', () => {
    const s = sanitizeAndMergeState({
      schemaVersion: 1, checklist: {},
      bookmarkedGuideIds: ['g1', 3, 'g2'],
      history: [
        { id: 'h1', timestamp: '2026-01-01T00:00:00Z', type: 'checklist', title: 'A', detail: '' },
        { id: 9, title: 'bad' }, null, 'junk',
      ],
      journal: [
        { id: 'j1', createdAt: '2026-01-01T00:00:00Z', chapter: 1, title: 'T', body: 'B', tags: [],
          imageDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=', pinId: 'p'.repeat(300) },
        { id: 'j2', createdAt: '2026-01-02T00:00:00Z', chapter: 1, title: 'T2', body: '', tags: [],
          imageDataUrl: 'data:image/jpeg;base64,abcd' },
        { title: 'no id' },
      ],
      droneMatrix: { 'tf-1-1': true, 'tf-1-2': false, 'tf-1-3': 'yes', ['__proto__']: true },
      shootingMatrix: { 'sr-g-3pt-1': true },
      wainkCounts: { landmarks: 9999, curiosities: -3, sculptures: 2.6, billboards: 'x', tags: 15, evil: 5 },
      progressHistory: [
        { timestamp: '2026-01-01T00:00:00Z', storyPercent: 10, trophiesUnlocked: 2 },
        { timestamp: 5, storyPercent: 10, trophiesUnlocked: 2 },
        { timestamp: '2026-01-02T00:00:00Z', storyPercent: NaN, trophiesUnlocked: 2 },
      ],
      completedRegions: ['keys', 4],
      session: { activeStartedAt: 5, startStoryPercent: 12, focusChecklistIds: ['vaults-hit', 2] },
      hiddenPinIds: ['a', 1, 'b'],
      snoozedTaskIds: ['vaults-hit', 'vaults-hit', 'ghost', 3],
      fastCurrentRegion: 'Vice City',
      lastSavedAt: '2026-12-01T10:00:00Z',
    });
    expect(s.bookmarkedGuideIds).toEqual(['g1', 'g2']);
    expect(s.history.map((h) => h.id)).toEqual(['h1']);
    expect(s.journal).toHaveLength(2);
    expect(s.journal[0].imageDataUrl).toBeUndefined(); // svg proof rejected
    expect(s.journal[0].pinId).toHaveLength(120);
    expect(s.journal[1].imageDataUrl).toBe('data:image/jpeg;base64,abcd');
    expect(s.droneMatrix).toEqual({ 'tf-1-1': true });
    expect(s.shootingMatrix).toEqual({ 'sr-g-3pt-1': true });
    expect(s.wainkCounts).toEqual({ landmarks: 1000, curiosities: 0, sculptures: 3, billboards: 0, tags: 15 });
    expect(s.progressHistory).toHaveLength(1);
    expect(s.completedRegions).toEqual(['keys']);
    expect(s.session).toMatchObject({ startStoryPercent: 12, focusChecklistIds: ['vaults-hit'] });
    expect(s.session.activeStartedAt).toBeUndefined();
    expect(s.hiddenPinIds).toEqual(['a', 'b']);
    expect(s.snoozedTaskIds).toEqual(['vaults-hit']);
    expect(s.fastCurrentRegion).toBe('Vice City');
    expect(s.lastSavedAt).toBe('2026-12-01T10:00:00Z');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('prototype-pollution keys in matrices/overrides never pollute Object.prototype', () => {
    const raw = JSON.parse('{"schemaVersion":1,"checklist":{},'
      + '"droneMatrix":{"__proto__":{"polluted":1},"constructor":true},'
      + '"pinOverrides":{"__proto__":{"x":1,"y":2},"ok":{"x":3,"y":4}}}');
    const s = sanitizeAndMergeState(raw);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(s.pinOverrides).toEqual({ ok: { x: 3, y: 4 } });
  });

  // BUG: several collections are uncapped/unvalidated (checklist subChecked,
  // bookmarkedGuideIds, completedRegions, journal free-form fields) unlike
  // their trophy/history counterparts — a hostile backup bloats state/cloud.
  it.fails('BUG sanitize: checklist subChecked/bookmarks/journal fields are capped like trophies', () => {
    const s = sanitizeAndMergeState({
      schemaVersion: 1,
      checklist: { 'vaults-hit': { current: 0, completed: false, note: '',
        subChecked: Array.from({ length: 5000 }, (_, i) => `s${i}`) } },
      bookmarkedGuideIds: Array.from({ length: 5000 }, (_, i) => `g${i}`),
      journal: [{ id: 'j', createdAt: '2026-01-01T00:00:00Z', chapter: 1, title: 'T',
        body: 'x'.repeat(100000), tags: 'not-array', evilField: 'kept?' }],
    });
    expect(s.checklist['vaults-hit'].subChecked.length).toBeLessThanOrEqual(120);
    expect(s.bookmarkedGuideIds.length).toBeLessThanOrEqual(200);
    expect(s.journal[0].body.length).toBeLessThanOrEqual(10000);
    expect('evilField' in s.journal[0]).toBe(false);
  });
});

describe('storage: sanitizeCustomPins / sanitizePinOverrides', () => {
  it('custom pins: shape/category/colour/icon/scale/coords normalised, junk dropped', () => {
    expect(sanitizeCustomPins('nope')).toEqual([]);
    expect(sanitizeCustomPins(null)).toEqual([]);
    const out = sanitizeCustomPins([
      null, 42, { id: ' ', title: 'x', x: 1, y: 1 }, { id: 'a', title: ' ', x: 1, y: 1 },
      { id: 'b', title: 'B', x: NaN, y: 1 }, { id: 'c', title: 'C', x: 1, y: Infinity },
      { id: 'ok', title: '  Spot 🏝️ ', category: 'vault', x: -50, y: 5000,
        notes: 'n'.repeat(2000), region: 'r'.repeat(200), icon: 'i'.repeat(100),
        color: ' #a1B2c3 ', shape: 'diamond', scale: 99 },
      { id: 'bad-cat', title: 'D', category: 'evil', x: 10, y: 10, color: 'red;}</style>',
        shape: 'star', scale: 'big' },
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({
      id: 'ok', title: 'Spot 🏝️', category: 'vault', x: 0, y: 1024,
      color: '#a1B2c3', shape: 'diamond', scale: 2, isCustom: true,
    });
    expect(out[0].notes).toHaveLength(1000);
    expect(out[0].region).toHaveLength(80);
    expect(out[0].icon).toHaveLength(32);
    expect(out[1]).toMatchObject({ category: 'custom', shape: 'circle', scale: 1 });
    expect(out[1].color).toBeUndefined();
    const many = sanitizeCustomPins(Array.from({ length: 600 }, (_, i) =>
      ({ id: `p${i}`, title: 'T', x: 1, y: 1 })));
    expect(many).toHaveLength(500);
  });

  it('pin overrides: clamps, drops non-finite/dangerous keys, caps at 500', () => {
    expect(sanitizePinOverrides(null)).toEqual({});
    expect(sanitizePinOverrides([])).toEqual({});
    expect(sanitizePinOverrides('x')).toEqual({});
    const out = sanitizePinOverrides({
      a: { x: -1, y: 9999 }, b: { x: NaN, y: 1 }, c: 'junk', d: { x: 1 },
      constructor: { x: 1, y: 1 }, prototype: { x: 1, y: 1 },
    });
    expect(out).toEqual({ a: { x: 0, y: 1024 } });
  });
});

describe('storage: validateBackupJson + exportStateAsJson', () => {
  it('accepts real backups with summary; rejects wrong files without throwing', () => {
    const s = createInitialState();
    s.checklist['vaults-hit'].completed = true;
    s.trophies['top-fun'].unlocked = true;
    const ok = validateBackupJson(JSON.stringify(s));
    expect(ok.valid).toBe(true);
    expect(ok.summary).toMatchObject({ trophies: 1, checklist: 1, journal: 0 });
    for (const bad of ['', '{oops', '[]', 'null', '42', '"text"',
      '{"foo":1}', '{"schemaVersion":1}', '{"checklist":{}}',
      '{"schemaVersion":99,"checklist":{},"trophies":{}}']) {
      const r = validateBackupJson(bad);
      expect(r.valid).toBe(false);
      expect(r.error).toBeTruthy();
      expect(r.state).toBeUndefined();
    }
    // Unicode/XSS note content round-trips as inert text.
    s.checklist['vaults-hit'].note = '<img src=x onerror=alert(1)> 🏝️';
    expect(validateBackupJson(JSON.stringify(s)).state?.checklist['vaults-hit'].note)
      .toContain('onerror');
  });

  it('exportStateAsJson downloads a dated JSON blob and revokes the URL', () => {
    const create = vi.fn(() => 'blob:export');
    const revoke = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    exportStateAsJson(createInitialState());
    expect(create).toHaveBeenCalledTimes(1);
    const blob = create.mock.calls[0][0] as Blob;
    expect(blob.type).toBe('application/json');
    expect(click).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith('blob:export');
    expect(document.querySelector('a[download]')).toBeNull(); // anchor cleaned up
    vi.unstubAllGlobals();
  });
});

/* ------------------------------------------------------- guestStorage/swr */
describe('guestStorage + swrCache', () => {
  it('guest round-trip, corrupt/absent -> null, clear', () => {
    expect(readGuestState()).toBeNull();
    const s = createInitialState();
    s.checklist['vaults-hit'].current = 3;
    expect(writeGuestState(s)).toBeNull();
    expect(localStorage.getItem(GUEST_STORAGE_KEY)).toContain('vaults-hit');
    expect(readGuestState()?.checklist['vaults-hit'].current).toBe(3);
    localStorage.setItem(GUEST_STORAGE_KEY, '{corrupt');
    expect(readGuestState()).toBeNull();
    localStorage.setItem(GUEST_STORAGE_KEY, '{"schemaVersion":99,"checklist":{}}');
    expect(readGuestState()).toBeNull();
    writeGuestState(s);
    clearGuestState();
    expect(readGuestState()).toBeNull();
  });

  it('guest write quota failure returns message; read/clear throw-safety', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(writeGuestState(createInitialState())).toContain('Quota');
    vi.restoreAllMocks();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(readGuestState()).toBeNull();
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('denied'); });
    expect(() => clearGuestState()).not.toThrow();
  });

  it('hasMeaningfulProgress: every signal branch, fresh state is empty', () => {
    expect(hasMeaningfulProgress(createInitialState())).toBe(false);
    const cases: ((s: TrackerState) => void)[] = [
      (s) => { s.checklist['vaults-hit'].current = 1; },
      (s) => { s.checklist['vaults-hit'].completed = true; },
      (s) => { s.checklist['vaults-hit'].subChecked = ['x']; },
      (s) => { s.checklist['vaults-hit'].note = ' hi '; },
      (s) => { s.trophies['top-fun'].unlocked = true; },
      (s) => { s.trophies['top-fun'].status = 'in_progress'; },
      (s) => { s.trophies['top-fun'].currentCount = 1; },
      (s) => { s.trophies['top-fun'].note = 'n'; },
      (s) => { s.journal = [{ id: 'j', createdAt: '', chapter: 1, title: 't', body: '', tags: [] }]; },
      (s) => { s.customPins = [pin()]; },
      (s) => { s.bookmarkedGuideIds = ['g']; },
      (s) => { s.completedRegions = ['keys']; },
      (s) => { s.droneMatrix = { 'tf-1-1': true }; },
      (s) => { s.shootingMatrix = { a: true }; },
      (s) => { s.wainkCounts.landmarks = 1; },
    ];
    for (const mutate of cases) {
      const s = createInitialState();
      mutate(s);
      expect(hasMeaningfulProgress(s)).toBe(true);
    }
    const whitespace = createInitialState();
    whitespace.checklist['vaults-hit'].note = '   ';
    expect(hasMeaningfulProgress(whitespace)).toBe(false);
  });

  it('swr: uid isolation, corrupt payload, clear variants, empty uid, quota', () => {
    expect(readSwrCache()).toBeNull();
    const s = createInitialState();
    s.checklist['vaults-hit'].current = 2;
    writeSwrCache('', s); // empty uid is a no-op
    expect(readSwrCache()).toBeNull();
    writeSwrCache('uid-a', s);
    expect(readSwrCache()?.uid).toBe('uid-a');
    expect(readSwrCache()?.state.checklist['vaults-hit'].current).toBe(2);
    writeSwrCache('uid-b', createInitialState());
    expect(readSwrCache()?.uid).toBe('uid-b'); // last uid wins
    clearSwrCache('uid-b');
    expect(readSwrCache()).toBeNull();
    writeSwrCache('uid-a', s);
    clearSwrCache(); // clears via stored uid
    expect(readSwrCache()).toBeNull();
    writeSwrCache('uid-a', s);
    localStorage.setItem('gta6_swr_state_v1:uid-a', '{corrupt');
    expect(readSwrCache()).toBeNull();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(() => writeSwrCache('uid-a', s)).not.toThrow();
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('denied'); });
    expect(() => clearSwrCache('uid-a')).not.toThrow();
  });
});

/* ------------------------------------------------------------------- merge */
describe('merge', () => {
  it('summarizeState mirrors analytics + counts', () => {
    const s = createInitialState();
    s.checklist['main-story'].current = 91;
    s.checklist['main-story'].completed = true;
    s.journal = [{ id: 'j', createdAt: '', chapter: 1, title: 't', body: '', tags: [] }];
    s.customPins = [pin()];
    const sum = summarizeState(s);
    expect(sum.storyPercent).toBe(50); // main story weight
    expect(sum.checklistDone).toBe(1);
    expect(sum.journalCount).toBe(1);
    expect(sum.customPinCount).toBe(1);
    expect(sum.savedAt).toBe(s.lastSavedAt);
  });

  it('statesHaveProgressDiff: identical false; each compared field true', () => {
    const a = createInitialState();
    expect(statesHaveProgressDiff(a, createInitialState())).toBe(false);
    const diffs: ((s: TrackerState) => void)[] = [
      (s) => { s.checklist['vaults-hit'].current = 1; },
      (s) => { s.checklist['vaults-hit'].completed = true; },
      (s) => { s.checklist['vaults-hit'].subChecked = ['x']; },
      (s) => { s.checklist['vaults-hit'].note = 'n'; },
      (s) => { s.trophies['top-fun'].unlocked = true; },
      (s) => { s.trophies['top-fun'].status = 'in_progress'; },
      (s) => { s.trophies['top-fun'].currentCount = 3; },
      (s) => { s.trophies['top-fun'].note = 'n'; },
      (s) => { s.journal = [{ id: 'j', createdAt: '', chapter: 1, title: 't', body: '', tags: [] }]; },
      (s) => { s.customPins = [pin()]; },
      (s) => { s.droneMatrix = { a: true }; },
      (s) => { s.shootingMatrix = { a: true }; },
      (s) => { s.wainkCounts.tags = 2; },
    ];
    for (const mutate of diffs) {
      const b = createInitialState();
      mutate(b);
      expect(statesHaveProgressDiff(a, b)).toBe(true);
    }
    // Timestamp/settings-only differences are not progress diffs.
    const c = createInitialState();
    c.lastSavedAt = '2030-01-01T00:00:00Z';
    c.settings.theme = 'dark';
    expect(statesHaveProgressDiff(a, c)).toBe(false);
  });

  // BUG: found-pin progress (hiddenPinIds), bookmarks, completed regions and
  // same-length content changes are invisible to the diff, so a guest save
  // differing only there can be treated as "no difference" on sign-in.
  it.fails('BUG statesHaveProgressDiff: hiddenPinIds-only difference is detected', () => {
    const a = createInitialState();
    const b = createInitialState();
    b.hiddenPinIds = ['pin-1', 'pin-2'];
    expect(statesHaveProgressDiff(a, b)).toBe(true);
    const c = createInitialState();
    c.completedRegions = ['keys'];
    expect(statesHaveProgressDiff(a, c)).toBe(true);
  });

  it('merge: max counters, OR unlocks, union sets, note concat, newer settings', () => {
    const cloud = createInitialState();
    cloud.lastSavedAt = '2026-12-01T00:00:00Z';
    cloud.checklist['vaults-hit'] = { current: 5, completed: false, subChecked: ['a'], customStatus: 'pinned', note: 'cloud note' };
    cloud.trophies['top-fun'] = { status: 'in_progress', unlocked: false, currentCount: 9, subChecked: [], note: '', spoilerRevealed: false };
    cloud.hiddenPinIds = ['p1', 'p2'];
    cloud.settings.currentChapter = 3;
    cloud.settings.theme = 'dark';
    const guest = createInitialState();
    guest.lastSavedAt = '2026-12-02T00:00:00Z';
    guest.checklist['vaults-hit'] = { current: 8, completed: false, subChecked: ['b', 'a'], customStatus: 'default', note: 'guest note' };
    guest.trophies['top-fun'] = { status: 'completed', unlocked: true, currentCount: 14, subChecked: [], note: '', spoilerRevealed: true, unlockedAt: '2026-12-02T00:00:00Z' };
    guest.hiddenPinIds = ['p2', 'p3'];
    guest.checklist['drone-time-trials'].subChecked =
      Array.from({ length: 14 }, (_, i) => `tf-${i + 1}`);
    guest.settings.currentChapter = 2;
    guest.settings.theme = 'light';
    const m = mergeTrackerStates(cloud, guest);
    expect(m.checklist['vaults-hit'].current).toBe(8);
    expect(m.checklist['vaults-hit'].completed).toBe(true);
    expect(m.checklist['vaults-hit'].subChecked.sort()).toEqual(['a', 'b']);
    expect(m.checklist['vaults-hit'].note).toBe('cloud note\n---\nguest note');
    expect(m.trophies['top-fun']).toMatchObject({ unlocked: true, status: 'completed', currentCount: 14, spoilerRevealed: true });
    expect(m.hiddenPinIds.sort()).toEqual(['p1', 'p2', 'p3']);
    expect(m.settings.currentChapter).toBe(3); // max chapter
    expect(m.settings.theme).toBe('light'); // newer state's settings
    expect(m.schemaVersion).toBe(1);
    // Inputs are not mutated.
    expect(cloud.checklist['vaults-hit'].current).toBe(5);
    expect(guest.hiddenPinIds).toEqual(['p2', 'p3']);
  });

  it('merge: journal/history/customPins dedupe by id (newer wins), caps, sorting', () => {
    const cloud = createInitialState();
    cloud.lastSavedAt = '2026-12-01T00:00:00Z';
    cloud.journal = [{ id: 'j1', createdAt: '2026-01-01T00:00:00Z', chapter: 1, title: 'old', body: '', tags: [] }];
    cloud.customPins = [pin({ id: 'cp1', title: 'old' })];
    cloud.progressHistory = [{ timestamp: '2026-01-01T00:00:00Z', storyPercent: 1, trophiesUnlocked: 0 }];
    const guest = createInitialState();
    guest.lastSavedAt = '2026-12-03T00:00:00Z';
    guest.journal = [
      { id: 'j1', createdAt: '2026-01-01T00:00:00Z', chapter: 1, title: 'new', body: '', tags: [] },
      { id: 'j2', createdAt: '2026-02-01T00:00:00Z', chapter: 1, title: 'later', body: '', tags: [] },
    ];
    guest.customPins = [pin({ id: 'cp1', title: 'new' }), pin({ id: 'cp2' })];
    guest.progressHistory = [
      { timestamp: '2026-01-01T00:00:00Z', storyPercent: 5, trophiesUnlocked: 1 },
      { timestamp: '2026-02-01T00:00:00Z', storyPercent: 9, trophiesUnlocked: 2 },
    ];
    const m = mergeTrackerStates(cloud, guest);
    expect(m.journal.map((j) => j.id)).toEqual(['j2', 'j1']); // newest first
    expect(m.journal.find((j) => j.id === 'j1')?.title).toBe('new');
    expect(m.customPins.find((p) => p.id === 'cp1')?.title).toBe('new');
    expect(m.customPins).toHaveLength(2);
    expect(m.progressHistory).toEqual([
      { timestamp: '2026-01-01T00:00:00Z', storyPercent: 5, trophiesUnlocked: 1 },
      { timestamp: '2026-02-01T00:00:00Z', storyPercent: 9, trophiesUnlocked: 2 },
    ]);
    // Equal timestamps: cloud is "newer" (guest must be strictly later).
    const eq = mergeTrackerStates(cloud, { ...guest, lastSavedAt: cloud.lastSavedAt });
    expect(eq.journal.find((j) => j.id === 'j1')?.title).toBe('old');
  });

  it('merge: matrices/waink union-max, pinOverrides newer wins, platinum completion', () => {
    const a = createInitialState();
    a.droneMatrix = { 'tf-1-1': true };
    a.wainkCounts.landmarks = 10;
    a.pinOverrides = { p: { x: 1, y: 1 } };
    a.lastSavedAt = '2026-12-01T00:00:00Z';
    const b = createInitialState();
    b.shootingMatrix = { s: true };
    b.wainkCounts.landmarks = 4;
    b.wainkCounts.tags = 7;
    b.pinOverrides = { p: { x: 9, y: 9 } };
    b.lastSavedAt = '2026-12-02T00:00:00Z';
    for (const t of TROPHIES) if (t.id !== PLATINUM_TROPHY_ID) b.trophies[t.id].unlocked = true;
    const m = mergeTrackerStates(a, b);
    expect(m.droneMatrix).toEqual({ 'tf-1-1': true });
    expect(m.shootingMatrix).toEqual({ s: true });
    expect(m.wainkCounts.landmarks).toBe(10);
    expect(m.wainkCounts.tags).toBe(7);
    expect(m.pinOverrides.p).toEqual({ x: 9, y: 9 });
    expect(m.trophies[PLATINUM_TROPHY_ID].unlocked).toBe(true);
  });

  // BUG: re-merging an already-merged state with one side re-concatenates
  // notes ("a\n---\nb\n---\nb"), so repeated sign-in merges grow notes.
  it.fails('BUG merge: note merge is idempotent', () => {
    const a = createInitialState();
    a.checklist['vaults-hit'].note = 'alpha';
    const b = createInitialState();
    b.checklist['vaults-hit'].note = 'beta';
    const once = mergeTrackerStates(a, b);
    const twice = mergeTrackerStates(once, b);
    expect(twice.checklist['vaults-hit'].note).toBe(once.checklist['vaults-hit'].note);
  });
});

/* -------------------------------------------------------------------- sync */
describe('sync', () => {
  it('rules reference real checklist/trophy ids with sane targets', () => {
    expect(AUTO_SYNC_RULES.length).toBeGreaterThanOrEqual(10);
    for (const r of AUTO_SYNC_RULES) {
      expect(CHECKLIST_MAP[r.checklistId], r.checklistId).toBeDefined();
      expect(TROPHIES.some((t) => t.id === r.trophyId), r.trophyId).toBe(true);
      expect(r.target).toBeGreaterThan(0);
      expect(r.target).toBeLessThanOrEqual(CHECKLIST_MAP[r.checklistId].requiredCount);
      expect(r.label.length).toBeGreaterThan(3);
    }
    expect(new Set(AUTO_SYNC_RULES.map((r) => r.trophyId)).size).toBe(AUTO_SYNC_RULES.length);
  });

  it('partial progress updates counts/status without unlocking; full unlocks once', () => {
    const s = createInitialState();
    s.checklist['vaults-hit'].current = 3;
    const r1 = applyChecklistToTrophySync(s);
    expect(r1.next.trophies['maximum-withdrawal']).toMatchObject(
      { currentCount: 3, status: 'in_progress', unlocked: false });
    expect(r1.unlockedNames).toEqual([]);
    expect(r1.updatedCounts).toBeGreaterThanOrEqual(1);
    s.checklist['vaults-hit'].current = 8;
    const r2 = applyChecklistToTrophySync(s);
    expect(r2.next.trophies['maximum-withdrawal'].unlocked).toBe(true);
    expect(r2.next.trophies['maximum-withdrawal'].currentCount).toBe(5); // capped at target
    expect(r2.unlockedNames).toContain('Maximum Withdrawal');
    expect(r2.next.trophies['maximum-withdrawal'].unlockedAt).toBeTruthy();
    // Idempotent: syncing the synced state unlocks nothing new.
    const r3 = applyChecklistToTrophySync(r2.next);
    expect(r3.unlockedNames).toEqual([]);
    // Input state untouched.
    expect(s.trophies['maximum-withdrawal'].unlocked).toBe(false);
  });

  it('drone vans (tf- prefix), gang ops (gang- prefix), 35/35 A Long Road', () => {
    const s = createInitialState();
    s.checklist['drone-time-trials'].subChecked =
      Array.from({ length: 14 }, (_, i) => `tf-${i + 1}`).concat(['other-1']);
    s.checklist['gang-operations'].subChecked =
      Array.from({ length: 8 }, (_, i) => `gang-${i}`);
    const r = applyChecklistToTrophySync(s);
    expect(r.next.trophies['top-fun']).toMatchObject({ unlocked: true, currentCount: 14 });
    expect(r.unlockedNames).toContain('Top Fun');
    expect(r.next.trophies['pest-control']).toMatchObject({ unlocked: false, currentCount: 8 });
    const full = createInitialState();
    for (const c of CHECKLIST_ITEMS) full.checklist[c.id].completed = true;
    const rFull = applyChecklistToTrophySync(full);
    expect(rFull.next.trophies['a-long-road']).toMatchObject(
      { unlocked: true, currentCount: 35, status: 'completed' });
    expect(rFull.unlockedNames).toContain('A Long Road');
    const partial = createInitialState();
    partial.checklist['main-story'].completed = true;
    const rP = applyChecklistToTrophySync(partial);
    expect(rP.next.trophies['a-long-road']).toMatchObject(
      { unlocked: false, currentCount: 1, status: 'in_progress' });
  });

  it('missing checklist/trophy entries are skipped, never throw', () => {
    const s = createInitialState();
    delete (s.checklist as Record<string, unknown>)['vaults-hit'];
    delete (s.trophies as Record<string, unknown>)['maximum-withdrawal'];
    expect(() => applyChecklistToTrophySync(s)).not.toThrow();
  });

  // BUG: sync mirrors checklist counts onto already-unlocked trophies, so a
  // manually unlocked trophy's count regresses (5 -> 2) on the next sync.
  it.fails('BUG sync: unlocked trophy count does not regress to checklist count', () => {
    const s = createInitialState();
    s.trophies['maximum-withdrawal'] = {
      status: 'completed', unlocked: true, currentCount: 5, note: '', spoilerRevealed: false,
    };
    s.checklist['vaults-hit'].current = 2;
    const r = applyChecklistToTrophySync(s);
    expect(r.next.trophies['maximum-withdrawal'].currentCount).toBe(5);
    expect(r.next.trophies['maximum-withdrawal'].unlocked).toBe(true);
  });

  // BUG (via merge): merge runs auto-sync, and the drone/gang branches derive
  // counts solely from checklist subChecked — a merged Top Fun at 14/14 with
  // no drone sub-items checked is written back to 0.
  it.fails('BUG merge+sync: Top Fun count survives merge without drone sub-items', () => {
    const a = createInitialState();
    a.trophies['top-fun'] = { status: 'completed', unlocked: true, currentCount: 14, note: '', spoilerRevealed: false };
    const m = mergeTrackerStates(a, createInitialState());
    expect(m.trophies['top-fun'].currentCount).toBe(14);
  });
});

/* ---------------------------------------------------------------- progress */
describe('progress', () => {
  it('getChecklistItemFraction clamps and handles zero-required', () => {
    const item = CHECKLIST_MAP['vaults-hit'];
    expect(getChecklistItemFraction(item, 0)).toBe(0);
    expect(getChecklistItemFraction(item, 4)).toBe(0.5);
    expect(getChecklistItemFraction(item, 8)).toBe(1);
    expect(getChecklistItemFraction(item, 800)).toBe(1);
    expect(getChecklistItemFraction(item, -3)).toBe(0);
    expect(getChecklistItemFraction({ ...item, requiredCount: 0 }, 0)).toBe(1);
    expect(Number.isNaN(getChecklistItemFraction(item, NaN))).toBe(true); // pinned
  });

  it('fresh analytics: zeroes, totals, grade/hidden breakdowns sum correctly', () => {
    const a = computeAnalytics(createInitialState());
    expect(a.story100WeightedPercent).toBe(0);
    expect(a.story100ItemsTotal).toBe(35);
    expect(a.trophiesTotal).toBe(55);
    expect(a.nonPlatinumTotal).toBe(54);
    expect(a.trophiesUnlocked).toBe(0);
    expect(a.platinumUnlocked).toBe(false);
    expect(a.gradeBreakdown.reduce((s, g) => s + g.total, 0)).toBe(55);
    expect(a.gradeBreakdown.find((g) => g.grade === 'platinum')?.total).toBe(1);
    expect(a.hiddenTotal).toBe(TROPHIES.filter((t) => t.hidden).length);
    expect(a.personalTrackerTotal).toBe(90);
    expect(a.story100GroupStats.reduce((s, g) => s + g.total, 0)).toBe(35);
    expect(a.story100CategoryStats.reduce((s, c) => s + c.total, 0)).toBe(35);
    expect(a.missableRemaining).toBe(a.missableTotal);
    expect(a.upcomingChapterRisks.length).toBeLessThanOrEqual(4);
    expect(a.recommendedChecklist).not.toBeNull();
    expect(a.recommendedTrophy).not.toBeNull();
    expect(a.recommendedTrophy?.id).not.toBe(PLATINUM_TROPHY_ID);
  });

  it('weighted percent: main story = 50, halves and full completion = 100', () => {
    const s = createInitialState();
    s.checklist['main-story'].current = 91;
    expect(computeAnalytics(s).story100WeightedPercent).toBe(50);
    s.checklist['main-story'].current = 45.5;
    expect(computeAnalytics(s).story100WeightedPercent).toBe(25);
    const full = createInitialState();
    for (const c of CHECKLIST_ITEMS) {
      full.checklist[c.id].current = c.requiredCount;
      full.checklist[c.id].completed = true;
    }
    const a = computeAnalytics(full);
    expect(a.story100WeightedPercent).toBe(100);
    expect(a.story100ItemsCompleted).toBe(35);
    expect(a.story100RemainingActivitiesSum).toBe(0);
    expect(a.recommendedChecklist).toBeNull();
    for (const g of a.story100GroupStats) expect(g.percent).toBe(100);
  });

  it('trophy analytics: in-progress/not-started, platinum auto-unlock at 54', () => {
    const s = createInitialState();
    s.trophies['top-fun'].status = 'in_progress';
    s.trophies['pest-control'].unlocked = true;
    let a = computeAnalytics(s);
    expect(a.trophiesInProgress).toBe(1);
    expect(a.trophiesUnlocked).toBe(1);
    expect(a.trophiesNotStarted).toBe(53);
    expect(isPlatinumReady(s)).toBe(false);
    for (const t of TROPHIES) if (t.id !== PLATINUM_TROPHY_ID) s.trophies[t.id].unlocked = true;
    a = computeAnalytics(s);
    expect(isPlatinumReady(s)).toBe(true);
    expect(a.platinumUnlocked).toBe(true);
    expect(a.trophiesUnlocked).toBe(55);
    expect(a.trophiesPercent).toBe(100);
    expect(a.gradeBreakdown.find((g) => g.grade === 'platinum')?.unlocked).toBe(1);
    expect(a.recommendedTrophy).toBeNull();
    expect(a.personalTrackerPercent).toBeGreaterThan(0);
  });

  it('memoized analytics: same reference returns identical object', () => {
    const s = createInitialState();
    s.lastSavedAt = '2026-12-28T00:00:00.000Z';
    const first = computeAnalyticsMemoized(s);
    expect(computeAnalyticsMemoized(s)).toBe(first);
  });

  // BUG: LRU key is only lastSavedAt+chapter+spoilerFree, so a *different*
  // state sharing those (e.g. after import/merge within the same second, or
  // two tabs) is served the previous state's analytics.
  it.fails('BUG computeAnalyticsMemoized: different progress never returns stale analytics', () => {
    const a = createInitialState();
    a.lastSavedAt = '2026-12-28T09:00:00.000Z';
    expect(computeAnalyticsMemoized(a).story100WeightedPercent).toBe(0);
    const b = createInitialState();
    b.lastSavedAt = a.lastSavedAt;
    b.checklist['main-story'].current = 91;
    b.checklist['main-story'].completed = true;
    expect(computeAnalyticsMemoized(b).story100WeightedPercent).toBe(50);
  });

  // BUG: items complete by count (current >= required) but without the
  // completed flag are counted complete in % yet still "recommended next".
  it.fails('BUG computeAnalytics: count-complete items are not recommended again', () => {
    const s = createInitialState();
    for (const c of CHECKLIST_ITEMS) s.checklist[c.id].current = c.requiredCount;
    const a = computeAnalytics(s);
    expect(a.story100ItemsCompleted).toBe(35);
    expect(a.recommendedChecklist).toBeNull();
  });
});

/* ------------------------------------------------------------------- focus */
describe('focus', () => {
  it('focusMode defaults to completion for anything but platinum', () => {
    const s = createInitialState();
    expect(focusMode(s)).toBe('completion');
    expect(isPlatinumFocus(s)).toBe(false);
    s.settings.focusMode = 'platinum';
    expect(focusMode(s)).toBe('platinum');
    expect(isPlatinumFocus(s)).toBe(true);
    (s.settings as { focusMode?: string }).focusMode = 'bogus';
    expect(focusMode(s)).toBe('completion');
    delete s.settings.focusMode;
    expect(focusMode(s)).toBe('completion');
  });

  it('platinumChecklistIds shrinks as trophies unlock; empty when all unlocked', () => {
    const s = createInitialState();
    const before = platinumChecklistIds(s);
    expect(before.size).toBeGreaterThan(5);
    for (const id of before) expect(CHECKLIST_MAP[id]).toBeDefined();
    for (const t of TROPHIES) s.trophies[t.id].unlocked = true;
    expect(platinumChecklistIds(s).size).toBe(0);
  });

  it('isPlatinumPin: trophy link, checklist link, category link, platinum itself', () => {
    const ids = new Set(['vaults-hit']);
    expect(isPlatinumPin(pin({ trophyId: 'top-fun' }), ids)).toBe(true);
    expect(isPlatinumPin(pin({ trophyId: PLATINUM_TROPHY_ID }), ids)).toBe(false);
    expect(isPlatinumPin(pin({ checklistId: 'vaults-hit' }), ids)).toBe(true);
    expect(isPlatinumPin(pin({ checklistId: 'other' }), ids)).toBe(false);
    expect(isPlatinumPin(pin(), ids, 'vaults-hit')).toBe(true);
    expect(isPlatinumPin(pin(), ids, 'other')).toBe(false);
    expect(isPlatinumPin(pin(), new Set())).toBe(false);
  });

  it('platinumStats counts/percent/missable remaining', () => {
    const s = createInitialState();
    const a = platinumStats(s);
    expect(a.total).toBe(54);
    expect(a.unlocked).toBe(0);
    expect(a.remaining).toBe(54);
    expect(a.percent).toBe(0);
    expect(a.missableRemaining).toBe(
      TROPHIES.filter((t) => t.id !== PLATINUM_TROPHY_ID && t.missableRisk !== 'safe_post_game').length);
    for (const t of TROPHIES) if (t.id !== PLATINUM_TROPHY_ID) s.trophies[t.id].unlocked = true;
    expect(platinumStats(s)).toMatchObject({ unlocked: 54, remaining: 0, percent: 100, missableRemaining: 0 });
    const half = createInitialState();
    TROPHIES.filter((t) => t.id !== PLATINUM_TROPHY_ID).slice(0, 27)
      .forEach((t) => { half.trophies[t.id].unlocked = true; });
    expect(platinumStats(half).percent).toBe(50);
  });

  it('roadmapStage precedence + sortRoadmap (platinum last, done after locked)', () => {
    const byId = Object.fromEntries(TROPHIES.map((t) => [t.id, t]));
    const story = TROPHIES.find((t) => t.category === 'Story')!;
    expect(roadmapStage(story)).toBe('story');
    expect(Object.keys(ROADMAP_STAGE_LABEL)).toEqual(['story', 'missables', 'collectibles', 'grind']);
    const s = createInitialState();
    const sorted = sortRoadmap([...TROPHIES].reverse(), s);
    expect(sorted[sorted.length - 1].id).toBe(PLATINUM_TROPHY_ID);
    expect(sorted).toHaveLength(55);
    expect(new Set(sorted.map((t) => t.id)).size).toBe(55);
    // Unlocking the first trophy moves it behind locked peers of same stage.
    s.trophies[sorted[0].id].unlocked = true;
    const resort = sortRoadmap(TROPHIES, s);
    expect(resort[0].id).not.toBe(sorted[0].id);
    expect(byId[PLATINUM_TROPHY_ID].grade).toBe('platinum');
    const input = [...TROPHIES];
    sortRoadmap(input, s);
    expect(input[0].id).toBe(TROPHIES[0].id); // input not mutated
  });
});

/* ------------------------------------------------------------------- coach */
describe('coach', () => {
  it('memory load/save: absent, corrupt, legacy key migration, quota safety', () => {
    expect(loadCoachMemory()).toEqual({ history: [], skips: [] });
    const mem: CoachMemory = { history: [hist('grind')], skips: [{ itemId: 'a', category: 'c', kind: 'grind', at: 1 }] };
    saveCoachMemory(mem);
    expect(loadCoachMemory()).toEqual(mem);
    localStorage.setItem('coach-engine-v1', '{corrupt');
    expect(loadCoachMemory()).toEqual({ history: [], skips: [] });
    localStorage.removeItem('coach-engine-v1');
    localStorage.setItem('fast-coach-v1', JSON.stringify({ history: [hist('story')] }));
    expect(loadCoachMemory().history).toHaveLength(1);
    expect(loadCoachMemory().skips).toEqual([]);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(() => saveCoachMemory(mem)).not.toThrow();
  });

  // BUG: stored memory is spread without shape validation; a corrupt
  // history/skips value (string/object) crashes analyseCoach/record*.
  it.fails('BUG coach: corrupt stored memory shape is sanitised, analyse does not crash', () => {
    localStorage.setItem('coach-engine-v1', JSON.stringify({ history: 'oops', skips: 42 }));
    const mem = loadCoachMemory();
    expect(Array.isArray(mem.history)).toBe(true);
    expect(Array.isArray(mem.skips)).toBe(true);
    const s = createInitialState();
    expect(() => analyseCoach(s, computeAnalytics(s), mem)).not.toThrow();
  });

  it('record completion/skip cap history at 50 / skips at 30, pure', () => {
    let mem: CoachMemory = { history: [], skips: [] };
    for (let i = 0; i < 60; i++) mem = recordCoachCompletion(mem, hist('grind', 'c', i, `i${i}`));
    expect(mem.history).toHaveLength(50);
    expect(mem.history[0].itemId).toBe('i10');
    for (let i = 0; i < 40; i++) {
      mem = recordCoachSkip(mem, { itemId: `s${i}`, category: 'c', kind: 'grind', at: i });
    }
    expect(mem.skips).toHaveLength(30);
    expect(mem.skips[0].itemId).toBe('s10');
    expect(EMPTY_COACH_MEMORY).toEqual({ history: [], skips: [] });
  });

  it('fatigueFromHistory: fresh, kind weights, streak, skips, recency window, cap', () => {
    const now = 10_000_000;
    expect(fatigueFromHistory([], [], now)).toEqual({ score: 0, reason: 'Fresh — normal rhythm.' });
    const grind = fatigueFromHistory([hist('grind', 'c', now)], [], now).score;
    const explore = fatigueFromHistory([hist('exploration', 'c', now)], [], now).score;
    expect(grind).toBeGreaterThan(explore);
    // Old history (>6h) is ignored.
    expect(fatigueFromHistory([hist('grind', 'c', now - 7 * 3600e3)], [], now).score).toBe(0);
    // Same-kind streak + recent skips push into burnout territory, capped 100.
    const streak = Array.from({ length: 8 }, (_, i) => hist('grind', 'c', now - i));
    const hot = fatigueFromHistory(streak,
      Array.from({ length: 5 }, () => ({ itemId: 'a', category: 'c', kind: 'grind' as const, at: now })), now);
    expect(hot.score).toBeLessThanOrEqual(100);
    expect(hot.score).toBeGreaterThanOrEqual(70);
    expect(hot.reason).toMatch(/streak|rotating/i);
    // Skip-only signal surfaces its own reason at low score.
    const skippy = fatigueFromHistory([], [
      { itemId: 'a', category: 'c', kind: 'grind', at: now },
      { itemId: 'b', category: 'c', kind: 'grind', at: now },
    ], now);
    expect(skippy.reason).toMatch(/skips/i);
  });

  it('analyseCoach: headline/alerts/intensity/trophy-close/session gain', () => {
    const s = createInitialState();
    const a0 = analyseCoach(s, computeAnalytics(s), { history: [], skips: [] });
    expect(a0.enabled).toBe(true);
    expect(a0.fatigueLevel).toBe('fresh');
    expect(a0.recommendedIntensity).toBe('balanced');
    expect(a0.trophiesRemaining).toBe(54);
    expect(a0.headline).toMatch(/Steady/);
    expect(a0.alerts.some((x) => x.id === 'missable')).toBe(
      computeAnalytics(s).highRiskRemaining > 0);
    s.settings.coachEnabled = false;
    expect(analyseCoach(s, computeAnalytics(s), { history: [], skips: [] }).enabled).toBe(false);
    s.settings.coachEnabled = true;
    s.settings.focusMode = 'platinum';
    const plat = analyseCoach(s, computeAnalytics(s), { history: [], skips: [] });
    expect(plat.platinumFocus).toBe(true);
    expect(plat.sessionPlan.summary).toMatch(/trophy/);
    // Trophy within reach: top-fun 13/14.
    s.trophies['top-fun'].currentCount = 13;
    const close = analyseCoach(s, computeAnalytics(s), { history: [], skips: [] });
    expect(close.trophyClose).toMatchObject({ left: 1, target: 14 });
    expect(close.headline).toMatch(/within reach/);
    expect(close.alerts.some((x) => x.id === 'trophy-close')).toBe(true);
    // Inefficient grind + burnout alerts; session gain sums history.
    const now = Date.now();
    const mem: CoachMemory = {
      history: [hist('grind', 'c', now), hist('grind', 'c', now), hist('grind', 'c', now)],
      skips: [],
    };
    const g = analyseCoach(s, computeAnalytics(s), mem, now);
    expect(g.alerts.some((x) => x.id === 'inefficient-grind')).toBe(true);
    expect(g.chunksDone).toBe(3);
    expect(g.sessionGainPercent).toBe(1.5);
    expect(g.alerts.length).toBeLessThanOrEqual(4);
  });

  // BUG: overshot trophy counts (current > target) produce negative
  // "left" and a bogus trophy-close alert.
  it.fails('BUG analyseCoach: overshot trophy count is not "close" with negative left', () => {
    const s = createInitialState();
    s.trophies['top-fun'].currentCount = 99;
    const a = analyseCoach(s, computeAnalytics(s), { history: [], skips: [] });
    expect(a.trophyClose === null || a.trophyClose.left > 0).toBe(true);
  });
});

/* ---------------------------------------------------------------- nextPack */
describe('nextPack', () => {
  const now = Date.parse('2026-12-28T12:00:00Z');
  const withProgress = () => {
    const s = createInitialState();
    s.checklist['vaults-hit'].current = 1;
    return s;
  };

  it('backupReminderDue: all gates (enabled/local/dismissed/progress/age)', () => {
    expect(BACKUP_REMINDER_DAYS).toBe(7);
    expect(backupReminderDue(withProgress(), { isLocalOnly: true, now })).toBe(true);
    expect(backupReminderDue(withProgress(), { isLocalOnly: false, now })).toBe(false);
    expect(backupReminderDue(createInitialState(), { isLocalOnly: true, now })).toBe(false);
    const off = withProgress();
    off.settings.backupReminderEnabled = false;
    expect(backupReminderDue(off, { isLocalOnly: true, now })).toBe(false);
    expect(backupReminderDue(withProgress(),
      { isLocalOnly: true, now, dismissedAt: now - 6 * 86400e3 })).toBe(false);
    expect(backupReminderDue(withProgress(),
      { isLocalOnly: true, now, dismissedAt: now - 8 * 86400e3 })).toBe(true);
    const exported = withProgress();
    exported.settings.lastExportedAt = new Date(now - 6 * 86400e3).toISOString();
    expect(backupReminderDue(exported, { isLocalOnly: true, now })).toBe(false);
    exported.settings.lastExportedAt = new Date(now - 8 * 86400e3).toISOString();
    expect(backupReminderDue(exported, { isLocalOnly: true, now })).toBe(true);
    exported.settings.lastExportedAt = 'not-a-date';
    expect(backupReminderDue(exported, { isLocalOnly: true, now })).toBe(true);
    const pinOnly = createInitialState();
    pinOnly.hiddenPinIds = ['p'];
    expect(backupReminderDue(pinOnly, { isLocalOnly: true, now })).toBe(true);
  });

  it('shouldClusterPins/clusterBadgeRadius boundaries', () => {
    expect(shouldClusterPins(1000, 0, false)).toBe(false);
    expect(shouldClusterPins(149, 5, true)).toBe(false);
    expect(shouldClusterPins(150, 5, true)).toBe(true);
    expect(shouldClusterPins(40, 1.9, true)).toBe(true);
    expect(shouldClusterPins(39, 1, true)).toBe(false);
    expect(shouldClusterPins(100, 2, true)).toBe(false);
    expect(clusterBadgeRadius(0)).toBe(13);
    expect(clusterBadgeRadius(19)).toBe(13);
    expect(clusterBadgeRadius(20)).toBe(15);
    expect(clusterBadgeRadius(99)).toBe(15);
    expect(clusterBadgeRadius(100)).toBe(18);
    expect(clusterBadgeRadius(999)).toBe(18);
    expect(clusterBadgeRadius(1000)).toBe(21);
  });

  it('compareWithFriend: lead/leader/tied, invalid friend trophies, chapter clamp', () => {
    const mine = createInitialState();
    mine.checklist['main-story'].current = 91;
    const friend = { checklist: {}, trophies: ['top-fun', 'ghost-trophy'], pins: ['a', 'b'], chapter: 99 };
    const r = compareWithFriend(mine, friend);
    expect(r.mine.percent).toBe(50);
    expect(r.friend.percent).toBe(0);
    expect(r.percentLead).toBe(50);
    expect(r.leader).toBe('you');
    expect(r.friend.trophies).toBe(1); // ghost filtered
    expect(r.friend.pinsFound).toBe(2);
    expect(r.friend.chapter).toBe(6);
    const tied = compareWithFriend(createInitialState(),
      { checklist: {}, trophies: [], pins: [], chapter: -3 });
    expect(tied.leader).toBe('tied');
    expect(tied.friend.chapter).toBe(0);
    const behind = compareWithFriend(createInitialState(),
      { checklist: { 'main-story': 91 }, trophies: [], pins: [], chapter: 1 });
    expect(behind.leader).toBe('friend');
    expect(behind.percentLead).toBe(-50);
    // Friend counts above required are clamped, unknown ids ignored.
    const over = compareWithFriend(createInitialState(),
      { checklist: { 'main-story': 99999, ghost: 5 }, trophies: [], pins: [], chapter: 1 });
    expect(over.friend.percent).toBe(50);
  });

  it('chapterRoadmap: 6 steps, status by current chapter, percent math', () => {
    const s = createInitialState();
    s.settings.currentChapter = 3;
    const road = chapterRoadmap(s);
    expect(road.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(road.map((r) => r.status)).toEqual(['done', 'done', 'current', 'upcoming', 'upcoming', 'upcoming']);
    for (const step of road) {
      expect(step.percent).toBe(0);
      expect(step.checklistTotal + step.trophiesTotal).toBeGreaterThanOrEqual(0);
      expect(step.name.length).toBeGreaterThan(0);
    }
    const done = createInitialState();
    for (const c of CHECKLIST_ITEMS) done.checklist[c.id].completed = true;
    for (const t of TROPHIES) done.trophies[t.id].unlocked = true;
    for (const step of chapterRoadmap(done)) {
      if (step.checklistTotal + step.trophiesTotal > 0) expect(step.percent).toBe(100);
    }
    s.settings.currentChapter = 0;
    expect(chapterRoadmap(s)[0].status).toBe('current'); // clamped to >=1
  });
});

/* ---------------------------------------------------------------- playPlus */
describe('playPlus', () => {
  it('characterTag inference: lucia/jason/both/any + category fallback', () => {
    const base = CHECKLIST_ITEMS[0];
    const mk = (over: Partial<ChecklistItem>): ChecklistItem => ({
      ...base, name: 'Task', oneLiner: '', instructions: [], tips: [], category: 'Exploration', ...over,
    });
    expect(characterTag(mk({ instructions: ['Play as Lucia here'] }))).toBe('lucia');
    expect(characterTag(mk({ tips: ['Jason only'] }))).toBe('jason');
    expect(characterTag(mk({ name: 'Lucia and Jason' }))).toBe('both');
    expect(characterTag(mk({}))).toBe('any');
    expect(characterTag(mk({ category: 'Character-Specific' }))).toBe('both');
    expect(characterTag(mk({ name: 'Lucian festival' }))).toBe('any'); // word boundary
    const sum = characterSummary(createInitialState());
    expect(sum.lucia.total + sum.jason.total + sum.both.total + sum.any.total).toBe(35);
  });

  it('categoryProgress/moneySummary/nearlyDoneItems', () => {
    const s = createInitialState();
    const cats = categoryProgress(s);
    expect(cats.reduce((n, c) => n + c.total, 0)).toBe(35);
    expect(cats.every((c) => c.percent === 0 && c.done === 0)).toBe(true);
    for (const c of CHECKLIST_ITEMS) s.checklist[c.id].completed = true;
    expect(categoryProgress(s).every((c) => c.percent === 100)).toBe(true);
    const money = moneySummary(createInitialState());
    expect(money.total).toBeGreaterThan(0);
    expect(money.fenced).toBe(0);
    expect(money.fenceTarget).toBeGreaterThan(0);
    const s2 = createInitialState();
    s2.checklist['vaults-hit'].current = 7; // 1 left
    s2.checklist['bank-jobs'].current = 1; // far from done
    const near = nearlyDoneItems(s2);
    expect(near.map((n) => n.item.id)).toContain('vaults-hit');
    expect(near.map((n) => n.item.id)).not.toContain('bank-jobs');
    expect(near.find((n) => n.item.id === 'vaults-hit')?.remaining).toBe(1);
    expect(nearlyDoneItems(createInitialState())).toEqual([]);
    s2.checklist['vaults-hit'].completed = true;
    expect(nearlyDoneItems(s2).map((n) => n.item.id)).not.toContain('vaults-hit');
  });

  it('missableWarnings respects chapter + resolution + limit', () => {
    const s = createInitialState();
    s.settings.currentChapter = 6;
    const all = missableWarnings(s, 99);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((m) => m.classification !== 'safe_post_game')).toBe(true);
    expect(missableWarnings(s, 2)).toHaveLength(2);
    expect(missableWarnings(s, 0)).toEqual([]);
    const early = createInitialState();
    early.settings.currentChapter = 1;
    expect(missableWarnings(early, 99).every((m) => m.chapter <= 1)).toBe(true);
  });

  it('dailyChallenge deterministic per day, open item within chapter', () => {
    const s = createInitialState();
    const d1 = dailyChallenge(s, new Date(2026, 11, 28));
    const d2 = dailyChallenge(s, new Date(2026, 11, 28, 23, 59));
    expect(d1).toEqual(d2);
    expect(d1.key).toBe('2026-12-28');
    expect(d1.fun.length).toBeGreaterThan(5);
    expect(d1.item).not.toBeNull();
    const done = createInitialState();
    for (const c of CHECKLIST_ITEMS) done.checklist[c.id].completed = true;
    expect(dailyChallenge(done, new Date(2026, 11, 28)).item).toBeNull();
  });

  it('trophyProximity/trophyForChecklist: near trophies only, sorted, limited', () => {
    const s = createInitialState();
    const prox = trophyProximity(s, 99);
    for (const p of prox) {
      expect(p.remaining).toBeGreaterThan(0);
      expect(p.remaining).toBeLessThanOrEqual(3);
    }
    const sorted = [...prox].sort((a, b) => a.remaining - b.remaining);
    expect(prox.map((p) => p.remaining)).toEqual(sorted.map((p) => p.remaining));
    expect(trophyProximity(s, 1).length).toBeLessThanOrEqual(1);
    expect(trophyForChecklist(s, 'no-such-item')).toBeNull();
    const done = createInitialState();
    for (const t of TROPHIES) done.trophies[t.id].unlocked = true;
    expect(trophyProximity(done, 99)).toEqual([]);
  });

  it('nearestRoute: nearest-first, excludes found, count, deadline pull', () => {
    const s = createInitialState();
    const pins = [
      pin({ id: 'near', x: 10, y: 0 }), pin({ id: 'mid', x: 50, y: 0 }),
      pin({ id: 'far', x: 200, y: 0 }), pin({ id: 'found', x: 1, y: 0 }),
    ];
    s.hiddenPinIds = ['found'];
    expect(nearestRoute(pins, s, { x: 0, y: 0 }, 2).map((p) => p.id)).toEqual(['near', 'mid']);
    expect(nearestRoute(pins, s, { x: 0, y: 0 }, 99)).toHaveLength(3);
    expect(nearestRoute([], s, { x: 0, y: 0 })).toEqual([]);
    expect(nearestRoute(pins, s, { x: 0, y: 0 }, 0)).toEqual([]);
    const input = [...pins];
    nearestRoute(pins, s, { x: 0, y: 0 }, 3, true);
    expect(pins).toEqual(input); // caller array not spliced
  });

  it('heatmapCells: density, intensity normalisation, found excluded, clamping', () => {
    const s = createInitialState();
    const pins = [
      pin({ id: 'a', x: 0, y: 0 }), pin({ id: 'b', x: 1, y: 1 }),
      pin({ id: 'c', x: 767, y: 1023 }), pin({ id: 'found', x: 0, y: 0 }),
    ];
    s.hiddenPinIds = ['found'];
    const cells = heatmapCells(pins, s);
    expect(cells.reduce((n, c) => n + c.count, 0)).toBe(3);
    expect(cells[0].count).toBe(2);
    expect(cells[0].intensity).toBe(1);
    expect(cells.every((c) => c.intensity > 0 && c.intensity <= 1)).toBe(true);
    expect(heatmapCells([], s)).toEqual([]);
    const edge = heatmapCells([pin({ id: 'e', x: 99999, y: -50 })], s, 16, 22);
    expect(edge[0].x).toBe(15);
    expect(edge[0].y).toBe(0);
  });

  it('parseVoiceCommand: precedence, word boundaries, junk', () => {
    expect(parseVoiceCommand('done')).toBe('done');
    expect(parseVoiceCommand('I finished it')).toBe('done');
    expect(parseVoiceCommand('partially complete')).toBe('done'); // done checked first
    expect(parseVoiceCommand('half way')).toBe('partial');
    expect(parseVoiceCommand('skip this, later')).toBe('skip');
    expect(parseVoiceCommand('show the map')).toBe('map');
    expect(parseVoiceCommand('where is it')).toBe('map');
    expect(parseVoiceCommand('undo that')).toBe('undo');
    expect(parseVoiceCommand('undone')).toBeNull();
    expect(parseVoiceCommand('maple syrup')).toBeNull();
    expect(parseVoiceCommand('')).toBeNull();
    expect(parseVoiceCommand('🏝️ <script>')).toBeNull();
    expect(parseVoiceCommand('DONE!')).toBe('done');
  });

  it('transfer code round-trip incl. unicode-free payload, prefix optional', () => {
    const s = createInitialState();
    s.checklist['vaults-hit'].current = 5;
    s.trophies['top-fun'].unlocked = true;
    s.hiddenPinIds = ['pin-1', 'pin-2'];
    s.settings.currentChapter = 4;
    const code = encodeTransferCode(s);
    expect(code.startsWith('GTA6-')).toBe(true);
    expect(code).not.toMatch(/[+/=]/); // url-safe
    expect(decodeTransferCode(code)).toEqual({
      checklist: { 'vaults-hit': 5 }, trophies: ['top-fun'],
      pins: ['pin-1', 'pin-2'], chapter: 4,
    });
    expect(decodeTransferCode(code.slice(5))).toEqual(decodeTransferCode(code));
    expect(decodeTransferCode(`  ${code}  `)).toEqual(decodeTransferCode(code));
    for (const bad of ['', 'GTA6-', 'GTA6-!!!', 'hello', 'GTA6-aGVsbG8']) {
      expect(decodeTransferCode(bad)).toBeNull();
    }
    const empty = decodeTransferCode(encodeTransferCode(createInitialState()));
    expect(empty).toEqual({ checklist: {}, trophies: [], pins: [], chapter: 1 });
  });

  // BUG: decode trusts payload shapes — string/negative/NaN-ish counts and
  // duplicate pins flow into compareWithFriend (percent becomes NaN).
  it.fails('BUG decodeTransferCode: corrupt payload values are sanitised/rejected', () => {
    const payload = { v: 1, c: { 'main-story': 'lots', 'vaults-hit': -4 },
      t: ['top-fun', 'top-fun'], p: ['a', 'a'], ch: 'x' };
    const code = `GTA6-${btoa(JSON.stringify(payload)).replace(/=+$/, '')}`;
    const decoded = decodeTransferCode(code);
    expect(decoded === null
      || (Object.values(decoded.checklist).every((n) => Number.isFinite(n) && n >= 0)
        && new Set(decoded.pins).size === decoded.pins.length)).toBe(true);
  });

  // BUG: a checklist item marked completed with current 0 encodes as 0, so
  // the friend-race comparison counts it as not done.
  it.fails('BUG transfer code: completed-with-0-current survives the round-trip', () => {
    const s = createInitialState();
    s.checklist['vaults-hit'].completed = true;
    s.checklist['vaults-hit'].current = 0;
    const decoded = decodeTransferCode(encodeTransferCode(s))!;
    const race = compareWithFriend(createInitialState(), decoded);
    expect(race.friend.checklistDone).toBe(1);
  });
});

/* --------------------------------------------------------------- fastQueue */
describe('fastQueue', () => {
  const opts = (over: Partial<FastFilterOptions> = {}): FastFilterOptions => ({
    currentChapter: 3, currentRegion: 'Vice City', countyFilter: 'all',
    categoryFilter: 'all', excludeCars: false, excludeHunting: false,
    excludeWeapons: false, excludeMainStory: false, currentChapterOnly: false,
    spoilerSafe: false, snoozedIds: new Set(), ...over,
  });
  const queue = (over: Partial<FastFilterOptions> = {}, mutate?: (s: TrackerState) => void) => {
    const s = createInitialState();
    mutate?.(s);
    return buildFastTaskQueue(CHECKLIST_ITEMS, s.checklist, [], opts(over));
  };

  it('fresh queue contains all incomplete items with derived fields', () => {
    const q = queue();
    expect(q).toHaveLength(35);
    for (const t of q) {
      expect(t.remainingCount).toBe(t.item.requiredCount);
      expect(t.gainPercent).toBeCloseTo(t.item.weightPercent, 10);
      expect(t.proximity).toBeGreaterThanOrEqual(0);
      expect(t.proximity).toBeLessThanOrEqual(2);
    }
    // Sorted by proximity, then gain desc.
    for (let i = 1; i < q.length; i++) {
      expect(q[i].proximity).toBeGreaterThanOrEqual(q[i - 1].proximity);
    }
  });

  it('excludes completed, count-complete, snoozed; filters chapter/county/category/tags', () => {
    expect(queue({}, (s) => { s.checklist['vaults-hit'].completed = true; })
      .some((t) => t.item.id === 'vaults-hit')).toBe(false);
    expect(queue({}, (s) => { s.checklist['vaults-hit'].current = 8; })
      .some((t) => t.item.id === 'vaults-hit')).toBe(false);
    expect(queue({ snoozedIds: new Set(['vaults-hit']) })
      .some((t) => t.item.id === 'vaults-hit')).toBe(false);
    const chapterOnly = queue({ currentChapterOnly: true, currentChapter: 1 });
    expect(chapterOnly.every((t) => t.item.chapter <= 1 || t.item.chapter === 0)).toBe(true);
    const county = queue({ countyFilter: 'Vice City' });
    expect(county.every((t) => t.item.regions.includes('Vice City'))).toBe(true);
    expect(county.length).toBeLessThan(35);
    const cat = queue({ categoryFilter: 'Robberies' });
    expect(cat.every((t) => t.item.category === 'Robberies')).toBe(true);
    expect(queue({ categoryFilter: 'Nope' })).toEqual([]);
    expect(queue({ excludeMainStory: true }).some((t) => t.item.id === 'main-story')).toBe(false);
    expect(queue({ excludeWeapons: true }).some((t) => t.tags.includes('weapons'))).toBe(false);
    expect(queue({ excludeCars: true }).some((t) => t.tags.includes('cars'))).toBe(false);
    expect(queue({ excludeHunting: true }).some((t) => t.tags.includes('hunting'))).toBe(false);
    const allExcluded = queue({
      excludeCars: true, excludeHunting: true, excludeWeapons: true, excludeMainStory: true,
    });
    expect(allExcluded.length).toBeGreaterThan(0);
    expect(allExcluded.length).toBeLessThan(35);
  });

  it('linkedPin is first pin per checklist; proximity/primaryRegion logic', () => {
    const s = createInitialState();
    const pins = [
      pin({ id: 'first', checklistId: 'vaults-hit' }),
      pin({ id: 'second', checklistId: 'vaults-hit' }),
    ];
    const q = buildFastTaskQueue(CHECKLIST_ITEMS, s.checklist, pins, opts());
    expect(q.find((t) => t.item.id === 'vaults-hit')?.linkedPin?.id).toBe('first');
    expect(q.find((t) => t.item.id === 'main-story')?.linkedPin).toBeNull();
    const vc = q.filter((t) => t.item.regions.includes('Vice City'));
    expect(vc.every((t) => t.proximity === 0 && t.primaryRegion === 'Vice City')).toBe(true);
  });

  it('groupFastQueue: doNext/next5/bigChunks thresholds, empty/short queues', () => {
    expect(groupFastQueue([])).toEqual({ doNext: null, next5: [], bigChunks: [] });
    const q = queue();
    const g = groupFastQueue(q);
    expect(g.doNext).toBe(q[0]);
    expect(g.next5).toEqual(q.slice(1, 6));
    expect(g.bigChunks.every((t) => t.gainPercent >= 2)).toBe(true);
    expect(g.bigChunks.some((t) => t.item.id === 'main-story')).toBe(true);
    expect(groupFastQueue(q.slice(0, 2)).next5).toHaveLength(1);
  });
});

/* ----------------------------------------------------------- fastScheduler */
describe('fastScheduler', () => {
  it('chunk caps: every mood/kind, monotonic chill<=balanced<=grind, hard max 5', () => {
    const kinds: ActivityKind[] = ['story', 'grind', 'activity', 'collectible', 'exploration'];
    for (const kind of kinds) {
      expect(chunkCap(kind, 'chill')).toBeLessThanOrEqual(chunkCap(kind, 'balanced'));
      expect(chunkCap(kind, 'balanced')).toBeLessThanOrEqual(chunkCap(kind, 'grind'));
      expect(chunkCap(kind, 'grind')).toBeLessThanOrEqual(5);
      expect(chunkCap(kind, 'chill')).toBeGreaterThanOrEqual(1);
    }
    expect(CHUNK_CAPS_BY_MOOD.balanced.collectible).toBe(3);
  });

  it('dailySeed/seededRng: deterministic, in [0,1), seed-sensitive', () => {
    expect(dailySeed(new Date(2026, 11, 28))).toBe('2026-12-28');
    const a = seededRng('seed-a');
    const b = seededRng('seed-a');
    const seqA = Array.from({ length: 100 }, () => a());
    expect(seqA).toEqual(Array.from({ length: 100 }, () => b()));
    expect(seqA.every((n) => n >= 0 && n < 1)).toBe(true);
    expect(new Set(seqA).size).toBeGreaterThan(90);
    expect(seededRng(42)()).toBe(seededRng(42)());
    expect(seededRng('a')()).not.toBe(seededRng('b')());
    const mean = seqA.reduce((s, n) => s + n, 0) / seqA.length;
    expect(mean).toBeGreaterThan(0.35);
    expect(mean).toBeLessThan(0.65);
  });

  it('burnoutMeter: fresh, repetition raises, labels/break thresholds, cap', () => {
    expect(burnoutMeter([])).toEqual({ score: 0, label: 'Fresh', breakSuggested: false });
    const varied = [hist('story', 'A'), hist('activity', 'B'), hist('exploration', 'C')];
    expect(burnoutMeter(varied).score).toBeLessThan(35);
    const same = Array.from({ length: 8 }, () => hist('grind', 'Robberies'));
    const hot = burnoutMeter(same);
    expect(hot.score).toBeGreaterThanOrEqual(65);
    expect(hot.breakSuggested).toBe(true);
    expect(hot.score).toBeLessThanOrEqual(100);
    // Only the last 8 entries count.
    const old = [...same, hist('story', 'A'), hist('activity', 'B'),
      hist('exploration', 'C'), hist('collectible', 'D'),
      hist('story', 'E'), hist('activity', 'F'), hist('exploration', 'G'), hist('collectible', 'H')];
    expect(burnoutMeter(old).score).toBeLessThan(hot.score);
  });

  it('activityKind maps every checklist category to a kind', () => {
    const kinds = new Set<ActivityKind>();
    for (const item of CHECKLIST_ITEMS) {
      const k = activityKind(task(item.id));
      expect(['story', 'grind', 'activity', 'collectible', 'exploration']).toContain(k);
      kinds.add(k);
    }
    expect(kinds.size).toBe(5);
    expect(activityKind(task('main-story'))).toBe('story');
    expect(activityKind(task('vaults-hit'))).toBe('grind');
    expect(activityKind(task('collectible-cards'))).toBe('collectible');
  });

  it('chunkForTask: caps, finish label, currency chunks, gain math', () => {
    const cards = task('collectible-cards'); // required 15, collectible
    const balanced = chunkForTask(cards, 'balanced', 0);
    expect(balanced.chunkCount).toBe(3);
    expect(balanced.label).toMatch(/Next 3/);
    expect(balanced.targetCount).toBe(3);
    const nearly = chunkForTask(task('collectible-cards', { current: 14 }), 'grind', 0);
    expect(nearly.chunkCount).toBe(1);
    expect(nearly.label).toMatch(/Finish/);
    expect(nearly.targetCount).toBe(15);
    const cash = task('laundered-marked-bills');
    expect(chunkForTask(cash, 'chill', 0).chunkCount).toBe(100000);
    expect(chunkForTask(cash, 'balanced', 0).chunkCount).toBe(250000);
    // Grind currency chunk (400k) is capped by the 250k remaining here.
    expect(chunkForTask(cash, 'grind', 0).chunkCount).toBe(250000);
    const bigCash = task('laundered-marked-bills', {}, { requiredCount: 1000000 });
    expect(chunkForTask(bigCash, 'grind', 0).chunkCount).toBe(400000);
    expect(chunkForTask(cash, 'balanced', 0).label).toMatch(/Fence \$/);
    const gain = chunkForTask(task('vaults-hit'), 'balanced', 0);
    expect(gain.gainPercent).toBeCloseTo(
      CHECKLIST_MAP['vaults-hit'].weightPercent * (gain.chunkCount / 8), 10);
    // Chunk never exceeds remaining for any real item/mood.
    for (const item of CHECKLIST_ITEMS) {
      for (const mood of ['chill', 'balanced', 'grind'] as FastIntensity[]) {
        const c = chunkForTask(task(item.id, { current: item.requiredCount - 1 }), mood, 0);
        if (!item.isCurrency) expect(c.chunkCount).toBeLessThanOrEqual(Math.max(1, c.remainingCount));
        expect(c.targetCount).toBeLessThanOrEqual(item.requiredCount);
      }
    }
  });

  // BUG: a finished task (remaining 0) still gets chunkCount=step and
  // positive gain, and a stepSize above the mood cap breaks the "hard cap".
  it.fails('BUG chunkForTask: finished task chunks 0; stepSize cannot break hard cap', () => {
    const done = chunkForTask(task('vaults-hit', { current: 8 }), 'balanced', 0);
    expect(done.chunkCount).toBe(0);
    expect(done.gainPercent).toBe(0);
    // Currency: stepSize floor (10k) overshoots a 1-unit remainder.
    const cashNear = chunkForTask(
      task('laundered-marked-bills', { current: 249999 }), 'balanced', 0);
    expect(cashNear.chunkCount).toBeLessThanOrEqual(cashNear.remainingCount);
    const stepped = chunkForTask(
      task('collectible-cards', {}, { stepSize: 10 }), 'balanced', 0);
    expect(stepped.chunkCount).toBeLessThanOrEqual(chunkCap('collectible', 'balanced'));
  });

  it('skip cooldown + recentSkipPenalty decay/cap/category/future', () => {
    expect(FAST_SKIP_COOLDOWN_STEPS).toBe(15);
    expect(skipCooldownUntil(0)).toBe(15);
    expect(skipCooldownUntil(100)).toBe(115);
    const t = task('vaults-hit');
    expect(recentSkipPenalty(t, undefined, 10)).toBe(0);
    expect(recentSkipPenalty(t, [], 10)).toBe(0);
    const exact = [{ itemId: 'vaults-hit', category: 'Robberies', step: 10 }];
    expect(recentSkipPenalty(t, exact, 10)).toBe(30);
    expect(recentSkipPenalty(t, exact, 22)).toBeCloseTo(30 * Math.exp(-1), 10);
    expect(recentSkipPenalty(t, exact, 1000)).toBeLessThan(0.01);
    expect(recentSkipPenalty(t, exact, 5)).toBe(0); // future skip ignored
    const catOnly = [{ itemId: 'other', category: 'Robberies', step: 10 }];
    expect(recentSkipPenalty(t, catOnly, 10)).toBe(6);
    const many = Array.from({ length: 10 }, () => ({ itemId: 'vaults-hit', step: 10 }));
    expect(recentSkipPenalty(t, many, 10)).toBe(36); // capped
  });

  const schedOpts = (over = {}) => ({
    intensity: 'balanced' as FastIntensity, history: [] as FastHistoryEntry[],
    cooldownUntil: {}, step: 0, seed: 'qa-seed', ...over,
  });
  const allTasks = () => {
    const s = createInitialState();
    return buildFastTaskQueue(CHECKLIST_ITEMS, s.checklist, [], {
      currentChapter: 3, currentRegion: 'Vice City', countyFilter: 'all',
      categoryFilter: 'all', excludeCars: false, excludeHunting: false,
      excludeWeapons: false, excludeMainStory: false, currentChapterOnly: false,
      spoilerSafe: false, snoozedIds: new Set(),
    });
  };

  it('pickNextChunk: deterministic per seed/step, empty pool, exclusions, cooldown', () => {
    const tasks = allTasks();
    expect(pickNextChunk([], schedOpts())).toBeNull();
    const p1 = pickNextChunk(tasks, schedOpts());
    const p2 = pickNextChunk(tasks, schedOpts());
    expect(p1?.task.item.id).toBe(p2?.task.item.id);
    expect(p1!.reasons.length).toBeLessThanOrEqual(3);
    expect(p1!.chunkCount).toBeGreaterThan(0);
    const excluded = pickNextChunk(tasks, schedOpts({ excludeItemId: p1!.task.item.id }));
    expect(excluded?.task.item.id).not.toBe(p1!.task.item.id);
    const cooled = pickNextChunk(tasks, schedOpts({
      cooldownUntil: { [p1!.task.item.id]: 100 },
    }));
    expect(cooled?.task.item.id).not.toBe(p1!.task.item.id);
    // Everything cooled down: fast-forwards to earliest expiry instead of null.
    const allCooled = Object.fromEntries(tasks.map((t, i) => [t.item.id, 50 + i]));
    expect(pickNextChunk(tasks, schedOpts({ cooldownUntil: allCooled }))).not.toBeNull();
    // Single task excluded: falls back rather than returning null.
    expect(pickNextChunk([tasks[0]], schedOpts({ excludeItemId: tasks[0].item.id })))
      .not.toBeNull();
  });

  it('pickNextChunk: variety (no same kind/category back-to-back), reward chunk', () => {
    const tasks = allTasks();
    const first = pickNextChunk(tasks, schedOpts())!;
    const second = pickNextChunk(tasks, schedOpts({
      step: 1,
      history: [hist(first.kind, first.task.item.category, 0, first.task.item.id)],
    }))!;
    expect(second.kind).not.toBe(first.kind);
    expect(second.task.item.category).not.toBe(first.task.item.category);
    // After 3 grind-ish chunks the next pick is activity/story (reward).
    const grindHist = [hist('grind', 'Robberies', 0, 'a'), hist('collectible', 'Collectibles', 1, 'b'),
      hist('exploration', 'Exploration', 2, 'c')];
    const reward = pickNextChunk(tasks, schedOpts({ step: 3, history: grindHist }))!;
    expect(['activity', 'story']).toContain(reward.kind);
  });

  it('pickNextChunk: muted/nearby/platinum/hunt narrowing with fallback', () => {
    const tasks = allTasks();
    const muted = pickNextChunk(tasks, schedOpts({ mutedKinds: ['grind', 'collectible'] }))!;
    expect(['grind', 'collectible']).not.toContain(muted.kind);
    const mutedCat = pickNextChunk(tasks, schedOpts({ mutedCategories: ['Robberies'] }))!;
    expect(mutedCat.task.item.category).not.toBe('Robberies');
    const nearby = pickNextChunk(tasks, schedOpts({ nearbyOnly: true }))!;
    expect(nearby.task.proximity).toBe(0);
    const plat = pickNextChunk(tasks, schedOpts({
      platinumFocus: true, platinumIds: new Set(['vaults-hit']),
    }))!;
    expect(plat.task.item.id).toBe('vaults-hit');
    // Narrowing to an empty set falls back to the full pool.
    expect(pickNextChunk(tasks, schedOpts({
      platinumFocus: true, platinumIds: new Set(['ghost']),
    }))).not.toBeNull();
    const started = tasks.map((t) => t.item.id === 'vaults-hit'
      ? task('vaults-hit', { current: 7, remainingCount: 1 }) : t);
    const hunt = pickNextChunk(started, schedOpts({ huntMode: true }))!;
    expect(hunt.task.item.id).toBe('vaults-hit');
    expect(hunt.reasons.join(' ')).toMatch(/finish/i);
  });

  it('previewMix: rotates without immediate repeats, count handling', () => {
    const tasks = allTasks();
    const mix = previewMix(tasks, schedOpts(), 5);
    expect(mix).toHaveLength(5);
    for (let i = 1; i < mix.length; i++) {
      expect(mix[i].task.item.id).not.toBe(mix[i - 1].task.item.id);
      expect(mix[i].kind).not.toBe(mix[i - 1].kind);
    }
    expect(previewMix(tasks, schedOpts(), 0)).toEqual([]);
    expect(previewMix([], schedOpts(), 5)).toEqual([]);
    expect(previewMix(tasks, schedOpts())).toHaveLength(5); // default count
  });
});

/* ------------------------------------------------------------ deadlinePlan */
describe('deadlinePlan', () => {
  it('constants: default deadline/start/hours/pin total', () => {
    expect(DEFAULT_DEADLINE_DATE).toBe('2027-01-03');
    expect(DEFAULT_PLAN_START).toBe('2026-12-28');
    expect(DEFAULT_DEADLINE_HOURS).toBe(7);
    expect(TOTAL_MAP_PINS).toBe(14159);
    expect(Object.keys(PHASE_LABEL)).toEqual(['story', 'activities', 'collectibles', 'cleanup']);
  });

  it('daysLeftToDeadline: inclusive, plan-start anchoring, overdue, leap year', () => {
    // Before plan start: 28 Dec..3 Jan inclusive = 7 playing days.
    expect(daysLeftToDeadline('2027-01-03', new Date(2026, 11, 20)))
      .toEqual({ daysLeft: 7, overdue: false });
    expect(daysLeftToDeadline('2027-01-03', new Date(2026, 11, 28)))
      .toEqual({ daysLeft: 7, overdue: false });
    expect(daysLeftToDeadline('2027-01-03', new Date(2027, 0, 3, 23, 59)))
      .toEqual({ daysLeft: 1, overdue: false });
    expect(daysLeftToDeadline('2027-01-03', new Date(2027, 0, 4)))
      .toEqual({ daysLeft: 0, overdue: true });
    // Deadline before plan start counts from today, not the anchor.
    expect(daysLeftToDeadline('2026-12-25', new Date(2026, 11, 20)))
      .toEqual({ daysLeft: 6, overdue: false });
    // Leap February.
    expect(daysLeftToDeadline('2024-03-01', new Date(2024, 1, 28), '2024-01-01'))
      .toEqual({ daysLeft: 3, overdue: false });
    expect(daysLeftToDeadline('2026-03-01', new Date(2026, 1, 28), '2026-01-01'))
      .toEqual({ daysLeft: 2, overdue: false });
    // Garbage deadline falls back to the default date.
    expect(daysLeftToDeadline('garbage', new Date(2026, 11, 28)).daysLeft).toBe(7);
    expect(daysLeftToDeadline('', new Date(2026, 11, 28)).daysLeft).toBe(7);
  });

  // BUG: impossible calendar dates roll over (2027-02-31 -> 3 Mar) instead
  // of being rejected/clamped, silently extending the plan.
  it.fails('BUG daysLeftToDeadline: impossible date 2027-02-31 does not roll into March', () => {
    const r = daysLeftToDeadline('2027-02-31', new Date(2027, 1, 1), '2027-01-01');
    expect(r.overdue || r.daysLeft <= 28).toBe(true);
  });

  it('deadlinePhase boundaries', () => {
    expect(deadlinePhase(7, 100, false)).toBe('story');
    expect(deadlinePhase(5, 100, false)).toBe('story');
    expect(deadlinePhase(4, 100, false)).toBe('activities');
    expect(deadlinePhase(7, 100, true)).toBe('activities');
    expect(deadlinePhase(3, 100, true)).toBe('activities');
    expect(deadlinePhase(2, 100, true)).toBe('collectibles');
    expect(deadlinePhase(2, 15, true)).toBe('cleanup');
    expect(deadlinePhase(7, 10, false)).toBe('cleanup');
    expect(deadlinePhase(1, 100, false)).toBe('cleanup');
    expect(deadlinePhase(0, 0, true)).toBe('cleanup');
  });

  it('totalChunksRemaining: caps, currency, finished skipped', () => {
    expect(totalChunksRemaining([], 'balanced')).toBe(0);
    expect(totalChunksRemaining([task('collectible-cards')], 'balanced')).toBe(5); // 15/3
    expect(totalChunksRemaining([task('collectible-cards')], 'chill')).toBe(8); // ceil(15/2)
    expect(totalChunksRemaining([task('laundered-marked-bills')], 'balanced')).toBe(1);
    expect(totalChunksRemaining([task('laundered-marked-bills')], 'chill')).toBe(3); // 250k/100k
    expect(totalChunksRemaining(
      [task('vaults-hit', { current: 8, remainingCount: 0 })], 'balanced')).toBe(0);
  });

  const analytics = (over: Partial<TrackerAnalytics> = {}): TrackerAnalytics => ({
    ...computeAnalytics(createInitialState()), ...over,
  });

  it('computeDeadlinePlan: quotas, hours clamp, pins, phase, disabled flag', () => {
    const s = createInitialState();
    const tasks = [task('main-story'), task('collectible-cards')];
    const plan = computeDeadlinePlan(s, analytics(), tasks, 'balanced', new Date(2026, 11, 28));
    expect(plan.enabled).toBe(true);
    expect(plan.daysLeft).toBe(7);
    expect(plan.remainingPercent).toBe(100);
    expect(plan.remainingTrophies).toBe(54);
    expect(plan.remainingPins).toBe(TOTAL_MAP_PINS);
    expect(plan.percentPerDay).toBeCloseTo(100 / 7, 2);
    expect(plan.trophiesPerDay).toBe(8); // ceil(54/7)
    expect(plan.pinsPerDay).toBe(Math.ceil(TOTAL_MAP_PINS / 7));
    expect(plan.phase).toBe('story');
    expect(plan.phaseLabel).toBe(PHASE_LABEL.story);
    s.hiddenPinIds = ['a', 'a', 'b']; // duplicates counted once
    expect(computeDeadlinePlan(s, analytics(), tasks, 'balanced', new Date(2026, 11, 28))
      .remainingPins).toBe(TOTAL_MAP_PINS - 2);
    s.settings.deadlineHoursPerDay = 99;
    expect(computeDeadlinePlan(s, analytics(), tasks, 'balanced', new Date(2026, 11, 28))
      .hoursPerDay).toBe(16);
    s.settings.deadlineHoursPerDay = 0;
    expect(computeDeadlinePlan(s, analytics(), tasks, 'balanced', new Date(2026, 11, 28))
      .hoursPerDay).toBe(1);
    s.settings.deadlinePlanEnabled = false;
    expect(computeDeadlinePlan(s, analytics(), tasks, 'balanced', new Date(2026, 11, 28))
      .enabled).toBe(false);
    // Complete state: zero quotas, no warning.
    const done = createInitialState();
    for (const t of TROPHIES) done.trophies[t.id].unlocked = true;
    const donePlan = computeDeadlinePlan(done,
      analytics({ story100WeightedPercent: 100 }), [], 'balanced', new Date(2026, 11, 28));
    expect(donePlan.remainingPercent).toBe(0);
    expect(donePlan.chunksPerDay).toBe(0);
    expect(donePlan.warning).toBeNull();
    expect(donePlan.suggestedDeadlineDate).toBeNull();
  });

  it('computeDeadlinePlan: overdue + tight warnings suggest a later date', () => {
    const s = createInitialState();
    const overdue = computeDeadlinePlan(s, analytics(), [task('main-story')],
      'balanced', new Date(2027, 0, 10));
    expect(overdue.overdue).toBe(true);
    expect(overdue.daysLeft).toBe(0);
    expect(overdue.warning).toMatch(/Deadline passed/);
    expect(overdue.suggestedDeadlineDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(overdue.suggestedDeadlineDate! > '2027-01-10').toBe(true);
    const tightState = createInitialState();
    tightState.settings.deadlineDate = '2026-12-29';
    const many = CHECKLIST_ITEMS.map((c) => task(c.id));
    const tight = computeDeadlinePlan(tightState, analytics(), many,
      'chill', new Date(2026, 11, 28));
    expect(tight.warning).toMatch(/Very tight/);
    expect(tight.suggestedDeadlineDate! > '2026-12-29').toBe(true);
  });

  it('todayStatus: complete/overdue/pre-start/done/behind/on-track', () => {
    const base: DeadlinePlan = computeDeadlinePlan(createInitialState(), analytics(),
      [task('main-story')], 'balanced', new Date(2026, 11, 28));
    const complete = { ...base, remainingPercent: 0, remainingTrophies: 0 };
    expect(todayStatus(complete, 0, 0, new Date(2026, 11, 28)).status).toBe('complete');
    expect(todayStatus({ ...base, overdue: true }, 0, 0, new Date(2027, 0, 5)).status).toBe('overdue');
    expect(todayStatus(base, 0, 0, new Date(2026, 11, 20)).label).toMatch(/Starts 28 Dec/);
    expect(todayStatus(base, base.chunksPerDay, 0, new Date(2026, 11, 28, 10)).status).toBe('done');
    expect(todayStatus(base, 0, base.percentPerDay, new Date(2026, 11, 28, 10)).status).toBe('done');
    expect(todayStatus(base, 0, 0, new Date(2026, 11, 28, 19)).status).toBe('behind');
    expect(todayStatus(base, 0, 0, new Date(2026, 11, 28, 9)).status).toBe('on-track');
    const lastDay = { ...base, daysLeft: 1 };
    expect(todayStatus(lastDay, 0, 0, new Date(2027, 0, 3, 9)).status).toBe('behind');
    const st = todayStatus(base, 1, 1, new Date(2026, 11, 28, 9));
    expect(st.chunksLeftToday).toBe(base.chunksPerDay - 1);
    expect(st.percentLeftToday).toBeCloseTo(base.percentPerDay - 1, 2);
  });

  it('chapterPace: spread, disabled/overdue empty, chapter clamp', () => {
    const plan = computeDeadlinePlan(createInitialState(), analytics(),
      [task('main-story')], 'balanced', new Date(2026, 11, 28));
    const pace = chapterPace(1, plan, new Date(2026, 11, 28));
    expect(pace.map((p) => p.chapter)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const p of pace) {
      expect(p.byDate >= '2026-12-28').toBe(true);
      expect(p.byDate <= '2027-01-03').toBe(true);
    }
    expect(pace[pace.length - 1].byDate).toBe('2027-01-03');
    expect(chapterPace(5, plan, new Date(2026, 11, 28)).map((p) => p.chapter)).toEqual([5, 6]);
    expect(chapterPace(7, plan, new Date(2026, 11, 28))).toEqual([]);
    expect(chapterPace(1, { ...plan, enabled: false }, new Date(2026, 11, 28))).toEqual([]);
    expect(chapterPace(1, { ...plan, overdue: true }, new Date(2026, 11, 28))).toEqual([]);
    // Before plan start, pacing anchors at 28 Dec.
    const early = chapterPace(6, plan, new Date(2026, 11, 20));
    expect(early[0].byDate).toBe('2027-01-03');
  });

  it('sortDeadlineTrophies: platinum last, locked first, risk/phase/nearly-done', () => {
    const s = createInitialState();
    for (const phase of ['story', 'activities', 'collectibles', 'cleanup'] as const) {
      const sorted = sortDeadlineTrophies(TROPHIES, s, phase);
      expect(sorted[sorted.length - 1].id).toBe(PLATINUM_TROPHY_ID);
      expect(new Set(sorted.map((t) => t.id)).size).toBe(55);
    }
    const storySorted = sortDeadlineTrophies(TROPHIES, s, 'story');
    const firstSafeStory = storySorted.findIndex(
      (t) => t.category === 'Story' && t.missableRisk === 'safe_post_game');
    expect(firstSafeStory).toBeGreaterThanOrEqual(0);
    s.trophies[storySorted[0].id].unlocked = true;
    const resort = sortDeadlineTrophies(TROPHIES, s, 'story');
    expect(resort[0].id).not.toBe(storySorted[0].id);
    const input = [...TROPHIES];
    sortDeadlineTrophies(input, s, 'cleanup');
    expect(input[0].id).toBe(TROPHIES[0].id);
  });
});
