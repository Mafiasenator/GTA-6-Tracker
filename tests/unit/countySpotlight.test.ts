import { describe, expect, it } from 'vitest';
import { buildCountySpotlights, dailySpotlight, spotlightPinsForBucket, pinsForSlide, pinsInArea, SPOTLIGHT_AREAS, SPOTLIGHT_SLIDES } from '../../src/utils/countySpotlight';
import type { MapPin, TrackerState } from '../../src/types';

const pin = (patch: Partial<MapPin>): MapPin => ({
  id: 'p1', title: 'Pin', category: 'card', x: 450, y: 400, county: 'ambrosia', ...patch,
});
const state = (patch: Partial<TrackerState> = {}): TrackerState => ({
  hiddenPinIds: [], droneMatrix: {}, checklist: {}, trophies: {}, ...patch,
} as TrackerState);

describe('county spotlight', () => {
  it('aggregates valuable buckets with remaining counts', () => {
    const spots = buildCountySpotlights([
      pin({ id: 'a', category: 'vehicle' }),
      pin({ id: 'b', category: 'vault' }),
      pin({ id: 'c', category: 'card' }),
      pin({ id: 'd', category: 'card' }),
      pin({ id: 'e', category: 'dropoff', trophyId: 't1' }),
      pin({ id: 'f', category: 'flamingo', county: 'keys' }),
    ], state({ hiddenPinIds: ['c'] }));
    const amb = spots.find((s) => s.id === 'ambrosia')!;
    expect(amb).toMatchObject({ total: 5, found: 1, remaining: 4, trophyPins: 1, trophyRemaining: 1 });
    expect(amb.headline.length).toBeGreaterThan(5);
    expect(amb.buckets.find((b) => b.id === 'cards')).toMatchObject({ total: 2, remaining: 1 });
    expect(amb.buckets.find((b) => b.id === 'vehicles')?.remaining).toBe(1);
    expect(amb.buckets.find((b) => b.id === 'robberies')?.remaining).toBe(1);
    expect(amb.buckets.find((b) => b.id === 'fronts')?.remaining).toBe(1);
    expect(spots.map((s) => s.id)).toEqual(['keys', 'ambrosia']);
  });

  it('daily spotlight rotates deterministically and skips other', () => {
    const spots = buildCountySpotlights([
      pin({ id: 'a', county: 'keys' }), pin({ id: 'b', county: 'ambrosia' }),
      pin({ id: 'c', county: undefined, x: 10, y: 10 }),
    ], state());
    const d1 = dailySpotlight(spots, new Date(2026, 11, 28));
    const d2 = dailySpotlight(spots, new Date(2026, 11, 29));
    expect(d1?.id).not.toBe('other');
    expect(dailySpotlight(spots, new Date(2026, 11, 28))?.id).toBe(d1?.id);
    expect(d2?.id).not.toBe(d1?.id);
  });

  it('bucket filter drives the Spot map pins', () => {
    const spots = buildCountySpotlights([
      pin({ id: 'a', category: 'vehicle' }),
      pin({ id: 'b', category: 'vault', trophyId: 't1' }),
      pin({ id: 'c', category: 'card' }),
    ], state());
    const amb = spots.find((x) => x.id === 'ambrosia')!;
    expect(spotlightPinsForBucket(amb, 'all')).toHaveLength(3);
    expect(spotlightPinsForBucket(amb, 'vehicles').map((x) => x.id)).toEqual(['a']);
    expect(spotlightPinsForBucket(amb, 'robberies').map((x) => x.id)).toEqual(['b']);
    expect(spotlightPinsForBucket(amb, 'cards').map((x) => x.id)).toEqual(['c']);
    expect(spotlightPinsForBucket(amb, 'trophy').map((x) => x.id)).toEqual(['b']);
    expect(spotlightPinsForBucket(amb, 'nope')).toHaveLength(3);
  });

  it('carousel slides are one category family each, 8 slides', () => {
    expect(SPOTLIGHT_SLIDES).toHaveLength(8);
    expect(SPOTLIGHT_SLIDES.map((x) => x.title)).toContain('Standout Vehicles');
    const pins=[pin({id:'a',category:'vehicle'}),pin({id:'b',category:'vault',trophyId:'t'}),pin({id:'c',category:'card'}),pin({id:'d',category:'waink'})];
    expect(pinsForSlide(pins,'vehicles').map(x=>x.id)).toEqual(['a']);
    expect(pinsForSlide(pins,'robberies').map(x=>x.id)).toEqual(['b']);
    expect(pinsForSlide(pins,'cards').map(x=>x.id)).toEqual(['c']);
    expect(pinsForSlide(pins,'waink').map(x=>x.id)).toEqual(['d']);
    expect(pinsForSlide(pins,'trophy').map(x=>x.id)).toEqual(['b']);
  });
  it('city/area pins come from radius, no invented boundary', () => {
    const amb=SPOTLIGHT_AREAS.find(a=>a.id==='area-ambrosia-city')!;
    const pins=[pin({id:'in',x:amb.x+5,y:amb.y}),pin({id:'out',x:amb.x+200,y:amb.y})];
    expect(pinsInArea(pins,amb).map(x=>x.id)).toEqual(['in']);
    expect(SPOTLIGHT_AREAS.map(a=>a.name)).toContain('Vice Beach');
  });
});
