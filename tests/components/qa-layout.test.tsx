/**
 * QA Area B — layout/AppShell + layout/SearchModal (REPORT_ONLY audit tests).
 * Real state via createInitialState/computeAnalytics; only browser APIs mocked.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import type { User } from 'firebase/auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../src/components/layout/AppShell';
import { SearchModal } from '../../src/components/layout/SearchModal';
import type { NavSection } from '../../src/types';
import { computeAnalytics } from '../../src/utils/progress';
import { createInitialState } from '../../src/utils/storage';

const XSS = '<script>alert(1)</script><img src=x onerror="alert(2)">';
const RECENT_KEY = 'gta6-recent-searches-v1';

beforeEach(() => {
  window.localStorage.clear();
  document.body.style.overflow = '';
  document.documentElement.removeAttribute('data-sheet-open');
});
afterEach(() => {
  vi.useRealTimers();
  document.body.style.overflow = '';
  document.documentElement.removeAttribute('data-sheet-open');
});

type ShellOverrides = Partial<Parameters<typeof AppShell>[0]>;

function renderShell(over: ShellOverrides = {}) {
  const props = {
    activeSection: 'dashboard' as NavSection,
    onNavigate: vi.fn(),
    onOpenSearch: vi.fn(),
    spoilerFree: true,
    onToggleSpoilerFree: vi.fn(),
    compactMode: false,
    onToggleCompact: vi.fn(),
    theme: 'system' as const,
    onCycleTheme: vi.fn(),
    soundEnabled: true,
    onToggleSound: vi.fn(),
    analytics: computeAnalytics(createInitialState()),
    syncError: null,
    cloudUser: null,
    authReady: true,
    isHydrating: false,
    cloudStatus: 'signed_out' as const,
    onCloudSignIn: vi.fn(),
    onCloudSyncNow: vi.fn(),
    children: <p>Section body</p>,
    ...over,
  };
  const utils = render(<AppShell {...props} />);
  return { props, ...utils };
}

const fakeUser = (over: Record<string, unknown> = {}) =>
  ({ displayName: 'Nikunj', email: 'nikunj@example.com', photoURL: null, uid: 'u1', ...over }) as unknown as User;

/* ------------------------------------------------------------------ */
/* AppShell: header, tabs, footer                                      */
/* ------------------------------------------------------------------ */
describe('AppShell chrome', () => {
  it('renders large title, subtitle, children, guest notice and footer for dashboard', () => {
    renderShell();
    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByText('Progress & daily highlights')).toBeInTheDocument();
    expect(screen.getByText('Section body')).toBeInTheDocument();
    expect(screen.getByText('Saved on this device. Sign in to sync.')).toBeInTheDocument();
    expect(screen.getByText(/Unofficial fan-made companion/)).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Primary Navigation' })).toBeInTheDocument();
  });

  it.each([
    ['dashboard', 'Overview', 'Progress & daily highlights'],
    ['fast', 'Fast 100%', 'One chunk at a time'],
    ['checklist', 'Story 100%', '35 weighted completion goals'],
    ['trophies', 'Trophies', 'All 55 PS5 trophies'],
    ['guides', 'Guides', 'Walkthroughs, saves & reference'],
    ['legal', 'Legal', 'Privacy, licences & info'],
    ['settings', 'Settings', 'Themes, sync & backups'],
  ] as const)('section %s shows its title/subtitle', (section, title, subtitle) => {
    renderShell({ activeSection: section });
    expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getByText(subtitle)).toBeInTheDocument();
  });

  it('VI badge goes to dashboard, Search opens search, footer button goes to legal', () => {
    const { props } = renderShell({ activeSection: 'trophies' });
    fireEvent.click(screen.getByRole('button', { name: 'Go to Overview' }));
    expect(props.onNavigate).toHaveBeenCalledWith('dashboard');
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(props.onOpenSearch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Privacy & Legal' }));
    expect(props.onNavigate).toHaveBeenCalledWith('legal');
  });

  it('bottom tab bar marks the active section and navigates on tap', () => {
    const { props } = renderShell({ activeSection: 'fast' });
    const nav = screen.getByRole('navigation', { name: 'Primary Navigation' });
    expect(within(nav).getByRole('button', { name: 'Fast' })).toHaveAttribute('aria-current', 'page');
    for (const label of ['Home', '100%', 'Trophy', 'Map']) {
      expect(within(nav).getByRole('button', { name: label })).not.toHaveAttribute('aria-current');
    }
    fireEvent.click(within(nav).getByRole('button', { name: 'Map' }));
    expect(props.onNavigate).toHaveBeenCalledWith('map');
    fireEvent.click(within(nav).getByRole('button', { name: '100%' }));
    expect(props.onNavigate).toHaveBeenCalledWith('checklist');
  });

  it('sections without a bottom tab (legal/settings/guides) mark no tab current', () => {
    renderShell({ activeSection: 'settings' });
    const nav = screen.getByRole('navigation', { name: 'Primary Navigation' });
    for (const btn of within(nav).getAllByRole('button')) {
      expect(btn).not.toHaveAttribute('aria-current');
    }
  });

  it('map view is full-bleed: no large title, search, guest notice, sync error or footer', () => {
    renderShell({ activeSection: 'map', syncError: 'Boom', cloudUser: fakeUser() });
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Saved on this device/)).not.toBeInTheDocument();
    expect(screen.queryByText('Boom')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Privacy & Legal' })).not.toBeInTheDocument();
    expect(screen.getByText('Section body')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Primary Navigation' });
    expect(within(nav).getByRole('button', { name: 'Map' })).toHaveAttribute('aria-current', 'page');
  });

  it('guest Sign In button fires onCloudSignIn; hidden while auth unresolved or signed in', () => {
    const { props, rerender } = renderShell();
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(props.onCloudSignIn).toHaveBeenCalledTimes(1);
    rerender(<AppShell {...props} authReady={false} />);
    expect(screen.queryByText(/Saved on this device/)).not.toBeInTheDocument();
    rerender(<AppShell {...props} cloudUser={fakeUser()} cloudStatus="synced" />);
    expect(screen.queryByText(/Saved on this device/)).not.toBeInTheDocument();
  });

  it('sync error banner shows message; Retry only for signed-in user and fires sync', () => {
    const { props, rerender } = renderShell({ syncError: 'Cloud save failed' });
    expect(screen.getByText('Cloud save failed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    rerender(<AppShell {...props} cloudUser={fakeUser()} cloudStatus="error" />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(props.onCloudSyncNow).toHaveBeenCalledTimes(1);
  });

  it('escapes XSS in syncError and children text', () => {
    const { container } = renderShell({ syncError: XSS, children: <p>{XSS}</p> });
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img[onerror]')).toBeNull();
    expect(screen.getAllByText(XSS)).toHaveLength(2);
  });

  // BUG: src/components/layout/AppShell.tsx:559-575 — sync failure banner has
  // no role=alert/status, so assistive tech never announces data-sync errors.
  it('BUG AppShell: sync error is announced via role=alert', () => {
    renderShell({ syncError: 'Cloud save failed' });
    expect(screen.getByRole('alert')).toHaveTextContent('Cloud save failed');
  });
});

/* ------------------------------------------------------------------ */
/* AppShell: menu drawer                                               */
/* ------------------------------------------------------------------ */
describe('AppShell menu drawer', () => {
  function openDrawer(over: ShellOverrides = {}) {
    const ctx = renderShell(over);
    const menuBtn = screen.getByRole('button', { name: 'Open menu' });
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(menuBtn);
    return { ...ctx, dialog: screen.getByRole('dialog', { name: 'Menu' }) };
  }

  it('opens a labelled modal drawer, locks scroll, flips aria-expanded, Escape closes', () => {
    const { dialog } = openDrawer();
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(document.body.style.overflow).toBe('hidden');
    const headerToggle = screen.getAllByRole('button', { name: 'Close menu' })
      .find((b) => b.hasAttribute('aria-expanded')) as HTMLElement;
    expect(headerToggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows progress overview from real analytics (fresh state = 0.0%, 0/55)', () => {
    const { dialog } = openDrawer();
    expect(within(dialog).getAllByText('Story 100%').length).toBeGreaterThan(0);
    expect(within(dialog).getByText('0.0%')).toBeInTheDocument();
    expect(within(dialog).getAllByText('0/55').length).toBeGreaterThan(0);
    expect(within(dialog).getByText('Completion')).toBeInTheDocument();
    expect(within(dialog).getByText('Explore')).toBeInTheDocument();
    expect(within(dialog).getByText('Library')).toBeInTheDocument();
  });

  it('drawer navigation goes to every section incl. guides/legal/settings and closes', () => {
    const { props } = openDrawer();
    for (const [label, section] of [
      ['Guides', 'guides'],
      ['Legal', 'legal'],
      ['Settings', 'settings'],
    ] as const) {
      const dialog = screen.getByRole('dialog', { name: 'Menu' });
      fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(`^${label}`) }));
      expect(props.onNavigate).toHaveBeenLastCalledWith(section);
      // Drawer closes after navigating; reopen for the next section.
      if (label !== 'Settings') fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    }
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
  });

  it('quick controls fire their toggles and reflect current state labels', () => {
    const { props, dialog } = openDrawer({ spoilerFree: false, soundEnabled: false, theme: 'dark' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Spoilers' }));
    expect(props.onToggleSpoilerFree).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole('button', { name: /dark/i }));
    expect(props.onCycleTheme).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sound Off' }));
    expect(props.onToggleSound).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Compact' }));
    expect(props.onToggleCompact).toHaveBeenCalledTimes(1);
  });

  it('quick control labels flip with spoilerFree/soundEnabled/theme props', () => {
    const { dialog } = openDrawer({ spoilerFree: true, soundEnabled: true, theme: 'light', compactMode: true });
    expect(within(dialog).getByRole('button', { name: 'Spoiler-Free' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Sound On' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /light/i })).toBeInTheDocument();
  });

  it('signed-out drawer footer offers Google sign-in and closes drawer first', () => {
    const { props, dialog } = openDrawer();
    fireEvent.click(within(dialog).getByRole('button', { name: /Sign in with Google/ }));
    expect(props.onCloudSignIn).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
  });

  it('auth-unresolved drawer footer shows Connecting… and no sign-in button', () => {
    const { dialog } = openDrawer({ authReady: false, cloudStatus: 'connecting' });
    expect(within(dialog).getByText('Connecting…')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Sign in with Google/ })).not.toBeInTheDocument();
  });

  it.each([
    ['synced', 'Synced'],
    ['syncing', 'Syncing…'],
    ['connecting', 'Syncing…'],
    ['offline', 'Offline'],
  ] as const)('signed-in drawer footer: cloudStatus %s shows "%s", name tap → settings, Sync Now fires', (status, label) => {
    const { props, dialog } = openDrawer({ cloudUser: fakeUser(), cloudStatus: status });
    expect(within(dialog).getByText('Nikunj')).toBeInTheDocument();
    expect(within(dialog).getByText(label)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sync Now' }));
    expect(props.onCloudSyncNow).toHaveBeenCalledTimes(1);
    fireEvent.click(within(dialog).getByRole('button', { name: /Nikunj/ }));
    expect(props.onNavigate).toHaveBeenCalledWith('settings');
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
  });

  // BUG: src/components/layout/AppShell.tsx:384-386 — drawer cloud status
  // maps every non-syncing/non-offline status to "Synced", including
  // cloudStatus='error', telling the user a failed sync succeeded.
  it('BUG AppShell: cloudStatus=error is not labelled Synced in drawer', () => {
    const { dialog } = openDrawer({ cloudUser: fakeUser(), cloudStatus: 'error' });
    expect(within(dialog).queryByText('Synced')).not.toBeInTheDocument();
    expect(within(dialog).getByText(/error|failed|retry/i)).toBeInTheDocument();
  });

  it('falls back to email when displayName missing; photo avatar has empty alt + no-referrer', () => {
    const { dialog } = openDrawer({
      cloudUser: fakeUser({ displayName: null, photoURL: 'https://example.com/a.png' }),
      cloudStatus: 'synced',
    });
    expect(within(dialog).getByText('nikunj@example.com')).toBeInTheDocument();
    const img = dialog.querySelector('img');
    expect(img).toHaveAttribute('src', 'https://example.com/a.png');
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
  });

  it('escapes XSS in cloud displayName', () => {
    const { dialog } = openDrawer({ cloudUser: fakeUser({ displayName: XSS }), cloudStatus: 'synced' });
    expect(dialog.querySelector('script')).toBeNull();
    expect(dialog.querySelector('img[onerror]')).toBeNull();
    expect(within(dialog).getByText(XSS)).toBeInTheDocument();
  });

  it('drawer scrim click and header menu toggle both close the drawer', () => {
    const { dialog } = openDrawer();
    fireEvent.click(dialog.firstElementChild as Element); // scrim
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();
    // Two "Close menu" buttons exist (header toggle + drawer X); header is first in DOM order outside portal.
    const closers = screen.getAllByRole('button', { name: 'Close menu' });
    expect(closers.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(closers[0]);
    expect(screen.queryByRole('dialog', { name: 'Menu' })).not.toBeInTheDocument();
  });

  // BUG: src/components/layout/AppShell.tsx:160-166,620-630 — drawer claims
  // aria-modal=true but background (tab bar/header/main) is neither inert nor
  // aria-hidden, so keyboard/AT users can still tab into the obscured shell.
  it('BUG AppShell: background shell is inert while the modal drawer is open', () => {
    openDrawer();
    const nav = screen.getByRole('navigation', { name: 'Primary Navigation' });
    expect(nav.closest('[inert]') ?? (nav as HTMLElement).inert).toBeTruthy();
  });
});

/* ------------------------------------------------------------------ */
/* SearchModal                                                         */
/* ------------------------------------------------------------------ */
function renderSearch(over: Partial<Parameters<typeof SearchModal>[0]> = {}) {
  const props = {
    open: true,
    onClose: vi.fn(),
    spoilerFree: false,
    onSelectTrophy: vi.fn(),
    onSelectChecklist: vi.fn(),
    onSelectGuide: vi.fn(),
    onSelectPin: vi.fn(),
    onNavigate: vi.fn(),
    ...over,
  };
  const utils = render(<SearchModal {...props} />);
  return { props, ...utils };
}

const searchInput = () =>
  screen.getByRole('textbox', { name: 'Search trophies, 100% tasks, map pins, and guides' });

describe('SearchModal shell + empty states', () => {
  it('renders nothing when closed', () => {
    renderSearch({ open: false });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('open: labelled modal dialog, labelled input, type tabs with All selected, examples shown', () => {
    renderSearch();
    const dialog = screen.getByRole('dialog', { name: 'Global search' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(searchInput()).toHaveAttribute('placeholder', 'Search tasks, trophies, map pins, guides…');
    expect(screen.getByRole('tablist', { name: 'Search type' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
    for (const t of ['Pins', '100% tasks', 'Trophies']) {
      expect(screen.getByRole('tab', { name: t })).toHaveAttribute('aria-selected', 'false');
    }
    for (const ex of ['yoga', 'vault', 'waink', 'drone']) {
      expect(screen.getByRole('button', { name: ex })).toBeInTheDocument();
    }
    expect(screen.queryByText('Recent')).not.toBeInTheDocument();
  });

  it('autofocuses the input shortly after opening', () => {
    vi.useFakeTimers();
    renderSearch();
    act(() => { vi.advanceTimersByTime(80); });
    expect(document.activeElement).toBe(searchInput());
  });

  it('close button and scrim close; inner click does not; scroll is locked while open', () => {
    const { props } = renderSearch();
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.click(screen.getByRole('dialog', { name: 'Global search' }));
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Close search' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    const dialog = screen.getByRole('dialog', { name: 'Global search' });
    fireEvent.click(dialog.parentElement as Element);
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it('example chip fills the query and shows grouped results', () => {
    renderSearch();
    fireEvent.click(screen.getByRole('button', { name: 'yoga' }));
    expect(searchInput()).toHaveValue('yoga');
    expect(screen.getByText('Map Locations')).toBeInTheDocument();
  });

  it('whitespace-only query is treated as empty (examples, no results/no-matches)', () => {
    renderSearch();
    fireEvent.change(searchInput(), { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: 'yoga' })).toBeInTheDocument();
    expect(screen.queryByText(/No matches found/)).not.toBeInTheDocument();
  });

  it('gibberish query shows the no-matches empty state quoting the query', () => {
    renderSearch();
    fireEvent.change(searchInput(), { target: { value: 'zzqqxxyy' } });
    expect(document.body.textContent).toContain('No matches found for');
    expect(document.body.textContent).toContain('zzqqxxyy');
  });

  it('XSS query is rendered as text in the no-matches state, no elements injected', () => {
    const { container } = renderSearch();
    fireEvent.change(searchInput(), { target: { value: XSS } });
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img[onerror]')).toBeNull();
    // Query words may match real content; the point is no markup is injected.
    expect(searchInput()).toHaveValue(XSS);
  });

  // BUG: src/components/layout/SearchModal.tsx:102-147 — SearchModal has no
  // Escape key handler (unlike ExplainSheet/GlassBottomSheet/AppShell drawer),
  // so keyboard users cannot dismiss global search with Escape.
  it('BUG SearchModal: Escape closes search', () => {
    const { props } = renderSearch();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});

describe('SearchModal results + selection', () => {
  it('trophy result: selecting reports trophy id and closes', () => {
    const { props } = renderSearch();
    fireEvent.change(searchInput(), { target: { value: 'Vice Got a Price' } });
    expect(screen.getAllByText('Trophies').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Vice Got a Price/ }));
    expect(props.onSelectTrophy).toHaveBeenCalledWith(expect.any(String));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('checklist result: selecting reports checklist id and closes', () => {
    const { props } = renderSearch();
    fireEvent.change(searchInput(), { target: { value: 'Bank Jobs' } });
    expect(screen.getAllByText('Story 100%').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Bank Jobs/ }));
    expect(props.onSelectChecklist).toHaveBeenCalledWith(expect.any(String));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('pin result: selecting reports pin id and closes', () => {
    const { props } = renderSearch();
    fireEvent.change(searchInput(), { target: { value: 'yoga' } });
    const group = screen.getByText('Map Locations').parentElement?.parentElement as HTMLElement;
    const pinButtons = within(group).getAllByRole('button').filter((b) => !b.getAttribute('aria-label'));
    expect(pinButtons.length).toBeGreaterThan(0);
    fireEvent.click(pinButtons[0]);
    expect(props.onSelectPin).toHaveBeenCalledWith(expect.any(String));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('pin result without onSelectPin falls back to navigating to the map', () => {
    const { props } = renderSearch({ onSelectPin: undefined });
    fireEvent.change(searchInput(), { target: { value: 'yoga' } });
    const group = screen.getByText('Map Locations').parentElement?.parentElement as HTMLElement;
    const pinButtons = within(group).getAllByRole('button').filter((b) => !b.getAttribute('aria-label'));
    fireEvent.click(pinButtons[0]);
    expect(props.onNavigate).toHaveBeenCalledWith('map');
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('kind filter narrows groups and updates aria-selected', () => {
    renderSearch();
    fireEvent.change(searchInput(), { target: { value: 'vault' } });
    fireEvent.click(screen.getByRole('tab', { name: '100% tasks' }));
    expect(screen.getByRole('tab', { name: '100% tasks' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.queryByText('Trophies', { selector: 'span' })).not.toBeInTheDocument();
    expect(screen.queryByText('Map Locations')).not.toBeInTheDocument();
    expect(screen.queryByText('Guides')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'All' }));
    expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
  });

  it('guide group only appears under All (hidden by kind filters); no Save Strategy group', () => {
    renderSearch();
    fireEvent.change(searchInput(), { target: { value: 'save' } });
    expect(screen.getByText('Guides')).toBeInTheDocument();
    // Missable/Save Strategy results were merged out of search (they live
    // in Guides > Saves); the group must never appear, even under All.
    expect(screen.queryByText('Save Strategy')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Pins' }));
    expect(screen.queryByText('Guides')).not.toBeInTheDocument();
    expect(screen.queryByText('Save Strategy')).not.toBeInTheDocument();
  });

  it('guide result: selecting reports guide id + track and closes', () => {
    const { props } = renderSearch();
    fireEvent.change(searchInput(), { target: { value: 'save' } });
    const group = screen.getByText('Guides').parentElement?.parentElement as HTMLElement;
    const buttons = within(group).getAllByRole('button').filter((b) => !b.getAttribute('aria-label'));
    expect(buttons.length).toBeGreaterThan(0);
    fireEvent.click(buttons[0]);
    expect(props.onSelectGuide).toHaveBeenCalledWith(expect.any(String), expect.stringMatching(/^(story_100|platinum)$/));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('missable query yields no Save Strategy results (missables merged out of search)', () => {
    const { props } = renderSearch();
    fireEvent.change(searchInput(), { target: { value: 'missable' } });
    expect(screen.queryByText('Save Strategy')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Strategy/ })).not.toBeInTheDocument();
    // Nothing was selected, so search must not have navigated anywhere.
    expect(props.onNavigate).not.toHaveBeenCalledWith('guides');
    expect(props.onClose).not.toHaveBeenCalled();
  });

  // BUG: src/components/layout/SearchModal.tsx:149-155,249-257 — hasAny is
  // computed across ALL kinds, so filtering to a kind with zero hits (while
  // other kinds matched) renders a blank sheet with no "No matches" message.
  it('BUG SearchModal: kind filter with zero hits shows a no-matches message', () => {
    renderSearch();
    fireEvent.change(searchInput(), { target: { value: 'yoga' } }); // pins match
    expect(screen.getByText('Map Locations')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Trophies' }));
    const trophyHits = screen.queryByText('Trophies', { selector: 'span' });
    if (!trophyHits) {
      expect(screen.getByText(/No matches/)).toBeInTheDocument();
    }
  });

  it('spoiler-free masks hidden trophy description', () => {
    renderSearch({ spoilerFree: true });
    fireEvent.change(searchInput(), { target: { value: 'You Gotta Know' } });
    expect(screen.getAllByText('Hidden description — tap to inspect').length).toBeGreaterThan(0);
    expect(screen.queryByText('Complete the final mission.')).not.toBeInTheDocument();
  });

  it('spoiler-free off shows hidden trophy name + real description', () => {
    renderSearch({ spoilerFree: false });
    fireEvent.change(searchInput(), { target: { value: 'You Gotta Know' } });
    expect(screen.getByText('You Gotta Know When to Get Off')).toBeInTheDocument();
    expect(screen.getByText('Complete the final mission.')).toBeInTheDocument();
  });

  // BUG: src/components/layout/SearchModal.tsx:278-283 — with Spoiler-Free ON
  // a hidden trophy's NAME is still shown in full ("… (Hidden)"); only its
  // description is masked, contradicting the sheet's own "stay masked" copy
  // (lines 181, 263). Story-spoiler names leak in search.
  it('BUG SearchModal: spoiler-free also masks hidden trophy names', () => {
    renderSearch({ spoilerFree: true });
    fireEvent.change(searchInput(), { target: { value: 'You Gotta Know' } });
    expect(screen.queryByText(/You Gotta Know When to Get Off/)).not.toBeInTheDocument();
  });
});

describe('SearchModal recent searches', () => {
  it('shows seeded recents; tapping one fills the query', () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(['collectible', 'drone']));
    renderSearch();
    expect(screen.getByText('Recent')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'collectible' }));
    expect(searchInput()).toHaveValue('collectible');
  });

  it('corrupt / non-array / non-string recents are ignored without crashing', () => {
    window.localStorage.setItem(RECENT_KEY, '{not json');
    const { unmount } = renderSearch();
    expect(screen.queryByText('Recent')).not.toBeInTheDocument();
    unmount();
    window.localStorage.setItem(RECENT_KEY, JSON.stringify({ a: 1 }));
    const second = renderSearch();
    expect(screen.queryByText('Recent')).not.toBeInTheDocument();
    second.unmount();
    window.localStorage.setItem(RECENT_KEY, JSON.stringify([42, null, 'collectible']));
    renderSearch();
    expect(screen.getByRole('button', { name: 'collectible' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '42' })).not.toBeInTheDocument();
  });

  it('caps displayed recents at 6', () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(['a1', 'b2', 'c3', 'd4', 'e5', 'f6', 'g7', 'h8']));
    renderSearch();
    expect(screen.getByRole('button', { name: 'f6' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'g7' })).not.toBeInTheDocument();
  });

  it('closing saves the query as most-recent (deduped, capped); reopening clears input and shows it', () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(['drone', 'bank']));
    const { props, rerender } = renderSearch();
    fireEvent.change(searchInput(), { target: { value: 'Bank' } });
    rerender(<SearchModal {...props} open={false} />);
    expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) as string)).toEqual(['Bank', 'drone']);
    rerender(<SearchModal {...props} open />);
    expect(searchInput()).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Bank' })).toBeInTheDocument();
  });

  it('queries shorter than 2 chars are not saved on close', () => {
    const { props, rerender } = renderSearch();
    fireEvent.change(searchInput(), { target: { value: 'v' } });
    rerender(<SearchModal {...props} open={false} />);
    expect(window.localStorage.getItem(RECENT_KEY)).toBeNull();
  });

  it('XSS recent-search term renders as inert text', () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify([XSS]));
    const { container } = renderSearch();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img[onerror]')).toBeNull();
    expect(screen.getByRole('button', { name: XSS })).toBeInTheDocument();
  });
});
