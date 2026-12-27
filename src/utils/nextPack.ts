import { CHAPTERS } from '../data/chapters';
import { CHECKLIST_ITEMS } from '../data/checklist';
import { TROPHIES } from '../data/trophies';
import type { TrackerState } from '../types';
import type { decodeTransferCode } from './playPlus';

export const BACKUP_REMINDER_DAYS = 7;

/** Weekly backup reminder: only when enabled, there is progress worth
 *  saving, and the last export is missing or older than a week. */
export function backupReminderDue(
  state: TrackerState,
  opts: { isLocalOnly: boolean; dismissedAt?: number; now?: number },
): boolean {
  if (state.settings.backupReminderEnabled === false) return false;
  if (!opts.isLocalOnly) return false;
  const now = opts.now ?? Date.now();
  if (opts.dismissedAt && now - opts.dismissedAt < BACKUP_REMINDER_DAYS * 86400000) return false;
  const hasProgress =
    Object.values(state.checklist).some((p) => p.current > 0 || p.completed) ||
    Object.values(state.trophies).some((p) => p.unlocked) ||
    state.hiddenPinIds.length > 0;
  if (!hasProgress) return false;
  if (!state.settings.lastExportedAt) return true;
  const age = now - new Date(state.settings.lastExportedAt).getTime();
  return !Number.isFinite(age) || age > BACKUP_REMINDER_DAYS * 86400000;
}

/** Map cluster badges: group earlier when zoomed right out so the map
 *  stays readable, and always group very dense screens. */
export function shouldClusterPins(onScreen: number, zoom: number, enabled: boolean): boolean {
  if (!enabled) return false;
  if (onScreen >= 150) return true;
  return zoom < 2 && onScreen >= 40;
}

export function clusterBadgeRadius(count: number): number {
  if (count >= 1000) return 21;
  if (count >= 100) return 18;
  if (count >= 20) return 15;
  return 13;
}

export interface RaceSide {
  percent: number;
  checklistDone: number;
  trophies: number;
  pinsFound: number;
  chapter: number;
}

function percentFromCounts(counts: Record<string, number>): { percent: number; done: number } {
  let percent = 0;
  let done = 0;
  for (const item of CHECKLIST_ITEMS) {
    const cur = Math.max(0, Math.min(item.requiredCount, counts[item.id] ?? 0));
    percent += (item.requiredCount ? cur / item.requiredCount : 1) * item.weightPercent;
    if (cur >= item.requiredCount) done += 1;
  }
  return { percent: Math.round(percent * 10) / 10, done };
}

export interface FriendRace {
  mine: RaceSide;
  friend: RaceSide;
  /** Positive = you are ahead on Story 100%. */
  percentLead: number;
  leader: 'you' | 'friend' | 'tied';
}

/** Compare only — never applies the friend's code to your progress. */
export function compareWithFriend(
  state: TrackerState,
  friend: NonNullable<ReturnType<typeof decodeTransferCode>>,
): FriendRace {
  const myCounts = Object.fromEntries(
    Object.entries(state.checklist).map(([id, p]) => [id, p.current]),
  );
  const minePct = percentFromCounts(myCounts);
  const friendPct = percentFromCounts(friend.checklist);
  const validTrophies = new Set(TROPHIES.map((t) => t.id));
  const mine: RaceSide = {
    percent: minePct.percent,
    checklistDone: minePct.done,
    trophies: Object.values(state.trophies).filter((p) => p.unlocked).length,
    pinsFound: state.hiddenPinIds.length,
    chapter: state.settings.currentChapter,
  };
  const theirs: RaceSide = {
    percent: friendPct.percent,
    checklistDone: friendPct.done,
    trophies: friend.trophies.filter((id) => validTrophies.has(id)).length,
    pinsFound: friend.pins.length,
    chapter: Math.max(0, Math.min(6, friend.chapter)),
  };
  const percentLead = Math.round((mine.percent - theirs.percent) * 10) / 10;
  return {
    mine,
    friend: theirs,
    percentLead,
    leader: percentLead > 0 ? 'you' : percentLead < 0 ? 'friend' : 'tied',
  };
}

export interface ChapterRoadmapStep {
  id: number;
  name: string;
  location: string;
  status: 'done' | 'current' | 'upcoming';
  checklistDone: number;
  checklistTotal: number;
  trophiesDone: number;
  trophiesTotal: number;
  percent: number;
}

/** Visual story roadmap: chapters 1–6 with checklist + trophy progress. */
export function chapterRoadmap(state: TrackerState): ChapterRoadmapStep[] {
  const current = Math.max(1, state.settings.currentChapter);
  return CHAPTERS.filter((c) => c.id >= 1).map((chapter) => {
    const items = CHECKLIST_ITEMS.filter((i) => i.chapter === chapter.id);
    const trophies = TROPHIES.filter((t) => t.chapter === chapter.id);
    const checklistDone = items.filter((i) => state.checklist[i.id]?.completed).length;
    const trophiesDone = trophies.filter((t) => state.trophies[t.id]?.unlocked).length;
    const total = items.length + trophies.length;
    const done = checklistDone + trophiesDone;
    return {
      id: chapter.id,
      name: chapter.name,
      location: chapter.location,
      status: chapter.id < current ? 'done' : chapter.id === current ? 'current' : 'upcoming',
      checklistDone,
      checklistTotal: items.length,
      trophiesDone,
      trophiesTotal: trophies.length,
      percent: total ? Math.round((done / total) * 100) : 0,
    };
  });
}
