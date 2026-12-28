import { describe, expect, it } from 'vitest';
import { pinsForMapFocus } from '../../src/utils/mapFocus';
import type { MapPin } from '../../src/types';

const pin = (id: string, extra: Partial<MapPin> = {}): MapPin => ({
  id, title: id, category: 'card', x: 0, y: 0, ...extra,
} as MapPin);

const pins = [
  pin('a', { checklistId: 'decks' }),
  pin('b', { checklistId: 'decks', category: 'loot' }),
  pin('c', { checklistId: 'races', category: 'race' }),
  pin('d'),
];

describe('pinsForMapFocus', () => {
  it('Fast task shows only pins linked to that checklist item', () => {
    expect(pinsForMapFocus(pins, { pinId: 'a', checklistId: 'decks', source: 'Showing Fast task' })
      .map((p) => p.id)).toEqual(['a', 'b']);
  });
  it('Fast task narrows to the linked pin category within the checklist', () => {
    expect(pinsForMapFocus(pins, { pinId: 'a', checklistId: 'decks', category: 'card', source: 'Showing Fast task' })
      .map((p) => p.id)).toEqual(['a']);
  });
  it('single pin (Sweep/search) shows only that pin', () => {
    expect(pinsForMapFocus(pins, { pinId: 'c', source: 'Showing Sweep stop' })
      .map((p) => p.id)).toEqual(['c']);
  });
  it('category deep link shows only that category', () => {
    expect(pinsForMapFocus(pins, { category: 'card', source: 'Showing linked pin' })
      .map((p) => p.id)).toEqual(['a', 'd']);
  });
  it('falls back to the pin when checklist has no linked pins', () => {
    expect(pinsForMapFocus(pins, { pinId: 'd', checklistId: 'nope', source: 'Showing Fast task' })
      .map((p) => p.id)).toEqual(['d']);
  });
});
