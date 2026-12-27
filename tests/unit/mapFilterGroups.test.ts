import { describe, expect, it } from 'vitest';
import { MAP_FILTER_GROUPS, cardSetCounts, cardSetOf } from '../../src/utils/mapFilterGroups';
import { PIN_CATEGORY_META } from '../../src/data/mapPins';
import type { MapPin } from '../../src/types';

describe('map filter groups', () => {
  it('rail groups cover every category exactly once', () => {
    const all = MAP_FILTER_GROUPS.flatMap((g) => g.categories);
    expect(MAP_FILTER_GROUPS.map((g) => g.label)).toEqual([
      'Personal', 'Robberies', 'Activities', 'Exploration', 'Cards', 'Vehicles',
      'Guns', 'Clothing store', 'Food', 'Animals', 'Local',
    ]);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort()).toEqual(Object.keys(PIN_CATEGORY_META).sort());
  });
  it('card sets derive from pin title suffix with real counts', () => {
    expect(cardSetOf({ title: 'Lexi Campbell - Gold' })).toBe('Gold');
    expect(cardSetOf({ title: 'Mystery card' })).toBe('Other cards');
    const pin = (id: string, title: string): MapPin => ({ id, title, category: 'card', x: 1, y: 1 });
    const counts = cardSetCounts(
      [pin('a', 'A - Gold'), pin('b', 'B - Gold'), pin('c', 'C - Pink')],
      new Set(['a']),
    );
    expect(counts).toEqual([
      { set: 'Gold', found: 1, total: 2 },
      { set: 'Pink', found: 0, total: 1 },
    ]);
  });
});
