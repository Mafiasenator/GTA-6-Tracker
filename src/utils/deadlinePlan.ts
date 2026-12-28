/*
 * Deadline Plan — daily targets only.
 * Reads live progress automatically: remaining Story %, trophies and map
 * pins are split over the days left to the deadline, so falling behind one
 * day automatically raises the next day's quota (and getting ahead lowers it).
 */
import type { TrackerState, TrophyItem } from '../types';
import { PLATINUM_TROPHY_ID } from './progress';
import type { TrackerAnalytics } from './progress';
import { platinumStats } from './focus';
import { activityKind, chunkCap, type FastIntensity } from './fastScheduler';
import type { FastTaskEntry } from './fastQueue';

export const DEFAULT_DEADLINE_DATE = '2027-01-03';
export const DEFAULT_DEADLINE_HOURS = 7;
/** Plan the user asked for starts 28 Dec 2026; before that, that is day 1. */
export const DEFAULT_PLAN_START = '2026-12-28';
export const TOTAL_MAP_PINS = 14159;

export type DeadlinePhase = 'story' | 'activities' | 'collectibles' | 'cleanup';
export type TodayStatus = 'done' | 'on-track' | 'behind' | 'overdue' | 'complete';

export interface DeadlinePlan {
  enabled: boolean;
  deadlineDate: string;
  hoursPerDay: number;
  daysLeft: number;
  overdue: boolean;
  remainingPercent: number;
  remainingTrophies: number;
  remainingPins: number;
  totalChunksRemaining: number;
  /** Daily quotas (recalculated from what is actually left). */
  percentPerDay: number;
  trophiesPerDay: number;
  pinsPerDay: number;
  chunksPerDay: number;
  chunksPerHour: number;
  phase: DeadlinePhase;
  phaseLabel: string;
  /** Plain-language warning when the date is passed or very tight. */
  warning: string | null;
  /** A calmer date at a sustainable daily pace, when tight/overdue. */
  suggestedDeadlineDate: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function parseDay(value: string | undefined, fallback: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!m) return parseDay(fallback, fallback);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return parseDay(fallback, fallback);
  // Impossible dates (2027-02-31) clamp to the month's last day instead of
  // rolling into the next month and silently extending the plan.
  const lastDay = new Date(year, month, 0).getDate();
  const d = new Date(year, month - 1, Math.min(day, lastDay));
  return Number.isNaN(d.getTime()) ? parseDay(fallback, fallback) : d;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Inclusive playing days left. Before the plan start date the start date is
 * day 1 (28 Dec–3 Jan = 7 days); on/after it, today counts.
 */
export function daysLeftToDeadline(
  deadlineDate: string,
  now = new Date(),
  planStart = DEFAULT_PLAN_START,
): { daysLeft: number; overdue: boolean } {
  const deadline = startOfDay(parseDay(deadlineDate, DEFAULT_DEADLINE_DATE));
  const today = startOfDay(now);
  const start = startOfDay(parseDay(planStart, DEFAULT_PLAN_START));
  const firstDay = today < start && deadline >= start ? start : today;
  const diff = Math.round((deadline.getTime() - firstDay.getTime()) / DAY_MS);
  if (diff < 0) return { daysLeft: 0, overdue: true };
  return { daysLeft: diff + 1, overdue: false };
}

/** Endgame order: story/missables first, then activities, collectibles, cleanup. */
export function deadlinePhase(daysLeft: number, remainingPercent: number, storyDone: boolean): DeadlinePhase {
  if (remainingPercent <= 15 || daysLeft <= 1) return 'cleanup';
  if (!storyDone && daysLeft >= 5) return 'story';
  if (daysLeft >= 3) return 'activities';
  return 'collectibles';
}

export const PHASE_LABEL: Record<DeadlinePhase, string> = {
  story: 'Story & missables first',
  activities: 'Activities & trophy tasks',
  collectibles: 'Collectible sweeps',
  cleanup: 'Cleanup — finish nearly-done first',
};

/** Chunks still needed at the current mood caps (never one giant grind). */
export function totalChunksRemaining(tasks: readonly FastTaskEntry[], intensity: FastIntensity): number {
  let total = 0;
  for (const t of tasks) {
    if (t.remainingCount <= 0) continue;
    if (t.item.isCurrency) {
      const per = intensity === 'chill' ? 100000 : intensity === 'grind' ? 400000 : 250000;
      total += Math.ceil(t.remainingCount / per);
    } else {
      total += Math.ceil(t.remainingCount / Math.max(1, chunkCap(activityKind(t), intensity)));
    }
  }
  return total;
}

export function computeDeadlinePlan(
  state: TrackerState,
  analytics: TrackerAnalytics,
  tasks: readonly FastTaskEntry[],
  intensity: FastIntensity = 'balanced',
  now = new Date(),
): DeadlinePlan {
  const enabled = state.settings.deadlinePlanEnabled !== false;
  const deadlineDate = state.settings.deadlineDate ?? DEFAULT_DEADLINE_DATE;
  const hoursPerDay = Math.min(16, Math.max(1, state.settings.deadlineHoursPerDay ?? DEFAULT_DEADLINE_HOURS));
  const { daysLeft, overdue } = daysLeftToDeadline(deadlineDate, now);
  const divisor = Math.max(1, daysLeft);
  const remainingPercent = Math.max(0, Math.round((100 - analytics.story100WeightedPercent) * 10) / 10);
  const remainingTrophies = platinumStats(state).remaining;
  const foundPins = Math.min(TOTAL_MAP_PINS, new Set(state.hiddenPinIds).size);
  const remainingPins = TOTAL_MAP_PINS - foundPins;
  const chunks = totalChunksRemaining(tasks, intensity);
  const mainStory = tasks.find((t) => t.item.id === 'main-story');
  const phase = deadlinePhase(daysLeft, remainingPercent, !mainStory);
  const chunksPerDay = chunks === 0 ? 0 : Math.ceil(chunks / divisor);
  const chunksPerHour = chunksPerDay === 0 ? 0 : Math.round((chunksPerDay / hoursPerDay) * 10) / 10;
  const percentPerDay = Math.round((remainingPercent / divisor) * 100) / 100;
  // Sustainable pace: ~6 chunks/hour, ~12%/day, ~8 trophies/day.
  const comfortableDays = Math.max(
    chunks ? Math.ceil(chunks / (hoursPerDay * 6)) : 0,
    remainingPercent ? Math.ceil(remainingPercent / 12) : 0,
    remainingTrophies ? Math.ceil(remainingTrophies / 8) : 0,
    1,
  );
  const tight = !overdue && (chunksPerHour > 8 || percentPerDay > 15)
    && (remainingPercent > 0 || remainingTrophies > 0);
  let warning: string | null = null;
  let suggestedDeadlineDate: string | null = null;
  if ((overdue || tight) && (remainingPercent > 0 || remainingTrophies > 0)) {
    const firstDay = startOfDay(now) < startOfDay(parseDay(DEFAULT_PLAN_START, DEFAULT_PLAN_START))
      ? startOfDay(parseDay(DEFAULT_PLAN_START, DEFAULT_PLAN_START)) : startOfDay(now);
    const suggested = new Date(firstDay.getTime() + (comfortableDays - 1) * DAY_MS);
    suggestedDeadlineDate = `${suggested.getFullYear()}-${String(suggested.getMonth() + 1).padStart(2, '0')}-${String(suggested.getDate()).padStart(2, '0')}`;
    warning = overdue
      ? `Deadline passed. Extend it in Settings — ${suggestedDeadlineDate} fits your ${hoursPerDay} h/day pace.`
      : `Very tight: ${chunksPerDay} chunks a day (${chunksPerHour}/hour). Extending to ${suggestedDeadlineDate} would be calmer — or raise hours/day in Settings.`;
  }
  return {
    enabled,
    deadlineDate,
    hoursPerDay,
    daysLeft,
    overdue,
    remainingPercent,
    remainingTrophies,
    remainingPins,
    totalChunksRemaining: chunks,
    percentPerDay,
    trophiesPerDay: remainingTrophies === 0 ? 0 : Math.ceil(remainingTrophies / divisor),
    pinsPerDay: remainingPins === 0 ? 0 : Math.ceil(remainingPins / divisor),
    chunksPerDay,
    chunksPerHour,
    phase,
    phaseLabel: PHASE_LABEL[phase],
    warning,
    suggestedDeadlineDate,
  };
}

export function todayStatus(
  plan: DeadlinePlan,
  chunksDoneToday: number,
  gainToday: number,
  now = new Date(),
): { status: TodayStatus; chunksLeftToday: number; percentLeftToday: number; label: string } {
  const chunksLeftToday = Math.max(0, plan.chunksPerDay - chunksDoneToday);
  const percentLeftToday = Math.max(0, Math.round((plan.percentPerDay - gainToday) * 100) / 100);
  if (plan.remainingPercent <= 0 && plan.remainingTrophies <= 0) {
    return { status: 'complete', chunksLeftToday: 0, percentLeftToday: 0, label: 'Platinum + 100% complete 🏆' };
  }
  if (plan.overdue) {
    return { status: 'overdue', chunksLeftToday, percentLeftToday, label: 'Deadline passed — pick a new date in Settings' };
  }
  if (startOfDay(now) < startOfDay(parseDay(DEFAULT_PLAN_START, DEFAULT_PLAN_START))
    && plan.deadlineDate >= DEFAULT_PLAN_START && chunksDoneToday === 0) {
    return { status: 'on-track', chunksLeftToday, percentLeftToday, label: `Starts 28 Dec — ${plan.chunksPerDay} chunks/day` };
  }
  if (chunksLeftToday === 0 || percentLeftToday === 0) {
    return { status: 'done', chunksLeftToday, percentLeftToday, label: "Today's target done ✅" };
  }
  // Behind only once the day is mostly gone and less than half the quota is
  // done — mornings/evenings before play are simply "on track".
  const hour = now.getHours();
  const ratio = plan.chunksPerDay ? chunksDoneToday / plan.chunksPerDay : 1;
  if ((hour >= 18 && ratio < 0.5) || (plan.daysLeft <= 1 && ratio < 0.5)) {
    return { status: 'behind', chunksLeftToday, percentLeftToday, label: `Behind today — ${chunksLeftToday} chunks left` };
  }
  return { status: 'on-track', chunksLeftToday, percentLeftToday, label: `On track — ${chunksLeftToday} chunks left today` };
}

/** Chapter pace: spread remaining chapters over the days left. */
export function chapterPace(
  currentChapter: number,
  plan: DeadlinePlan,
  now = new Date(),
): { chapter: number; byDate: string }[] {
  if (!plan.enabled || plan.overdue || plan.daysLeft <= 0) return [];
  const chapters: number[] = [];
  for (let c = Math.max(1, currentChapter); c <= 6; c++) chapters.push(c);
  const firstDay = startOfDay(now) < startOfDay(parseDay(DEFAULT_PLAN_START, DEFAULT_PLAN_START))
    && plan.deadlineDate >= DEFAULT_PLAN_START
    ? startOfDay(parseDay(DEFAULT_PLAN_START, DEFAULT_PLAN_START)) : startOfDay(now);
  return chapters.map((chapter, i) => {
    const offset = Math.min(plan.daysLeft - 1, Math.floor(((i + 1) * plan.daysLeft) / chapters.length) - 1);
    const d = new Date(firstDay.getTime() + Math.max(0, offset) * DAY_MS);
    return {
      chapter,
      byDate: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    };
  });
}

const RISK_RANK: Record<string, number> = {
  confirmed_missable: 0, story_decision: 1, disputed_potential: 2, time_sensitive: 3, safe_post_game: 4,
};

/** Trophy priority under a deadline: locked first, missables, phase, nearly done. */
export function sortDeadlineTrophies(
  trophies: TrophyItem[],
  state: TrackerState,
  phase: DeadlinePhase,
): TrophyItem[] {
  const phaseRank = (t: TrophyItem): number => {
    if (phase === 'story') return t.category === 'Story' ? 0 : t.missableRisk !== 'safe_post_game' ? 1 : 2;
    if (phase === 'activities') return t.category === 'Activities' ? 0 : t.category === 'Side Missions' ? 1 : 2;
    if (phase === 'collectibles') return t.category === 'Collectibles' ? 0 : 1;
    return 0; // cleanup: nearly-done first (below)
  };
  const frac = (t: TrophyItem): number => {
    const cur = state.trophies[t.id]?.currentCount ?? 0;
    return t.targetCount ? Math.min(1, cur / t.targetCount) : 0;
  };
  return [...trophies].sort((a, b) => {
    const aPlat = a.id === PLATINUM_TROPHY_ID ? 1 : 0;
    const bPlat = b.id === PLATINUM_TROPHY_ID ? 1 : 0;
    if (aPlat !== bPlat) return aPlat - bPlat;
    const aDone = state.trophies[a.id]?.unlocked ? 1 : 0;
    const bDone = state.trophies[b.id]?.unlocked ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    const risk = (RISK_RANK[a.missableRisk] ?? 4) - (RISK_RANK[b.missableRisk] ?? 4);
    if (risk) return risk;
    const ph = phaseRank(a) - phaseRank(b);
    if (ph) return ph;
    const near = frac(b) - frac(a);
    if (near) return near;
    return a.order - b.order;
  });
}
