import { describe, expect, it } from 'vitest';
import { CHECKLIST_ITEMS } from '../../src/data/checklist';
import { DEFAULT_MAP_PINS } from '../../src/data/mapPins';
import { buildFastTaskQueue } from '../../src/utils/fastQueue';
import {
  FAST_SKIP_COOLDOWN_STEPS, chunkForTask, pickNextChunk, recentSkipPenalty,
  skipCooldownUntil, updatePace, type FastSkipRecord,
} from '../../src/utils/fastScheduler';
import { createInitialState } from '../../src/utils/storage';

function tasks() {
  const st = createInitialState();
  return buildFastTaskQueue(CHECKLIST_ITEMS, st.checklist, DEFAULT_MAP_PINS, {
    currentChapter: 1, currentRegion: 'Leonida Keys', countyFilter: 'all', categoryFilter: 'all',
    excludeCars: false, excludeHunting: false, excludeWeapons: false, excludeMainStory: false,
    currentChapterOnly: false, spoilerSafe: false, snoozedIds: new Set(),
  });
}

describe('fast scheduler chunking', () => {
  it('breaks big requirements into small chunks with estimate ranges', () => {
    const all = tasks();
    for (const t of all) {
      const c = chunkForTask(t, 'balanced', 1);
      expect(c.chunkCount).toBeLessThanOrEqual(c.remainingCount);
      expect(c.estimateLow).toBeLessThanOrEqual(c.estimateHigh);
      expect(c.estimateMid).toBeLessThanOrEqual(90);
      if (!t.item.isCurrency && t.item.requiredCount > 20) {
        expect(c.chunkCount).toBeLessThan(t.item.requiredCount);
      }
    }
    const robberies = all.find((t) => t.item.id === 'stick-ups')!;
    expect(chunkForTask(robberies, 'balanced', 1).chunkCount).toBeLessThanOrEqual(5);
  });

  it('rotates kinds and cools down skipped tasks', () => {
    const all = tasks();
    const first = pickNextChunk(all, { intensity: 'balanced', history: [], cooldownUntil: {}, step: 0 })!;
    expect(first).toBeTruthy();
    const second = pickNextChunk(all, {
      intensity: 'balanced',
      history: [{ itemId: first.task.item.id, category: first.task.item.category, kind: first.kind, minutes: 30, gainPercent: 1, at: 0 }],
      cooldownUntil: { [first.task.item.id]: 5 },
      step: 1,
    })!;
    expect(second.task.item.id).not.toBe(first.task.item.id);
    expect(second.kind).not.toBe(first.kind);
  });

  it('snoozing repeatedly surfaces new tasks beyond the first 5', () => {
    const all = tasks();
    expect(FAST_SKIP_COOLDOWN_STEPS).toBe(15);
    expect(skipCooldownUntil(3)).toBe(18);
    const cooldownUntil: Record<string, number> = {};
    const recentSkips: FastSkipRecord[] = [];
    const seen: string[] = [];
    // Simulate tapping Skip on every suggestion, completing nothing.
    for (let step = 0; step < FAST_SKIP_COOLDOWN_STEPS; step++) {
      const pick = pickNextChunk(all, {
        intensity: 'balanced', history: [], cooldownUntil, recentSkips, step,
      })!;
      expect(pick).toBeTruthy();
      // A snoozed task must not return within its cooldown.
      expect(seen).not.toContain(pick.task.item.id);
      seen.push(pick.task.item.id);
      cooldownUntil[pick.task.item.id] = skipCooldownUntil(step);
      recentSkips.push({ itemId: pick.task.item.id, category: pick.task.item.category, step });
    }
    // All 15 snoozed picks are distinct — well beyond the old 4–5 rotation.
    expect(new Set(seen).size).toBe(FAST_SKIP_COOLDOWN_STEPS);
    const firstFive = new Set(seen.slice(0, 5));
    expect(seen.slice(5).some((id) => !firstFive.has(id))).toBe(true);
    expect(seen.slice(5).every((id) => !firstFive.has(id))).toBe(true);
  });

  it('recent-skip penalty decays deterministically and favours variety', () => {
    const all = tasks();
    const top = pickNextChunk(all, { intensity: 'balanced', history: [], cooldownUntil: {}, step: 0 })!;
    const skips: FastSkipRecord[] = [{ itemId: top.task.item.id, category: top.task.item.category, step: 0 }];
    const fresh = recentSkipPenalty(top.task, skips, 0);
    const afterCooldown = recentSkipPenalty(top.task, skips, FAST_SKIP_COOLDOWN_STEPS);
    const muchLater = recentSkipPenalty(top.task, skips, 60);
    expect(fresh).toBeGreaterThan(afterCooldown);
    expect(afterCooldown).toBeGreaterThan(muchLater);
    expect(afterCooldown).toBeGreaterThan(0);
    // Deterministic: identical inputs, identical penalty and pick.
    expect(recentSkipPenalty(top.task, skips, FAST_SKIP_COOLDOWN_STEPS)).toBe(afterCooldown);
    const opts = {
      intensity: 'balanced' as const, history: [], cooldownUntil: {},
      recentSkips: skips, step: FAST_SKIP_COOLDOWN_STEPS,
    };
    expect(pickNextChunk(all, opts)!.task.item.id)
      .toBe(pickNextChunk(all, opts)!.task.item.id);
  });

  it('learns pace with clamping', () => {
    expect(updatePace(1, 30, 15)).toBeCloseTo(1.3);
    expect(updatePace(1, 1000, 10)).toBeLessThanOrEqual(1.3);
    expect(updatePace(1, 0, 10)).toBe(1);
  });
});
