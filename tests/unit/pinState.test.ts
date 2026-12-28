import { describe, expect, it } from 'vitest';
import { isPinFound } from '../../src/utils/pinState';
import { createInitialState } from '../../src/utils/storage';
import type { MapPin, TrackerState } from '../../src/types';

const pin = (over: Partial<MapPin>): MapPin => ({
  id: 'p1', category: 'card', title: 'Pin', x: 1, y: 1,
  ...over,
} as MapPin);
const state = (over: Partial<TrackerState> = {}): TrackerState =>
  ({ ...createInitialState(), ...over });

describe('shared pin found-state (progress preserved)', () => {
  it('hiddenPinIds, checklist, trophy and drone links all count as found', () => {
    expect(isPinFound(pin({}), state({ hiddenPinIds: ['p1'] }))).toBe(true);
    const st = state();
    st.checklist['vaults-hit'] = { ...(st.checklist['vaults-hit'] ?? {}), subChecked: ['v1'] } as never;
    expect(isPinFound(pin({ checklistId: 'vaults-hit', subItemId: 'v1' }), st)).toBe(true);
    const st2 = state();
    st2.trophies['t1'] = { unlocked: true } as never;
    expect(isPinFound(pin({ trophyId: 't1' }), st2)).toBe(true);
    const st3 = state({ droneMatrix: { 'van1-1': true, 'van1-2': true, 'van1-3': true } as never });
    expect(isPinFound(pin({ droneVanId: 'van1' }), st3)).toBe(true);
    expect(isPinFound(pin({}), state())).toBe(false);
  });
});
