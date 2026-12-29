/**
 * QA Area A — core/pure utils + constants.
 * Covers: format, feedback, dailyGoal, lruCache, searchIndex, mapPipeline (tile bounds/URLs), pwa, gangIcons, mapFilterGroups,
 * mapFocus, pinState, photo, constants/themes, constants/version.
 * src/types is compile-time only (no runtime exports) — exercised indirectly
 * via typed factories here and in qa-data.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VISUAL_THEME, isValidVisualTheme, VISUAL_THEME_MAP, VISUAL_THEMES } from '../../src/constants/themes';
import { APP_VERSION, SW_CACHE_NAME } from '../../src/constants/version';
import type { MapPin } from '../../src/types';
import { dailyGoalState, dayKey, loadDailyActivity, recordDailyTick, DAILY_GOAL_TICKS } from '../../src/utils/dailyGoal';
import { CHANGELOG_URL, feedbackIssueUrl, REPO_URL } from '../../src/utils/feedback';
import { CONFIDENCE_META, formatDateTime, formatNumber, formatRelativeTime, GRADE_META, MISSABLE_META } from '../../src/utils/format';
import { GANGS, gangCounts, gangOfPin } from '../../src/utils/gangIcons';
import { LruCache } from '../../src/utils/lruCache';
import { cardSetCounts, cardSetOf, MAP_FILTER_GROUPS } from '../../src/utils/mapFilterGroups';
import { pinsForMapFocus } from '../../src/utils/mapFocus';
import { buildGtadbTileUrl, MAP_TILE_BOUNDS, MAP_TILE_EXT } from '../../src/utils/mapPipeline';
import { fileToProofDataUrl, isProofDataUrl } from '../../src/utils/photo';
import { deadlinePinRank, isMissablePin, isPinFound } from '../../src/utils/pinState';
import { applyAppleStatusBarStyle, applyPwaRootAttributes, getDisplayMode, getKeyboardInset, isIosDevice, isStandalonePwa, subscribeAppResume } from '../../src/utils/pwa';
import { BKTree, boundedLevenshtein, SearchIndex, type SearchDoc } from '../../src/utils/searchIndex';
import { createInitialState } from '../../src/utils/storage';

const pin = (over: Partial<MapPin> = {}): MapPin => ({
  id: 'p1', title: 'Pin', category: 'vault', x: 100, y: 200, ...over,
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

/* ------------------------------------------------------------------ format */
describe('format', () => {
  it('formatNumber: grouping, currency, zero, negative, fraction, huge', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(250000)).toBe((250000).toLocaleString());
    expect(formatNumber(250000, true)).toBe(`$${(250000).toLocaleString()}`);
    expect(formatNumber(-1234)).toBe((-1234).toLocaleString());
    expect(formatNumber(-1234, true)).toBe(`$${(-1234).toLocaleString()}`);
    expect(formatNumber(1.5)).toBe((1.5).toLocaleString());
    expect(formatNumber(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER.toLocaleString());
    expect(formatNumber(NaN)).toBe('NaN');
    expect(formatNumber(Infinity, true)).toBe('$∞');
    expect(formatNumber(5, false)).toBe('5');
  });

  it('formatRelativeTime: every bucket boundary with a frozen clock', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
    const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString();
    expect(formatRelativeTime(undefined)).toBe('Never');
    expect(formatRelativeTime('')).toBe('Never');
    expect(formatRelativeTime('not-a-date')).toBe('Unknown');
    expect(formatRelativeTime('2026-13-40T99:99:99Z')).toBe('Unknown');
    expect(formatRelativeTime(ago(0))).toBe('Just now');
    expect(formatRelativeTime(ago(9))).toBe('Just now');
    expect(formatRelativeTime(ago(10))).toBe('10s ago');
    expect(formatRelativeTime(ago(59))).toBe('59s ago');
    expect(formatRelativeTime(ago(60))).toBe('1m ago');
    expect(formatRelativeTime(ago(3599))).toBe('59m ago');
    expect(formatRelativeTime(ago(3600))).toBe('1h ago');
    expect(formatRelativeTime(ago(86399))).toBe('23h ago');
    const old = formatRelativeTime(ago(86400 * 40));
    expect(old).not.toMatch(/ago/);
    expect(old.length).toBeGreaterThan(3);
    // BUG-adjacent behaviour pinned as-is: any future timestamp reads "Just now".
    expect(formatRelativeTime(new Date(Date.now() + 86400e3 * 365).toISOString())).toBe('Just now');
  });

  it('formatDateTime: empty/invalid sentinel, valid renders month+day+time', () => {
    expect(formatDateTime(undefined)).toBe('—');
    expect(formatDateTime('')).toBe('—');
    expect(formatDateTime('garbage')).toBe('—');
    const out = formatDateTime('2026-12-28T15:04:00');
    expect(out).toMatch(/Dec/);
    expect(out).toMatch(/28/);
    expect(out).toMatch(/04/);
  });

  it('meta tables are complete over their unions with distinct tones/rings', () => {
    expect(Object.keys(MISSABLE_META).sort()).toEqual(
      ['confirmed_missable', 'disputed_potential', 'safe_post_game', 'story_decision', 'time_sensitive']);
    for (const m of Object.values(MISSABLE_META)) {
      expect(m.label.length).toBeGreaterThan(3);
      expect(m.shortLabel.length).toBeGreaterThan(3);
    }
    expect(MISSABLE_META.safe_post_game.tone).toBe('success');
    expect(Object.keys(CONFIDENCE_META).sort()).toEqual(
      ['community_reported', 'confirmed', 'disputed', 'unconfirmed']);
    expect(Object.keys(GRADE_META).sort()).toEqual(['bronze', 'gold', 'platinum', 'silver']);
    const rings = Object.values(GRADE_META).map((g) => g.ring);
    expect(new Set(rings).size).toBe(4);
    for (const g of Object.values(GRADE_META)) expect(g.ring).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

/* ---------------------------------------------------------------- feedback */
describe('feedback', () => {
  it('builds encoded issue URLs per kind with version/page/UA in body', () => {
    for (const [kind, label, prefix] of [
      ['bug', 'bug', '[Bug] '], ['feature', 'enhancement', '[Feature] '], ['wrong-pin', 'pin-data', '[Wrong pin] '],
    ] as const) {
      const url = new URL(feedbackIssueUrl(kind));
      expect(url.origin + url.pathname).toBe(`${REPO_URL}/issues/new`);
      expect(url.searchParams.get('labels')).toBe(label);
      expect(url.searchParams.get('title')).toBe(prefix);
      expect(url.searchParams.get('body')).toContain(`App version: ${APP_VERSION}`);
      expect(url.searchParams.get('body')).toContain('Page:');
      expect(url.searchParams.get('body')).toContain('Device/browser:');
    }
    expect(feedbackIssueUrl('bug')).not.toContain(' ');
  });

  it('wrong-pin body carries pin identity; county/approx fallbacks', () => {
    const url = new URL(feedbackIssueUrl('wrong-pin', {
      id: 'pin-1', title: 'Vault', category: 'vault', county: null, approximate: true,
    }));
    expect(url.searchParams.get('title')).toBe('[Wrong pin] Vault (pin-1)');
    const body = url.searchParams.get('body')!;
    expect(body).toContain('County: unknown');
    expect(body).toContain('Labelled: Approximate');
    const exact = new URL(feedbackIssueUrl('wrong-pin', {
      id: 'p', title: 'T', category: 'c', county: 'keys',
    }));
    expect(exact.searchParams.get('body')).toContain('Labelled: Exact');
    expect(exact.searchParams.get('body')).toContain('County: keys');
  });

  it('XSS/unicode/URL-metachar pin titles cannot break out of query params', () => {
    const evil = '<script>alert(1)</script> &labels=hacked#frag ?x=1\nline2 Übermacht 🏝️';
    const raw = feedbackIssueUrl('wrong-pin', { id: 'a&b=c', title: evil, category: 'vault' });
    expect(raw).not.toContain('<script>');
    expect(raw).not.toContain('#frag');
    const url = new URL(raw);
    expect(url.searchParams.get('labels')).toBe('pin-data'); // not overridden
    expect(url.searchParams.get('title')).toContain(evil);
    expect(url.searchParams.get('body')).toContain(evil);
    expect([...url.searchParams.keys()].sort()).toEqual(['body', 'labels', 'title']);
  });

  it('changelog/repo constants are https GitHub URLs', () => {
    expect(REPO_URL).toMatch(/^https:\/\/github\.com\//);
    expect(CHANGELOG_URL).toBe(`${REPO_URL}/blob/main/CHANGELOG.md`);
  });
});

/* --------------------------------------------------------------- dailyGoal */
describe('dailyGoal', () => {
  it('dayKey pads month/day and uses local calendar fields (leap day, year edge)', () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(dayKey(new Date(2024, 1, 29))).toBe('2024-02-29'); // leap
    expect(dayKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    expect(dayKey(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01');
  });

  it('load: absent/corrupt/non-object storage yields {}', () => {
    expect(loadDailyActivity()).toEqual({});
    localStorage.setItem('gta6-daily-activity-v1', '{broken');
    expect(loadDailyActivity()).toEqual({});
    localStorage.setItem('gta6-daily-activity-v1', '"string"');
    expect(loadDailyActivity()).toEqual({});
    localStorage.setItem('gta6-daily-activity-v1', 'null');
    expect(loadDailyActivity()).toEqual({});
    localStorage.setItem('gta6-daily-activity-v1', '{"2026-12-28":2}');
    expect(loadDailyActivity()).toEqual({ '2026-12-28': 2 });
  });

  // BUG: an array passes `typeof === 'object'`, ticks are set as named props
  // on the array and JSON.stringify drops them — the tick is silently lost.
  it('BUG dailyGoal: array-shaped stored activity is rejected, tick persists', () => {
    localStorage.setItem('gta6-daily-activity-v1', '[]');
    const out = recordDailyTick(new Date(2026, 11, 28));
    expect(out['2026-12-28']).toBe(1);
    expect(loadDailyActivity()['2026-12-28']).toBe(1);
  });

  // BUG: non-numeric/negative stored counts flow into percent/streak math.
  it('BUG dailyGoal: corrupt counts are sanitised to finite >=0', () => {
    localStorage.setItem('gta6-daily-activity-v1',
      JSON.stringify({ '2026-12-28': 'lots', '2026-12-27': -5, '2026-12-26': null }));
    const s = dailyGoalState(loadDailyActivity(), new Date(2026, 11, 28));
    expect(Number.isFinite(s.percent)).toBe(true);
    expect(s.todayTicks).toBeGreaterThanOrEqual(0);
    expect(s.percent).toBeGreaterThanOrEqual(0);
  });

  it('recordDailyTick increments, persists, prunes to newest 120 keys', () => {
    const now = new Date(2026, 11, 28);
    expect(recordDailyTick(now)['2026-12-28']).toBe(1);
    expect(recordDailyTick(now)['2026-12-28']).toBe(2);
    expect(loadDailyActivity()['2026-12-28']).toBe(2);
    const many: Record<string, number> = {};
    for (let i = 0; i < 130; i++) many[`2020-01-${String(i).padStart(3, '0')}`] = 1;
    localStorage.setItem('gta6-daily-activity-v1', JSON.stringify(many));
    const pruned = recordDailyTick(now);
    expect(Object.keys(pruned)).toHaveLength(120);
    expect(pruned['2026-12-28']).toBe(1);
  });

  it('recordDailyTick survives quota throws (returns in-memory activity)', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceeded'); });
    expect(recordDailyTick(new Date(2026, 11, 28))['2026-12-28']).toBe(1);
  });

  it('dailyGoalState: percent cap, done flag, streak incl. not-yet-today rule', () => {
    const now = new Date(2026, 11, 28);
    expect(DAILY_GOAL_TICKS).toBe(3);
    expect(dailyGoalState({}, now)).toEqual(
      { todayTicks: 0, goal: 3, percent: 0, doneToday: false, streak: 0 });
    expect(dailyGoalState({ '2026-12-28': 1 }, now).percent).toBe(33);
    expect(dailyGoalState({ '2026-12-28': 2 }, now).percent).toBe(67);
    expect(dailyGoalState({ '2026-12-28': 99 }, now).percent).toBe(100);
    // Goal met today + yesterday + day before = 3; gap stops the count.
    const a = { '2026-12-28': 3, '2026-12-27': 5, '2026-12-26': 3, '2026-12-24': 9 };
    expect(dailyGoalState(a, now).streak).toBe(3);
    // Not yet met today: streak counts back from yesterday (not broken).
    const b = { '2026-12-28': 1, '2026-12-27': 3, '2026-12-26': 3 };
    expect(dailyGoalState(b, now).streak).toBe(2);
    expect(dailyGoalState(b, now).doneToday).toBe(false);
  });

  it('streak crosses leap day and year boundary via calendar arithmetic', () => {
    const leap = { '2024-03-01': 3, '2024-02-29': 3, '2024-02-28': 3 };
    expect(dailyGoalState(leap, new Date(2024, 2, 1)).streak).toBe(3);
    const yr = { '2027-01-01': 3, '2026-12-31': 3, '2026-12-30': 3 };
    expect(dailyGoalState(yr, new Date(2027, 0, 1)).streak).toBe(3);
    // Non-leap Feb: Mar 1 back to Feb 28 directly.
    const nl = { '2026-03-01': 3, '2026-02-28': 3 };
    expect(dailyGoalState(nl, new Date(2026, 2, 1)).streak).toBe(2);
  });
});

/* ---------------------------------------------------------------- lruCache */
describe('LruCache', () => {
  it('evicts least-recently-used; get refreshes recency; overwrite refreshes', () => {
    const c = new LruCache<string, number>(3);
    c.set('a', 1); c.set('b', 2); c.set('c', 3);
    expect(c.get('a')).toBe(1); // a now MRU
    c.set('d', 4); // evicts b
    expect(c.get('b')).toBeUndefined();
    expect([c.get('a'), c.get('c'), c.get('d')]).toEqual([1, 3, 4]);
    expect(c.size).toBe(3);
    c.set('a', 10); // overwrite: no eviction, value updated
    expect(c.size).toBe(3);
    expect(c.get('a')).toBe(10);
  });

  it('capacity clamps to >=1; hitRate math; clear keeps metrics', () => {
    const c = new LruCache<string, number>(0);
    c.set('a', 1); c.set('b', 2);
    expect(c.size).toBe(1);
    expect(c.get('a')).toBeUndefined();
    expect(c.get('b')).toBe(2);
    expect(c.hits).toBe(1); expect(c.misses).toBe(1); expect(c.hitRate).toBe(0.5);
    c.clear();
    expect(c.size).toBe(0);
    expect(c.hitRate).toBe(0.5); // metrics survive clear (documented behaviour)
    expect(new LruCache(4).hitRate).toBe(0);
  });

  it('TTL: expires strictly after expiresAt; get does not extend; set resets', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const c = new LruCache<string, number>(4, 1000);
    c.set('a', 1);
    vi.setSystemTime(1_001_000);
    expect(c.get('a')).toBe(1); // exactly at expiry: still valid (> check)
    vi.setSystemTime(1_001_001);
    expect(c.get('a')).toBeUndefined();
    expect(c.size).toBe(0);
    c.set('b', 2);
    vi.setSystemTime(1_001_500);
    expect(c.get('b')).toBe(2);
    c.set('b', 3); // resets TTL
    vi.setSystemTime(1_002_400);
    expect(c.get('b')).toBe(3);
    const noTtl = new LruCache<string, number>(2, -5); // negative TTL = no expiry
    noTtl.set('x', 9);
    vi.setSystemTime(9_999_999_999);
    expect(noTtl.get('x')).toBe(9);
  });

  it('object/undefined keys and undefined values', () => {
    const c = new LruCache<object, number>(2);
    const k = {};
    c.set(k, 7);
    expect(c.get(k)).toBe(7);
    expect(c.get({})).toBeUndefined();
    const u = new LruCache<string, undefined>(2);
    u.set('a', undefined);
    expect(u.get('a')).toBeUndefined();
    expect(u.hits).toBe(1); // stored undefined still counts as a hit
  });

  // BUG: eviction looks up oldest key and skips eviction when it is
  // `undefined`, so an undefined oldest key lets the cache grow past capacity.
  it('BUG LruCache: undefined oldest key still evicts (size stays <= capacity)', () => {
    const c = new LruCache<unknown, number>(2);
    c.set(undefined, 1); c.set('b', 2); c.set('c', 3);
    expect(c.size).toBeLessThanOrEqual(2);
  });

  // BUG: fractional/NaN capacity is not normalised (Math.max(1, NaN) is NaN),
  // so the size check never fires and the cache is unbounded.
  it('BUG LruCache: NaN/fractional capacity is normalised to a bound', () => {
    const c = new LruCache<string, number>(NaN);
    for (let i = 0; i < 200; i++) c.set(`k${i}`, i);
    expect(c.size).toBeLessThanOrEqual(64);
    const f = new LruCache<string, number>(2.5);
    f.set('a', 1); f.set('b', 2); f.set('c', 3);
    expect(f.size).toBeLessThanOrEqual(2);
  });
});

/* ------------------------------------------------------------- searchIndex */
describe('searchIndex', () => {
  it('boundedLevenshtein: identity, edits, bound, empty, unicode code units', () => {
    expect(boundedLevenshtein('', '')).toBe(0);
    expect(boundedLevenshtein('abc', 'abc')).toBe(0);
    expect(boundedLevenshtein('abc', 'abd')).toBe(1);
    expect(boundedLevenshtein('abc', 'ab')).toBe(1);
    expect(boundedLevenshtein('kitten', 'sitting', 3)).toBe(3);
    expect(boundedLevenshtein('kitten', 'sitting', 2)).toBe(3); // maxDist+1 sentinel
    expect(boundedLevenshtein('', 'abcd', 2)).toBe(3);
    expect(boundedLevenshtein('abcd', '', 10)).toBe(4);
    expect(boundedLevenshtein('flamingo', 'flamingo')).toBe(0);
    expect(boundedLevenshtein('café', 'cafe')).toBe(1);
    // Symmetry on a small corpus.
    for (const [a, b] of [['vault', 'vualt'], ['gang', 'gangs'], ['keys', 'key']]) {
      expect(boundedLevenshtein(a, b, 5)).toBe(boundedLevenshtein(b, a, 5));
    }
  });

  it('BKTree: insert dedupe/empty, search radius vs brute force', () => {
    const words = ['vault', 'vualt', 'vaults', 'gang', 'gangs', 'flamingo', 'keys', 'key', 'yoga'];
    const bk = new BKTree();
    expect(bk.search('vault')).toEqual([]);
    bk.insert('');
    expect(bk.size).toBe(0);
    for (const w of words) bk.insert(w);
    bk.insert('vault'); // duplicate ignored
    expect(bk.size).toBe(words.length);
    for (const q of ['vault', 'gang', 'key', 'flamingo', 'zzzz']) {
      for (const d of [0, 1, 2]) {
        const got = bk.search(q, d).map((r) => r.word).sort();
        const want = words.filter((w) => boundedLevenshtein(q, w, 16) <= d).sort();
        expect(got).toEqual(want);
      }
    }
    expect(bk.search('vault', 0)).toEqual([{ word: 'vault', distance: 0 }]);
  });

  const docs: SearchDoc[] = [
    { id: 't1', kind: 'trophy', title: 'Maximum Withdrawal', keywords: 'vault bank robbery' },
    { id: 'c1', kind: 'checklist', title: 'Vaults Hit', keywords: 'bank vault' },
    { id: 'p1', kind: 'pin', title: 'Cocaine Flamingo', keywords: 'flamingo collectible' },
    { id: 'g1', kind: 'guide', title: 'Secret Ending', keywords: 'spoiler finale', spoiler: true },
    { id: 'p2', kind: 'pin', title: 'Übermacht Dogfight', keywords: 'vehicle standout' },
  ];

  it('SearchIndex: exact/prefix/fuzzy ranking, spoiler filter, limit, cache', () => {
    const idx = new SearchIndex(docs);
    expect(idx.search('')).toEqual([]);
    expect(idx.search('   ')).toEqual([]);
    expect(idx.search('!!!<script>')).toEqual([]); // XSS-ish query tokenises away
    expect(idx.search('vault').map((d) => d.id)).toContain('c1');
    expect(idx.search('flam').map((d) => d.id)).toEqual(['p1']); // prefix
    expect(idx.search('flamingp').map((d) => d.id)).toContain('p1'); // typo fuzzy
    expect(idx.search('secret').map((d) => d.id)).toEqual(['g1']);
    expect(idx.search('secret', 30, false)).toEqual([]); // spoiler excluded
    expect(idx.search('vault', 1)).toHaveLength(1);
    expect(idx.search('vault', 0)).toEqual([]);
    const first = idx.search('vault');
    expect(idx.search('vault')).toBe(first); // LRU cache hit, same reference
    expect(idx.cacheHitRate).toBeGreaterThan(0);
    // Title phrase boost: exact title query ranks that doc first.
    expect(idx.search('vaults hit')[0].id).toBe('c1');
    expect(idx.search('maximum withdrawal')[0].id).toBe('t1');
  });

  it('SearchIndex: single-char tokens ignored; case/whitespace normalised', () => {
    const idx = new SearchIndex(docs);
    expect(idx.search('a')).toEqual([]);
    expect(idx.search('  VAULT  ').map((d) => d.id)).toEqual(idx.search('vault').map((d) => d.id));
  });

  // BUG: tokenize strips non-ASCII letters, so a CJK/accented-only query can
  // never match (accented Latin partially survives via the ASCII remainder).
  it('BUG SearchIndex: unicode (CJK) titles are searchable', () => {
    const idx = new SearchIndex([
      { id: 'u1', kind: 'pin', title: '東京タワー', keywords: '東京' },
    ]);
    expect(idx.search('東京').map((d) => d.id)).toEqual(['u1']);
  });

  // BUG: negative limit slices from the end instead of returning nothing.
  it('BUG SearchIndex: negative limit returns []', () => {
    const idx = new SearchIndex(docs);
    expect(idx.search('vault', -1)).toEqual([]);
  });
});

/* ------------------------------------------------------------- mapPipeline */
describe('mapPipeline', () => {
  it('tile bounds/url: zooms 0..5 only, ext switch, base concatenation', () => {
    expect(Object.keys(MAP_TILE_BOUNDS)).toEqual(['0', '1', '2', '3', '4', '5']);
    for (const b of Object.values(MAP_TILE_BOUNDS)) {
      expect(b.maxX).toBeGreaterThan(b.minX);
      expect(b.maxY).toBeGreaterThan(b.minY);
    }
    expect(MAP_TILE_EXT).toBe('jpg');
    expect(buildGtadbTileUrl('https://x/', 2, 3, 4)).toBe('https://x/map/gtadb/2/2,3,4.jpg');
    expect(buildGtadbTileUrl('https://x/', 2, 3, 4, 'webp')).toBe('https://x/map/gtadb/2/2,3,4.webp');
  });

});

/* --------------------------------------------------------------------- pwa */
describe('pwa', () => {
  const setMatchMedia = (matches: boolean) => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true, writable: true,
      value: (q: string) => ({ matches, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
    });
  };
  const setNavigator = (over: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(over)) {
      Object.defineProperty(navigator, k, { configurable: true, value: v });
    }
  };

  it('standalone detection: media query, iOS standalone flag, throw safety', () => {
    setMatchMedia(true); setNavigator({ standalone: false });
    expect(isStandalonePwa()).toBe(true);
    expect(getDisplayMode()).toBe('standalone');
    setMatchMedia(false); setNavigator({ standalone: true });
    expect(isStandalonePwa()).toBe(true);
    setNavigator({ standalone: false });
    expect(isStandalonePwa()).toBe(false);
    expect(getDisplayMode()).toBe('browser');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true, writable: true, value: () => { throw new Error('nope'); },
    });
    expect(isStandalonePwa()).toBe(false);
  });

  it('iOS detection: UA tokens, iPadOS desktop-UA heuristic, negatives', () => {
    setNavigator({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)', platform: 'iPhone', maxTouchPoints: 5 });
    expect(isIosDevice()).toBe(true);
    setNavigator({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel', maxTouchPoints: 5 });
    expect(isIosDevice()).toBe(true); // iPadOS masquerading as Mac
    setNavigator({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel', maxTouchPoints: 0 });
    expect(isIosDevice()).toBe(false);
    setNavigator({ userAgent: 'Mozilla/5.0 (Linux; Android 15)', platform: 'Linux armv8l', maxTouchPoints: 5 });
    expect(isIosDevice()).toBe(false);
  });

  it('applyPwaRootAttributes stamps html dataset; status bar meta toggles', () => {
    setMatchMedia(true);
    setNavigator({ userAgent: 'iPhone', platform: 'iPhone', maxTouchPoints: 5, standalone: false });
    expect(applyPwaRootAttributes()).toEqual({ standalone: true, ios: true });
    expect(document.documentElement.getAttribute('data-standalone')).toBe('true');
    expect(document.documentElement.getAttribute('data-ios')).toBe('true');
    const meta = document.createElement('meta');
    meta.id = 'apple-status-bar-meta';
    document.head.appendChild(meta);
    applyAppleStatusBarStyle(true);
    expect(meta.content).toBe('black');
    applyAppleStatusBarStyle(false);
    expect(meta.content).toBe('default');
    meta.remove();
    expect(() => applyAppleStatusBarStyle(true)).not.toThrow(); // absent meta
  });

  it('getKeyboardInset: threshold 80, clamping, non-finite guards', () => {
    expect(getKeyboardInset(800, 800)).toBe(0);
    expect(getKeyboardInset(800, 721)).toBe(0); // 79 < 80 toolbar noise
    expect(getKeyboardInset(800, 720)).toBe(80);
    expect(getKeyboardInset(800, 500)).toBe(300);
    expect(getKeyboardInset(800, 500, 50)).toBe(250);
    expect(getKeyboardInset(800, 100)).toBe(700);
    expect(getKeyboardInset(800, -1000)).toBe(800); // clamped to innerHeight
    expect(getKeyboardInset(800, 900)).toBe(0); // negative raw
    expect(getKeyboardInset(NaN, 500)).toBe(0);
    expect(getKeyboardInset(800, Infinity)).toBe(0);
    expect(getKeyboardInset(800.4, 500.2)).toBe(300); // rounded
  });

  it('subscribeAppResume: visibility/pageshow semantics + unsubscribe', () => {
    const cb = vi.fn();
    const off = subscribeAppResume(cb);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(cb).not.toHaveBeenCalled();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(cb).toHaveBeenCalledTimes(1);
    const show = new Event('pageshow') as PageTransitionEvent;
    Object.defineProperty(show, 'persisted', { value: false });
    window.dispatchEvent(show);
    expect(cb).toHaveBeenCalledTimes(1); // non-BFCache pageshow ignored
    const bfcache = new Event('pageshow') as PageTransitionEvent;
    Object.defineProperty(bfcache, 'persisted', { value: true });
    window.dispatchEvent(bfcache);
    expect(cb).toHaveBeenCalledTimes(2);
    off();
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(bfcache);
    expect(cb).toHaveBeenCalledTimes(2);
  });
});

/* ------------------------------------------------- gangIcons/filterGroups */
describe('gangIcons + mapFilterGroups', () => {
  it('gangOfPin: non-gang null, subItem wins, title hints, fallback other', () => {
    expect(gangOfPin(pin({ category: 'vault', title: 'Kingfishers' }))).toBeNull();
    expect(gangOfPin(pin({ category: 'gang', subItemId: 'gang-m7', title: 'Kingfishers HQ' }))?.id).toBe('gang-m7');
    expect(gangOfPin(pin({ category: 'gang', subItemId: 'bogus', title: 'Guardia Brothers — dock' }))?.id).toBe('gang-guardia');
    expect(gangOfPin(pin({ category: 'gang', title: 'KINGPIN bowling' }))?.id).toBe('gang-kolt');
    expect(gangOfPin(pin({ category: 'gang', title: 'Sound4Sound studio' }))?.id).toBe('gang-san4san');
    expect(gangOfPin(pin({ category: 'gang', title: 'M7 warehouse' }))?.id).toBe('gang-m7');
    expect(gangOfPin(pin({ category: 'gang', title: 'M70 warehouse' }))?.id).toBe('gang-other'); // \bm7\b
    expect(gangOfPin(pin({ category: 'gang', title: 'La Polilla Negra' }))?.id).toBe('gang-polilla');
    expect(gangOfPin(pin({ category: 'gang', title: 'Random hideout' }))?.id).toBe('gang-other');
    expect(GANGS).toHaveLength(9);
    expect(new Set(GANGS.map((g) => g.id)).size).toBe(9);
    expect(new Set(GANGS.map((g) => g.color)).size).toBe(9);
    for (const g of GANGS) {
      expect(g.monogram.length).toBeGreaterThanOrEqual(1);
      expect(g.monogram.length).toBeLessThanOrEqual(3);
      expect(g.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('gangCounts: only present gangs, GANGS order, found subset', () => {
    const pins = [
      pin({ id: '1', category: 'gang', subItemId: 'gang-m7' }),
      pin({ id: '2', category: 'gang', subItemId: 'gang-kingfishers' }),
      pin({ id: '3', category: 'gang', subItemId: 'gang-m7' }),
      pin({ id: '4', category: 'vault' }),
    ];
    const counts = gangCounts(pins, new Set(['1', '4', 'ghost']));
    expect(counts.map((c) => [c.gang.id, c.found, c.total])).toEqual([
      ['gang-kingfishers', 0, 1], ['gang-m7', 1, 2],
    ]);
    expect(gangCounts([], new Set())).toEqual([]);
  });

  it('MAP_FILTER_GROUPS partitions all 53 categories exactly once', () => {
    const cats = MAP_FILTER_GROUPS.flatMap((g) => g.categories);
    expect(cats).toHaveLength(53);
    expect(new Set(cats).size).toBe(53);
    for (const g of MAP_FILTER_GROUPS) {
      expect(g.categories).toContain(g.icon); // rail icon is a member category
      expect(g.label.length).toBeGreaterThan(0);
    }
    expect(new Set(MAP_FILTER_GROUPS.map((g) => g.id)).size).toBe(MAP_FILTER_GROUPS.length);
  });

  it('cardSetOf/cardSetCounts: suffix parsing, other bucket, sort order', () => {
    expect(cardSetOf({ title: 'Ace - Gold' })).toBe('Gold');
    expect(cardSetOf({ title: 'A - B - Silver' })).toBe('Silver'); // last separator
    expect(cardSetOf({ title: 'NoSeparator' })).toBe('Other cards');
    expect(cardSetOf({ title: 'Trailing - ' })).toBe('Other cards');
    expect(cardSetOf({ title: 'Ünïcode - Platin🏝️' })).toBe('Platin🏝️');
    const pins = [
      pin({ id: '1', category: 'card', title: 'A - Gold' }),
      pin({ id: '2', category: 'card', title: 'B - Gold' }),
      pin({ id: '3', category: 'card', title: 'C - Silver' }),
      pin({ id: '4', category: 'vault', title: 'D - Gold' }),
    ];
    expect(cardSetCounts(pins, new Set(['1']))).toEqual([
      { set: 'Gold', found: 1, total: 2 }, { set: 'Silver', found: 0, total: 1 },
    ]);
    expect(cardSetCounts([], new Set())).toEqual([]);
  });
});

/* ------------------------------------------------------- mapFocus/pinState */
describe('mapFocus + pinState', () => {
  const pins = [
    pin({ id: 'a', checklistId: 'vaults-hit', category: 'vault', county: 'keys' }),
    pin({ id: 'b', checklistId: 'vaults-hit', category: 'safe', county: 'kelly' }),
    pin({ id: 'c', category: 'gang', county: 'keys' }),
  ];
  const countyOf = (p: MapPin) => p.county ?? null;

  it('pinsForMapFocus precedence: checklist > county > pinId > category', () => {
    expect(pinsForMapFocus(pins, { checklistId: 'vaults-hit', source: 's' }, countyOf)
      .map((p) => p.id)).toEqual(['a', 'b']);
    expect(pinsForMapFocus(pins, { checklistId: 'vaults-hit', category: 'safe', source: 's' }, countyOf)
      .map((p) => p.id)).toEqual(['b']); // category narrows checklist set
    expect(pinsForMapFocus(pins, { county: 'keys', pinId: 'b', source: 's' }, countyOf)
      .map((p) => p.id)).toEqual(['a', 'c']); // county beats pinId
    expect(pinsForMapFocus(pins, { pinId: 'b', category: 'gang', source: 's' }, countyOf)
      .map((p) => p.id)).toEqual(['b']);
    expect(pinsForMapFocus(pins, { category: 'gang', source: 's' }, countyOf)
      .map((p) => p.id)).toEqual(['c']);
    expect(pinsForMapFocus(pins, { source: 's' }, countyOf)).toEqual([]);
    expect(pinsForMapFocus([], { pinId: 'a', source: 's' })).toEqual([]);
    // Unknown checklist falls through to category rather than empty.
    expect(pinsForMapFocus(pins, { checklistId: 'nope', category: 'gang', source: 's' }, countyOf)
      .map((p) => p.id)).toEqual(['c']);
    // County without a resolver falls through to pinId.
    expect(pinsForMapFocus(pins, { county: 'keys', pinId: 'b', source: 's' })
      .map((p) => p.id)).toEqual(['b']);
  });

  it('isPinFound: hidden set, drone matrix, checklist/trophy sub-items, unlock', () => {
    const st = createInitialState();
    expect(isPinFound(pin(), st)).toBe(false);
    st.hiddenPinIds = ['p1'];
    expect(isPinFound(pin(), st)).toBe(true);
    expect(isPinFound(pin({ id: 'x' }), st, new Set(['x']))).toBe(true); // explicit set
    const drone = pin({ id: 'd', droneVanId: 'tf-1' });
    st.droneMatrix = { 'tf-1-1': true, 'tf-1-2': true };
    expect(isPinFound(drone, st)).toBe(false); // needs all 3 races
    st.droneMatrix['tf-1-3'] = true;
    expect(isPinFound(drone, st)).toBe(true);
    const chk = pin({ id: 'k', checklistId: 'vaults-hit', subItemId: 'vlt-1' });
    expect(isPinFound(chk, st)).toBe(false);
    st.checklist['vaults-hit'].subChecked = ['vlt-1'];
    expect(isPinFound(chk, st)).toBe(true);
    const tro = pin({ id: 't', trophyId: 'little-boxes', subItemId: 'gar-mitchel' });
    st.trophies['little-boxes'].subChecked = [];
    expect(isPinFound(tro, st)).toBe(false);
    st.trophies['little-boxes'].subChecked = ['gar-mitchel'];
    expect(isPinFound(tro, st)).toBe(true);
    const troWhole = pin({ id: 't2', trophyId: 'little-boxes' });
    expect(isPinFound(troWhole, st)).toBe(false);
    st.trophies['little-boxes'].unlocked = true;
    expect(isPinFound(troWhole, st)).toBe(true);
    // Checklist link without subItemId does not derive found-ness.
    expect(isPinFound(pin({ id: 'z', checklistId: 'vaults-hit' }), st)).toBe(false);
  });

  it('isMissablePin/deadlinePinRank tiers', () => {
    // vault category links vaults-hit; rank depends on its risk/trophy links.
    const vaultPin = pin({ category: 'vault' });
    expect(typeof isMissablePin(vaultPin)).toBe('boolean');
    expect(deadlinePinRank(vaultPin)).toBeGreaterThanOrEqual(0);
    expect(deadlinePinRank(vaultPin)).toBeLessThanOrEqual(3);
    expect(deadlinePinRank(pin({ category: 'custom' }))).toBe(3);
    const trophyPin = pin({ category: 'custom', trophyId: 'little-boxes' });
    if (!isMissablePin(trophyPin)) expect(deadlinePinRank(trophyPin)).toBe(1);
    // Unknown ids never throw.
    expect(isMissablePin(pin({ checklistId: 'nope', trophyId: 'nope' }))).toBe(false);
  });
});

/* -------------------------------------------------------------------- photo */
describe('photo', () => {
  it('isProofDataUrl: allowed types, caps, rejects svg/gif/whitespace/garbage', () => {
    expect(isProofDataUrl('data:image/jpeg;base64,/9j/abc=')).toBe(true);
    expect(isProofDataUrl('data:image/png;base64,iVBORw0=')).toBe(true);
    expect(isProofDataUrl('data:image/webp;base64,UklGRg==')).toBe(true);
    expect(isProofDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isProofDataUrl('data:image/gif;base64,R0lGOD')).toBe(false);
    expect(isProofDataUrl('data:image/jpeg;base64,')).toBe(false);
    expect(isProofDataUrl('data:image/jpeg;base64,ab cd')).toBe(false);
    expect(isProofDataUrl('DATA:image/jpeg;base64,abcd')).toBe(false);
    expect(isProofDataUrl(`data:image/jpeg;base64,${'A'.repeat(600_000)}`)).toBe(false);
    expect(isProofDataUrl(null)).toBe(false);
    expect(isProofDataUrl(42)).toBe(false);
    expect(isProofDataUrl(undefined)).toBe(false);
  });

  const mockImage = (w: number, h: number, fail = false) => {
    class FakeImage {
      naturalWidth = w; naturalHeight = h;
      onload: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => (fail ? this.onerror?.(new Error('bad')) : this.onload?.()));
      }
    }
    vi.stubGlobal('Image', FakeImage);
  };
  const mockCanvas = (ctxNull = false, sizes: number[] = [100]) => {
    const calls: { w: number; h: number; quality: number[] } = { w: 0, h: 0, quality: [] };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      calls.w = this.width; calls.h = this.height;
      return (ctxNull ? null : { drawImage: vi.fn() }) as never;
    });
    let i = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation((_t?: string, q?: number) => {
      calls.quality.push(q ?? -1);
      return `data:image/jpeg;base64,${'A'.repeat(sizes[Math.min(i++, sizes.length - 1)])}`;
    });
    return calls;
  };

  it('fileToProofDataUrl: non-image, load error, no ctx — all null + URL revoked', async () => {
    const create = vi.fn(() => 'blob:fake');
    const revoke = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: revoke });
    expect(await fileToProofDataUrl(new File(['x'], 'a.txt', { type: 'text/plain' }))).toBeNull();
    expect(create).not.toHaveBeenCalled();
    mockImage(100, 100, true);
    expect(await fileToProofDataUrl(new File(['x'], 'a.jpg', { type: 'image/jpeg' }))).toBeNull();
    expect(revoke).toHaveBeenCalledWith('blob:fake');
    mockImage(100, 100);
    mockCanvas(true);
    expect(await fileToProofDataUrl(new File(['x'], 'a.jpg', { type: 'image/jpeg' }))).toBeNull();
    vi.unstubAllGlobals();
  });

  it('fileToProofDataUrl: downscales to maxSide, keeps aspect, recompresses oversize', async () => {
    vi.stubGlobal('URL', { ...URL, createObjectURL: () => 'blob:x', revokeObjectURL: vi.fn() });
    mockImage(1800, 900);
    const calls = mockCanvas(false, [100]);
    const out = await fileToProofDataUrl(new File(['x'], 'a.png', { type: 'image/png' }), 900);
    expect(out).toContain('data:image/jpeg');
    expect([calls.w, calls.h]).toEqual([900, 450]);
    expect(calls.quality).toEqual([0.72]);
    // Small image is never upscaled.
    mockImage(100, 50);
    const calls2 = mockCanvas(false, [100]);
    await fileToProofDataUrl(new File(['x'], 'a.png', { type: 'image/png' }), 900);
    expect([calls2.w, calls2.h]).toEqual([100, 50]);
    // Oversize first encode triggers the 0.5-quality retry.
    mockImage(1800, 900);
    const calls3 = mockCanvas(false, [500_000, 100]);
    await fileToProofDataUrl(new File(['x'], 'a.png', { type: 'image/png' }));
    expect(calls3.quality).toEqual([0.72, 0.5]);
    vi.unstubAllGlobals();
  });
});

/* --------------------------------------------------------------- constants */
describe('constants', () => {
  it('themes: 9 unique, map complete, default valid, guard rejects junk', () => {
    expect(VISUAL_THEMES).toHaveLength(9);
    expect(new Set(VISUAL_THEMES.map((t) => t.id)).size).toBe(9);
    expect(new Set(VISUAL_THEMES.map((t) => t.name)).size).toBe(9);
    for (const t of VISUAL_THEMES) {
      expect(VISUAL_THEME_MAP[t.id]).toBe(t);
      expect(isValidVisualTheme(t.id)).toBe(true);
      expect(['Vibrant', 'Warm', 'Minimal']).toContain(t.group);
      for (const c of [t.themeColorLight, t.themeColorDark, t.preview.primary,
        t.preview.secondary, t.preview.accent, t.preview.bgDark, t.preview.bgLight]) {
        expect(c).toMatch(/^#[0-9a-f]{6}$/i);
      }
      expect(t.preview.radius).toMatch(/^\d+px$/);
      expect(t.preview.meshLight).toContain('radial-gradient');
      expect(t.preview.meshDark).toContain('radial-gradient');
      expect(t.tagline.length).toBeGreaterThan(5);
    }
    expect(isValidVisualTheme(DEFAULT_VISUAL_THEME)).toBe(true);
    for (const bad of [null, undefined, 42, '', 'toString', '__proto__', 'CYBERPUNK', {}]) {
      expect(isValidVisualTheme(bad)).toBe(false);
    }
  });

  it('version: semver shape and SW cache name shape', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(SW_CACHE_NAME).toMatch(/^gta6-tracker-v\d+$/);
  });
});
