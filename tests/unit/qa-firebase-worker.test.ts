import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock ONLY the Firebase SDK boundary; lib/firebase logic runs for real.
const h = vi.hoisted(() => ({
  authCb: null as null | ((u: unknown) => void),
  snapCb: null as null | ((s: unknown) => void),
  snapErr: null as null | ((e: Error) => void),
  popup: vi.fn(async () => ({ user: { uid: 'u1' } })),
  redirect: vi.fn(async () => undefined),
  getDoc: vi.fn(async () => ({ exists: () => false, data: () => undefined })),
  setDoc: vi.fn(async () => undefined),
  deleteDoc: vi.fn(async () => undefined),
  signOut: vi.fn(async () => undefined),
}));
vi.mock('firebase/app', () => ({ getApps: () => [], initializeApp: () => ({}) }));
vi.mock('firebase/app-check', () => ({
  initializeAppCheck: () => ({}),
  ReCaptchaEnterpriseProvider: class {},
}));
vi.mock('firebase/auth', () => ({
  getAuth: () => ({}),
  GoogleAuthProvider: class { setCustomParameters() {} },
  onAuthStateChanged: (_a: unknown, cb: (u: unknown) => void) => { h.authCb = cb; return () => undefined; },
  signInWithPopup: h.popup,
  signInWithRedirect: h.redirect,
  signOut: h.signOut,
}));
vi.mock('firebase/firestore', () => ({
  getFirestore: () => ({}),
  doc: (_db: unknown, c: string, id: string) => ({ path: `${c}/${id}` }),
  getDoc: h.getDoc,
  setDoc: h.setDoc,
  deleteDoc: h.deleteDoc,
  serverTimestamp: () => 'ts',
  onSnapshot: (_r: unknown, cb: (s: unknown) => void, err: (e: Error) => void) => {
    h.snapCb = cb; h.snapErr = err; return () => undefined;
  },
}));

import {
  deleteCloudState, pullCloudState, pushCloudState, signInWithGoogle,
  signOutGoogle, subscribeCloudState, watchAuthState,
} from '../../src/lib/firebase';
import { createInitialState } from '../../src/utils/storage';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('TC-SEC/HOOK lib/firebase with SDK mocked at boundary', () => {
  beforeEach(() => vi.clearAllMocks());

  it('watchAuthState forwards user and unsubscribes', async () => {
    const cb = vi.fn();
    const unsub = watchAuthState(cb as never);
    await tick(); await tick();
    h.authCb?.({ uid: 'u9' });
    expect(cb).toHaveBeenCalledWith({ uid: 'u9' });
    unsub();
  });

  it('signIn popup success, popup-blocked falls back to redirect, other errors throw', async () => {
    await expect(signInWithGoogle()).resolves.toEqual({ uid: 'u1' });
    h.popup.mockRejectedValueOnce({ code: 'auth/popup-blocked' });
    await expect(signInWithGoogle()).resolves.toBeNull();
    expect(h.redirect).toHaveBeenCalled();
    h.popup.mockRejectedValueOnce({ code: 'auth/network-request-failed' });
    await expect(signInWithGoogle()).rejects.toEqual({ code: 'auth/network-request-failed' });
    await signOutGoogle();
    expect(h.signOut).toHaveBeenCalled();
  });

  it('pull: missing doc null, valid payload parsed, corrupt payload null', async () => {
    await expect(pullCloudState('u1')).resolves.toBeNull();
    const state = createInitialState();
    h.getDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ payloadJson: JSON.stringify(state), storyPercent: 12 }),
    } as never);
    const got = await pullCloudState('u1');
    expect(got?.summary.storyPercent).toBe(12);
    h.getDoc.mockResolvedValueOnce({
      exists: () => true, data: () => ({ payloadJson: '{bad' }),
    } as never);
    await expect(pullCloudState('u1')).resolves.toBeNull();
    h.getDoc.mockResolvedValueOnce({
      exists: () => true, data: () => ({ payloadJson: 42 }),
    } as never);
    await expect(pullCloudState('u1')).resolves.toBeNull();
  });

  it('subscribe forwards snapshots and errors', async () => {
    const onUpdate = vi.fn(); const onError = vi.fn();
    const unsub = subscribeCloudState('u1', onUpdate, onError);
    await tick(); await tick();
    h.snapCb?.({ exists: () => false, data: () => undefined });
    expect(onUpdate).toHaveBeenCalledWith(null);
    h.snapErr?.(new Error('denied'));
    expect(onError).toHaveBeenCalledWith(expect.any(Error));
    unsub();
  });

  it('push writes bounded payload, rejects oversize, delete removes doc', async () => {
    const state = createInitialState();
    const savedAt = await pushCloudState('u1', state);
    expect(typeof savedAt).toBe('string');
    const written = (h.setDoc.mock.calls[0] as unknown[])[1] as Record<string, unknown>;
    expect(written.ownerUid).toBe('u1');
    expect(written.storyPercent as number).toBeGreaterThanOrEqual(0);
    const huge = createInitialState();
    (huge as unknown as Record<string, unknown>).journal = [{ id: 'x', text: 'a'.repeat(900_000) }];
    await expect(pushCloudState('u1', huge)).rejects.toThrow(/size limit/);
    await deleteCloudState('u1');
    expect(h.deleteDoc).toHaveBeenCalled();
  });
});

describe('TC-MAP cluster worker protocol', () => {
  it('LOAD_PINS then QUERY replies, null message ignored', async () => {
    const posted: unknown[] = [];
    (globalThis as Record<string, unknown>).self = globalThis;
    globalThis.postMessage = ((m: unknown) => posted.push(m)) as never;
    await import('../../src/workers/cluster.worker');
    const handler = (globalThis as unknown as { onmessage: (e: unknown) => void }).onmessage;
    expect(typeof handler).toBe('function');
    handler({ data: null });
    expect(posted).toHaveLength(0);
    handler({ data: { type: 'LOAD_PINS', version: 3, pins: [
      { id: 'p1', category: 'vault', x: 100, y: 100, county: null, completed: false, searchText: 'a', color: '#fff' },
      { id: 'p2', category: 'vault', x: 110, y: 110, county: null, completed: true, searchText: 'b', color: '#fff' },
    ] } });
    expect(posted[0]).toEqual({ type: 'LOADED', version: 3, count: 2 });
    handler({ data: { type: 'QUERY', requestId: 7, query: {
      activeCategories: ['vault'], activeCounty: 'all', hideCompleted: false,
      searchQuery: '', viewportBounds: null, zoomLevel: 5, clusterEnabled: false,
    } } });
    const reply = posted[1] as { type: string; requestId: number };
    expect(reply.type).toBe('RESULT');
    expect(reply.requestId).toBe(7);
  });
});
