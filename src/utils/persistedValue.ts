/*
 * Typed local-persistence layer.
 *
 * One registered PersistedValue per localStorage key owns the
 * try/parse/validate/fallback policy that used to be hand-rolled at
 * every call site (41 sites, duplicated key literals — 'fast-coach-v1'
 * alone had four independent parsers). Storage is injectable so tests
 * can pass a fake instead of poking real localStorage.
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // private mode / blocked storage
  }
}

export class PersistedValue<T> {
  constructor(
    readonly key: string,
    private readonly fallback: () => T,
    private readonly validate: (raw: unknown) => T | null,
    private readonly storage: StorageLike | null = defaultStorage(),
  ) {}

  load(): T {
    try {
      const raw = this.storage?.getItem(this.key);
      if (!raw) return this.fallback();
      return this.validate(JSON.parse(raw)) ?? this.fallback();
    } catch {
      return this.fallback();
    }
  }

  save(value: T): void {
    try {
      this.storage?.setItem(this.key, JSON.stringify(value));
    } catch { /* quota / private mode: persistence is best-effort */ }
  }

  clear(): void {
    try {
      this.storage?.removeItem(this.key);
    } catch { /* ignore */ }
  }
}

/** Central registry of localStorage keys (single source of truth). */
export const STORAGE_KEYS = {
  fastCoach: 'fast-coach-v1',
  coachMemory: 'coach-engine-v1',
} as const;

/**
 * Read selected fields from the Fast coach store without duplicating
 * the key literal or parse logic in Dashboard/ShareSheet.
 */
export function readFastCoachFields<K extends string>(
  fields: readonly K[],
): Partial<Record<K, unknown>> {
  const store = new PersistedValue<Record<string, unknown>>(
    STORAGE_KEYS.fastCoach,
    () => ({}),
    (raw) => (raw && typeof raw === 'object' ? raw as Record<string, unknown> : null),
  );
  const parsed = store.load();
  const out: Partial<Record<K, unknown>> = {};
  for (const field of fields) {
    if (field in parsed) out[field] = parsed[field];
  }
  return out;
}
