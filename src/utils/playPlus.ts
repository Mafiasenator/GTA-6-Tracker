import { CHECKLIST_ITEMS, CHECKLIST_MAP } from '../data/checklist';
import { MISSABLE_ENTRIES } from '../data/missables';
import { TROPHIES } from '../data/trophies';
import type { ChecklistItem, MapPin, TrackerState } from '../types';
import { dayKey } from './dailyGoal';
import { deadlinePinRank, isPinFound } from './pinState';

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

/** Finish-it hunt: started items closest to done (incl. literally 1 left). */
export function nearlyDoneItems(state: TrackerState, limit = 5) {
  return CHECKLIST_ITEMS
    .filter((i) => !state.checklist[i.id]?.completed && (state.checklist[i.id]?.current ?? 0) > 0)
    .map((item) => {
      const current = state.checklist[item.id]?.current ?? 0;
      const remaining = Math.max(0, item.requiredCount - current);
      return { item, current, remaining, percent: item.requiredCount ? current / item.requiredCount : 0 };
    })
    .filter((x) => x.remaining > 0 && (x.percent >= 0.75 || x.remaining <= 2))
    .sort((a, b) => a.remaining - b.remaining || b.percent - a.percent)
    .slice(0, limit);
}

export function moneySummary(state: TrackerState) {
  const rows = CHECKLIST_ITEMS
    .filter((i) => i.category === 'Fencing & Laundering' || i.isCurrency)
    .map((item) => {
      const current = state.checklist[item.id]?.current ?? 0;
      return { item, current, remaining: Math.max(0, item.requiredCount - current), done: Boolean(state.checklist[item.id]?.completed) };
    });
  const currency = rows.filter((r) => r.item.isCurrency);
  return {
    rows,
    fenced: currency.reduce((s, r) => s + r.current, 0),
    fenceTarget: currency.reduce((s, r) => s + r.item.requiredCount, 0),
    done: rows.filter((r) => r.done).length,
    total: rows.length,
  };
}

export function characterSummary(state: TrackerState) {
  const counts: Record<CharacterTag, { done: number; total: number }> = {
    lucia: { done: 0, total: 0 }, jason: { done: 0, total: 0 },
    both: { done: 0, total: 0 }, any: { done: 0, total: 0 },
  };
  for (const item of CHECKLIST_ITEMS) {
    const tag = characterTag(item);
    counts[tag].total += 1;
    if (state.checklist[item.id]?.completed) counts[tag].done += 1;
  }
  return counts;
}

export function missableWarnings(state: TrackerState, limit = 3) {
  const chapter = state.settings.currentChapter;
  return MISSABLE_ENTRIES
    .filter((m) => m.classification !== 'safe_post_game' && m.chapter <= Math.max(1, chapter))
    .filter((m) => !m.relatedChecklistIds.length || m.relatedChecklistIds.some((id) => !state.checklist[id]?.completed))
    .filter((m) => !m.relatedTrophyIds.length || m.relatedTrophyIds.some((id) => !state.trophies[id]?.unlocked))
    .slice(0, limit);
}

const FUN = [
  'No GPS for one trip. Old-school Leonida.',
  'Park perfectly, then walk away like a movie scene.',
  'Take a sunset photo somewhere new.',
  'Drive one county border to border, no fast travel.',
  'Find a rooftop view and just look at Vice City.',
  'Do one activity you keep skipping.',
  'Wear the loudest outfit you own for one mission.',
];

export function dailyChallenge(state: TrackerState, now = new Date()) {
  const key = dayKey(now);
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const open = CHECKLIST_ITEMS.filter((i) => !state.checklist[i.id]?.completed && i.chapter <= Math.max(1, state.settings.currentChapter));
  const item = open.length ? open[hash % open.length] : null;
  return { key, fun: FUN[hash % FUN.length], item };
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

/** Nearest-neighbour route of next N remaining pins from a point. */
export function nearestRoute(pins: MapPin[], state: TrackerState, from: { x: number; y: number }, count = 5, deadline = false): MapPin[] {
  const pool = pins.filter((p) => !isPinFound(p, state));
  const out: MapPin[] = [];
  let cursor = from;
  while (pool.length && out.length < count) {
    let best = 0;
    let bestScore = Infinity;
    pool.forEach((p, i) => {
      const d = Math.hypot(p.x - cursor.x, p.y - cursor.y);
      // Deadline: missable/trophy pins pull the route toward them.
      const score = deadline ? d + deadlinePinRank(p) * 60 : d;
      if (score < bestScore) { bestScore = score; best = i; }
    });
    const [picked] = pool.splice(best, 1);
    out.push(picked);
    cursor = picked;
  }
  return out;
}

export interface HeatCell { x: number; y: number; count: number; intensity: number }

/** Remaining-pin density grid over logical 768x1024 map space. */
export function heatmapCells(pins: MapPin[], state: TrackerState, cols = 16, rows = 22): HeatCell[] {
  const grid = new Map<string, HeatCell>();
  for (const pin of pins) {
    if (isPinFound(pin, state)) continue;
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

export type VoiceCommand = 'done' | 'partial' | 'skip' | 'map' | 'undo' | null;

export function parseVoiceCommand(text: string): VoiceCommand {
  const t = text.toLowerCase();
  if (/\b(done|complete|finished|next)\b/.test(t)) return 'done';
  if (/\b(partial|partly|half)\b/.test(t)) return 'partial';
  if (/\b(skip|snooze|later)\b/.test(t)) return 'skip';
  if (/\b(map|where)\b/.test(t)) return 'map';
  if (/\bundo\b/.test(t)) return 'undo';
  return null;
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
