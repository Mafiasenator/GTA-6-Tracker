/**
 * QA Area B — common/* + ui/LiquidGlass (REPORT_ONLY audit tests).
 * Only browser APIs are mocked (IntersectionObserver, navigator.vibrate);
 * components, state builders and formatting run for real.
 */
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { Home, Map as MapIcon } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmModal } from '../../src/components/common/ConfirmModal';
import { Explainable, ExplainInfoButton, ExplainSheet } from '../../src/components/common/Explain';
import { GlassBadge } from '../../src/components/common/GlassBadge';
import { MergeConflictModal } from '../../src/components/common/MergeConflictModal';
import { OnboardingTour, TOUR_SEEN_KEY } from '../../src/components/common/OnboardingTour';
import { CelebrationModal, ToastStack } from '../../src/components/common/OverlayFeedback';
import { ProgressRing } from '../../src/components/common/ProgressRing';
import { ScrollReveal, useScrollMetrics } from '../../src/components/common/ScrollReveal';
import {
  CheckBounce,
  GlassBottomSheet,
  GlassCard,
  GlassChip,
  GlassSegmentedControl,
  GlassSheet,
  GlassTabBar,
  GlassToggle,
  LiquidProgressRing,
  setHapticsEnabled,
  triggerHaptic,
  useShellScaleEffect,
} from '../../src/components/ui/LiquidGlass';
import type { StateSummary } from '../../src/utils/merge';

const XSS = '<script>alert(1)</script><img src=x onerror="alert(2)">';

function expectNoInjectedMarkup(root: ParentNode) {
  expect(root.querySelector('script')).toBeNull();
  expect(root.querySelector('img[onerror]')).toBeNull();
  expect(screen.getAllByText(XSS, { exact: false }).length).toBeGreaterThan(0);
}

beforeEach(() => {
  // jsdom lacks pointer capture; GlassBottomSheet calls it on drag start.
  HTMLElement.prototype.setPointerCapture = vi.fn();
  window.localStorage.clear();
  document.body.style.overflow = '';
  document.documentElement.removeAttribute('data-sheet-open');
});

afterEach(() => {
  vi.useRealTimers();
  setHapticsEnabled(true);
  document.body.style.overflow = '';
  document.documentElement.removeAttribute('data-sheet-open');
  // @ts-expect-error test cleanup of mocked browser API
  delete window.IntersectionObserver;
  // @ts-expect-error test cleanup of mocked browser API
  delete navigator.vibrate;
});

/* ------------------------------------------------------------------ */
/* ConfirmModal                                                        */
/* ------------------------------------------------------------------ */
describe('ConfirmModal', () => {
  it('renders nothing when closed', () => {
    render(<ConfirmModal open={false} title="Reset?" message="Sure?" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Reset?')).not.toBeInTheDocument();
  });

  it('shows title/message/default confirm label, aria-modal, and confirm fires once', () => {
    const onConfirm = vi.fn();
    render(<ConfirmModal open title="Reset everything?" message="This wipes local progress." onConfirm={onConfirm} onCancel={vi.fn()} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('heading', { name: 'Reset everything?' })).toBeInTheDocument();
    expect(within(dialog).getByText('This wipes local progress.')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('custom confirmLabel + non-destructive styling branch', () => {
    render(<ConfirmModal open destructive={false} title="Sync now?" message="Upload?" confirmLabel="Sync" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    const btn = screen.getByRole('button', { name: 'Sync' });
    expect(btn.className).toContain('bg-sky-500');
    expect(btn.className).not.toContain('bg-rose-500');
  });

  it('destructive is the default styling branch', () => {
    render(<ConfirmModal open title="Delete?" message="Gone." confirmLabel="Delete" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Delete' }).className).toContain('bg-rose-500');
  });

  it('Cancel button, Close (aria-label) and scrim click all cancel; inner click does not', () => {
    const onCancel = vi.fn();
    const { container } = render(<ConfirmModal open title="T" message="M" onConfirm={vi.fn()} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('dialog')); // inner sheet: stopPropagation
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(container.firstElementChild as Element); // scrim
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  it('locks body scroll while open and restores it on close', () => {
    const { rerender } = render(<ConfirmModal open title="T" message="M" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.documentElement.getAttribute('data-sheet-open')).toBe('true');
    rerender(<ConfirmModal open={false} title="T" message="M" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(document.body.style.overflow).toBe('');
    expect(document.documentElement.getAttribute('data-sheet-open')).toBeNull();
  });

  it('renders empty title/message without crashing', () => {
    render(<ConfirmModal open title="" message="" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
  });

  it('escapes XSS in title and message (no script/img element created)', () => {
    const { container } = render(<ConfirmModal open title={XSS} message={XSS} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expectNoInjectedMarkup(container);
    expect(screen.getAllByText(XSS)).toHaveLength(2);
  });

  // BUG: src/components/common/ConfirmModal.tsx:28-40 — modal has no Escape
  // handler and its role=dialog has no accessible name (no aria-label /
  // aria-labelledby), unlike ExplainSheet/GlassBottomSheet/SearchModal.
  it.fails('BUG ConfirmModal: Escape cancels and dialog is named by its title', () => {
    const onCancel = vi.fn();
    render(<ConfirmModal open title="Reset everything?" message="Sure?" onConfirm={vi.fn()} onCancel={onCancel} />);
    expect(screen.getByRole('dialog', { name: 'Reset everything?' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------------------------------ */
/* Explain                                                             */
/* ------------------------------------------------------------------ */
const EXPL = { title: 'Burnout risk', meaning: 'How repetitive recent tasks were.', action: 'Take a break.' };

describe('ExplainSheet / Explainable / ExplainInfoButton', () => {
  it('ExplainSheet renders nothing for null explanation', () => {
    render(<ExplainSheet explanation={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('ExplainSheet shows meaning/action with labelled dialog; Got it + Close + scrim + Escape close', () => {
    const onClose = vi.fn();
    render(<ExplainSheet explanation={EXPL} onClose={onClose} />);
    const dialog = screen.getByRole('dialog', { name: 'Explain: Burnout risk' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText('What it means')).toBeInTheDocument();
    expect(within(dialog).getByText(EXPL.meaning)).toBeInTheDocument();
    expect(within(dialog).getByText('What to do')).toBeInTheDocument();
    expect(within(dialog).getByText(EXPL.action)).toBeInTheDocument();
    fireEvent.click(dialog); // inner: must not close
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Got it' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close explanation' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(window, { key: 'Enter' }); // unrelated key ignored
    expect(onClose).toHaveBeenCalledTimes(3);
    fireEvent.click(dialog.parentElement as Element); // scrim (portal root child)
    expect(onClose).toHaveBeenCalledTimes(4);
  });

  it('ExplainSheet removes its Escape listener after unmount', () => {
    const onClose = vi.fn();
    const { unmount } = render(<ExplainSheet explanation={EXPL} onClose={onClose} />);
    unmount();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ExplainSheet escapes XSS in every field', () => {
    render(<ExplainSheet explanation={{ title: XSS, meaning: XSS, action: XSS }} onClose={vi.fn()} />);
    expect(document.querySelector('script')).toBeNull();
    expect(document.querySelector('img[onerror]')).toBeNull();
    expect(screen.getAllByText(XSS)).toHaveLength(3);
  });

  it('Explainable opens sheet on tap, closes via Got it, defaults aria-label, honours override', () => {
    render(
      <>
        <Explainable explanation={EXPL}><span>42/100</span></Explainable>
        <Explainable explanation={EXPL} ariaLabel="Custom label"><span>other</span></Explainable>
      </>,
    );
    const trigger = screen.getByRole('button', { name: 'Explain Burnout risk' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.getByRole('button', { name: 'Custom label' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Explain: Burnout risk' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('ExplainInfoButton has aria-label+title, stops propagation to parent control', () => {
    const parentClick = vi.fn();
    render(
      <div onClick={parentClick}>
        <ExplainInfoButton explanation={EXPL} />
      </div>,
    );
    const btn = screen.getByRole('button', { name: 'Explain Burnout risk' });
    expect(btn).toHaveAttribute('title', 'What is Burnout risk?');
    fireEvent.click(btn);
    expect(parentClick).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Explain: Burnout risk' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* GlassBadge                                                          */
/* ------------------------------------------------------------------ */
describe('GlassBadge', () => {
  it.each([
    ['neutral', 'bg-slate-500/10'],
    ['success', 'bg-emerald-500/12'],
    ['warning', 'bg-orange-500/12'],
    ['danger', 'bg-rose-500/12'],
    ['amber', 'bg-amber-500/14'],
    ['info', 'bg-sky-500/12'],
    ['vice', 'bg-pink-500/12'],
    ['platinum', 'bg-indigo-500/12'],
  ] as const)('tone %s applies its classes and renders children', (tone, cls) => {
    render(<GlassBadge tone={tone}>Gold</GlassBadge>);
    expect(screen.getByText('Gold').className).toContain(cls);
  });

  it('defaults to neutral, appends custom className, supports rich/empty children', () => {
    const { rerender } = render(<GlassBadge className="ml-2"><b>Hidden</b></GlassBadge>);
    expect(screen.getByText('Hidden').closest('span')?.className).toContain('ml-2');
    rerender(<GlassBadge>{''}</GlassBadge>);
    expect(document.querySelector('span')?.textContent).toBe('');
  });

  it('escapes XSS children', () => {
    const { container } = render(<GlassBadge>{XSS}</GlassBadge>);
    expectNoInjectedMarkup(container);
  });
});

/* ------------------------------------------------------------------ */
/* MergeConflictModal                                                  */
/* ------------------------------------------------------------------ */
const summary = (over: Partial<StateSummary> = {}): StateSummary => ({
  storyPercent: 42.26,
  checklistDone: 12,
  trophiesUnlocked: 20,
  journalCount: 3,
  customPinCount: 1,
  savedAt: '2026-12-27T10:30:00.000Z',
  ...over,
});

describe('MergeConflictModal', () => {
  it('renders nothing when closed', () => {
    render(<MergeConflictModal open={false} cloudSummary={summary()} guestSummary={summary()} onResolve={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows both summaries (1dp percent, /55 trophies, /35 items) in a labelled modal dialog', () => {
    render(
      <MergeConflictModal
        open
        cloudSummary={summary()}
        guestSummary={summary({ storyPercent: 7, trophiesUnlocked: 2, checklistDone: 1 })}
        onResolve={vi.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: 'Local Progress Found' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText('Cloud Save')).toBeInTheDocument();
    expect(within(dialog).getByText('This Device')).toBeInTheDocument();
    expect(within(dialog).getByText('42.3%')).toBeInTheDocument();
    expect(within(dialog).getByText('7.0%')).toBeInTheDocument();
    expect(within(dialog).getByText(/20\/55 trophies · 12\/35 items/)).toBeInTheDocument();
    expect(within(dialog).getByText(/2\/55 trophies · 1\/35 items/)).toBeInTheDocument();
    expect(within(dialog).getByText(/nothing is overwritten until you decide/i)).toBeInTheDocument();
  });

  it('each resolution button reports its exact choice', () => {
    const onResolve = vi.fn();
    render(<MergeConflictModal open cloudSummary={summary()} guestSummary={summary()} onResolve={onResolve} />);
    fireEvent.click(screen.getByRole('button', { name: /Merge Both \(Keep Highest\)/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep Cloud Only' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep Local Only' }));
    expect(onResolve.mock.calls).toEqual([['merge'], ['cloud'], ['guest']]);
  });

  it('is a forced choice: scrim click and Escape do not dismiss it', () => {
    const onResolve = vi.fn();
    render(<MergeConflictModal open cloudSummary={summary()} guestSummary={summary()} onResolve={onResolve} />);
    fireEvent.click(screen.getByRole('dialog'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onResolve).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('zero progress and unparseable savedAt degrade to 0.0% and an em dash', () => {
    render(
      <MergeConflictModal
        open
        cloudSummary={summary({ storyPercent: 0, trophiesUnlocked: 0, checklistDone: 0, savedAt: 'not-a-date' })}
        guestSummary={summary({ savedAt: '' })}
        onResolve={vi.fn()}
      />,
    );
    expect(screen.getByText('0.0%')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  // BUG: src/components/common/MergeConflictModal.tsx:52-56,68-72 — summary
  // numbers are rendered unclamped/unvalidated: NaN shows "NaN%" and
  // out-of-range counts show e.g. "99/55 trophies · -3/35 items".
  it.fails('BUG MergeConflictModal: NaN / out-of-range summary values are sanitised', () => {
    render(
      <MergeConflictModal
        open
        cloudSummary={summary({ storyPercent: Number.NaN, trophiesUnlocked: 99, checklistDone: -3 })}
        guestSummary={summary({ storyPercent: 250 })}
        onResolve={vi.fn()}
      />,
    );
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    expect(screen.queryByText(/99\/55|-3\/35|250\.0%/)).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* OnboardingTour                                                      */
/* ------------------------------------------------------------------ */
describe('OnboardingTour', () => {
  it('renders nothing and does not navigate when closed', () => {
    const onNavigate = vi.fn();
    render(<OnboardingTour open={false} onClose={vi.fn()} onNavigate={onNavigate} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('walks Home → Fast → Map, navigating per step, Back works, Start playing finishes + persists seen flag', () => {
    const onNavigate = vi.fn();
    const onClose = vi.fn();
    render(<OnboardingTour open onClose={onClose} onNavigate={onNavigate} />);
    const dialog = screen.getByRole('dialog', { name: 'App tour' });
    expect(dialog).toHaveAttribute('aria-modal', 'false');
    expect(within(dialog).getByText(/Quick tour · 1 of 3/)).toBeInTheDocument();
    expect(within(dialog).getByText('Home — where you stand')).toBeInTheDocument();
    expect(onNavigate).toHaveBeenLastCalledWith('dashboard');
    expect(within(dialog).queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    expect(within(dialog).getByText('Fast — one task at a time')).toBeInTheDocument();
    expect(onNavigate).toHaveBeenLastCalledWith('fast');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Back' }));
    expect(within(dialog).getByText('Home — where you stand')).toBeInTheDocument();
    expect(onNavigate).toHaveBeenLastCalledWith('dashboard');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    expect(within(dialog).getByText(/Quick tour · 3 of 3/)).toBeInTheDocument();
    expect(within(dialog).getByText('Map — find anything')).toBeInTheDocument();
    expect(onNavigate).toHaveBeenLastCalledWith('map');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Start playing' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(TOUR_SEEN_KEY)).toBe('1');
  });

  it('Skip button and Skip-tour (X) both finish and persist the seen flag', () => {
    const onClose = vi.fn();
    const { rerender } = render(<OnboardingTour open onClose={onClose} onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(TOUR_SEEN_KEY)).toBe('1');
    window.localStorage.clear();
    rerender(<OnboardingTour open={false} onClose={onClose} onNavigate={vi.fn()} />);
    rerender(<OnboardingTour open onClose={onClose} onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(window.localStorage.getItem(TOUR_SEEN_KEY)).toBe('1');
  });

  it('still closes when localStorage throws (private mode)', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    const onClose = vi.fn();
    render(<OnboardingTour open onClose={onClose} onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  // BUG: src/components/common/OnboardingTour.tsx:29-33 — reopening after
  // reaching the last step fires onNavigate('map') for the stale step before
  // the reset to step 0 navigates to 'dashboard': a spurious section jump.
  it.fails('BUG OnboardingTour: reopening navigates only to dashboard, not via the stale last step', () => {
    const onNavigate = vi.fn();
    const { rerender } = render(<OnboardingTour open onClose={vi.fn()} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' })); // step 3 (map)
    rerender(<OnboardingTour open={false} onClose={vi.fn()} onNavigate={onNavigate} />);
    onNavigate.mockClear();
    rerender(<OnboardingTour open onClose={vi.fn()} onNavigate={onNavigate} />);
    expect(onNavigate.mock.calls).toEqual([['dashboard']]);
    expect(screen.getByText('Home — where you stand')).toBeInTheDocument();
  });

  // BUG: src/components/common/OnboardingTour.tsx:28-34 — no Escape handler,
  // so keyboard users cannot dismiss the tour like other sheets.
  it.fails('BUG OnboardingTour: Escape dismisses the tour', () => {
    const onClose = vi.fn();
    render(<OnboardingTour open onClose={onClose} onNavigate={vi.fn()} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------------------------------ */
/* OverlayFeedback: ToastStack + CelebrationModal                      */
/* ------------------------------------------------------------------ */
describe('ToastStack', () => {
  it('renders nothing for an empty toast list', () => {
    const { container } = render(<ToastStack toasts={[]} onDismiss={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders every tone with title/detail; dismiss reports the toast id', () => {
    const onDismiss = vi.fn();
    render(
      <ToastStack
        onDismiss={onDismiss}
        toasts={[
          { id: 'a', title: 'Saved', detail: 'On device', tone: 'success' },
          { id: 'b', title: 'Sync failed', tone: 'warning' },
          { id: 'c', title: 'Milestone!', tone: 'milestone' },
          { id: 'd', title: 'FYI', tone: 'info' },
        ]}
      />,
    );
    for (const t of ['Saved', 'Sync failed', 'Milestone!', 'FYI']) {
      expect(screen.getByText(t)).toBeInTheDocument();
    }
    expect(screen.getByText('On device')).toBeInTheDocument();
    const dismissals = screen.getAllByRole('button', { name: 'Dismiss notification' });
    expect(dismissals).toHaveLength(4);
    fireEvent.click(dismissals[1]);
    expect(onDismiss).toHaveBeenCalledWith('b');
  });

  it('action button runs onAction then dismisses; label without handler renders no action', () => {
    const onAction = vi.fn();
    const onDismiss = vi.fn();
    render(
      <ToastStack
        onDismiss={onDismiss}
        toasts={[
          { id: 'u', title: 'Task done', tone: 'success', actionLabel: 'Undo', onAction },
          { id: 'v', title: 'No handler', tone: 'info', actionLabel: 'Undo' },
        ]}
      />,
    );
    const actions = screen.getAllByRole('button', { name: 'Undo' });
    expect(actions).toHaveLength(1);
    fireEvent.click(actions[0]);
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledWith('u');
  });

  it('escapes XSS in title/detail/actionLabel', () => {
    const { container } = render(
      <ToastStack
        onDismiss={vi.fn()}
        toasts={[{ id: 'x', title: XSS, detail: XSS, tone: 'info', actionLabel: XSS, onAction: vi.fn() }]}
      />,
    );
    expectNoInjectedMarkup(container);
    expect(screen.getAllByText(XSS)).toHaveLength(3);
  });

  // BUG: src/components/common/OverlayFeedback.tsx:54-87 — toasts have no
  // role=status/alert or aria-live region, so screen readers never announce
  // save/sync/milestone notifications.
  it.fails('BUG ToastStack: toasts are announced via a live region role', () => {
    render(<ToastStack onDismiss={vi.fn()} toasts={[{ id: 'a', title: 'Saved', tone: 'success' }]} />);
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });
});

describe('CelebrationModal', () => {
  it('renders nothing when celebration is null', () => {
    render(<CelebrationModal celebration={null} onClose={vi.fn()} />);
    expect(screen.queryByText('Milestone Unlocked')).not.toBeInTheDocument();
  });

  it('shows title/subtitle; Keep Exploring and scrim close, inner click does not', () => {
    const onClose = vi.fn();
    const { container } = render(
      <CelebrationModal celebration={{ title: '50% Story!', subtitle: 'Halfway there.' }} onClose={onClose} />,
    );
    expect(screen.getByText('Milestone Unlocked')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '50% Story!' })).toBeInTheDocument();
    expect(screen.getByText('Halfway there.')).toBeInTheDocument();
    expect(container.querySelectorAll('.confetti-dot')).toHaveLength(12);
    fireEvent.click(screen.getByRole('heading', { name: '50% Story!' })); // inner sheet
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep Exploring' }));
    fireEvent.click(container.firstElementChild as Element); // scrim
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('escapes XSS in title/subtitle and handles empty strings', () => {
    const { container, rerender } = render(<CelebrationModal celebration={{ title: XSS, subtitle: XSS }} onClose={vi.fn()} />);
    expectNoInjectedMarkup(container);
    rerender(<CelebrationModal celebration={{ title: '', subtitle: '' }} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Keep Exploring' })).toBeInTheDocument();
  });

  // BUG: src/components/common/OverlayFeedback.tsx:103-111 — celebration is a
  // modal overlay with no role=dialog/aria-modal and no Escape handler.
  it.fails('BUG CelebrationModal: exposed as a labelled modal dialog and Escape closes it', () => {
    const onClose = vi.fn();
    render(<CelebrationModal celebration={{ title: '50% Story!', subtitle: 'Halfway.' }} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: /50% Story!/ })).toHaveAttribute('aria-modal', 'true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

/* ------------------------------------------------------------------ */
/* ProgressRing                                                        */
/* ------------------------------------------------------------------ */
describe('ProgressRing', () => {
  const circles = (c: HTMLElement) => c.querySelectorAll('circle');

  it('renders integer percent label, size and full/empty dash offsets', () => {
    const { container, rerender } = render(<ProgressRing percent={0} size={100} strokeWidth={10} />);
    expect(screen.getByText('0%')).toBeInTheDocument();
    const [track, arc] = circles(container);
    expect(track).toHaveAttribute('r', '45');
    const circ = 2 * Math.PI * 45;
    expect(Number(arc.getAttribute('stroke-dasharray'))).toBeCloseTo(circ);
    expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(circ);
    rerender(<ProgressRing percent={100} size={100} strokeWidth={10} />);
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(Number(circles(container)[1].getAttribute('stroke-dashoffset'))).toBeCloseTo(0);
    rerender(<ProgressRing percent={50} size={100} strokeWidth={10} />);
    expect(Number(circles(container)[1].getAttribute('stroke-dashoffset'))).toBeCloseTo(circ / 2);
  });

  it('clamps out-of-range percents and formats fractional labels to 1dp', () => {
    const { rerender } = render(<ProgressRing percent={150} />);
    expect(screen.getByText('100%')).toBeInTheDocument();
    rerender(<ProgressRing percent={-20} />);
    expect(screen.getByText('0%')).toBeInTheDocument();
    rerender(<ProgressRing percent={42.26} />);
    expect(screen.getByText('42.3%')).toBeInTheDocument();
  });

  it('custom label/sublabel/colours win over the computed percent text', () => {
    const { container } = render(
      <ProgressRing percent={80} label="20/55" sublabel="trophies" strokeColor="#123456" trackColor="#abcdef" />,
    );
    expect(screen.getByText('20/55')).toBeInTheDocument();
    expect(screen.getByText('trophies')).toBeInTheDocument();
    expect(screen.queryByText('80%')).not.toBeInTheDocument();
    expect(circles(container)[0]).toHaveAttribute('stroke', '#abcdef');
    expect(circles(container)[1]).toHaveAttribute('stroke', '#123456');
  });

  it('escapes XSS label/sublabel', () => {
    const { container } = render(<ProgressRing percent={10} label={XSS} sublabel={XSS} />);
    expectNoInjectedMarkup(container);
  });

  // BUG: src/components/common/ProgressRing.tsx:29-32,58-61 — NaN percent is
  // not sanitised (Math.min/max propagate NaN): label renders "NaN%" and the
  // arc gets NaN dash values. Also no progressbar role/aria-valuenow.
  it.fails('BUG ProgressRing: NaN percent renders 0% with progressbar semantics', () => {
    render(<ProgressRing percent={Number.NaN} />);
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });
});

/* ------------------------------------------------------------------ */
/* ScrollReveal + useScrollMetrics                                     */
/* ------------------------------------------------------------------ */
describe('ScrollReveal', () => {
  function mockIO() {
    const instances: { cb: IntersectionObserverCallback; observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
    class MockIO {
      cb: IntersectionObserverCallback;
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb;
        instances.push(this as never);
      }
    }
    vi.stubGlobal('IntersectionObserver', MockIO);
    return instances;
  }

  it('reveals immediately when already in viewport, without creating an observer', () => {
    const instances = mockIO();
    const { container } = render(<ScrollReveal className="card-x"><p>Hello</p></ScrollReveal>);
    const el = container.firstElementChild as Element;
    expect(el.className).toContain('reveal-block');
    expect(el.className).toContain('is-visible'); // jsdom rect.top = 0 < 0.96*innerHeight
    expect(el.className).toContain('card-x');
    expect(instances).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it('below-fold element stays hidden until intersecting, then reveals and disconnects', () => {
    const instances = mockIO();
    const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 5000, bottom: 5100, left: 0, right: 100, width: 100, height: 100, x: 0, y: 5000,
      toJSON: () => ({}),
    } as DOMRect);
    const { container, unmount } = render(<ScrollReveal delayMs={150}><p>Late</p></ScrollReveal>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).not.toContain('is-visible');
    expect(el.style.transitionDelay).toBe('150ms');
    expect(instances).toHaveLength(1);
    expect(instances[0].observe).toHaveBeenCalledWith(el);
    act(() => instances[0].cb([{ isIntersecting: false } as IntersectionObserverEntry], instances[0] as never));
    expect(el.className).not.toContain('is-visible');
    act(() => instances[0].cb([{ isIntersecting: true } as IntersectionObserverEntry], instances[0] as never));
    expect(el.className).toContain('is-visible');
    expect(instances[0].disconnect).toHaveBeenCalled();
    unmount();
    rectSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('falls back to visible when IntersectionObserver is undefined', () => {
    // jsdom has no IO by default and setup does not add one.
    expect(typeof IntersectionObserver).toBe('undefined');
    const { container } = render(<ScrollReveal><p>No IO</p></ScrollReveal>);
    expect((container.firstElementChild as Element).className).toContain('is-visible');
  });

  it('escapes XSS children', () => {
    const { container } = render(<ScrollReveal>{XSS}</ScrollReveal>);
    expectNoInjectedMarkup(container);
  });
});

describe('useScrollMetrics', () => {
  it('reports 0 progress for a non-scrollable document and cleans up its listener', () => {
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { result, unmount } = renderHook(() => useScrollMetrics());
    expect(result.current).toEqual({ scrollY: 0, progress: 0 });
    unmount();
    expect(removeSpy).toHaveBeenCalledWith('scroll', expect.any(Function));
    removeSpy.mockRestore();
  });

  it('updates scrollY/progress on scroll via requestAnimationFrame', () => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 1; });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    Object.defineProperty(window, 'scrollY', { value: 250, configurable: true });
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: window.innerHeight + 500, configurable: true });
    const { result, unmount } = renderHook(() => useScrollMetrics());
    expect(result.current.scrollY).toBe(250);
    expect(result.current.progress).toBeCloseTo(0.5);
    Object.defineProperty(window, 'scrollY', { value: 99999, configurable: true });
    act(() => { window.dispatchEvent(new Event('scroll')); });
    expect(result.current.progress).toBe(1); // clamped
    unmount();
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    vi.unstubAllGlobals();
  });
});

/* ------------------------------------------------------------------ */
/* LiquidGlass primitives                                              */
/* ------------------------------------------------------------------ */
describe('LiquidGlass: GlassCard / GlassChip', () => {
  it('GlassCard is a div without onClick and a real button with onClick', () => {
    const onClick = vi.fn();
    const { rerender } = render(<GlassCard className="p-4">Plain</GlassCard>);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('Plain').className).toContain('glass-card');
    rerender(<GlassCard interactive onClick={onClick}>Tap me</GlassCard>);
    const btn = screen.getByRole('button', { name: 'Tap me' });
    expect(btn).toHaveAttribute('type', 'button');
    expect(btn.className).toContain('bento-interactive');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('GlassChip renders label/count/icon, active styling, click; count 0 still shows', () => {
    const onClick = vi.fn();
    const { rerender } = render(<GlassChip active label="Pins" count={0} icon={<span data-testid="ic" />} onClick={onClick} />);
    const chip = screen.getByRole('button', { name: /Pins/ });
    expect(chip.className).toContain('glass-primary');
    expect(within(chip).getByText('0')).toBeInTheDocument();
    expect(screen.getByTestId('ic')).toBeInTheDocument();
    fireEvent.click(chip);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<GlassChip label="Pins" onClick={onClick} />);
    expect(screen.getByRole('button', { name: 'Pins' }).className).toContain('glass-pill');
  });

  it('GlassChip long-press fires after 480ms and is cancelled by pointer-up/leave', () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn();
    render(<GlassChip label="Hold" onClick={vi.fn()} onLongPress={onLongPress} />);
    const chip = screen.getByRole('button', { name: 'Hold' });
    fireEvent.pointerDown(chip);
    act(() => { vi.advanceTimersByTime(479); });
    expect(onLongPress).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(onLongPress).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(chip);
    fireEvent.pointerUp(chip);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(onLongPress).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(chip);
    fireEvent.pointerLeave(chip);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  // BUG: src/components/ui/LiquidGlass.tsx:97-124 — GlassChip never clears its
  // long-press timer on unmount, so onLongPress fires for an unmounted chip.
  it.fails('BUG GlassChip: pending long-press is cancelled on unmount', () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn();
    const { unmount } = render(<GlassChip label="Hold" onClick={vi.fn()} onLongPress={onLongPress} />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Hold' }));
    unmount();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('GlassChip escapes XSS label/count', () => {
    const { container } = render(<GlassChip label={XSS} count={XSS} onClick={vi.fn()} />);
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getAllByText(XSS)).toHaveLength(2);
  });
});

describe('LiquidGlass: GlassToggle / GlassSegmentedControl / CheckBounce', () => {
  it('GlassToggle switch semantics, description, both toggle directions', () => {
    const onChange = vi.fn();
    const { rerender } = render(<GlassToggle label="Spoiler-safe" description="Hide secrets" checked={false} onChange={onChange} />);
    expect(screen.getByText('Hide secrets')).toBeInTheDocument();
    const sw = screen.getByRole('switch', { name: 'Spoiler-safe' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<GlassToggle label="Spoiler-safe" checked onChange={onChange} />);
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('switch'));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it('GlassSegmentedControl: tablist label, aria-selected, change, re-click active is a no-op', () => {
    const onChange = vi.fn();
    render(
      <GlassSegmentedControl
        ariaLabel="Budget"
        value="30"
        onChange={onChange}
        options={[{ value: '30', label: '30m' }, { value: '60', label: '1h' }, { value: '120', label: '2h' }]}
      />,
    );
    expect(screen.getByRole('tablist', { name: 'Budget' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '30m' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: '1h' })).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(screen.getByRole('tab', { name: '30m' }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: '2h' }));
    expect(onChange).toHaveBeenCalledWith('120');
  });

  it('GlassSegmentedControl with a value absent from options selects none visually but renders all', () => {
    render(
      <GlassSegmentedControl ariaLabel="X" value="nope" onChange={vi.fn()}
        options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />,
    );
    expect(screen.getByRole('tab', { name: 'A' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: 'B' })).toHaveAttribute('aria-selected', 'false');
  });

  it('CheckBounce: aria-pressed, check svg only when checked, stops propagation, sizes', () => {
    const onClick = vi.fn();
    const parent = vi.fn();
    const { rerender, container } = render(
      <div onClick={parent}><CheckBounce checked={false} onClick={onClick} ariaLabel="Complete item" size="lg" /></div>,
    );
    const btn = screen.getByRole('button', { name: 'Complete item' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(btn.className).toContain('h-8');
    expect(container.querySelector('svg')).toBeNull();
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(parent).not.toHaveBeenCalled();
    rerender(<div onClick={parent}><CheckBounce checked onClick={onClick} ariaLabel="Complete item" size="sm" /></div>);
    expect(screen.getByRole('button', { name: 'Complete item' })).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('svg path')).not.toBeNull();
  });
});

describe('LiquidGlass: GlassBottomSheet (+ GlassSheet alias)', () => {
  it('closed renders nothing; open renders labelled modal dialog with subtitle/headerRight/children', () => {
    const { rerender } = render(
      <GlassBottomSheet open={false} title="Filters" onClose={vi.fn()}><p>Body</p></GlassBottomSheet>,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rerender(
      <GlassBottomSheet open title="Filters" subtitle="Narrow pins" headerRight={<span>Extra</span>} onClose={vi.fn()}>
        <p>Body</p>
      </GlassBottomSheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByText('Narrow pins')).toBeInTheDocument();
    expect(within(dialog).getByText('Extra')).toBeInTheDocument();
    expect(within(dialog).getByText('Body')).toBeInTheDocument();
    expect(dialog.style.height).toBe('60dvh'); // half snap default
  });

  it('Escape, close button and scrim close; inner click does not; scroll lock applied', () => {
    const onClose = vi.fn();
    render(<GlassBottomSheet open title="Filters" onClose={onClose}><p>Body</p></GlassBottomSheet>);
    expect(document.body.style.overflow).toBe('hidden');
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'Close Filters' }));
    fireEvent.click(dialog.parentElement as Element);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('handle toggles snap half↔full; initialSnap=full starts at 92dvh and resets on reopen', () => {
    const { rerender } = render(
      <GlassBottomSheet open title="Sheet" initialSnap="full" onClose={vi.fn()}><p>B</p></GlassBottomSheet>,
    );
    expect(screen.getByRole('dialog').style.height).toBe('92dvh');
    fireEvent.click(screen.getByRole('button', { name: 'Toggle sheet height' }));
    expect(screen.getByRole('dialog').style.height).toBe('60dvh');
    rerender(<GlassBottomSheet open={false} title="Sheet" initialSnap="full" onClose={vi.fn()}><p>B</p></GlassBottomSheet>);
    rerender(<GlassBottomSheet open title="Sheet" initialSnap="full" onClose={vi.fn()}><p>B</p></GlassBottomSheet>);
    expect(screen.getByRole('dialog').style.height).toBe('92dvh');
  });

  it('dragging the handle down past threshold dismisses; small drag snaps back', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T10:00:00Z'));
    const onClose = vi.fn();
    render(<GlassBottomSheet open title="Sheet" onClose={onClose}><p>B</p></GlassBottomSheet>);
    const dialog = screen.getByRole('dialog');
    const handle = dialog.querySelector('[data-sheet-handle]') as Element;
    // Small, slow drag (low velocity): no close.
    fireEvent.pointerDown(handle, { clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(dialog, { clientY: 130, pointerId: 1 });
    act(() => { vi.advanceTimersByTime(500); });
    fireEvent.pointerUp(dialog, { clientY: 130, pointerId: 1 });
    expect(onClose).not.toHaveBeenCalled();
    // Large downward drag: close.
    fireEvent.pointerDown(handle, { clientY: 100, pointerId: 2 });
    fireEvent.pointerMove(dialog, { clientY: 320, pointerId: 2 });
    fireEvent.pointerUp(dialog, { clientY: 320, pointerId: 2 });
    expect(onClose).toHaveBeenCalledTimes(1);
    // Pointer events outside the handle never start a drag.
    fireEvent.pointerDown(screen.getByText('B'), { clientY: 100, pointerId: 3 });
    fireEvent.pointerMove(dialog, { clientY: 400, pointerId: 3 });
    fireEvent.pointerUp(dialog, { clientY: 400, pointerId: 3 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('dragging up from half expands to full', () => {
    render(<GlassBottomSheet open title="Sheet" onClose={vi.fn()}><p>B</p></GlassBottomSheet>);
    const dialog = screen.getByRole('dialog');
    const handle = dialog.querySelector('[data-sheet-handle]') as Element;
    fireEvent.pointerDown(handle, { clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(dialog, { clientY: 150, pointerId: 1 });
    fireEvent.pointerUp(dialog, { clientY: 150, pointerId: 1 });
    expect(screen.getByRole('dialog').style.height).toBe('92dvh');
  });

  it('GlassSheet alias is the same component; XSS title/subtitle escaped', () => {
    expect(GlassSheet).toBe(GlassBottomSheet);
    render(<GlassSheet open title={XSS} subtitle={XSS} onClose={vi.fn()}><p>B</p></GlassSheet>);
    expect(document.querySelector('script')).toBeNull();
    expect(screen.getAllByText(XSS)).toHaveLength(2);
  });
});

describe('LiquidGlass: GlassTabBar / LiquidProgressRing / haptics / shell scale', () => {
  it('GlassTabBar: nav label, aria-current only on active, select reports id', () => {
    const onSelect = vi.fn();
    render(
      <GlassTabBar
        items={[{ id: 'home', label: 'Home', icon: Home }, { id: 'map', label: 'Map', icon: MapIcon }]}
        activeId="map"
        onSelect={onSelect}
      />,
    );
    expect(screen.getByRole('navigation', { name: 'Primary Navigation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Map' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Home' })).not.toHaveAttribute('aria-current');
    fireEvent.click(screen.getByRole('button', { name: 'Home' }));
    expect(onSelect).toHaveBeenCalledWith('home');
  });

  it('GlassTabBar with activeId outside items (e.g. Legal/Settings) marks none current', () => {
    render(
      <GlassTabBar items={[{ id: 'home', label: 'Home', icon: Home }]} activeId="legal" onSelect={vi.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('LiquidProgressRing clamps, rounds label, custom label/sublabel/colour', () => {
    const { container, rerender } = render(<LiquidProgressRing percent={42.6} sublabel="story" />);
    expect(screen.getByText('43%')).toBeInTheDocument();
    expect(screen.getByText('story')).toBeInTheDocument();
    expect(container.querySelector('linearGradient')).not.toBeNull();
    rerender(<LiquidProgressRing percent={250} label="20/55" strokeColor="#ff0000" />);
    expect(screen.getByText('20/55')).toBeInTheDocument();
    expect(container.querySelector('linearGradient')).toBeNull();
    const arc = container.querySelectorAll('circle')[1];
    expect(arc).toHaveAttribute('stroke', '#ff0000');
    expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(0);
    rerender(<LiquidProgressRing percent={-5} />);
    expect(screen.getByText('0%')).toBeInTheDocument();
  });

  // BUG: src/components/ui/LiquidGlass.tsx:595-664 — same NaN hole as
  // ProgressRing ("NaN%" label), and two default rings of equal size emit
  // duplicate gradient ids (invalid HTML, url(#…) resolves to the first).
  it.fails('BUG LiquidProgressRing: NaN sanitised and gradient ids unique per instance', () => {
    const { container } = render(
      <>
        <LiquidProgressRing percent={Number.NaN} />
        <LiquidProgressRing percent={50} />
      </>,
    );
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    const ids = [...container.querySelectorAll('linearGradient')].map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('triggerHaptic vibrates per style, respects setHapticsEnabled(false), tolerates missing vibrate', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    triggerHaptic('light');
    triggerHaptic('success');
    triggerHaptic('celebrate');
    triggerHaptic();
    expect(vibrate.mock.calls).toEqual([[10], [[12, 30, 14]], [[16, 40, 20, 40, 24]], [10]]);
    setHapticsEnabled(false);
    triggerHaptic('light');
    expect(vibrate).toHaveBeenCalledTimes(4);
    setHapticsEnabled(true);
    // @ts-expect-error simulate iOS Safari without Vibration API
    delete navigator.vibrate;
    expect(() => triggerHaptic('celebrate')).not.toThrow();
  });

  it('useShellScaleEffect ref-counts stacked sheets in LIFO close order', () => {
    function Probe({ active }: { active: boolean }) {
      useShellScaleEffect(active);
      return null;
    }
    const { rerender } = render(<><Probe active /><Probe active /></>);
    expect(document.body.style.overflow).toBe('hidden');
    rerender(<><Probe active /><Probe active={false} /></>);
    expect(document.body.style.overflow).toBe('hidden'); // one still open
    expect(document.documentElement.getAttribute('data-sheet-open')).toBe('true');
    rerender(<><Probe active={false} /><Probe active={false} /></>);
    expect(document.body.style.overflow).toBe('');
    expect(document.documentElement.getAttribute('data-sheet-open')).toBeNull();
  });

  // BUG: src/components/ui/LiquidGlass.tsx:32-48 — each sheet captures its own
  // prevOverflow; closing stacked sheets out of LIFO order restores the inner
  // sheet's captured 'hidden', leaving body scroll locked forever.
  it.fails('BUG useShellScaleEffect: out-of-order close of stacked sheets restores scroll', () => {
    function Probe({ active }: { active: boolean }) {
      useShellScaleEffect(active);
      return null;
    }
    const { rerender } = render(<><Probe active /><Probe active /></>);
    rerender(<><Probe active={false} /><Probe active /></>); // first-opened closes first
    rerender(<><Probe active={false} /><Probe active={false} /></>);
    expect(document.body.style.overflow).toBe('');
  });
});
