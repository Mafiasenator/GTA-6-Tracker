import type { MapPin } from '../types';

/**
 * Per-gang identity for Gang Operations pins. Original colours/monograms
 * invented for this tracker so each gang reads differently on the map and
 * in Filters (the game itself uses one shared hideout marker). Gang is
 * derived from the pin's checklist sub-item, falling back to the title
 * prefix before an em dash — never invented locations or counts.
 */
export interface GangIdentity {
  id: string;
  name: string;
  /** 1–3 letter badge shown next to the glyph in lists */
  monogram: string;
  color: string;
}

export const GANGS: GangIdentity[] = [
  { id: 'gang-kingfishers', name: 'Kingfishers', monogram: 'KF', color: '#0ea5e9' },
  { id: 'gang-kolt', name: 'Kolt & Associates', monogram: 'KA', color: '#f59e0b' },
  { id: 'gang-san4san', name: 'San4San', monogram: 'S4', color: '#a855f7' },
  { id: 'gang-final-chapter', name: 'Final Chapter MC', monogram: 'FC', color: '#dc2626' },
  { id: 'gang-guardia', name: 'Guardia Brothers', monogram: 'GB', color: '#059669' },
  { id: 'gang-ptt', name: 'PTT Youngin$', monogram: 'PTT', color: '#ec4899' },
  { id: 'gang-m7', name: 'M7', monogram: 'M7', color: '#84cc16' },
  { id: 'gang-polilla', name: 'La Polilla Negra', monogram: 'LP', color: '#6366f1' },
  { id: 'gang-other', name: 'Other Criminals', monogram: 'OC', color: '#64748b' },
];

const BY_ID = new Map(GANGS.map((g) => [g.id, g]));

const TITLE_HINTS: [RegExp, string][] = [
  [/kingfisher/i, 'gang-kingfishers'],
  [/kolt|kingpin/i, 'gang-kolt'],
  [/san4san|sound4sound/i, 'gang-san4san'],
  [/final chapter/i, 'gang-final-chapter'],
  [/guardia/i, 'gang-guardia'],
  [/ptt/i, 'gang-ptt'],
  [/\bm7\b/i, 'gang-m7'],
  [/polilla/i, 'gang-polilla'],
  [/independent|other criminal/i, 'gang-other'],
];

export function gangOfPin(pin: Pick<MapPin, 'category' | 'subItemId' | 'title'>): GangIdentity | null {
  if (pin.category !== 'gang') return null;
  if (pin.subItemId && BY_ID.has(pin.subItemId)) return BY_ID.get(pin.subItemId)!;
  for (const [re, id] of TITLE_HINTS) if (re.test(pin.title)) return BY_ID.get(id)!;
  return BY_ID.get('gang-other')!;
}

export interface GangCount { gang: GangIdentity; found: number; total: number }

export function gangCounts(pins: MapPin[], foundIds: Set<string>): GangCount[] {
  const map = new Map<string, GangCount>();
  for (const pin of pins) {
    const gang = gangOfPin(pin);
    if (!gang) continue;
    const entry = map.get(gang.id) ?? { gang, found: 0, total: 0 };
    entry.total += 1;
    if (foundIds.has(pin.id)) entry.found += 1;
    map.set(gang.id, entry);
  }
  return GANGS.filter((g) => map.has(g.id)).map((g) => map.get(g.id)!);
}
