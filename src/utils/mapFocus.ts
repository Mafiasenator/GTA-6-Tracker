import type { MapPin, MapPinCategory } from '../types';

/**
 * Temporary map focus from another tab (Fast task, Sweep stop, checklist,
 * trophy, search, deep link). While active the map shows ONLY the focus
 * pins, suspending the user's own filters without mutating/persisting them,
 * so "Restore my filters" brings the previous setup back exactly.
 */
export interface MapFocusRequest {
  /** Pin to select/centre on. */
  pinId?: string;
  /** Show every pin linked to this checklist item (a Fast task's pins). */
  checklistId?: string;
  /** Show every pin of this category (?category= deep link). */
  category?: MapPinCategory;
  /** Show every pin in this county (?county= deep link). */
  county?: string;
  /** Banner heading, e.g. "Showing Fast task". */
  source: string;
  /** Banner detail, e.g. the chunk label. */
  label?: string;
}

export function pinsForMapFocus(pins: readonly MapPin[], focus: MapFocusRequest, countyOf?: (pin: MapPin) => string | null): MapPin[] {
  if (focus.checklistId) {
    const linked = pins.filter((p) => p.checklistId === focus.checklistId && (!focus.category || p.category === focus.category));
    if (linked.length > 0) return linked;
  }
  if (focus.county && countyOf) return pins.filter((p) => countyOf(p) === focus.county);
  if (focus.pinId) { const one = pins.filter((p) => p.id === focus.pinId); if (one.length) return one; }
  if (focus.category) return pins.filter((p) => p.category === focus.category);
  return [];
}
