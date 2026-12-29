/*
 * PinRepository: immutable index over a static pin dataset.
 *
 * Built once per dataset (core 501-pin subset, full 14,159-pin map set,
 * or a MapView overlay). Owns the lookup structures that used to be
 * rebuilt ad hoc in components: by-id, by-category, by-checklist,
 * by-trophy, by-county and a pre-lowered search haystack.
 *
 * Found-state is deliberately NOT stored here — it derives from
 * TrackerState (see utils/pinState) so progress has one source of truth.
 * Custom pins / overrides are an overlay: construct a new repository
 * (or pass the merged array) rather than mutating this one.
 */
import type { MapPin, MapPinCategory } from '../types';
import { PIN_CATEGORY_META } from './mapPins';

export class PinRepository {
  readonly pins: readonly MapPin[];
  readonly byId: ReadonlyMap<string, MapPin>;
  readonly byCategory: ReadonlyMap<MapPinCategory, readonly MapPin[]>;
  readonly byChecklist: ReadonlyMap<string, readonly MapPin[]>;
  readonly byTrophy: ReadonlyMap<string, readonly MapPin[]>;
  readonly byCounty: ReadonlyMap<string, readonly MapPin[]>;
  /** pin id -> county id (null when outside every county polygon). */
  readonly countyOf: ReadonlyMap<string, string | null>;
  private readonly haystacks: readonly string[];
  private readonly firstChecklist = new Map<string, MapPin>();
  private readonly firstTrophy = new Map<string, MapPin>();

  constructor(
    pins: readonly MapPin[],
    countyForPin?: (pin: MapPin) => string | null,
  ) {
    this.pins = pins;
    const byId = new Map<string, MapPin>();
    const byCategory = new Map<MapPinCategory, MapPin[]>();
    const byChecklist = new Map<string, MapPin[]>();
    const byTrophy = new Map<string, MapPin[]>();
    const byCounty = new Map<string, MapPin[]>();
    const countyOf = new Map<string, string | null>();
    const haystacks = new Array<string>(pins.length);

    const push = <K,>(map: Map<K, MapPin[]>, key: K, pin: MapPin) => {
      const list = map.get(key);
      if (list) list.push(pin);
      else map.set(key, [pin]);
    };

    for (let i = 0; i < pins.length; i++) {
      const pin = pins[i];
      if (!byId.has(pin.id)) byId.set(pin.id, pin);
      push(byCategory, pin.category, pin);
      if (pin.checklistId) {
        push(byChecklist, pin.checklistId, pin);
        if (!this.firstChecklist.has(pin.checklistId)) this.firstChecklist.set(pin.checklistId, pin);
      }
      if (pin.trophyId) {
        push(byTrophy, pin.trophyId, pin);
        if (!this.firstTrophy.has(pin.trophyId)) this.firstTrophy.set(pin.trophyId, pin);
      }
      if (countyForPin) {
        const county = countyForPin(pin);
        countyOf.set(pin.id, county);
        if (county) push(byCounty, county, pin);
      }
      // Separator-joined so a query cannot match across field boundaries
      // in a way the old per-field includes() checks would not.
      haystacks[i] = `${pin.title}\n${PIN_CATEGORY_META[pin.category]?.label ?? ''}\n${pin.region ?? ''}`.toLowerCase();
    }

    this.byId = byId;
    this.byCategory = byCategory;
    this.byChecklist = byChecklist;
    this.byTrophy = byTrophy;
    this.byCounty = byCounty;
    this.countyOf = countyOf;
    this.haystacks = haystacks;
  }

  get size(): number {
    return this.pins.length;
  }

  get(id: string): MapPin | undefined {
    return this.byId.get(id);
  }

  /** First pin in dataset order linked to a checklist item (legacy semantics). */
  firstByChecklist(checklistId: string): MapPin | undefined {
    return this.firstChecklist.get(checklistId);
  }

  /** First pin in dataset order linked to a trophy (legacy semantics). */
  firstByTrophy(trophyId: string): MapPin | undefined {
    return this.firstTrophy.get(trophyId);
  }

  /**
   * Substring search over title / category label / region, dataset order,
   * capped at `limit`. Same semantics as the old per-keystroke linear
   * scan, but against pre-lowered haystacks (no per-pin toLowerCase).
   */
  search(query: string, limit = 30): MapPin[] {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const out: MapPin[] = [];
    for (let i = 0; i < this.pins.length; i++) {
      if (this.haystacks[i].includes(q)) {
        out.push(this.pins[i]);
        if (out.length >= limit) break;
      }
    }
    return out;
  }
}
