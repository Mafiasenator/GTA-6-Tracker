import { PIN_CATEGORY_GROUPS, PIN_CATEGORY_META } from '../data/mapPins';
import type { MapPin, MapPinCategory, TrackerState } from '../types';
import { groupPinsByCounty, isPinFound } from './countySweep';

/** Original headlines written for this tracker (not copied from any post). */
export const COUNTY_HEADLINES: Record<string, { headline: string; sub: string }> = {
  keys: { headline: 'The Keys look quiet. They are not.', sub: 'Boats, bridges and buried loot all the way down the island chain.' },
  'port-gellhorn': { headline: 'Port Gellhorn runs on hustle.', sub: 'Docks, payday jobs and back-road scores worth the detour.' },
  kelly: { headline: 'Kelly County is hiding in plain sight.', sub: 'Farms, decks and dirt-road finds most drivers roll straight past.' },
  balsero: { headline: 'Small town, serious stash.', sub: 'Balsero packs a lot of value into a few blocks.' },
  'vice-city': { headline: 'Vice City never sleeps. Neither does its loot.', sub: 'Vaults, vehicles and rooftops across the whole neon grid.' },
  ambrosia: { headline: 'Ambrosia rewards the curious.', sub: 'Fronts, cards and quiet corners holding real value.' },
  moreau: { headline: 'The swamp keeps its secrets well.', sub: 'Moreau hides treasure where the road gives up.' },
  other: { headline: 'Scattered across Leonida.', sub: 'Statewide finds that belong to no single county.' },
};

export interface SpotlightBucket {
  id: string;
  label: string;
  total: number;
  found: number;
  remaining: number;
}

export interface CountySpotlight {
  id: string;
  name: string;
  color: string;
  headline: string;
  sub: string;
  total: number;
  found: number;
  remaining: number;
  percent: number;
  buckets: SpotlightBucket[];
  topCategories: { category: MapPinCategory; label: string; total: number; remaining: number }[];
  trophyPins: number;
  trophyRemaining: number;
  pins: MapPin[];
}

export const SPOTLIGHT_BUCKET_DEFS: { id: string; label: string; categories: MapPinCategory[] }[] = [
  { id: 'vehicles', label: 'Vehicles', categories: ['vehicle', 'garage'] },
  { id: 'robberies', label: 'Robberies', categories: ['vault', 'small_bank', 'payday', 'gang', 'smash', 'kittylab', 'tow_atm', 'safe'] },
  { id: 'fronts', label: 'Fronts & drop-offs', categories: ['dropoff', 'safehouse', 'shop', 'clothing'] },
  { id: 'cards', label: 'Cards', categories: ['card'] },
  ...(PIN_CATEGORY_GROUPS.filter((g) => ['collectibles', 'activities'].includes(g.id))
    .map((g) => ({
      id: g.id,
      label: g.id === 'collectibles' ? 'Collectibles' : 'Activities',
      categories: g.categories.filter((c) => c !== 'card'),
    }))),
];

export function buildCountySpotlights(pins: MapPin[], state: TrackerState): CountySpotlight[] {
  const hidden = new Set(state.hiddenPinIds);
  return groupPinsByCounty(pins, state).map((g) => {
    const buckets = SPOTLIGHT_BUCKET_DEFS.map((def) => {
      const list = g.pins.filter((p) => def.categories.includes(p.category));
      const found = list.filter((p) => isPinFound(p, state, hidden)).length;
      return { id: def.id, label: def.label, total: list.length, found, remaining: list.length - found };
    }).filter((b) => b.total > 0);
    const byCat = new Map<MapPinCategory, { total: number; remaining: number }>();
    for (const p of g.pins) {
      const cur = byCat.get(p.category) ?? { total: 0, remaining: 0 };
      cur.total += 1;
      if (!isPinFound(p, state, hidden)) cur.remaining += 1;
      byCat.set(p.category, cur);
    }
    const trophyPins = g.pins.filter((p) => p.trophyId);
    const copy = COUNTY_HEADLINES[g.id] ?? COUNTY_HEADLINES.other;
    return {
      id: g.id, name: g.name, color: g.color, headline: copy.headline, sub: copy.sub,
      total: g.total, found: g.found, remaining: g.remaining, percent: g.percent,
      buckets,
      topCategories: [...byCat.entries()]
        .map(([category, v]) => ({ category, label: PIN_CATEGORY_META[category].label, ...v }))
        .sort((a, b) => b.remaining - a.remaining || b.total - a.total)
        .slice(0, 6),
      trophyPins: trophyPins.length,
      trophyRemaining: trophyPins.filter((p) => !isPinFound(p, state, hidden)).length,
      pins: g.pins,
    };
  });
}

/** Deterministic daily rotation over real counties (skips Statewide/Other). */
export function dailySpotlight(spotlights: CountySpotlight[], date = new Date()): CountySpotlight | null {
  const real = spotlights.filter((s) => s.id !== 'other');
  if (!real.length) return spotlights[0] ?? null;
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  return real[((day % real.length) + real.length) % real.length];
}

/** Pins shown on the Spot map for a bucket filter ('all' | bucket id | 'trophy'). */
export function spotlightPinsForBucket(spot: CountySpotlight, bucket: string): MapPin[] {
  if (bucket === 'all') return spot.pins;
  if (bucket === 'trophy') return spot.pins.filter((p) => p.trophyId);
  const def = SPOTLIGHT_BUCKET_DEFS.find((d) => d.id === bucket);
  if (!def) return spot.pins;
  const cats = new Set<MapPinCategory>(def.categories);
  return spot.pins.filter((p) => cats.has(p.category));
}

/** Carousel slides: ONE category family per slide, reference-style titles. */
export const SPOTLIGHT_SLIDES: { id: string; title: string; categories: MapPinCategory[]; trophy?: boolean }[] = [
  { id: 'vehicles', title: 'Standout Vehicles', categories: ['vehicle'] },
  { id: 'robberies', title: 'Robberies', categories: ['vault', 'small_bank', 'payday', 'smash', 'tow_atm', 'safe'] },
  { id: 'illegal', title: 'Illegal Operations', categories: ['gang', 'kittylab', 'dropoff'] },
  { id: 'cards', title: 'Collectible Cards', categories: ['card'] },
  { id: 'exploration', title: 'Exploration', categories: ['hidden_package', 'loot', 'treasure', 'watch', 'doubloon', 'meteorite', 'underwater', 'street_art', 'collectible', 'scoop', 'playlist', 'clothing', 'flamingo', 'target_deck', 'secret', 'encounter'] },
  { id: 'waink', title: 'WAiNK Locations', categories: ['waink', 'landmark'] },
  { id: 'activities', title: 'Activities', categories: ['race', 'stunt', 'drone', 'shooting', 'yoga', 'gym', 'bridge', 'basejump', 'knife_flight', 'hoop', 'arcade', 'fishing', 'legendary_animal'] },
  { id: 'trophy', title: 'Trophy Pins', categories: [], trophy: true },
];

export function pinsForSlide(pins: MapPin[], slideId: string): MapPin[] {
  const slide = SPOTLIGHT_SLIDES.find((s) => s.id === slideId) ?? SPOTLIGHT_SLIDES[0];
  if (slide.trophy) return pins.filter((p) => p.trophyId);
  const cats = new Set<MapPinCategory>(slide.categories);
  return pins.filter((p) => cats.has(p.category));
}

/**
 * Cities/towns/areas from the tracker's own district labels (MapView).
 * No boundary data exists for these, so an area is centre + radius and
 * pins inside that radius — labelled as an area, never a fake boundary.
 */
export interface SpotlightAreaDef { id: string; name: string; x: number; y: number; radius: number; countyId: string }
export const SPOTLIGHT_AREAS: SpotlightAreaDef[] = [
  { id: 'area-vice-city', name: 'Vice City', x: 494, y: 514, radius: 72, countyId: 'vice-city' },
  { id: 'area-vice-beach', name: 'Vice Beach', x: 562, y: 485, radius: 42, countyId: 'vice-city' },
  { id: 'area-ocean-beach', name: 'Ocean Beach', x: 566, y: 526, radius: 38, countyId: 'vice-city' },
  { id: 'area-ambrosia-city', name: 'Ambrosia City', x: 436, y: 378, radius: 46, countyId: 'ambrosia' },
  { id: 'area-belville', name: 'Belville', x: 484, y: 422, radius: 36, countyId: 'ambrosia' },
  { id: 'area-port-gellhorn-city', name: 'Port Gellhorn City', x: 310, y: 392, radius: 52, countyId: 'port-gellhorn' },
  { id: 'area-kelly', name: 'Kelly County Town', x: 370, y: 420, radius: 44, countyId: 'kelly' },
  { id: 'area-buckskin', name: 'Buckskin Swamp', x: 392, y: 470, radius: 40, countyId: 'kelly' },
  { id: 'area-balsero-town', name: 'Balsero Town', x: 442, y: 486, radius: 36, countyId: 'balsero' },
  { id: 'area-moreau-town', name: 'Moreau', x: 415, y: 255, radius: 58, countyId: 'moreau' },
  { id: 'area-millport', name: 'Millport', x: 488, y: 295, radius: 40, countyId: 'moreau' },
  { id: 'area-waning-sands', name: 'Waning Sands', x: 530, y: 355, radius: 40, countyId: 'vice-city' },
  { id: 'area-key-lento', name: 'Key Lento', x: 432, y: 686, radius: 46, countyId: 'keys' },
  { id: 'area-mile-zero', name: 'Mile Zero', x: 298, y: 708, radius: 52, countyId: 'keys' },
  { id: 'area-watson-bay', name: 'Watson Bay', x: 370, y: 622, radius: 40, countyId: 'keys' },
  { id: 'area-hamlet', name: 'Hamlet', x: 428, y: 616, radius: 36, countyId: 'keys' },
];

export function pinsInArea(pins: MapPin[], area: SpotlightAreaDef): MapPin[] {
  const r2 = area.radius * area.radius;
  return pins.filter((p) => (p.x - area.x) ** 2 + (p.y - area.y) ** 2 <= r2);
}
