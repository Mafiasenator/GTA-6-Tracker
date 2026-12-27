import { describe, expect, it } from 'vitest';
import { CHECKLIST_ITEMS } from '../../src/data/checklist';
import { createInitialState } from '../../src/utils/storage';
import {
  characterTag, dailyChallenge, decodeTransferCode, encodeTransferCode,
  heatmapCells, missableWarnings, moneySummary, nearlyDoneItems,
  nearestRoute, parseVoiceCommand, trophyProximity,
} from '../../src/utils/playPlus';
import { pickNextChunk } from '../../src/utils/fastScheduler';
import { buildFastTaskQueue } from '../../src/utils/fastQueue';
import { DEFAULT_MAP_PINS } from '../../src/data/mapPins';

describe('playPlus', () => {
  it('daily challenge is deterministic for a day', () => {
    const s = createInitialState();
    const a = dailyChallenge(s, new Date(2026, 11, 27));
    const b = dailyChallenge(s, new Date(2026, 11, 27, 20));
    expect(a).toEqual(b);
    expect(a.fun.length).toBeGreaterThan(5);
  });

  it('nearly done surfaces 1-left first', () => {
    const s = createInitialState();
    const item = CHECKLIST_ITEMS.find((i) => i.requiredCount > 5 && !i.isCurrency)!;
    s.checklist[item.id] = { current: item.requiredCount - 1, completed: false, subChecked: [], note: '' };
    expect(nearlyDoneItems(s)[0]).toMatchObject({ remaining: 1 });
  });

  it('money summary reads fencing checklist', () => {
    const s = createInitialState();
    const m = moneySummary(s);
    expect(m.total).toBeGreaterThan(0);
    expect(m.fenceTarget).toBeGreaterThanOrEqual(m.fenced);
  });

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

  it('nearest route returns ordered unique remaining pins', () => {
    const s = createInitialState();
    const pins = DEFAULT_MAP_PINS.slice(0, 200);
    const route = nearestRoute(pins, s, { x: 384, y: 512 }, 5);
    expect(route).toHaveLength(5);
    expect(new Set(route.map((p) => p.id)).size).toBe(5);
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

  it('voice parser', () => {
    expect(parseVoiceCommand('done')).toBe('done');
    expect(parseVoiceCommand('skip this')).toBe('skip');
    expect(parseVoiceCommand('show map')).toBe('map');
    expect(parseVoiceCommand('banana')).toBeNull();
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
