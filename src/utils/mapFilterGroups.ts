import type { MapPin, MapPinCategory } from '../types';

/**
 * Segregated Map Filters groups (original grouping for this tracker).
 * Every pin category belongs to exactly one rail group.
 */
export interface MapFilterGroup {
  id: string;
  label: string;
  icon: MapPinCategory;
  categories: MapPinCategory[];
}

export const MAP_FILTER_GROUPS: MapFilterGroup[] = [
  { id: 'personal', label: 'Personal', icon: 'custom', categories: ['custom', 'safehouse'] },
  { id: 'robberies', label: 'Robberies', icon: 'vault', categories: ['vault', 'small_bank', 'payday', 'gang', 'dropoff', 'smash', 'kittylab', 'tow_atm', 'safe'] },
  { id: 'activities', label: 'Activities', icon: 'race', categories: ['race', 'stunt', 'drone', 'shooting', 'yoga', 'gym', 'bridge', 'basejump', 'knife_flight', 'hoop', 'arcade', 'fishing'] },
  { id: 'exploration', label: 'Exploration', icon: 'landmark', categories: ['landmark', 'waink', 'flamingo', 'meteorite', 'doubloon', 'underwater', 'street_art', 'collectible', 'encounter', 'secret', 'loot', 'hidden_package', 'scoop', 'watch', 'treasure', 'target_deck', 'playlist'] },
  { id: 'cards', label: 'Cards', icon: 'card', categories: ['card'] },
  { id: 'vehicles', label: 'Vehicles', icon: 'vehicle', categories: ['vehicle', 'garage', 'fuel', 'transit', 'airport', 'parking'] },
  { id: 'guns', label: 'Guns', icon: 'weapon', categories: ['weapon'] },
  { id: 'clothing', label: 'Clothing store', icon: 'clothing', categories: ['clothing'] },
  { id: 'food', label: 'Food', icon: 'food', categories: ['food'] },
  { id: 'animals', label: 'Animals', icon: 'legendary_animal', categories: ['legendary_animal'] },
  { id: 'local', label: 'Local', icon: 'shop', categories: ['shop', 'atm'] },
];

/**
 * Collectible card set derived from the pin title suffix
 * ("Name - Gold" -> "Gold"). Unknown titles group as "Other cards".
 * Counts always come from the actual pins, never invented.
 */
export function cardSetOf(pin: Pick<MapPin, 'title'>): string {
  const idx = pin.title.lastIndexOf(' - ');
  if (idx === -1) return 'Other cards';
  const set = pin.title.slice(idx + 3).trim();
  return set || 'Other cards';
}

export interface CardSetCount { set: string; found: number; total: number }

export function cardSetCounts(pins: MapPin[], foundIds: Set<string>): CardSetCount[] {
  const map = new Map<string, CardSetCount>();
  for (const pin of pins) {
    if (pin.category !== 'card') continue;
    const set = cardSetOf(pin);
    const entry = map.get(set) ?? { set, found: 0, total: 0 };
    entry.total += 1;
    if (foundIds.has(pin.id)) entry.found += 1;
    map.set(set, entry);
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.set.localeCompare(b.set));
}
