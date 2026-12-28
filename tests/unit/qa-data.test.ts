/**
 * QA Area A — data integrity for every src/data/* module.
 * IDs unique, cross-references resolve, bounds/weights/counts pinned.
 * src/types has no runtime exports; its unions are mirrored here as
 * runtime sets so data drifting outside a union fails loudly.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CHAPTERS, CHAPTER_MAP } from '../../src/data/chapters';
import { CHECKLIST_ITEMS, CHECKLIST_MAP } from '../../src/data/checklist';
import { COLLECTIBLE_PINS } from '../../src/data/collectiblePins';
import {
  CHEAT_SHEET_CARDS, DRONE_VANS, SHOOTING_COURSES, WAINK_CATEGORIES,
} from '../../src/data/companion';
import {
  COUNTY_BY_REGION, COUNTY_MAP, getCountyBounds, getCountyForPin,
  isPointInPolygon, LEONIDA_COUNTIES,
} from '../../src/data/counties';
import {
  COMMUNITY_DISCOVERIES, PLATINUM_GUIDE, STORY_100_GUIDE,
} from '../../src/data/guides';
import {
  buildAutoRoute, clusterPins, computeOverlapOffsets, CUSTOM_PIN_COLORS,
  CUSTOM_PIN_ICONS, DEFAULT_MAP_PINS, DEFAULT_MAP_PREFS, DRONE_ROUTE_PIN_IDS,
  findPinForChecklist, findPinForTrophy, getCategoryTrackerProgress,
  loadAllMapPins, loadCollectiblePins, loadMapPrefs, MAP_HEIGHT,
  MAP_REGION_PRESETS, MAP_WIDTH, PIN_CATEGORY_GROUPS, PIN_CATEGORY_META,
  ROUTE_PX_PER_MILE, saveMapPrefs, toGtadbWorldCoords, VAULT_ROUTE_PIN_IDS,
} from '../../src/data/mapPins';
import {
  GTA6HELP_PINS, MAP_DATA_ATTRIBUTION, MAP_DATA_CITE_AS, MAP_DATA_UPDATED, PIN_ID_ALIASES,
} from '../../src/data/gta6helpPins';
import { MANUAL_SAVE_PLAN, MISSABLE_ENTRIES } from '../../src/data/missables';
import {
  CHECKLIST_PIN_ID_MAP, findPinIdForChecklist, findPinIdForTrophy, TROPHY_PIN_ID_MAP,
} from '../../src/data/pinLinks';
import { REMAINING_PINS } from '../../src/data/remainingPins';
import { TROPHIES, TROPHY_MAP } from '../../src/data/trophies';
import { TROPHY_SUB_CHECKLISTS } from '../../src/data/trophySubChecklists';
import { VERIFIED_GTADB_PINS } from '../../src/data/verifiedGtadbPins';
import type { MapPin, MapPinCategory } from '../../src/types';
import { TOTAL_MAP_PINS } from '../../src/utils/deadlinePlan';
import { createInitialState } from '../../src/utils/storage';

afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

const ALL_CATEGORIES: MapPinCategory[] = [
  'vault', 'small_bank', 'payday', 'gang', 'dropoff', 'drone', 'shooting', 'yoga',
  'stunt', 'race', 'garage', 'safehouse', 'shop', 'weapon', 'landmark', 'waink',
  'flamingo', 'card', 'meteorite', 'doubloon', 'underwater', 'street_art',
  'legendary_animal', 'collectible', 'encounter', 'secret', 'loot', 'vehicle',
  'hidden_package', 'scoop', 'safe', 'bridge', 'clothing', 'tow_atm', 'hoop',
  'basejump', 'watch', 'treasure', 'smash', 'kittylab', 'target_deck', 'arcade',
  'knife_flight', 'fishing', 'food', 'atm', 'fuel', 'transit', 'airport',
  'parking', 'gym', 'playlist', 'custom',
];
const RISKS = ['confirmed_missable', 'disputed_potential', 'story_decision', 'time_sensitive', 'safe_post_game'];
const CONFIDENCE = ['confirmed', 'community_reported', 'disputed', 'unconfirmed'];
const REGIONS = ['Leonida Keys', 'Port Gellhorn', 'Vice City', 'Kelly County', 'Balsero', 'Ambrosia', 'Moreau', 'Statewide'];
const slug = /^[a-z0-9]+(-[a-z0-9]+)*$/;

let ALL_PINS: MapPin[] = [];
let ALIASES: Record<string, string> = {};
beforeAll(async () => {
  const loaded = await loadAllMapPins();
  ALL_PINS = loaded.pins;
  ALIASES = loaded.aliases;
});

/* ---------------------------------------------------------------- chapters */
describe('data/chapters', () => {
  it('7 chapters 0..6 in order, map mirrors list, fields populated', () => {
    expect(CHAPTERS.map((c) => c.id)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (const c of CHAPTERS) {
      expect(CHAPTER_MAP[c.id]).toBe(c);
      for (const f of [c.name, c.subtitle, c.location, c.missionCountLabel, c.saveAdvice]) {
        expect(f.trim().length).toBeGreaterThan(2);
      }
    }
    expect(new Set(CHAPTERS.map((c) => c.name)).size).toBe(7);
  });
});

/* --------------------------------------------------------------- checklist */
describe('data/checklist', () => {
  it('35 items, unique slug ids, map mirrors list', () => {
    expect(CHECKLIST_ITEMS).toHaveLength(35);
    expect(new Set(CHECKLIST_ITEMS.map((c) => c.id)).size).toBe(35);
    for (const c of CHECKLIST_ITEMS) {
      expect(c.id).toMatch(slug);
      expect(CHECKLIST_MAP[c.id]).toBe(c);
    }
  });

  it('weights sum to 100 with main story = 50 and the rest sharing 50', () => {
    const sum = CHECKLIST_ITEMS.reduce((s, c) => s + c.weightPercent, 0);
    expect(sum).toBeCloseTo(100, 9);
    expect(CHECKLIST_MAP['main-story'].weightPercent).toBe(50);
    const rest = CHECKLIST_ITEMS.filter((c) => c.id !== 'main-story')
      .reduce((s, c) => s + c.weightPercent, 0);
    expect(rest).toBeCloseTo(50, 9);
    for (const c of CHECKLIST_ITEMS) {
      expect(c.weightPercent).toBeGreaterThan(0);
      expect(c.weightPercent).toBeLessThanOrEqual(50);
    }
  });

  it('order and officialOrder are permutations of 1..35', () => {
    const perm = Array.from({ length: 35 }, (_, i) => i + 1);
    expect([...CHECKLIST_ITEMS.map((c) => c.order)].sort((a, b) => a - b)).toEqual(perm);
    expect([...CHECKLIST_ITEMS.map((c) => c.officialOrder)].sort((a, b) => a - b)).toEqual(perm);
  });

  it('counts/chapters/enums/regions valid; trophy refs resolve; sub-items sane', () => {
    const categories = new Set(CHECKLIST_ITEMS.map((c) => c.category));
    expect(categories.size).toBeGreaterThanOrEqual(10);
    for (const c of CHECKLIST_ITEMS) {
      expect(c.name.trim().length).toBeGreaterThan(2);
      expect(c.oneLiner.trim().length).toBeGreaterThan(5);
      expect(c.requiredCount).toBeGreaterThan(0);
      expect(c.totalAvailable).toBeGreaterThanOrEqual(c.requiredCount);
      expect(c.unit.trim().length).toBeGreaterThan(0);
      expect(c.chapter).toBeGreaterThanOrEqual(0);
      expect(c.chapter).toBeLessThanOrEqual(6);
      expect(['Story & Tasks', 'Exploration & Activities', 'Discovery']).toContain(c.officialGroup);
      expect(['critical', 'high', 'medium', 'low']).toContain(c.priority);
      expect(RISKS).toContain(c.missableRisk);
      expect(CONFIDENCE).toContain(c.confidence);
      expect(c.regions.length).toBeGreaterThan(0);
      for (const r of c.regions) expect(REGIONS).toContain(r);
      expect(new Set(c.regions).size).toBe(c.regions.length);
      for (const id of c.relatedTrophyIds) expect(TROPHY_MAP[id], `${c.id}->${id}`).toBeDefined();
      expect(new Set(c.relatedTrophyIds).size).toBe(c.relatedTrophyIds.length);
      expect(Array.isArray(c.instructions)).toBe(true);
      expect(Array.isArray(c.tips)).toBe(true);
      expect(Array.isArray(c.prerequisites)).toBe(true);
      if (c.isCurrency) {
        expect(c.stepSize).toBeGreaterThanOrEqual(5000);
        expect(c.requiredCount).toBeGreaterThanOrEqual(100000);
      }
      if (c.subItems) {
        expect(new Set(c.subItems.map((s) => s.id)).size).toBe(c.subItems.length);
        for (const s of c.subItems) {
          expect(s.id.trim().length).toBeGreaterThan(0);
          expect(s.label.trim().length).toBeGreaterThan(0);
        }
      }
    }
    // Official-group weights: Story & Tasks dominates (main story inside).
    const groupWeight = (g: string) => CHECKLIST_ITEMS
      .filter((c) => c.officialGroup === g).reduce((s, c) => s + c.weightPercent, 0);
    expect(groupWeight('Story & Tasks')).toBeGreaterThan(50);
    expect(groupWeight('Story & Tasks') + groupWeight('Exploration & Activities')
      + groupWeight('Discovery')).toBeCloseTo(100, 9);
  });
});

/* ---------------------------------------------------------------- trophies */
describe('data/trophies', () => {
  it('55 trophies: 1 platinum / 2 gold / 6 silver / 46 bronze, unique ids+orders', () => {
    expect(TROPHIES).toHaveLength(55);
    expect(new Set(TROPHIES.map((t) => t.id)).size).toBe(55);
    expect(new Set(TROPHIES.map((t) => t.order)).size).toBe(55);
    const grade = (g: string) => TROPHIES.filter((t) => t.grade === g).length;
    expect([grade('platinum'), grade('gold'), grade('silver'), grade('bronze')])
      .toEqual([1, 2, 6, 46]);
    const plat = TROPHIES.find((t) => t.grade === 'platinum')!;
    expect(plat.id).toBe('vice-got-a-price');
    expect(plat.category).toBe('Platinum');
    for (const t of TROPHIES) {
      expect(t.id).toMatch(slug);
      expect(TROPHY_MAP[t.id]).toBe(t);
    }
    expect(TROPHIES.filter((t) => t.hidden)).toHaveLength(28);
  });

  it('fields/enums valid, checklist refs resolve, targets positive', () => {
    for (const t of TROPHIES) {
      expect(t.name.trim().length).toBeGreaterThan(2);
      expect(t.officialDescription.trim().length).toBeGreaterThan(5);
      expect(t.unlockExplanation.trim().length).toBeGreaterThan(5);
      expect(['Platinum', 'Story', 'Side Missions', 'Activities', 'Collectibles', 'Miscellaneous'])
        .toContain(t.category);
      expect(RISKS).toContain(t.missableRisk);
      expect(CONFIDENCE).toContain(t.confidence);
      expect(['critical', 'high', 'medium', 'low']).toContain(t.priority);
      expect(t.chapter).toBeGreaterThanOrEqual(0);
      expect(t.chapter).toBeLessThanOrEqual(6);
      expect(Array.isArray(t.walkthrough)).toBe(true);
      expect(Array.isArray(t.tips)).toBe(true);
      for (const id of t.relatedChecklistIds) {
        expect(CHECKLIST_MAP[id], `${t.id}->${id}`).toBeDefined();
      }
      if (t.targetCount !== undefined) {
        expect(t.targetCount).toBeGreaterThan(0);
        expect(Number.isInteger(t.targetCount)).toBe(true);
      }
      if (t.subItems) {
        expect(new Set(t.subItems.map((s) => s.id)).size).toBe(t.subItems.length);
      }
    }
    // A Long Road tracks the 35 checklist items.
    expect(TROPHY_MAP['a-long-road'].targetCount).toBe(35);
    expect(TROPHY_MAP['top-fun'].targetCount).toBe(14);
    expect(TROPHY_MAP['pest-control'].targetCount).toBe(9);
  });

  it('trophy sub-checklists: keys are trophies, counts match targets, ids unique', () => {
    expect(Object.keys(TROPHY_SUB_CHECKLISTS).sort())
      .toEqual(['little-boxes', 'master-of-none', 'pest-control', 'strangers-and-freaks']);
    for (const [id, subs] of Object.entries(TROPHY_SUB_CHECKLISTS)) {
      expect(TROPHY_MAP[id]).toBeDefined();
      expect(subs.length).toBe(TROPHY_MAP[id].targetCount);
      expect(new Set(subs.map((s) => s.id)).size).toBe(subs.length);
      for (const s of subs) expect(s.label.trim().length).toBeGreaterThan(0);
    }
    // Pest-control gang sub-ids are exactly the gang identities used on pins.
    expect(TROPHY_SUB_CHECKLISTS['pest-control'].map((s) => s.id).sort()).toEqual([
      'gang-final-chapter', 'gang-guardia', 'gang-kingfishers', 'gang-kolt',
      'gang-m7', 'gang-other', 'gang-polilla', 'gang-ptt', 'gang-san4san',
    ]);
  });
});

/* ---------------------------------------------- guides/missables/companion */
describe('data/guides + missables + companion', () => {
  it('guides: counts, unique ids across tracks, track/chapter/refs valid', () => {
    expect(STORY_100_GUIDE).toHaveLength(6);
    expect(PLATINUM_GUIDE).toHaveLength(5);
    expect(COMMUNITY_DISCOVERIES).toHaveLength(9);
    const guides = [...STORY_100_GUIDE, ...PLATINUM_GUIDE];
    expect(new Set(guides.map((g) => g.id)).size).toBe(guides.length);
    for (const g of STORY_100_GUIDE) expect(g.track).toBe('story_100');
    for (const g of PLATINUM_GUIDE) expect(g.track).toBe('platinum');
    for (const g of guides) {
      expect(g.title.trim().length).toBeGreaterThan(2);
      expect(g.summary.trim().length).toBeGreaterThan(5);
      expect(g.steps.length).toBeGreaterThan(0);
      expect(g.chapter).toBeGreaterThanOrEqual(0);
      expect(g.chapter).toBeLessThanOrEqual(6);
      for (const id of g.relatedTrophyIds ?? []) expect(TROPHY_MAP[id]).toBeDefined();
      for (const id of g.relatedChecklistIds ?? []) expect(CHECKLIST_MAP[id]).toBeDefined();
    }
    expect(new Set(COMMUNITY_DISCOVERIES.map((d) => d.id)).size).toBe(9);
    for (const d of COMMUNITY_DISCOVERIES) {
      expect(['Bug & Workaround', 'Hidden Mechanic', 'Efficiency', 'Disputed Fact', 'Save Strategy'])
        .toContain(d.category);
      expect(CONFIDENCE).toContain(d.confidence);
      expect(d.details.trim().length).toBeGreaterThan(10);
    }
  });

  it('missables + manual save plan: unique ids, refs resolve, chapters ordered', () => {
    expect(MISSABLE_ENTRIES).toHaveLength(9);
    expect(new Set(MISSABLE_ENTRIES.map((m) => m.id)).size).toBe(9);
    for (const m of MISSABLE_ENTRIES) {
      expect(RISKS).toContain(m.classification);
      expect(CONFIDENCE).toContain(m.confidence);
      expect(m.whatCanBeMissed.trim().length).toBeGreaterThan(5);
      expect(m.howToPrevent.trim().length).toBeGreaterThan(5);
      for (const id of m.relatedTrophyIds) expect(TROPHY_MAP[id]).toBeDefined();
      for (const id of m.relatedChecklistIds) expect(CHECKLIST_MAP[id]).toBeDefined();
    }
    expect(MISSABLE_ENTRIES.some((m) => m.id === 'miss-no-replay')).toBe(true);
    expect(MANUAL_SAVE_PLAN).toHaveLength(6);
    expect(MANUAL_SAVE_PLAN.map((s) => s.chapter)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const s of MANUAL_SAVE_PLAN) {
      expect(s.slotRange.trim().length).toBeGreaterThan(0);
      expect(s.whyImportant.trim().length).toBeGreaterThan(5);
    }
  });

  it('companion: 14 drone vans x3, shooting tiers sum 42, WAiNK sums 108, cheat cards', () => {
    expect(DRONE_VANS).toHaveLength(14);
    expect(new Set(DRONE_VANS.map((v) => v.id)).size).toBe(14);
    expect(DRONE_VANS.map((v) => v.id)).toEqual(
      Array.from({ length: 14 }, (_, i) => `tf-${i + 1}`));
    for (const v of DRONE_VANS) {
      expect(v.courses).toHaveLength(3);
      expect(new Set(v.courses).size).toBe(3);
      expect(REGIONS).toContain(v.region);
    }
    expect(SHOOTING_COURSES).toHaveLength(12);
    expect(SHOOTING_COURSES.reduce((s, c) => s + c.tiers, 0)).toBe(42);
    expect(SHOOTING_COURSES.filter((c) => c.venue === 'Griffin Shooting Range')
      .reduce((s, c) => s + c.tiers, 0)).toBe(18);
    expect(SHOOTING_COURSES.filter((c) => c.venue === 'Rodgers Ranch')
      .reduce((s, c) => s + c.tiers, 0)).toBe(24);
    expect(new Set(SHOOTING_COURSES.map((c) => c.id)).size).toBe(12);
    expect(WAINK_CATEGORIES).toHaveLength(5);
    expect(WAINK_CATEGORIES.reduce((s, c) => s + c.total, 0)).toBe(108);
    expect(WAINK_CATEGORIES.map((c) => c.id))
      .toEqual(['landmarks', 'curiosities', 'sculptures', 'billboards', 'tags']);
    // WAiNK category ids match the initial-state counter keys.
    expect(Object.keys(createInitialState().wainkCounts).sort())
      .toEqual(WAINK_CATEGORIES.map((c) => c.id).sort());
    expect(new Set(CHEAT_SHEET_CARDS.map((c) => c.id)).size).toBe(CHEAT_SHEET_CARDS.length);
    for (const c of CHEAT_SHEET_CARDS) {
      expect(['amber', 'info', 'vice', 'danger', 'success']).toContain(c.tone);
      expect(c.points.length).toBeGreaterThan(0);
      for (const p of c.points) expect(p.trim().length).toBeGreaterThan(5);
    }
  });
});

/* ---------------------------------------------------------------- counties */
describe('data/counties', () => {
  it('7 counties, south-to-north order 1..7, polygons inside map bounds', () => {
    expect(LEONIDA_COUNTIES).toHaveLength(7);
    expect(LEONIDA_COUNTIES.map((c) => c.orderSouthToNorth)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(new Set(LEONIDA_COUNTIES.map((c) => c.id)).size).toBe(7);
    for (const c of LEONIDA_COUNTIES) {
      expect(COUNTY_MAP[c.id]).toBe(c);
      expect(COUNTY_BY_REGION[c.regionLabel]).toBe(c);
      expect(REGIONS).toContain(c.regionLabel);
      expect(c.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(c.polygon.length).toBeGreaterThanOrEqual(4);
      for (const [x, y] of c.polygon) {
        expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(MAP_WIDTH);
        expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(MAP_HEIGHT);
      }
      const b = getCountyBounds(c);
      expect(b.minX).toBe(Math.min(...c.polygon.map((p) => p[0])));
      expect(b.maxY).toBe(Math.max(...c.polygon.map((p) => p[1])));
      expect(b.maxX).toBeGreaterThan(b.minX);
      expect(b.maxY).toBeGreaterThan(b.minY);
    }
  });

  it('isPointInPolygon: square, concave, outside, degenerate', () => {
    const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(isPointInPolygon(5, 5, square)).toBe(true);
    expect(isPointInPolygon(15, 5, square)).toBe(false);
    expect(isPointInPolygon(-1, 5, square)).toBe(false);
    expect(isPointInPolygon(5, -1, square)).toBe(false);
    const concave: [number, number][] = [[0, 0], [10, 0], [10, 10], [5, 5], [0, 10]];
    expect(isPointInPolygon(5, 2, concave)).toBe(true);
    expect(isPointInPolygon(5, 8, concave)).toBe(false); // in the notch
    expect(isPointInPolygon(5, 5, [])).toBe(false);
  });

  it('getCountyForPin: stored county > region > smallest polygon > null', () => {
    expect(getCountyForPin({ x: 0, y: 0, county: 'keys' })).toBe('keys');
    expect(getCountyForPin({ x: 0, y: 0, county: 'bogus', region: 'Vice City' })).toBe('vice-city');
    expect(getCountyForPin({ x: 0, y: 0, region: 'Moreau' })).toBe('moreau');
    // Point inside Balsero (small) and Vice City polygons: smallest wins.
    expect(getCountyForPin({ x: 445, y: 480 })).toBe('balsero');
    expect(getCountyForPin({ x: 10, y: 10 })).toBeNull();
    expect(getCountyForPin({ x: NaN, y: NaN })).toBeNull();
  });
});

/* ----------------------------------------------------------------- mapPins */
describe('data/mapPins meta + prefs', () => {
  it('category meta covers exactly the 53 pin categories; links resolve', () => {
    expect(Object.keys(PIN_CATEGORY_META).sort()).toEqual([...ALL_CATEGORIES].sort());
    for (const [cat, meta] of Object.entries(PIN_CATEGORY_META)) {
      expect(meta.label.trim().length).toBeGreaterThan(2);
      expect(meta.short.trim().length).toBeGreaterThan(1);
      expect(meta.color).toMatch(/^#[0-9a-f]{6}$/i);
      if (meta.linkedChecklistId) {
        expect(CHECKLIST_MAP[meta.linkedChecklistId], cat).toBeDefined();
      }
      if (meta.linkedTrophyId) expect(TROPHY_MAP[meta.linkedTrophyId], cat).toBeDefined();
    }
    expect(PIN_CATEGORY_META.landmark.isWaink).toBe(true);
    expect(PIN_CATEGORY_META.waink.isWaink).toBe(true);
    const grouped = PIN_CATEGORY_GROUPS.flatMap((g) => g.categories);
    expect([...grouped].sort()).toEqual([...ALL_CATEGORIES].sort());
    expect(CUSTOM_PIN_ICONS.every((c) => ALL_CATEGORIES.includes(c))).toBe(true);
    expect(new Set(CUSTOM_PIN_ICONS).size).toBe(CUSTOM_PIN_ICONS.length);
    expect(new Set(CUSTOM_PIN_COLORS).size).toBe(CUSTOM_PIN_COLORS.length);
    for (const c of CUSTOM_PIN_COLORS) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
    expect([MAP_WIDTH, MAP_HEIGHT]).toEqual([768, 1024]);
  });

  it('region presets inside map, zooms sane, unique ids', () => {
    expect(new Set(MAP_REGION_PRESETS.map((p) => p.id)).size).toBe(MAP_REGION_PRESETS.length);
    expect(MAP_REGION_PRESETS[0]).toEqual({ id: 'all', label: 'All' });
    for (const p of MAP_REGION_PRESETS.slice(1)) {
      expect(p.center).toBeDefined();
      expect(p.center![0]).toBeGreaterThanOrEqual(0);
      expect(p.center![0]).toBeLessThanOrEqual(MAP_WIDTH);
      expect(p.center![1]).toBeGreaterThanOrEqual(0);
      expect(p.center![1]).toBeLessThanOrEqual(MAP_HEIGHT);
      expect(p.zoom!).toBeGreaterThanOrEqual(0);
      expect(p.zoom!).toBeLessThanOrEqual(5);
    }
  });

  it('map prefs: defaults, round-trip, corrupt/clamp/enum validation, quota', () => {
    expect(loadMapPrefs()).toEqual(DEFAULT_MAP_PREFS);
    const custom = { ...DEFAULT_MAP_PREFS, baseStyle: 'night' as const, markerScale: 1.5, heatmap: true };
    saveMapPrefs(custom);
    expect(loadMapPrefs()).toEqual(custom);
    localStorage.setItem('gta6-map-prefs-v4', '{corrupt');
    expect(loadMapPrefs()).toEqual(DEFAULT_MAP_PREFS);
    localStorage.setItem('gta6-map-prefs-v4', 'null');
    expect(loadMapPrefs()).toEqual(DEFAULT_MAP_PREFS);
    localStorage.setItem('gta6-map-prefs-v4', JSON.stringify({
      baseStyle: 'neon', markerScale: 99, markerOpacity: 0.01, foundMode: 'bogus',
      markerOrder: 'bogus', detailMode: 'popup', countyBorders: 'bogus',
      cityLabels: 'bogus', showGrid: 'yes',
    }));
    const cleaned = loadMapPrefs();
    expect(cleaned.baseStyle).toBe(DEFAULT_MAP_PREFS.baseStyle);
    expect(cleaned.markerScale).toBe(2);
    expect(cleaned.markerOpacity).toBe(0.35);
    expect(cleaned.foundMode).toBe(DEFAULT_MAP_PREFS.foundMode);
    expect(cleaned.detailMode).toBe('popup');
    expect(cleaned.showGrid).toBe(DEFAULT_MAP_PREFS.showGrid);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(() => saveMapPrefs(custom)).not.toThrow();
  });

  it('getCategoryTrackerProgress branches', () => {
    const s = createInitialState();
    expect(getCategoryTrackerProgress('waink', s)).toEqual({ done: 0, total: 100 });
    s.wainkCounts.landmarks = 31;
    expect(getCategoryTrackerProgress('landmark', s)).toEqual({ done: 31, total: 100 });
    expect(getCategoryTrackerProgress('card', s)?.total).toBe(18);
    expect(getCategoryTrackerProgress('flamingo', s)?.total).toBe(125);
    expect(getCategoryTrackerProgress('underwater', s)?.total).toBe(33);
    expect(getCategoryTrackerProgress('vault', s)?.total).toBe(8);
    expect(getCategoryTrackerProgress('small_bank', s)?.total).toBe(14);
    expect(getCategoryTrackerProgress('gang', s)?.total).toBe(9);
    expect(getCategoryTrackerProgress('drone', s)).toEqual({ done: 0, total: 42 });
    s.droneMatrix = { 'tf-1-1': true, 'tf-1-2': true };
    expect(getCategoryTrackerProgress('drone', s)?.done).toBe(2);
    expect(getCategoryTrackerProgress('shooting', s)?.total).toBe(42);
    expect(getCategoryTrackerProgress('yoga', s)?.total).toBe(18);
    expect(getCategoryTrackerProgress('garage', s)).toEqual({ done: 0, total: 8 });
    s.trophies['little-boxes'].subChecked = ['gar-mitchel'];
    expect(getCategoryTrackerProgress('garage', s)?.done).toBe(1);
    expect(getCategoryTrackerProgress('custom', s)).toBeNull();
    expect(getCategoryTrackerProgress('food', s)).toBeNull();
  });

  it('computeOverlapOffsets: passthrough modes, separation, bounded displacement', () => {
    const pins: MapPin[] = [
      { id: 'a', title: 'A', category: 'vault', x: 400, y: 500 },
      { id: 'b', title: 'B', category: 'vault', x: 400, y: 500 },
      { id: 'c', title: 'C', category: 'vault', x: 401, y: 500 },
      { id: 'far', title: 'F', category: 'vault', x: 100, y: 100 },
    ];
    const off = computeOverlapOffsets(pins, 3, false);
    expect(off.get('b')).toEqual([400, 500]);
    expect(computeOverlapOffsets(pins, 1.5, true).get('b')).toEqual([400, 500]); // zoom < 2
    const on = computeOverlapOffsets(pins, 3, true);
    expect(on.get('a')).toEqual([400, 500]); // first pin never moves
    expect(on.get('far')).toEqual([100, 100]);
    expect(on.get('b')).not.toEqual([400, 500]); // colliding pin displaced
    for (const [x, y] of on.values()) {
      expect(x).toBeGreaterThanOrEqual(8); expect(x).toBeLessThanOrEqual(MAP_WIDTH - 8);
      expect(y).toBeGreaterThanOrEqual(8); expect(y).toBeLessThanOrEqual(MAP_HEIGHT - 8);
    }
    // Displacement stays within ~one threshold of the true position.
    const [bx, by] = on.get('b')!;
    expect(Math.hypot(bx - 400, by - 500)).toBeLessThan(20);
    expect(computeOverlapOffsets([], 3, true).size).toBe(0);
    expect(computeOverlapOffsets([pins[0]], 3, true).get('a')).toEqual([400, 500]);
  });

  it('buildAutoRoute: empty, nearest order, region grouping, maxStops, miles', () => {
    expect(buildAutoRoute([], 'nearest', null, null)).toEqual({ ordered: [], totalMiles: 0 });
    const pins: MapPin[] = [
      { id: 'far', title: 'F', category: 'vault', x: 480, y: 0, region: 'B' },
      { id: 'near', title: 'N', category: 'vault', x: 48, y: 0, region: 'A' },
      { id: 'mid', title: 'M', category: 'vault', x: 96, y: 0, region: 'A' },
    ];
    const route = buildAutoRoute(pins, 'nearest', { x: 0, y: 0 }, null);
    expect(route.ordered.map((p) => p.id)).toEqual(['near', 'mid', 'far']);
    expect(route.totalMiles).toBeCloseTo((48 + 384) / ROUTE_PX_PER_MILE, 10);
    expect(buildAutoRoute(pins, 'nearest', { x: 0, y: 0 }, 2).ordered).toHaveLength(2);
    expect(buildAutoRoute(pins, 'nearest', { x: 0, y: 0 }, 0).ordered).toHaveLength(3);
    const regional = buildAutoRoute(pins, 'region', { x: 0, y: 0 }, null);
    expect(regional.ordered.map((p) => p.id)).toEqual(['near', 'mid', 'far']);
    expect(buildAutoRoute([pins[0]], 'region', null, null).totalMiles).toBe(0);
    const input = [...pins];
    buildAutoRoute(pins, 'nearest', null, null);
    expect(pins).toEqual(input);
  });

  it('findPin helpers + world coords + clusterPins delegation', () => {
    const vaultPin = findPinForChecklist('vaults-hit');
    expect(vaultPin?.checklistId).toBe('vaults-hit');
    expect(findPinForChecklist('ghost')).toBeUndefined();
    expect(findPinForTrophy('ghost')).toBeUndefined();
    const trophyPin = DEFAULT_MAP_PINS.find((p) => p.trophyId);
    if (trophyPin) expect(findPinForTrophy(trophyPin.trophyId!)?.trophyId).toBe(trophyPin.trophyId);
    expect(toGtadbWorldCoords(512, 512)).toEqual({ wx: 0, wy: 0, grid: 'E5' });
    expect(toGtadbWorldCoords(0, 0).grid).toBe('A1');
    expect(toGtadbWorldCoords(768, 1024).grid).toBe('H6');
    expect(toGtadbWorldCoords(-9999, -9999).grid).toBe('A1'); // clamped
    expect(toGtadbWorldCoords(99999, 99999).grid).toBe('H6');
    const clustered = clusterPins(DEFAULT_MAP_PINS.slice(0, 50), 0, true);
    expect(clustered.singles.length
      + clustered.clusters.reduce((n, c) => n + c.pins.length, 0)).toBe(50);
  });
});

/* ------------------------------------------------------------- pin datasets */
function assertPinDataset(name: string, pins: readonly MapPin[], expectedCount: number) {
  expect(pins.length, name).toBe(expectedCount);
  expect(new Set(pins.map((p) => p.id)).size, `${name} unique ids`).toBe(pins.length);
  // Aggregate violations: one assertion per dataset keeps 14k-pin checks fast.
  const bad: string[] = [];
  const cats = new Set<string>(ALL_CATEGORIES);
  for (const p of pins) {
    if (!p.id.trim() || !p.title.trim()) bad.push(`${p.id}:empty id/title`);
    if (!cats.has(p.category)) bad.push(`${p.id}:category ${p.category}`);
    if (!(Number.isFinite(p.x) && p.x >= 0 && p.x <= MAP_WIDTH)) bad.push(`${p.id}:x=${p.x}`);
    if (!(Number.isFinite(p.y) && p.y >= 0 && p.y <= MAP_HEIGHT)) bad.push(`${p.id}:y=${p.y}`);
    if (p.checklistId && !CHECKLIST_MAP[p.checklistId]) bad.push(`${p.id}:checklist ${p.checklistId}`);
    if (p.trophyId && !TROPHY_MAP[p.trophyId]) bad.push(`${p.id}:trophy ${p.trophyId}`);
    if (p.county && !COUNTY_MAP[p.county]) bad.push(`${p.id}:county ${p.county}`);
    if (p.confidence && p.confidence !== 'verified' && p.confidence !== 'approximate') {
      bad.push(`${p.id}:confidence ${p.confidence}`);
    }
    if (p.sourceUrls) for (const u of p.sourceUrls) if (!u.startsWith('https://')) bad.push(`${p.id}:url ${u}`);
    if (p.lastVerified && !/^\d{4}-\d{2}-\d{2}$/.test(p.lastVerified)) bad.push(`${p.id}:date`);
  }
  expect(bad.slice(0, 20), name).toEqual([]);
}

describe('data/pin datasets', () => {
  it('counts: DEFAULT 501, VERIFIED 380, COLLECTIBLE 1857, REMAINING 6653, ALL 14159', async () => {
    assertPinDataset('DEFAULT_MAP_PINS', DEFAULT_MAP_PINS, 501);
    assertPinDataset('VERIFIED_GTADB_PINS', VERIFIED_GTADB_PINS, 380);
    assertPinDataset('COLLECTIBLE_PINS', COLLECTIBLE_PINS, 1857);
    assertPinDataset('REMAINING_PINS', REMAINING_PINS as MapPin[], 6653);
    assertPinDataset('ALL (gta6help)', ALL_PINS, 14159);
    expect(TOTAL_MAP_PINS).toBe(ALL_PINS.length);
    // Deprecated loader returns the same dataset; loader caches.
    expect(await loadCollectiblePins()).toBe(ALL_PINS);
    expect((await loadAllMapPins()).pins).toBe(ALL_PINS);
  });

  it('ALL pins: every non-custom category present, key category counts', () => {
    const counts = new Map<string, number>();
    for (const p of ALL_PINS) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    expect([...counts.keys()].sort())
      .toEqual(ALL_CATEGORIES.filter((c) => c !== 'custom').sort());
    expect(counts.get('vault')).toBe(8);
    expect(counts.get('small_bank')).toBe(14);
    expect(counts.get('payday')).toBe(7);
    expect(counts.get('gang')).toBe(40);
    expect(counts.get('flamingo')).toBe(125);
    expect(counts.get('stunt')).toBe(130);
    expect(counts.get('underwater')).toBe(33);
    expect(counts.get('card')).toBe(481);
    expect(counts.get('waink')).toBe(108);
    expect(counts.get('vehicle')).toBe(1000);
    expect([...counts.values()].reduce((a, b) => a + b, 0)).toBe(14159);
    // Counties: every pin has a valid county in the merged dataset.
    expect(ALL_PINS.every((p) => p.county && COUNTY_MAP[p.county])).toBe(true);
    const perCounty = new Map<string, number>();
    for (const p of ALL_PINS) perCounty.set(p.county!, (perCounty.get(p.county!) ?? 0) + 1);
    expect([...perCounty.keys()].sort()).toEqual(LEONIDA_COUNTIES.map((c) => c.id).sort());
    // Approximate labelling is consistent with confidence.
    expect(ALL_PINS.filter((p) => p.confidence !== (p.isApprox ? 'approximate' : 'verified'))
      .map((p) => p.id)).toEqual([]);
    expect(ALL_PINS.filter((p) => p.isApprox)).toHaveLength(9012);
  });

  it('ALL pins: sub-item references resolve against checklist/trophy sub-items', () => {
    const bad: string[] = [];
    for (const p of ALL_PINS) {
      if (p.checklistId && p.subItemId) {
        const subs = CHECKLIST_MAP[p.checklistId].subItems;
        if (subs && !subs.some((s) => s.id === p.subItemId)) bad.push(p.id);
      }
      if (p.trophyId && p.subItemId) {
        const subs = TROPHY_MAP[p.trophyId].subItems ?? TROPHY_SUB_CHECKLISTS[p.trophyId];
        if (subs && !subs.some((s) => s.id === p.subItemId)) bad.push(p.id);
      }
    }
    expect(bad.slice(0, 20)).toEqual([]);
  });

  it('gta6help module: attribution/licence/date present, loader returns same refs', () => {
    expect(GTA6HELP_PINS).toBe(ALL_PINS);
    expect(PIN_ID_ALIASES).toBe(ALIASES);
    expect(MAP_DATA_ATTRIBUTION).toContain('CC BY 4.0');
    expect(MAP_DATA_ATTRIBUTION).toContain('GTA6Help');
    expect(MAP_DATA_CITE_AS).toContain('CC BY 4.0');
    expect(MAP_DATA_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(MAP_DATA_CITE_AS).toContain(MAP_DATA_UPDATED);
  });

  it('aliases: 964 entries, targets exist, keys are not live pins, no self-alias', () => {
    const ids = new Set(ALL_PINS.map((p) => p.id));
    expect(Object.keys(ALIASES)).toHaveLength(964);
    const bad = Object.entries(ALIASES)
      .filter(([from, to]) => !ids.has(to) || ids.has(from) || from === to)
      .map(([from, to]) => `${from}->${to}`);
    expect(bad.slice(0, 20)).toEqual([]);
  });

  it('pinLinks keys resolve; values resolve directly or via alias', () => {
    const ids = new Set(ALL_PINS.map((p) => p.id));
    for (const [k, v] of Object.entries(CHECKLIST_PIN_ID_MAP)) {
      expect(CHECKLIST_MAP[k], k).toBeDefined();
      expect(ids.has(v) || ids.has(ALIASES[v] ?? ''), `${k}->${v}`).toBe(true);
      expect(findPinIdForChecklist(k)).toBe(v);
    }
    for (const [k, v] of Object.entries(TROPHY_PIN_ID_MAP)) {
      expect(TROPHY_MAP[k], k).toBeDefined();
      expect(ids.has(v) || ids.has(ALIASES[v] ?? ''), `${k}->${v}`).toBe(true);
      expect(findPinIdForTrophy(k)).toBe(v);
    }
    expect(findPinIdForChecklist('ghost')).toBeUndefined();
    expect(findPinIdForTrophy('ghost')).toBeUndefined();
  });

  // BUG: plain-object lookup leaks Object.prototype members:
  // findPinIdForChecklist('__proto__') returns {} (not string|undefined),
  // likewise 'constructor'/'toString' return functions.
  it.fails('BUG pinLinks: prototype keys return undefined', () => {
    expect(findPinIdForChecklist('__proto__')).toBeUndefined();
    expect(findPinIdForChecklist('constructor')).toBeUndefined();
    expect(findPinIdForTrophy('toString')).toBeUndefined();
  });

  // BUG: 6 pinLinks values are legacy ids that only exist as alias keys.
  // Map focus (pinsForMapFocus / pinsById) matches pin ids exactly and never
  // resolves aliases, so those checklist/trophy "show on map" links land
  // nowhere: gang-operations, underwater-discoveries, stunts,
  // fenced-narcotics, little-boxes, lets-go-bowling.
  it.fails('BUG pinLinks: every linked pin id exists in the loaded dataset', () => {
    const ids = new Set(ALL_PINS.map((p) => p.id));
    for (const v of [...Object.values(CHECKLIST_PIN_ID_MAP), ...Object.values(TROPHY_PIN_ID_MAP)]) {
      expect(ids.has(v), v).toBe(true);
    }
  });

  it('vault route ids all exist in loaded dataset and DEFAULT pins', () => {
    const ids = new Set(ALL_PINS.map((p) => p.id));
    const defaultIds = new Set(DEFAULT_MAP_PINS.map((p) => p.id));
    expect(VAULT_ROUTE_PIN_IDS).toHaveLength(8);
    expect(new Set(VAULT_ROUTE_PIN_IDS).size).toBe(8);
    for (const id of VAULT_ROUTE_PIN_IDS) {
      expect(ids.has(id), id).toBe(true);
      expect(defaultIds.has(id), id).toBe(true);
    }
    expect(DRONE_ROUTE_PIN_IDS).toHaveLength(14);
    expect(new Set(DRONE_ROUTE_PIN_IDS).size).toBe(14);
    for (const id of DRONE_ROUTE_PIN_IDS) expect(defaultIds.has(id), id).toBe(true);
  });

  // BUG: 4 of 14 drone-route ids (pin-tf-2/6/13/14) are legacy ids absent
  // from the loaded dataset; MapView.loadRoute filters by pinsById, so the
  // Drone Loop silently loads 10 stops instead of 14.
  it.fails('BUG DRONE_ROUTE_PIN_IDS: every stop exists in the loaded dataset', () => {
    const ids = new Set(ALL_PINS.map((p) => p.id));
    for (const id of DRONE_ROUTE_PIN_IDS) expect(ids.has(id), id).toBe(true);
  });
});
