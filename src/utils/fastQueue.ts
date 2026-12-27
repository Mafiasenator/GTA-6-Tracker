/*
 * Fast task queue: deterministic ranking by remaining % gain, proximity to
 * the player's current county, and how close a requirement is to finished.
 * No time model anywhere — chunks are sized by count in fastScheduler.
 */
import type {
  ChapterId, ChecklistItem, ChecklistProgressState, MapPin, RegionTag,
} from '../types';
import { getChecklistItemFraction } from './progress';

export type TaskExcludeTag = 'cars' | 'hunting' | 'weapons' | 'main_story';

const TAGS: Record<string, TaskExcludeTag[]> = {
  'main-story': ['main_story'],
  'gang-operations': ['weapons'], 'bank-jobs': ['weapons'], 'payday-loan-jobs': ['weapons'],
  'vaults-hit': ['weapons'], 'bret-target-decks': ['weapons'], 'shooting-range': ['weapons'],
  'weapons-found': ['weapons'],
  'fenced-vehicles': ['cars'], 'unique-races': ['cars'], 'race-challenges': ['cars'],
  stunts: ['cars'], 'vehicles-scanned': ['cars'],
  'animals-studied': ['hunting'],
};

export interface FastTaskEntry {
  item: ChecklistItem;
  current: number;
  remainingFraction: number;
  remainingCount: number;
  gainPercent: number;
  tags: TaskExcludeTag[];
  primaryRegion: RegionTag;
  /** 0 = in current county, 1 = statewide, 2 = elsewhere. */
  proximity: number;
  linkedPin: MapPin | null;
}

export interface FastFilterOptions {
  currentChapter: ChapterId;
  currentRegion: RegionTag;
  countyFilter: RegionTag | 'all';
  categoryFilter: string;
  excludeCars: boolean;
  excludeHunting: boolean;
  excludeWeapons: boolean;
  excludeMainStory: boolean;
  currentChapterOnly: boolean;
  spoilerSafe: boolean;
  snoozedIds: Set<string>;
}

export interface FastQueueGroups {
  doNext: FastTaskEntry | null;
  next5: FastTaskEntry[];
  bigChunks: FastTaskEntry[];
}

export function buildFastTaskQueue(
  items: ChecklistItem[],
  progressMap: Record<string, ChecklistProgressState>,
  pins: MapPin[],
  options: FastFilterOptions,
): FastTaskEntry[] {
  const firstPinByChecklist = new Map<string, MapPin>();
  for (const p of pins) {
    if (p.checklistId && !firstPinByChecklist.has(p.checklistId)) firstPinByChecklist.set(p.checklistId, p);
  }
  const out: FastTaskEntry[] = [];
  for (const item of items) {
    const prog = progressMap[item.id];
    const current = prog?.current ?? 0;
    if (prog?.completed) continue;
    const remainingFraction = Math.max(0, 1 - getChecklistItemFraction(item, current));
    if (remainingFraction <= 0.0001) continue;
    if (options.snoozedIds.has(item.id)) continue;
    if (options.currentChapterOnly && item.chapter > options.currentChapter && item.chapter !== 0) continue;
    if (options.countyFilter !== 'all' && !item.regions.includes(options.countyFilter)) continue;
    if (options.categoryFilter !== 'all' && item.category !== options.categoryFilter) continue;
    const tags = TAGS[item.id] ?? [];
    if (options.excludeCars && tags.includes('cars')) continue;
    if (options.excludeHunting && tags.includes('hunting')) continue;
    if (options.excludeWeapons && tags.includes('weapons')) continue;
    if (options.excludeMainStory && tags.includes('main_story')) continue;
    const primaryRegion: RegionTag = item.regions.includes(options.currentRegion)
      ? options.currentRegion : item.regions[0] ?? 'Statewide';
    out.push({
      item, current, remainingFraction,
      remainingCount: Math.max(0, item.requiredCount - current),
      gainPercent: item.weightPercent * remainingFraction,
      tags, primaryRegion,
      proximity: item.regions.includes(options.currentRegion) ? 0
        : item.regions.includes('Statewide') ? 1 : 2,
      linkedPin: firstPinByChecklist.get(item.id) ?? null,
    });
  }
  out.sort((a, b) =>
    a.proximity - b.proximity
    || b.gainPercent - a.gainPercent
    || a.remainingCount - b.remainingCount);
  return out;
}

export function groupFastQueue(sorted: FastTaskEntry[]): FastQueueGroups {
  return {
    doNext: sorted[0] ?? null,
    next5: sorted.slice(1, 6),
    bigChunks: sorted.filter((t) => t.gainPercent >= 2),
  };
}
