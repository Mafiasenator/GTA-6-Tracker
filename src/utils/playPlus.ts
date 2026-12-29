import { CHECKLIST_ITEMS, CHECKLIST_MAP } from '../data/checklist';
import { MISSABLE_ENTRIES } from '../data/missables';
import { TROPHIES } from '../data/trophies';
import type { ChecklistItem, MapPin, TrackerState } from '../types';
import { isPinFound } from './pinState';

export type CharacterTag = 'lucia' | 'jason' | 'both' | 'any';

/** Data has no character field, so infer only from explicit text. */
export function characterTag(item: ChecklistItem): CharacterTag {
  const text = [item.name, item.oneLiner, ...item.instructions, ...item.tips].join(' ').toLowerCase();
  const lucia = /\blucia\b/.test(text);
  const jason = /\bjason\b/.test(text);
  if (lucia && jason) return 'both';
  if (lucia) return 'lucia';
  if (jason) return 'jason';
  return item.category === 'Character-Specific' ? 'both' : 'any';
}

export interface CategoryProgress {
  category: string;
  done: number;
  total: number;
  percent: number;
  remainingItems: ChecklistItem[];
}

export function categoryProgress(state: TrackerState): CategoryProgress[] {
  const by = new Map<string, ChecklistItem[]>();
  for (const item of CHECKLIST_ITEMS) by.set(item.category, [...(by.get(item.category) ?? []), item]);
  return [...by.entries()].map(([category, items]) => {
    const done = items.filter((i) => state.checklist[i.id]?.completed).length;
    return {
      category, done, total: items.length,
      percent: items.length ? Math.round((done / items.length) * 100) : 100,
      remainingItems: items.filter((i) => !state.checklist[i.id]?.completed),
    };
  }).sort((a, b) => b.percent - a.percent || a.category.localeCompare(b.category));
}

export function missableWarnings(state: TrackerState, limit = 3) {
  const chapter = state.settings.currentChapter;
  return MISSABLE_ENTRIES
    .filter((m) => m.classification !== 'safe_post_game' && m.chapter <= Math.max(1, chapter))
    .filter((m) => !m.relatedChecklistIds.length || m.relatedChecklistIds.some((id) => !state.checklist[id]?.completed))
    .filter((m) => !m.relatedTrophyIds.length || m.relatedTrophyIds.some((id) => !state.trophies[id]?.unlocked))
    .slice(0, limit);
}

export interface TrophyProximity { trophyId: string; name: string; remaining: number; checklistIds: string[] }

export function trophyProximity(state: TrackerState, limit = 3): TrophyProximity[] {
  return TROPHIES
    .filter((t) => t.grade !== 'platinum' && !state.trophies[t.id]?.unlocked)
    .map((t) => {
      const ids = t.relatedChecklistIds.filter((id) => !state.checklist[id]?.completed);
      const subTotal = t.subItems?.length ?? 0;
      const subDone = state.trophies[t.id]?.subChecked?.length ?? 0;
      const remaining = ids.length + Math.max(0, subTotal - subDone);
      return { trophyId: t.id, name: t.name, remaining, checklistIds: ids };
    })
    .filter((x) => x.remaining > 0 && x.remaining <= 3)
    .sort((a, b) => a.remaining - b.remaining || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function trophyForChecklist(state: TrackerState, checklistId: string): TrophyProximity | null {
  return trophyProximity(state, 99).find((t) => t.checklistIds.includes(checklistId)) ?? null;
}

export interface HeatCell { x: number; y: number; count: number; intensity: number }

/** Remaining-pin density grid over logical 768x1024 map space. */
export function heatmapCells(pins: MapPin[], state: TrackerState, cols = 16, rows = 22, hidden?: Set<string>): HeatCell[] {
  // Hoist the found-set: building it per pin made this O(pins x found).
  const hiddenSet = hidden ?? new Set(state.hiddenPinIds);
  const grid = new Map<string, HeatCell>();
  for (const pin of pins) {
    if (isPinFound(pin, state, hiddenSet)) continue;
    const cx = Math.min(cols - 1, Math.max(0, Math.floor((pin.x / 768) * cols)));
    const cy = Math.min(rows - 1, Math.max(0, Math.floor((pin.y / 1024) * rows)));
    const key = `${cx},${cy}`;
    const cell = grid.get(key) ?? { x: cx, y: cy, count: 0, intensity: 0 };
    cell.count += 1;
    grid.set(key, cell);
  }
  const max = Math.max(1, ...[...grid.values()].map((c) => c.count));
  return [...grid.values()].map((c) => ({ ...c, intensity: c.count / max })).sort((a, b) => b.count - a.count);
}

/** Compact transfer code (progress only). QR-sized only for small progress;
 *  full backup export remains the complete route. */
export function encodeTransferCode(state: TrackerState): string {
  const payload = {
    v: 1,
    // A completed item encodes at its required count even when its stored
    // current is 0/partial, so the round-trip never loses the completion.
    c: Object.fromEntries(
      Object.entries(state.checklist)
        .filter(([, p]) => p.current > 0 || p.completed)
        .map(([id, p]) => [
          id,
          p.completed
            ? Math.max(p.current, CHECKLIST_MAP[id]?.requiredCount ?? p.current)
            : p.current,
        ]),
    ),
    t: [...new Set(Object.entries(state.trophies).filter(([, p]) => p.unlocked).map(([id]) => id))],
    p: [...new Set(state.hiddenPinIds)],
    ch: state.settings.currentChapter,
  };
  const json = JSON.stringify(payload);
  return `GTA6-${btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export function decodeTransferCode(code: string): { checklist: Record<string, number>; trophies: string[]; pins: string[]; chapter: number } | null {
  try {
    const raw = code.trim().replace(/^GTA6-/, '').replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(escape(atob(raw)));
    const p = JSON.parse(json) as { v?: unknown; c?: unknown; t?: unknown; p?: unknown; ch?: unknown };
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    if (p.v !== 1 || !p.c || typeof p.c !== 'object' || Array.isArray(p.c)) return null;
    // Never trust payload shapes: unknown ids, non-finite/negative counts and
    // duplicates are dropped/clamped before they reach compareWithFriend.
    const checklist: Record<string, number> = {};
    for (const [id, value] of Object.entries(p.c as Record<string, unknown>)) {
      const item = CHECKLIST_MAP[id];
      if (!item || typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
      checklist[id] = Math.min(item.requiredCount, Math.round(value));
    }
    const knownTrophies = new Set(TROPHIES.map((t) => t.id));
    const trophies = Array.isArray(p.t)
      ? [...new Set(p.t.filter((x): x is string => typeof x === 'string' && knownTrophies.has(x)))]
      : [];
    const pins = Array.isArray(p.p)
      ? [...new Set(p.p.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 120)))].slice(0, 20000)
      : [];
    const chapter =
      typeof p.ch === 'number' && Number.isInteger(p.ch) && p.ch >= 0 && p.ch <= 6 ? p.ch : 1;
    return { checklist, trophies, pins, chapter };
  } catch {
    return null;
  }
}
