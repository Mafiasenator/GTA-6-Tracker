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
