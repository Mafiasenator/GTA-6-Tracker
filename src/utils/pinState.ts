import { PIN_CATEGORY_META } from '../data/mapPins';
import { CHECKLIST_MAP } from '../data/checklist';
import { TROPHY_MAP } from '../data/trophies';
import type { MapPin, TrackerState } from '../types';

/** Shared found-state: identical rule everywhere (hiddenPinIds is the found
 * set for unlinked pins; linked pins derive from checklist/trophy/drone
 * state). One progress state — no duplicate copies. */
export function isPinFound(pin: MapPin, state: TrackerState, hidden?: Set<string>): boolean {
  const hiddenSet = hidden ?? new Set(state.hiddenPinIds);
  if (hiddenSet.has(pin.id)) return true;
  if (pin.droneVanId) {
    return ([1, 2, 3] as const).every((r) => state.droneMatrix[`${pin.droneVanId}-${r}`]);
  }
  if (pin.checklistId && pin.subItemId) {
    return Boolean(state.checklist[pin.checklistId]?.subChecked?.includes(pin.subItemId));
  }
  if (pin.trophyId && pin.subItemId) {
    return Boolean(state.trophies[pin.trophyId]?.subChecked?.includes(pin.subItemId));
  }
  if (pin.trophyId && !pin.subItemId) return Boolean(state.trophies[pin.trophyId]?.unlocked);
  return false;
}

export function isMissablePin(pin: MapPin): boolean {
  const checklistId = pin.checklistId ?? PIN_CATEGORY_META[pin.category]?.linkedChecklistId;
  const risk = checklistId ? CHECKLIST_MAP[checklistId]?.missableRisk : undefined;
  if (risk && risk !== 'safe_post_game') return true;
  const trophyRisk = pin.trophyId ? TROPHY_MAP[pin.trophyId]?.missableRisk : undefined;
  return Boolean(trophyRisk && trophyRisk !== 'safe_post_game');
}

/** Deadline priority: missable pins first, then trophy-linked, then the rest. */
export function deadlinePinRank(pin: MapPin): number {
  if (isMissablePin(pin)) return 0;
  if (pin.trophyId) return 1;
  const linked = pin.checklistId ?? PIN_CATEGORY_META[pin.category]?.linkedChecklistId;
  if (linked && CHECKLIST_MAP[linked]?.relatedTrophyIds.length) return 2;
  return 3;
}
