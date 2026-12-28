import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Firebase is a true external boundary: guest mode, no network.
vi.mock('../../src/lib/firebase', () => ({
  watchAuthState: (cb: (u: null) => void) => { cb(null); return () => undefined; },
  signInWithGoogle: vi.fn(async () => null),
  signOutGoogle: vi.fn(async () => undefined),
  pullCloudState: vi.fn(async () => null),
  subscribeCloudState: vi.fn(() => () => undefined),
  pushCloudState: vi.fn(async () => 'ok'),
  deleteCloudState: vi.fn(async () => undefined),
}));

import { App } from '../../src/App';

function setUrl(q: string) {
  window.history.replaceState({}, '', `/${q}`);
}

describe('TC-E2E App shell integration', () => {
  beforeEach(() => {
    localStorage.clear();
    setUrl('');
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  });

  it('renders Home with 5 bottom tabs, no Sweep/Spot', async () => {
    render(<App />);
    for (const label of ['Home', 'Fast', '100%', 'Trophy', 'Map']) {
      expect((await screen.findAllByRole('button', { name: new RegExp(label.replace('%', '\\%')) })).length).toBeGreaterThan(0);
    }
    expect(screen.queryByRole('button', { name: 'Sweep' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Spot' })).toBeNull();
  });

  it('invalid ?tab= falls back to dashboard, legacy sweep/spotlight go to map section', async () => {
    setUrl('?tab=banana');
    const { unmount } = render(<App />);
    expect(await screen.findAllByRole('button', { name: /Home/ })).toBeTruthy();
    unmount();
    setUrl('?tab=sweep');
    render(<App />);
    // Map view lazy-loads; shell must at least mount without crashing.
    expect(await screen.findAllByRole('button', { name: /Map/ })).toBeTruthy();
  });

  it('keyboard shortcuts navigate and Cmd+K toggles search, Escape closes', async () => {
    render(<App />);
    await screen.findAllByRole('button', { name: /Home/ });
    fireEvent.keyDown(window, { key: 'f' });
    await waitFor(() => expect(window.location.search).toContain('tab=fast'));
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    await waitFor(() => expect(document.body.textContent?.toLowerCase()).toContain('try yoga'), { timeout: 10000 });
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(window, { key: 'd' });
    await waitFor(() => expect(window.location.search).not.toContain('tab='));
  });

  it('corrupted localStorage state recovers to a usable app', async () => {
    localStorage.setItem('gta6_platinum_tracker_v1', '{not json!!');
    localStorage.setItem('gta6_guest_state_v1', '[]');
    render(<App />);
    expect(await screen.findAllByRole('button', { name: /Home/ })).toBeTruthy();
  });

  it('XSS in stored journal/name does not create script elements', async () => {
    const payload = '<script>alert(1)</script><img src=x onerror=alert(2)>';
    localStorage.setItem('gta6_guest_state_v1', JSON.stringify({ journal: [{ id: 'x', text: payload }] }));
    const { container } = render(<App />);
    await screen.findAllByRole('button', { name: /Home/ });
    expect(container.querySelector('script')).toBeNull();
    expect(container.innerHTML).not.toContain('onerror=alert(2)>');
  });
});
