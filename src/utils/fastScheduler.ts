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

/** Hard same-type caps per mood. NEVER a big grind in one chunk:
 *  Mixed collectibles max 3, activities/races 1–2, even Grind max 5. */
export const CHUNK_CAPS_BY_MOOD: Record<FastIntensity, Record<ActivityKind, number>> = {
  chill:    { story: 1, grind: 2, activity: 1, collectible: 2, exploration: 2 },
  balanced: { story: 2, grind: 3, activity: 2, collectible: 3, exploration: 3 },
  grind:    { story: 2, grind: 5, activity: 2, collectible: 5, exploration: 5 },
};
export function chunkCap(kind: ActivityKind, intensity: FastIntensity): number {
  return CHUNK_CAPS_BY_MOOD[intensity][kind];
}

/** Daily seed: same day + same step = same pick on reload; new day reshuffles. */
export function dailySeed(date = new Date()): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}
function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** Seeded RNG (mulberry32) — locally intelligent shuffle, stable per seed. */
export function seededRng(seed: string | number): () => number {
  let a = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Burnout 0–100 from recent repetition (same kind/category streaks). */
export function burnoutMeter(history: FastHistoryEntry[]): { score: number; label: string; breakSuggested: boolean } {
  const recent = history.slice(-8);
  if (!recent.length) return { score: 0, label: 'Fresh', breakSuggested: false };
  let score = 0;
  const kindCounts = new Map<string, number>();
  const catCounts = new Map<string, number>();
  recent.forEach((h, i) => {
    const w = 0.6 + (i / recent.length) * 0.8;
    kindCounts.set(h.kind, (kindCounts.get(h.kind) ?? 0) + w);
    catCounts.set(h.category, (catCounts.get(h.category) ?? 0) + w);
  });
  score += Math.max(0, Math.max(...kindCounts.values()) - 1) * 22;
  score += Math.max(0, Math.max(...catCounts.values()) - 1) * 26;
  let streak = 1;
  for (let i = recent.length - 1; i > 0 && recent[i].kind === recent[i - 1].kind; i--) streak++;
  score += Math.max(0, streak - 1) * 18;
  score = Math.min(100, Math.round(score));
  return {
    score,
    label: score >= 65 ? 'High — switch it up' : score >= 35 ? 'Building' : 'Fresh',
    breakSuggested: score >= 65,
  };
}

export function activityKind(task: FastTaskEntry): ActivityKind {
  return KIND_BY_CATEGORY[task.item.category] ?? 'activity';
}


export function chunkForTask(
  task: FastTaskEntry,
  intensity: FastIntensity,
  rhythmStep: number,
): Omit<FastChunk, 'score' | 'reasons'> {
  const kind = activityKind(task);
  const requiredCount = Number.isFinite(task.item.requiredCount) ? Math.max(0, task.item.requiredCount) : 0;
  const current = Number.isFinite(task.current) ? Math.max(0, Math.min(requiredCount, task.current)) : 0;
  const remainingCount = Math.max(0, requiredCount - current);
  void rhythmStep;
  const step =
    task.item.stepSize && Number.isFinite(task.item.stepSize) && task.item.stepSize > 0
      ? task.item.stepSize
      : 1;
  let chunkCount: number;
  if (remainingCount <= 0) {
    // Finished tasks chunk nothing and gain nothing.
    chunkCount = 0;
  } else if (task.item.isCurrency) {
    const desired = intensity === 'chill' ? 100000 : intensity === 'grind' ? 400000 : 250000;
    // Never overshoot the remainder, even when it is below one step.
    chunkCount = Math.min(remainingCount, desired);
  } else {
    // Hard cap — a chunk is a taste, never 11 of the same thing, and a
    // stepSize above the cap cannot break it.
    const cap = chunkCap(kind, intensity);
    const stepped = Math.floor(cap / step) * step;
    chunkCount = Math.min(remainingCount, stepped > 0 ? stepped : cap);
  }
  const gainPercent =
    chunkCount > 0 && requiredCount > 0
      ? task.item.weightPercent * (chunkCount / requiredCount)
      : 0;
  const unit = task.item.unit;
  const label = remainingCount <= 0
    ? `Done — ${task.item.name}`
    : task.item.isCurrency
      ? `Fence $${chunkCount.toLocaleString()} more`
      : chunkCount >= remainingCount
        ? `Finish ${task.item.name} (${remainingCount} ${unit} left)`
        : `Next ${chunkCount} ${unit} — ${task.item.name}`;
  return {
    task, kind, chunkCount, remainingCount,
    targetCount: Math.min(requiredCount, current + chunkCount),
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
  return buildSkipPenalties(recentSkips, step)(task);
}

/**
 * Precompute skip penalties once per pick: O(skips) exp() calls instead
 * of O(tasks x skips). Item matches (30x) take precedence over category
 * matches (6x) per skip, exactly as the per-task scan did: a task's
 * category penalty excludes contributions from its own skips.
 */
export function buildSkipPenalties(
  recentSkips: readonly FastSkipRecord[] | undefined,
  step: number,
): (task: FastTaskEntry) => number {
  if (!recentSkips?.length) return () => 0;
  const byItem = new Map<string, number>();
  const byCategory = new Map<string, number>();
  const ownCategory = new Map<string, Map<string, number>>();
  for (const skip of recentSkips) {
    const age = step - skip.step;
    if (age < 0) continue;
    const decay = Math.exp(-age / 12);
    byItem.set(skip.itemId, (byItem.get(skip.itemId) ?? 0) + 30 * decay);
    if (skip.category) {
      byCategory.set(skip.category, (byCategory.get(skip.category) ?? 0) + 6 * decay);
      let own = ownCategory.get(skip.itemId);
      if (!own) { own = new Map(); ownCategory.set(skip.itemId, own); }
      own.set(skip.category, (own.get(skip.category) ?? 0) + 6 * decay);
    }
  }
  return (task) => {
    const item = byItem.get(task.item.id) ?? 0;
    const category = (byCategory.get(task.item.category) ?? 0)
      - (ownCategory.get(task.item.id)?.get(task.item.category) ?? 0);
    return Math.min(36, item + category);
  };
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
  /** True only in Platinum focus mode: narrow to trophy tasks. Otherwise
   *  platinumIds only boost (Deadline Plan chases Platinum + 100% together). */
  platinumFocus?: boolean;
  /** Deadline Plan endgame phase: boosts, never narrows (variety preserved). */
  deadlinePhase?: 'story' | 'activities' | 'collectibles' | 'cleanup';
  /** Only tasks in the From county (proximity 0; statewide as fallback pool). */
  nearbyOnly?: boolean;
  /** Finish-it hunt: strongly prefer started, nearly-done requirements. */
  huntMode?: boolean;
  /** Checklist ids within a few steps of a trophy. */
  trophyNearIds?: Set<string>;
  /** Seed for weighted shuffle (daily + session). Reload-stable per step. */
  seed?: string;
  /** Increment to reshuffle the current pick. */
  shuffleNonce?: number;
  /** "Not this type today" muted categories/kinds. */
  mutedCategories?: readonly string[];
  mutedKinds?: readonly ActivityKind[];
}

export function pickNextChunk(tasks: FastTaskEntry[], opts: SchedulerOptions): FastChunk | null {
  const recent = opts.history.slice(-8);
  const last = recent[recent.length - 1];
  const fatigueByKind = new Map<ActivityKind, number>();
  const fatigueByCategory = new Map<string, number>();
  recent.forEach((h, i) => {
    const decay = Math.pow(0.6, recent.length - 1 - i);
    fatigueByKind.set(h.kind, (fatigueByKind.get(h.kind) ?? 0) + decay);
    fatigueByCategory.set(h.category, (fatigueByCategory.get(h.category) ?? 0) + decay);
  });
  const burnout = burnoutMeter(opts.history);
  // Reward chunk: after 3 grind-ish chunks, force a fun switch.
  const grindish = new Set<ActivityKind>(['grind', 'collectible', 'exploration']);
  const rewardDue = recent.length >= 3 && recent.slice(-3).every((h) => grindish.has(h.kind));

  let pool = tasks.filter((t) => t.item.id !== opts.excludeItemId
    && (opts.cooldownUntil[t.item.id] ?? -1) <= opts.step);
  const narrow = (fn: (t: FastTaskEntry) => boolean) => {
    const next = pool.filter(fn);
    if (next.length) pool = next;
  };
  if (opts.mutedCategories?.length) narrow((t) => !opts.mutedCategories!.includes(t.item.category));
  if (opts.mutedKinds?.length) narrow((t) => !opts.mutedKinds!.includes(activityKind(t)));
  if (opts.nearbyOnly) narrow((t) => t.proximity === 0);
  if (opts.platinumFocus && opts.platinumIds?.size) narrow((t) => opts.platinumIds!.has(t.item.id));
  if (opts.huntMode) narrow((t) => t.current > 0
    && (t.remainingCount <= 2 || t.current / Math.max(1, t.item.requiredCount) >= 0.75));
  if (rewardDue) narrow((t) => ['activity', 'story'].includes(activityKind(t)));
  // Hard variety: never same category or kind back-to-back if alternatives exist.
  if (last) {
    narrow((t) => t.item.category !== last.category);
    narrow((t) => activityKind(t) !== last.kind);
    narrow((t) => t.item.id !== last.itemId);
  }

  const skipPenaltyFor = buildSkipPenalties(opts.recentSkips, opts.step);
  const scored: FastChunk[] = [];
  for (const task of pool) {
    const chunk = chunkForTask(task, opts.intensity, opts.step);
    const reasons: string[] = [];
    let score = Math.log1p(chunk.gainPercent * 100) * 8;
    if (chunk.gainPercent >= 0.1) reasons.push('Good % gain for one chunk');
    if (last && chunk.kind !== last.kind) {
      score += 8;
      reasons.push(`Switches it up after ${last.kind}`);
    }
    // Learn from completed grind: repeated kind/category strongly deprioritised.
    score -= Math.min(30, (fatigueByCategory.get(task.item.category) ?? 0) * 14);
    score -= Math.min(22, (fatigueByKind.get(chunk.kind) ?? 0) * 9);
    if (burnout.score >= 35 && chunk.kind !== last?.kind) {
      score += 6;
      reasons.push('Burnout guard — forcing a switch');
    }
    if (rewardDue && ['activity', 'story'].includes(chunk.kind)) {
      score += 20;
      reasons.unshift('Reward chunk after the grind');
    }
    const skipPenalty = skipPenaltyFor(task);
    if (skipPenalty > 0) {
      score -= skipPenalty;
      if (skipPenalty >= 4) reasons.push('Recently skipped — showing something different');
    }
    score -= task.proximity * (opts.nearbyOnly ? 25 : 4);
    if (task.proximity === 0) reasons.push(`Already in ${task.primaryRegion}`);
    if (opts.huntMode && task.current > 0) {
      const frac = task.current / Math.max(1, task.item.requiredCount);
      score += 20 + frac * 15;
      reasons.unshift(task.remainingCount === 1 ? 'Only 1 left — finish it' : 'Nearly done — finish-it hunt');
    }
    if (opts.trophyNearIds?.has(task.item.id)) {
      score += 18;
      reasons.unshift('Close to a trophy');
    }
    if (chunk.chunkCount >= chunk.remainingCount) {
      score += 5;
      reasons.push('Finishes this requirement completely');
    }
    if (task.item.missableRisk === 'confirmed_missable') {
      score += 14;
      reasons.unshift('Missable — do it before advancing');
    }
    if (opts.platinumIds?.has(task.item.id)) {
      score += opts.platinumFocus ? 30 : 16;
      reasons.unshift(opts.platinumFocus
        ? 'Feeds a locked trophy — Platinum focus'
        : 'Trophy-critical — counts for Platinum + 100%');
    }
    // Deadline Plan endgame order (boost only; shuffle/variety still rules).
    if (opts.deadlinePhase === 'story' && chunk.kind === 'story') {
      score += 16; reasons.unshift('Deadline plan: story & missables first');
    } else if (opts.deadlinePhase === 'activities' && ['activity', 'grind'].includes(chunk.kind)) {
      score += 10; reasons.unshift('Deadline plan: activities & trophy tasks');
    } else if (opts.deadlinePhase === 'collectibles' && ['collectible', 'exploration'].includes(chunk.kind)) {
      score += 10; reasons.unshift('Deadline plan: collectible sweep');
    } else if (opts.deadlinePhase === 'cleanup' && task.current > 0) {
      const frac = task.current / Math.max(1, task.item.requiredCount);
      score += 8 + frac * 14;
      if (frac >= 0.5) reasons.unshift('Deadline cleanup: nearly done — finish it');
    }
    if (opts.deadlinePhase && task.item.missableRisk === 'confirmed_missable') score += 10;
    scored.push({ ...chunk, score, reasons: reasons.slice(0, 3) });
  }

  if (!scored.length && tasks.length) {
    const expiries = tasks
      .filter((t) => t.item.id !== opts.excludeItemId)
      .map((t) => opts.cooldownUntil[t.item.id] ?? -1)
      .filter((until) => until > opts.step);
    if (expiries.length) return pickNextChunk(tasks, { ...opts, step: Math.min(...expiries) });
    if (Object.keys(opts.cooldownUntil).length || opts.excludeItemId) {
      return pickNextChunk(tasks, { ...opts, cooldownUntil: {}, excludeItemId: undefined });
    }
    return null;
  }
  if (!scored.length) return null;

  // Locally intelligent weighted shuffle: top candidates sampled by weight,
  // seeded daily+session+step so reload is stable but picks aren't always #1.
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 12);
  const max = top[0].score;
  const weights = top.map((c) => Math.exp((c.score - max) / 7));
  const total = weights.reduce((a, b) => a + b, 0);
  const rng = seededRng(`${opts.seed ?? dailySeed()}:${opts.step}:${opts.shuffleNonce ?? 0}:${opts.history.length}:${last?.itemId ?? ''}`);
  let roll = rng() * total;
  for (let i = 0; i < top.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return top[i];
  }
  return top[top.length - 1];
}

/** Session mix preview: simulate the next N picks (kinds rotate, no repeats). */
export function previewMix(tasks: FastTaskEntry[], opts: SchedulerOptions, count = 5): FastChunk[] {
  const out: FastChunk[] = [];
  let history = [...opts.history];
  const cooldownUntil = { ...opts.cooldownUntil };
  for (let i = 0; i < count; i++) {
    const pick = pickNextChunk(tasks, {
      ...opts, history, cooldownUntil, step: opts.step + i,
      shuffleNonce: (opts.shuffleNonce ?? 0) + i * 101,
      excludeItemId: out[out.length - 1]?.task.item.id,
    });
    if (!pick) break;
    out.push(pick);
    history = [...history, {
      itemId: pick.task.item.id, category: pick.task.item.category, kind: pick.kind,
      gainPercent: pick.gainPercent, at: i,
    }];
    cooldownUntil[pick.task.item.id] = opts.step + i + FAST_SKIP_COOLDOWN_STEPS;
  }
  return out;
}
