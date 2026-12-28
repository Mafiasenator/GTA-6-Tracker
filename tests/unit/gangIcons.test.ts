import { describe, expect, it } from 'vitest';
import { GANGS, gangCounts, gangOfPin } from '../../src/utils/gangIcons';
import { GANG_GLYPHS } from '../../src/components/map/categoryIcons';
import type { MapPin } from '../../src/types';

const pin = (id: string, subItemId?: string, title = 'Hideout'): MapPin =>
  ({ id, title, category: 'gang', x: 1, y: 1, subItemId });

describe('gang icons', () => {
  it('every gang has a distinct colour, monogram and glyph', () => {
    expect(new Set(GANGS.map((g) => g.color)).size).toBe(GANGS.length);
    expect(new Set(GANGS.map((g) => g.monogram)).size).toBe(GANGS.length);
    for (const gang of GANGS) expect(GANG_GLYPHS[gang.id]?.length).toBeGreaterThan(0);
    const shapes = GANGS.map((g) => JSON.stringify(GANG_GLYPHS[g.id]));
    expect(new Set(shapes).size).toBe(GANGS.length);
  });
  it('derives gang from sub-item, then title, else Other Criminals', () => {
    expect(gangOfPin(pin('a', 'gang-m7'))?.name).toBe('M7');
    expect(gangOfPin(pin('b', undefined, 'Final Chapter MC — Farm'))?.id).toBe('gang-final-chapter');
    expect(gangOfPin(pin('c'))?.id).toBe('gang-other');
    expect(gangOfPin({ category: 'card', title: 'M7 card' })).toBeNull();
  });
  it('counts per gang from real pins', () => {
    const counts = gangCounts(
      [pin('a', 'gang-ptt'), pin('b', 'gang-ptt'), pin('c', 'gang-guardia')],
      new Set(['a']),
    );
    expect(counts.map((c) => [c.gang.id, c.found, c.total])).toEqual([
      ['gang-guardia', 0, 1],
      ['gang-ptt', 1, 2],
    ]);
  });
});
