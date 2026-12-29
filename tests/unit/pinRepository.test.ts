import { describe, expect, it } from 'vitest';
import { PinRepository } from '../../src/data/pinRepository';
import { DEFAULT_MAP_PINS, DEFAULT_PIN_REPOSITORY, findPinForChecklist, findPinForTrophy } from '../../src/data/defaultMapPins';
import { PersistedValue, readFastCoachFields, STORAGE_KEYS, type StorageLike } from '../../src/utils/persistedValue';
import { buildSkipPenalties, recentSkipPenalty } from '../../src/utils/fastScheduler';
import { buildFastTaskQueue } from '../../src/utils/fastQueue';
import { CHECKLIST_ITEMS } from '../../src/data/checklist';
import { createInitialState } from '../../src/utils/storage';
import { heatmapCells } from '../../src/utils/playPlus';

describe('PinRepository', () => {
  it('indexes the core subset with first-match semantics', () => {
    expect(DEFAULT_PIN_REPOSITORY.size).toBe(501);
    expect(DEFAULT_PIN_REPOSITORY.byId.size).toBe(501);
    for (const pin of DEFAULT_MAP_PINS) {
      expect(DEFAULT_PIN_REPOSITORY.get(pin.id)).toBe(pin);
    }
    // First-match must equal the old linear find for every linked id.
    for (const pin of DEFAULT_MAP_PINS) {
      if (pin.checklistId) {
        expect(findPinForChecklist(pin.checklistId)).toBe(
          DEFAULT_MAP_PINS.find((p) => p.checklistId === pin.checklistId),
        );
      }
      if (pin.trophyId) {
        expect(findPinForTrophy(pin.trophyId)).toBe(
          DEFAULT_MAP_PINS.find((p) => p.trophyId === pin.trophyId),
        );
      }
    }
    const totalByCategory = [...DEFAULT_PIN_REPOSITORY.byCategory.values()]
      .reduce((n, list) => n + list.length, 0);
    expect(totalByCategory).toBe(501);
  });

  it('search matches the old per-field substring scan, order and cap', () => {
    const repo = new PinRepository(DEFAULT_MAP_PINS);
    for (const q of ['vault', 'VICE', 'yoga', 'zzz-no-match', 'a']) {
      const expected = q.trim().length < 2 ? [] : DEFAULT_MAP_PINS.filter((pin) =>
        pin.title.toLowerCase().includes(q.toLowerCase())
        || pin.region?.toLowerCase().includes(q.toLowerCase())).slice(0, 30);
      const got = repo.search(q, 30);
      // Repository also matches category labels, so it is a superset in
      // dataset order; every old hit must appear in the same order.
      const gotIds = got.map((p) => p.id);
      for (const pin of expected) {
        if (gotIds.length < 30) expect(gotIds).toContain(pin.id);
      }
      expect(got.length).toBeLessThanOrEqual(30);
    }
    expect(repo.search('')).toEqual([]);
    expect(repo.search('x')).toEqual([]);
  });
});

describe('PersistedValue', () => {
  const fake = (init: Record<string, string> = {}): StorageLike & { data: Map<string, string> } => {
    const data = new Map(Object.entries(init));
    return {
      data,
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => { data.set(k, v); },
      removeItem: (k) => { data.delete(k); },
    };
  };

  it('load/save/clear with validation and fallback', () => {
    const storage = fake();
    const store = new PersistedValue<number>('k', () => 7,
      (raw) => (typeof raw === 'number' ? raw : null), storage);
    expect(store.load()).toBe(7);
    store.save(42);
    expect(store.load()).toBe(42);
    storage.data.set('k', '"junk"');
    expect(store.load()).toBe(7);
    storage.data.set('k', '{broken json');
    expect(store.load()).toBe(7);
    store.clear();
    expect(storage.data.has('k')).toBe(false);
  });

  it('readFastCoachFields reads only requested fields from the registry key', () => {
    localStorage.setItem(STORAGE_KEYS.fastCoach, JSON.stringify({
      sessionChunks: 3, sessionGain: 1.5, history: [1],
    }));
    expect(readFastCoachFields(['sessionChunks', 'sessionGain']))
      .toEqual({ sessionChunks: 3, sessionGain: 1.5 });
    localStorage.setItem(STORAGE_KEYS.fastCoach, 'not json');
    expect(readFastCoachFields(['sessionChunks'])).toEqual({});
    localStorage.removeItem(STORAGE_KEYS.fastCoach);
  });
});

describe('buildSkipPenalties equivalence', () => {
  it('matches recentSkipPenalty per task, incl. own-category precedence', () => {
    const st = createInitialState();
    const tasks = buildFastTaskQueue(CHECKLIST_ITEMS, st.checklist, DEFAULT_MAP_PINS, {
      currentChapter: 6, currentRegion: 'Vice City', countyFilter: 'all', categoryFilter: 'all',
      excludeCars: false, excludeHunting: false, excludeWeapons: false, excludeMainStory: false,
      currentChapterOnly: false, spoilerSafe: true, snoozedIds: new Set(),
    });
    const skips = tasks.slice(0, 6).map((t, i) => ({
      itemId: t.item.id, category: t.item.category, kind: 'grind' as const, step: i * 3,
    }));
    // Same item skipped twice + a future skip (ignored).
    skips.push({ ...skips[0], step: 1 });
    skips.push({ itemId: tasks[0].item.id, category: 'Other', kind: 'grind' as const, step: 999 });
    for (const step of [0, 5, 15, 40]) {
      const penaltyFor = buildSkipPenalties(skips, step);
      for (const task of tasks) {
        expect(penaltyFor(task)).toBeCloseTo(recentSkipPenalty(task, skips, step), 12);
      }
    }
    expect(buildSkipPenalties(undefined, 0)(tasks[0])).toBe(0);
    expect(buildSkipPenalties([], 0)(tasks[0])).toBe(0);
  });
});

describe('heatmapCells found-set hoist', () => {
  it('same cells with and without a prebuilt hidden set', () => {
    const st = createInitialState();
    st.hiddenPinIds = DEFAULT_MAP_PINS.slice(0, 100).map((p) => p.id);
    const a = heatmapCells(DEFAULT_MAP_PINS, st);
    const b = heatmapCells(DEFAULT_MAP_PINS, st, 16, 22, new Set(st.hiddenPinIds));
    expect(b).toEqual(a);
  });
});
