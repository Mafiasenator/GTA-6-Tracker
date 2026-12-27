import { describe, expect, it } from 'vitest';
import { CHECKLIST_ITEMS } from '../../src/data/checklist';
import { createInitialState } from '../../src/utils/storage';
import { decodeTransferCode, encodeTransferCode } from '../../src/utils/playPlus';
import {
  backupReminderDue, chapterRoadmap, clusterBadgeRadius,
  compareWithFriend, shouldClusterPins,
} from '../../src/utils/nextPack';

const DAY = 86400000;

function stateWithProgress() {
  const s = createInitialState();
  const item = CHECKLIST_ITEMS[0];
  s.checklist[item.id] = { current: item.requiredCount, completed: true, subChecked: [], note: '' };
  return s;
}

describe('nextPack', () => {
  it('backup reminder: weekly, local-only, dismissible, toggleable', () => {
    const now = Date.now();
    const s = stateWithProgress();
    expect(backupReminderDue(s, { isLocalOnly: true, now })).toBe(true);
    expect(backupReminderDue(s, { isLocalOnly: false, now })).toBe(false);
    s.settings.lastExportedAt = new Date(now - 3 * DAY).toISOString();
    expect(backupReminderDue(s, { isLocalOnly: true, now })).toBe(false);
    s.settings.lastExportedAt = new Date(now - 8 * DAY).toISOString();
    expect(backupReminderDue(s, { isLocalOnly: true, now })).toBe(true);
    expect(backupReminderDue(s, { isLocalOnly: true, now, dismissedAt: now - DAY })).toBe(false);
    s.settings.backupReminderEnabled = false;
    expect(backupReminderDue(s, { isLocalOnly: true, now })).toBe(false);
    expect(backupReminderDue(createInitialState(), { isLocalOnly: true, now })).toBe(false);
  });

  it('cluster badges group earlier zoomed out', () => {
    expect(shouldClusterPins(50, 0, true)).toBe(true);
    expect(shouldClusterPins(50, 3, true)).toBe(false);
    expect(shouldClusterPins(200, 3, true)).toBe(true);
    expect(shouldClusterPins(500, 0, false)).toBe(false);
    expect(shouldClusterPins(10, 0, true)).toBe(false);
    expect(clusterBadgeRadius(5)).toBeLessThan(clusterBadgeRadius(5000));
  });

  it('friend race compares without touching my progress', () => {
    const mine = stateWithProgress();
    const friendState = createInitialState();
    for (const item of CHECKLIST_ITEMS.slice(0, 3)) {
      friendState.checklist[item.id] = { current: item.requiredCount, completed: true, subChecked: [], note: '' };
    }
    const before = JSON.stringify(mine.checklist);
    const race = compareWithFriend(mine, decodeTransferCode(encodeTransferCode(friendState))!);
    expect(race.friend.percent).toBeGreaterThan(race.mine.percent);
    expect(race.leader).toBe('friend');
    expect(race.percentLead).toBeLessThan(0);
    expect(JSON.stringify(mine.checklist)).toBe(before);
    const tied = compareWithFriend(mine, decodeTransferCode(encodeTransferCode(mine))!);
    expect(tied.leader).toBe('tied');
  });

  it('chapter roadmap covers chapters 1-6 with status', () => {
    const s = createInitialState();
    s.settings.currentChapter = 3;
    const steps = chapterRoadmap(s);
    expect(steps.map((x) => x.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(steps.map((x) => x.status)).toEqual(['done', 'done', 'current', 'upcoming', 'upcoming', 'upcoming']);
    for (const step of steps) {
      expect(step.percent).toBeGreaterThanOrEqual(0);
      expect(step.percent).toBeLessThanOrEqual(100);
    }
  });
});
