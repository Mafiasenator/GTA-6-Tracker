/* Gentle daily goal + streak, stored locally. A "tick" is any progress
 * action (checklist value, sub-item, pin found, trophy). No punishment:
 * missing a day just resets the streak counter, nothing else. */
export const DAILY_GOAL_TICKS = 3;
const KEY = 'gta6-daily-activity-v1';

export type DailyActivity = Record<string, number>; // YYYY-MM-DD -> ticks

export function dayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function cleanTicks(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0;
}

export function loadDailyActivity(): DailyActivity {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    // Arrays pass `typeof === 'object'` but JSON.stringify drops named
    // properties set on them, silently losing ticks — reject them, and
    // drop corrupt (non-numeric / negative / non-finite) counts.
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const activity: DailyActivity = {};
    for (const [key, value] of Object.entries(parsed)) {
      const ticks = cleanTicks(value);
      if (ticks > 0) activity[key] = ticks;
    }
    return activity;
  } catch {
    return {};
  }
}

export function recordDailyTick(now = new Date()): DailyActivity {
  const activity = loadDailyActivity();
  const key = dayKey(now);
  activity[key] = cleanTicks(activity[key]) + 1;
  // Keep ~120 days so storage stays tiny.
  const keys = Object.keys(activity).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 120))) delete activity[k];
  try { window.localStorage.setItem(KEY, JSON.stringify(activity)); } catch { /* private mode */ }
  return activity;
}

export function dailyGoalState(activity: DailyActivity, now = new Date()) {
  const todayTicks = cleanTicks(activity[dayKey(now)]);
  let streak = 0;
  const cursor = new Date(now);
  // Streak counts today if goal met, otherwise starts from yesterday so
  // the streak does not look broken before you have played today.
  if (todayTicks < DAILY_GOAL_TICKS) cursor.setDate(cursor.getDate() - 1);
  for (let i = 0; i < 365; i += 1) {
    if (cleanTicks(activity[dayKey(cursor)]) >= DAILY_GOAL_TICKS) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else break;
  }
  return {
    todayTicks,
    goal: DAILY_GOAL_TICKS,
    percent: Math.min(100, Math.round((todayTicks / DAILY_GOAL_TICKS) * 100)),
    doneToday: todayTicks >= DAILY_GOAL_TICKS,
    streak,
  };
}
