/*
 * On-device Coach engine — no LLM, no API, no server.
 * Pure rules/statistics over tracker state + local chunk history.
 * Runs offline, private: memory lives only in localStorage on this device.
 * Recomputed from state on every tick/skip, so Home/Fast/Map
 * priorities always reflect the latest progress.
 */
import { TROPHIES } from '../data/trophies';
import type { TrackerState } from '../types';
import { platinumStats, isPlatinumFocus } from './focus';
import type { ActivityKind, FastHistoryEntry } from './fastScheduler';
import { PLATINUM_TROPHY_ID, type TrackerAnalytics } from './progress';
import { PersistedValue, STORAGE_KEYS } from './persistedValue';

export interface CoachSkip { itemId: string; category: string; kind: ActivityKind; at: number }

export interface CoachMemory {
  history: FastHistoryEntry[];
  skips: CoachSkip[];
}

const COACH_KEY = STORAGE_KEYS.coachMemory;
const LEGACY_FAST_KEY = STORAGE_KEYS.fastCoach;
const coachMemoryStore = new PersistedValue<CoachMemory>(
  COACH_KEY,
  () => ({ history: [], skips: [] }),
  (raw) => sanitizeCoachMemory(raw),
);

const VALID_KINDS = new Set<ActivityKind>(['story', 'grind', 'activity', 'collectible', 'exploration']);

function sanitizeHistory(raw: unknown): FastHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((h): h is FastHistoryEntry =>
      Boolean(h) && typeof h === 'object'
      && typeof (h as FastHistoryEntry).itemId === 'string'
      && typeof (h as FastHistoryEntry).category === 'string'
      && VALID_KINDS.has((h as FastHistoryEntry).kind)
      && Number.isFinite((h as FastHistoryEntry).gainPercent)
      && Number.isFinite((h as FastHistoryEntry).at))
    .map((h) => ({
      itemId: h.itemId.slice(0, 120),
      category: h.category.slice(0, 80),
      kind: h.kind,
      gainPercent: h.gainPercent,
      at: h.at,
    }))
    .slice(-50);
}

function sanitizeSkips(raw: unknown): CoachSkip[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((sk): sk is CoachSkip =>
      Boolean(sk) && typeof sk === 'object'
      && typeof (sk as CoachSkip).itemId === 'string'
      && typeof (sk as CoachSkip).category === 'string'
      && VALID_KINDS.has((sk as CoachSkip).kind)
      && Number.isFinite((sk as CoachSkip).at))
    .map((sk) => ({
      itemId: sk.itemId.slice(0, 120),
      category: sk.category.slice(0, 80),
      kind: sk.kind,
      at: sk.at,
    }))
    .slice(-30);
}

/** Corrupt stored shapes (string/object history, junk entries) never crash the coach. */
export function sanitizeCoachMemory(raw: unknown): CoachMemory {
  if (!raw || typeof raw !== 'object') return { history: [], skips: [] };
  const obj = raw as Partial<CoachMemory>;
  return { history: sanitizeHistory(obj.history), skips: sanitizeSkips(obj.skips) };
}

export function loadCoachMemory(): CoachMemory {
  try {
    const raw = localStorage.getItem(COACH_KEY);
    if (raw) return coachMemoryStore.load();
    const legacy = localStorage.getItem(LEGACY_FAST_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy) as Partial<CoachMemory>;
      return { history: sanitizeHistory(parsed?.history), skips: [] };
    }
  } catch { /* private mode / corrupt */ }
  return { history: [], skips: [] };
}

export function saveCoachMemory(memory: CoachMemory): void {
  coachMemoryStore.save(memory);
}

/** Pure: record a completed chunk. */
export function recordCoachCompletion(memory: CoachMemory, entry: FastHistoryEntry): CoachMemory {
  const safe = sanitizeCoachMemory(memory);
  return { ...safe, history: sanitizeHistory([...safe.history.slice(-49), entry]) };
}

export function recordCoachSkip(memory: CoachMemory, skip: CoachSkip): CoachMemory {
  const safe = sanitizeCoachMemory(memory);
  return { ...safe, skips: sanitizeSkips([...safe.skips.slice(-29), skip]) };
}

export type CoachAlertTone = 'warning' | 'opportunity' | 'info';
export interface CoachAlert { id: string; tone: CoachAlertTone; title: string; detail: string }

export interface CoachAnalysis {
  enabled: boolean;
  platinumFocus: boolean;
  completionPercent: number;
  platinumPercent: number;
  trophiesRemaining: number;
  chunksDone: number;
  sessionGainPercent: number;
  fatigueScore: number; // 0 fresh … 100 burnt out
  fatigueLevel: 'fresh' | 'steady' | 'tired' | 'burnout-risk';
  fatigueReason: string;
  /** Effective intensity after burnout protection. */
  recommendedIntensity: 'chill' | 'balanced' | 'grind';
  trophyClose: { name: string; left: number; target: number } | null;
  sessionPlan: { summary: string };
  alerts: CoachAlert[];
  headline: string;
}

const KIND_FATIGUE_WEIGHT: Record<ActivityKind, number> = {
  grind: 1.4, collectible: 1.15, activity: 0.9, story: 0.7, exploration: 0.6,
};

export function fatigueFromHistory(history: FastHistoryEntry[], skips: CoachSkip[], now = Date.now()): {
  score: number; reason: string;
} {
  const recent = sanitizeHistory(history).filter((h) => now - h.at < 6 * 3_600_000).slice(-8);
  let score = 0;
  recent.forEach((h, i) => {
    const decay = Math.pow(0.75, recent.length - 1 - i);
    score += KIND_FATIGUE_WEIGHT[h.kind] * decay * 9;
  });
  // Same kind back-to-back is the classic burnout pattern.
  let streak = 0;
  for (let i = recent.length - 1; i > 0; i--) {
    if (recent[i].kind === recent[i - 1].kind) streak += 1; else break;
  }
  score += streak * 9;
  const recentSkips = sanitizeSkips(skips).filter((s) => now - s.at < 3_600_000).length;
  score += Math.min(24, recentSkips * 8);
  score = Math.round(Math.max(0, Math.min(100, score)));
  const reason = score >= 70
    ? 'Long same-kind streak — rotating to a lighter kind and smaller chunks.'
    : score >= 45
      ? 'Burnout risk building — mixing kinds and easing chunk size.'
      : recentSkips >= 2
        ? 'Recent skips noted — cooled those tasks down.'
        : 'Fresh — normal rhythm.';
  return { score, reason };
}

export function analyseCoach(
  state: TrackerState,
  analytics: TrackerAnalytics,
  memory: CoachMemory,
  now = Date.now(),
): CoachAnalysis {
  const enabled = state.settings.coachEnabled !== false;
  const platinumFocus = isPlatinumFocus(state);
  const ps = platinumStats(state);

  const safeMemory = sanitizeCoachMemory(memory);
  const { score: fatigueScore, reason: fatigueReason } = fatigueFromHistory(safeMemory.history, safeMemory.skips, now);
  const fatigueLevel = fatigueScore >= 70 ? 'burnout-risk'
    : fatigueScore >= 45 ? 'tired' : fatigueScore >= 20 ? 'steady' : 'fresh';
  const recommendedIntensity = fatigueScore >= 45 ? 'chill' : 'balanced';

  let trophyClose: CoachAnalysis['trophyClose'] = null;
  for (const t of TROPHIES) {
    if (t.id === PLATINUM_TROPHY_ID || state.trophies[t.id]?.unlocked) continue;
    const target = t.targetCount ?? 0;
    const cur = state.trophies[t.id]?.currentCount ?? 0;
    if (target > 1 && cur > 0 && Number.isFinite(cur)) {
      const left = target - cur;
      if (left > 0 && left <= Math.max(3, target * 0.1) && (!trophyClose || left < trophyClose.left)) {
        trophyClose = { name: t.name, left, target };
      }
    }
  }

  const alerts: CoachAlert[] = [];
  if (analytics.highRiskRemaining > 0) {
    alerts.push({
      id: 'missable', tone: 'warning', title: 'Missable risk',
      detail: `${analytics.highRiskRemaining} high-risk missable${analytics.highRiskRemaining === 1 ? '' : 's'} still open — clear before advancing the story.`,
    });
  }
  if (trophyClose) {
    alerts.push({
      id: 'trophy-close', tone: 'opportunity', title: `Trophy close: ${trophyClose.name}`,
      detail: `${trophyClose.left} of ${trophyClose.target} left — one chunk could unlock it.`,
    });
  }
  const last3 = safeMemory.history.slice(-3);
  if (last3.length === 3 && last3.every((h) => h.kind === last3[0].kind)) {
    alerts.push({
      id: 'inefficient-grind', tone: 'warning', title: 'Inefficient grind pattern',
      detail: `Last 3 chunks were all ${last3[0].kind}. Coach is rotating kind to keep it fresh.`,
    });
  }
  if (fatigueLevel === 'burnout-risk') {
    alerts.push({
      id: 'burnout', tone: 'warning', title: 'Burnout risk',
      detail: 'Smaller, lighter chunks until fatigue drops — or take a break; progress is saved.',
    });
  }

  const sessionPlan = {
    summary: 'One chunk at a time'
      + (platinumFocus ? ', trophy chunks first' : ', mixed kinds'),
  };

  const headline = fatigueLevel === 'burnout-risk'
    ? 'Ease off — light chunks only'
    : trophyClose
      ? `${trophyClose.name} is within reach`
      : 'Steady progress — keep the rhythm';

  return {
    enabled, platinumFocus,
    completionPercent: analytics.story100WeightedPercent,
    platinumPercent: ps.percent,
    trophiesRemaining: ps.remaining,
    chunksDone: safeMemory.history.length,
    sessionGainPercent: Math.round(safeMemory.history.reduce((sum, h) => sum + h.gainPercent, 0) * 100) / 100,
    fatigueScore, fatigueLevel, fatigueReason, recommendedIntensity,
    trophyClose, sessionPlan, alerts: alerts.slice(0, 4), headline,
  };
}
