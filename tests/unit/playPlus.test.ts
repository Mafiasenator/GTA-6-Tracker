import { describe, expect, it } from 'vitest';
import { CHECKLIST_ITEMS } from '../../src/data/checklist';
import { createInitialState } from '../../src/utils/storage';
import {
  characterTag, decodeTransferCode, encodeTransferCode,
  heatmapCells, missableWarnings, trophyProximity,
} from '../../src/utils/playPlus';
import { pickNextChunk } from '../../src/utils/fastScheduler';
import { buildFastTaskQueue } from '../../src/utils/fastQueue';
import { DEFAULT_MAP_PINS } from '../../src/data/defaultMapPins';

describe('playPlus', () => {

  it('character tag only from explicit text', () => {
    for (const item of CHECKLIST_ITEMS) {
      expect(['lucia', 'jason', 'both', 'any']).toContain(characterTag(item));
    }
  });

  it('missable warnings respect chapter', () => {
    const s = createInitialState();
    s.settings.currentChapter = 1;
    for (const m of missableWarnings(s, 99)) expect(m.chapter).toBeLessThanOrEqual(1);
  });

  it('trophy proximity is bounded', () => {
    const s = createInitialState();
    for (const t of trophyProximity(s, 99)) {
      expect(t.remaining).toBeGreaterThan(0);
      expect(t.remaining).toBeLessThanOrEqual(3);
    }
  });

  it('heatmap cells have intensity 0..1', () => {
    const s = createInitialState();
    const cells = heatmapCells(DEFAULT_MAP_PINS.slice(0, 500), s);
    expect(cells.length).toBeGreaterThan(0);
    for (const c of cells) {
      expect(c.intensity).toBeGreaterThan(0);
      expect(c.intensity).toBeLessThanOrEqual(1);
    }
  });

  it('transfer code round-trips progress', () => {
    const s = createInitialState();
    const item = CHECKLIST_ITEMS[1];
    s.checklist[item.id] = { current: 2, completed: false, subChecked: [], note: '' };
    s.hiddenPinIds = ['pin-a'];
    const decoded = decodeTransferCode(encodeTransferCode(s));
    expect(decoded?.checklist[item.id]).toBe(2);
    expect(decoded?.pins).toContain('pin-a');
    expect(decodeTransferCode('nonsense')).toBeNull();
  });

  it('nearbyOnly and huntMode change Fast pick sensibly', () => {
    const s = createInitialState();
    const tasks = buildFastTaskQueue(CHECKLIST_ITEMS, s.checklist, DEFAULT_MAP_PINS, {
      currentChapter: 1, currentRegion: 'Vice City', countyFilter: 'all', categoryFilter: 'all',
      excludeCars: false, excludeHunting: false, excludeWeapons: false, excludeMainStory: false,
      currentChapterOnly: false, spoilerSafe: true, snoozedIds: new Set(),
    });
    const near = pickNextChunk(tasks, {
      intensity: 'balanced', history: [], cooldownUntil: {}, step: 0, nearbyOnly: true,
    });
    expect(near).not.toBeNull();
    expect(near!.task.proximity).toBeLessThanOrEqual(1);

    const item = CHECKLIST_ITEMS.find((i) => i.requiredCount > 5 && !i.isCurrency)!;
    s.checklist[item.id] = { current: item.requiredCount - 1, completed: false, subChecked: [], note: '' };
    const tasks2 = buildFastTaskQueue(CHECKLIST_ITEMS, s.checklist, DEFAULT_MAP_PINS, {
      currentChapter: 1, currentRegion: 'Statewide', countyFilter: 'all', categoryFilter: 'all',
      excludeCars: false, excludeHunting: false, excludeWeapons: false, excludeMainStory: false,
      currentChapterOnly: false, spoilerSafe: true, snoozedIds: new Set(),
    });
    const hunt = pickNextChunk(tasks2, {
      intensity: 'balanced', history: [], cooldownUntil: {}, step: 0, huntMode: true,
    });
    expect(hunt!.reasons.join(' ')).toMatch(/Only 1 left|Nearly done/);
  });
});
