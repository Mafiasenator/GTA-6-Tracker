import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CHECKLIST_ITEMS } from '../../src/data/checklist';
import { getKeyboardInset } from '../../src/utils/pwa';
import { boundedLevenshtein } from '../../src/utils/searchIndex';
import { sanitizeAndMergeState, sanitizeCustomPins, validateBackupJson } from '../../src/utils/storage';

describe('fast-check fuzz & property tests', () => {
  it('sanitizeAndMergeState never throws and keeps bounded valid state on arbitrary objects', () => {
    fc.assert(
      fc.property(fc.dictionary(fc.string({ maxLength: 16 }), fc.anything()), (input) => {
        const clean = sanitizeAndMergeState({ ...input, schemaVersion: 1, checklist: {} });
        expect(clean.schemaVersion).toBe(1);
        expect(Number.isNaN(Date.parse(clean.lastSavedAt))).toBe(false);
        expect(({} as Record<string, unknown>).polluted).toBeUndefined();
        for (const c of CHECKLIST_ITEMS) {
          const prog = clean.checklist[c.id];
          expect(Number.isFinite(prog.current)).toBe(true);
          expect(prog.current).toBeGreaterThanOrEqual(0);
          expect(prog.current).toBeLessThanOrEqual(c.requiredCount);
        }
      }),
      { numRuns: 150 }
    );
  });

  it('sanitizeCustomPins always clamps coordinates and scale', () => {
    fc.assert(
      fc.property(fc.array(fc.anything(), { maxLength: 25 }), (arr) => {
        const pins = sanitizeCustomPins(arr);
        for (const p of pins) {
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x).toBeLessThanOrEqual(768);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeLessThanOrEqual(1024);
          expect(p.scale ?? 1).toBeGreaterThanOrEqual(0.5);
          expect(p.scale ?? 1).toBeLessThanOrEqual(2);
        }
      }),
      { numRuns: 150 }
    );
  });

  it('validateBackupJson never throws on arbitrary text strings', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (raw) => {
        const res = validateBackupJson(raw);
        expect(typeof res.valid).toBe('boolean');
      }),
      { numRuns: 150 }
    );
  });

  it('getKeyboardInset never returns NaN or negative values', () => {
    fc.assert(
      fc.property(fc.double(), fc.double(), fc.double(), (ih, vvh, off) => {
        const inset = getKeyboardInset(ih, vvh, off);
        expect(Number.isFinite(inset)).toBe(true);
        expect(inset).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 200 }
    );
  });

  it('boundedLevenshtein satisfies identity and symmetry', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 10 }), fc.string({ maxLength: 10 }), (a, b) => {
        expect(boundedLevenshtein(a, a, 3)).toBe(0);
        expect(boundedLevenshtein(a, b, 3)).toBe(boundedLevenshtein(b, a, 3));
      }),
      { numRuns: 200 }
    );
  });

});
