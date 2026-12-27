import type { FastTaskEntry } from './fastQueue';

export type FastIntensity = 'chill' | 'balanced' | 'grind';
export type ActivityKind = 'story' | 'grind' | 'activity' | 'collectible' | 'exploration';

export interface FastHistoryEntry {
  itemId: string;
  category: string;
  kind: ActivityKind;
  gainPercent: number;
  at: number;
}

export interface FastChunk {
  task: FastTaskEntry;
  kind: ActivityKind;
  chunkCount: number;
  remainingCount: number;
  targetCount: number;
  gainPercent: number;
  score: number;
  reasons: string[];
  label: string;
}

const KIND_BY_CATEGORY: Record<string, ActivityKind> = {
  'Main Story': 'story',
  'Optional Missions & Tasks': 'story',
  Robberies: 'grind',
  'Fencing & Laundering': 'grind',
  Collectibles: 'collectible',
  Exploration: 'exploration',
  Races: 'activity',
  'Shooting Activities': 'activity',
  'Sports & Recreation': 'activity',
  'Strangers & Freaks': 'story',
  'Character-Specific': 'exploration',
};

const CHUNK_CAPS: Record<ActivityKind, number> = {
  story: 2,
  grind: 5,
  activity: 5,
  collectible: 15,
  exploration: 10,
};

export function activityKind(task: FastTaskEntry): ActivityKind {
  return KIND_BY_CATEGORY[task.item.category] ?? 'activity';
}

/** Chunk sizes by count only: kind cap scaled by intensity + rhythm. */
const INTENSITY_SCALE: Record<FastIntensity, number> = { chill: 0.5, balanced: 1, grind: 1.6 };

export function chunkForTask(
  task: FastTaskEntry,
  intensity: FastIntensity,
  rhythmStep: number,
): Omit<FastChunk, 'score' | 'reasons'> {
  const kind = activityKind(task);
  const remainingCount = Math.max(0, task.item.requiredCount - task.current);
  const rhythm = [0.7, 1, 0.7, 1.3][rhythmStep % 4];
  const step = task.item.stepSize && task.item.stepSize > 0 ? task.item.stepSize : 1;
  let chunkCount: number;
  if (task.item.isCurrency) {
    const base = intensity === 'chill' ? 100000 : intensity === 'grind' ? 400000 : 250000;
    chunkCount = Math.max(25000, Math.round((base * rhythm) / 25000) * 25000);
  } else {
    chunkCount = Math.max(step, Math.round(CHUNK_CAPS[kind] * INTENSITY_SCALE[intensity] * rhythm));
    chunkCount = Math.round(chunkCount / step) * step;
  }
  chunkCount = Math.max(step, Math.min(remainingCount, chunkCount));
  const gainPercent = task.item.weightPercent * (chunkCount / Math.max(1, task.item.requiredCount));
  const unit = task.item.unit;
  const label = task.item.isCurrency
    ? `Fence $${chunkCount.toLocaleString()} more`
    : chunkCount >= remainingCount
      ? `Finish ${task.item.name} (${remainingCount} ${unit} left)`
      : `Next ${chunkCount} ${unit} — ${task.item.name}`;
  return {
    task, kind, chunkCount, remainingCount,
    targetCount: Math.min(task.item.requiredCount, task.current + chunkCount),
    gainPercent, label,
  };
}

/** Assignments a skipped task stays hidden for. Long enough that repeatedly
 *  snoozing digs well past the usual top 4–5 deterministic picks. */
export const FAST_SKIP_COOLDOWN_STEPS = 15;

export interface FastSkipRecord {
  itemId: string;
  category?: string;
  /** Scheduler step at which the task was skipped/shown and snoozed. */
  step: number;
}

/** Cooldown expiry step for a skip made at `step`. */
export function skipCooldownUntil(step: number): number {
  return step + FAST_SKIP_COOLDOWN_STEPS;
}

/**
 * Decaying variety penalty for recently skipped tasks. The hard cooldown
 * hides a task first; after it expires this penalty (strongest for the exact
 * task, weaker for its category) fades over ~30 steps so the scheduler keeps
 * digging deeper instead of snapping straight back to the same top picks.
 * Pure/deterministic: same inputs always give the same penalty.
 */
export function recentSkipPenalty(
  task: FastTaskEntry,
  recentSkips: readonly FastSkipRecord[] | undefined,
  step: number,
): number {
  if (!recentSkips?.length) return 0;
  let penalty = 0;
  for (const skip of recentSkips) {
    const age = step - skip.step;
    if (age < 0) continue;
    const decay = Math.exp(-age / 12);
    if (skip.itemId === task.item.id) penalty += 30 * decay;
    else if (skip.category && skip.category === task.item.category) penalty += 6 * decay;
  }
  return Math.min(36, penalty);
}

export interface SchedulerOptions {
  intensity: FastIntensity;
  history: FastHistoryEntry[];
  /** itemId -> assignment step until which it is cooled down (skip) */
  cooldownUntil: Record<string, number>;
  /** Recently skipped/shown tasks, for the decaying variety penalty. */
  recentSkips?: readonly FastSkipRecord[];
  step: number;
  excludeItemId?: string;
  /** Platinum focus: checklist ids feeding a locked trophy get priority. */
  platinumIds?: Set<string>;
  /** Only tasks in the From county (proximity 0; statewide as fallback pool). */
  nearbyOnly?: boolean;
  /** Finish-it hunt: strongly prefer started, nearly-done requirements. */
  huntMode?: boolean;
  /** Checklist ids within a few steps of a trophy. */
  trophyNearIds?: Set<string>;
}

export function pickNextChunk(tasks: FastTaskEntry[], opts: SchedulerOptions): FastChunk | null {
  const recent = opts.history.slice(-6);
  const last = recent[recent.length - 1];
  const fatigueByKind = new Map<ActivityKind, number>();
  const fatigueByCategory = new Map<string, number>();
  recent.forEach((h, i) => {
    const decay = Math.pow(0.65, recent.length - 1 - i);
    fatigueByKind.set(h.kind, (fatigueByKind.get(h.kind) ?? 0) + decay);
    fatigueByCategory.set(h.category, (fatigueByCategory.get(h.category) ?? 0) + decay);
  });

  let pool = tasks;
  if (opts.nearbyOnly) {
    const near = tasks.filter((t) => t.proximity === 0);
    pool = near.length ? near : tasks.filter((t) => t.proximity <= 1);
    if (!pool.length) pool = tasks;
  }
  let best: FastChunk | null = null;
  for (const task of pool) {
    if (task.item.id === opts.excludeItemId) continue;
    if ((opts.cooldownUntil[task.item.id] ?? -1) > opts.step) continue;
    const chunk = chunkForTask(task, opts.intensity, opts.step);
    const reasons: string[] = [];
    let score = Math.log1p(chunk.gainPercent * 100) * 10;
    if (chunk.gainPercent >= 0.1) reasons.push('Good % gain for one chunk');

    // Variety: reward switching kind, punish repeating category/kind.
    if (last && chunk.kind !== last.kind) {
      score += 6;
      reasons.push(`Switches it up after ${last.kind}`);
    }
    const catFatigue = fatigueByCategory.get(task.item.category) ?? 0;
    const kindFatigue = fatigueByKind.get(chunk.kind) ?? 0;
    score -= Math.min(18, catFatigue * 6);
    score -= Math.min(10, kindFatigue * 3);
    if (catFatigue > 1.5) reasons.push('Category cooled down to avoid burnout');

    // Snooze variety: recently skipped tasks (and their category) stay
    // deprioritised with a decaying penalty even after the hard cooldown,
    // so repeated snoozing surfaces fresh tasks instead of rotating 4–5.
    const skipPenalty = recentSkipPenalty(task, opts.recentSkips, opts.step);
    if (skipPenalty > 0) {
      score -= skipPenalty;
      if (skipPenalty >= 4) reasons.push('Recently skipped — showing something different');
    }

    score -= task.proximity * (opts.nearbyOnly ? 25 : 4);
    if (opts.huntMode) {
      const frac = task.item.requiredCount ? task.current / task.item.requiredCount : 0;
      if (task.current > 0 && (frac >= 0.75 || task.remainingCount <= 2)) {
        score += 35 + frac * 20;
        reasons.unshift(task.remainingCount === 1 ? 'Only 1 left — finish it' : 'Nearly done — finish-it hunt');
      } else if (task.current === 0) score -= 12;
    }
    if (opts.trophyNearIds?.has(task.item.id)) {
      score += 18;
      reasons.unshift('Close to a trophy');
    }
    if (task.proximity === 0) reasons.push(`Already in ${task.primaryRegion}`);

    // Finishing a nearly-done category feels good and clears the board.
    if (chunk.chunkCount >= chunk.remainingCount) {
      score += 5;
      reasons.push('Finishes this requirement completely');
    }
    if (task.item.missableRisk === 'confirmed_missable') {
      score += 8;
      reasons.push('Missable — do it before advancing');
    }
    // Platinum focus: trophy-feeding chunks first, pure 100% grind waits.
    if (opts.platinumIds) {
      if (opts.platinumIds.has(task.item.id)) {
        score += 30;
        reasons.unshift('Feeds a locked trophy — Platinum focus');
      } else {
        score -= 30;
      }
    }
    if (!best || score > best.score) {
      best = { ...chunk, score, reasons: reasons.slice(0, 3) };
    }
  }
  // If everything is cooled down, don't dead-end: fast-forward to the
  // earliest cooldown expiry so the longest-snoozed task returns first
  // (instead of ignoring cooldowns and snapping back to the top pick).
  if (!best && tasks.length) {
    const expiries = tasks
      .filter((t) => t.item.id !== opts.excludeItemId)
      .map((t) => opts.cooldownUntil[t.item.id] ?? -1)
      .filter((until) => until > opts.step);
    if (expiries.length) {
      return pickNextChunk(tasks, { ...opts, step: Math.min(...expiries) });
    }
    return pickNextChunk(tasks, { ...opts, cooldownUntil: {}, excludeItemId: undefined });
  }
  return best;
}

