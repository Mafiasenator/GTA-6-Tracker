import { describe, expect, it } from 'vitest';
import { CHECKLIST_ITEMS } from '../../src/data/checklist';
import { DEFAULT_MAP_PINS } from '../../src/data/defaultMapPins';
import { buildFastTaskQueue } from '../../src/utils/fastQueue';
import {
  FAST_SKIP_COOLDOWN_STEPS, chunkForTask, pickNextChunk, recentSkipPenalty,
  skipCooldownUntil, type FastSkipRecord,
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
  it('breaks big requirements into small count-based chunks', () => {
    const all = tasks();
    for (const t of all) {
      const c = chunkForTask(t, 'balanced', 1);
      expect(c.chunkCount).toBeLessThanOrEqual(c.remainingCount);
      expect(c.chunkCount).toBeGreaterThan(0);
      expect(c.gainPercent).toBeGreaterThan(0);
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
      history: [{ itemId: first.task.item.id, category: first.task.item.category, kind: first.kind, gainPercent: 1, at: 0 }],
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

});

import { burnoutMeter, chunkCap, previewMix, type FastHistoryEntry } from '../../src/utils/fastScheduler';

describe('anti-burnout shuffle', () => {
  it('hard caps chunks: Mixed collectibles <=3, activities <=2, never 11', () => {
    expect(chunkCap('collectible', 'balanced')).toBe(3);
    expect(chunkCap('activity', 'balanced')).toBeLessThanOrEqual(2);
    expect(chunkCap('collectible', 'chill')).toBe(2);
    expect(chunkCap('collectible', 'grind')).toBe(5);
    for (const mood of ['chill', 'balanced', 'grind'] as const) {
      for (const t of tasks()) {
        if (t.item.isCurrency) continue;
        const c = chunkForTask(t, mood, 3);
        expect(c.chunkCount).toBeLessThanOrEqual(5);
        expect(c.chunkCount).toBeLessThanOrEqual(Math.max(chunkCap(c.kind, mood), t.item.stepSize ?? 1));
      }
    }
    const decks = tasks().find((t) => /deck/i.test(t.item.name));
    if (decks) expect(chunkForTask(decks, 'balanced', 0).chunkCount).toBeLessThanOrEqual(3);
  });

  it('20 simulated picks: variety, no back-to-back category/kind', () => {
    const all = tasks();
    let history: FastHistoryEntry[] = [];
    const picks = [];
    for (let step = 0; step < 20; step++) {
      const pick = pickNextChunk(all, {
        intensity: 'balanced', history, cooldownUntil: {}, step, seed: 'test-day:session',
      })!;
      if (picks.length) {
        expect(pick.task.item.category).not.toBe(picks[picks.length - 1].task.item.category);
        expect(pick.kind).not.toBe(picks[picks.length - 1].kind);
      }
      picks.push(pick);
      history = [...history, { itemId: pick.task.item.id, category: pick.task.item.category, kind: pick.kind, gainPercent: pick.gainPercent, at: step }];
    }
    expect(new Set(picks.map((p) => p.kind)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(picks.map((p) => p.task.item.category)).size).toBeGreaterThanOrEqual(5);
  });

  it('shuffle changes pick; same seed+step is reload-stable', () => {
    const all = tasks();
    const base = { intensity: 'balanced' as const, history: [], cooldownUntil: {}, step: 0, seed: 'd:s' };
    expect(pickNextChunk(all, base)!.task.item.id).toBe(pickNextChunk(all, base)!.task.item.id);
    const shuffled = new Set(Array.from({ length: 12 }, (_, n) =>
      pickNextChunk(all, { ...base, shuffleNonce: n })!.task.item.id));
    expect(shuffled.size).toBeGreaterThan(1);
  });

  it('mood caps, muted type, reward chunk, burnout, mix preview', () => {
    const all = tasks();
    const mix = previewMix(all, { intensity: 'balanced', history: [], cooldownUntil: {}, step: 0, seed: 'd:s' }, 5);
    expect(mix).toHaveLength(5);
    for (let i = 1; i < mix.length; i++) expect(mix[i].kind).not.toBe(mix[i - 1].kind);
    const first = pickNextChunk(all, { intensity: 'balanced', history: [], cooldownUntil: {}, step: 0, seed: 'd:s' })!;
    const muted = pickNextChunk(all, {
      intensity: 'balanced', history: [], cooldownUntil: {}, step: 0, seed: 'd:s',
      mutedCategories: [first.task.item.category],
    })!;
    expect(muted.task.item.category).not.toBe(first.task.item.category);
    const grindHist: FastHistoryEntry[] = [0, 1, 2].map((i) => ({
      itemId: `x${i}`, category: 'Collectibles', kind: 'collectible' as const, gainPercent: 0.1, at: i,
    }));
    const reward = pickNextChunk(all, { intensity: 'balanced', history: grindHist, cooldownUntil: {}, step: 3, seed: 'd:s' })!;
    expect(['activity', 'story']).toContain(reward.kind);
    expect(burnoutMeter(grindHist).score).toBeGreaterThan(burnoutMeter([]).score);
  });
});
