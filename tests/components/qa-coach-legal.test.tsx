/**
 * QA Area B — coach/CoachCard + coach/DeadlinePlanCard + legal/LegalView
 * (REPORT_ONLY audit tests). Real state via createInitialState/computeAnalytics.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CoachCard } from '../../src/components/coach/CoachCard';
import { DeadlinePlanCard } from '../../src/components/coach/DeadlinePlanCard';
import { LegalView } from '../../src/components/legal/LegalView';
import { APP_VERSION } from '../../src/constants/version';
import { CHECKLIST_ITEMS } from '../../src/data/checklist';
import { analyseCoach, loadCoachMemory } from '../../src/utils/coach';
import type { DeadlinePlan } from '../../src/utils/deadlinePlan';
import type { FastChunk } from '../../src/utils/fastScheduler';
import { computeAnalytics } from '../../src/utils/progress';
import { createInitialState } from '../../src/utils/storage';

const XSS = '<script>alert(1)</script><img src=x onerror="alert(2)">';

beforeEach(() => {
  window.localStorage.clear();
  document.body.style.overflow = '';
  document.documentElement.removeAttribute('data-sheet-open');
});

/* ------------------------------------------------------------------ */
/* CoachCard                                                           */
/* ------------------------------------------------------------------ */
describe('CoachCard', () => {
  it('fresh state: pacing-only Coach section with headline, burnout and alerts, no tiles/actions', () => {
    const state = createInitialState();
    const analytics = computeAnalytics(state);
    const coach = analyseCoach(state, analytics, loadCoachMemory());
    render(<CoachCard state={state} analytics={analytics} onNavigate={vi.fn()} />);
    const section = screen.getByRole('region', { name: 'Coach' });
    expect(within(section).getByText(/Coach · on-device/)).toBeInTheDocument();
    expect(section).toHaveTextContent(coach.headline);
    expect(section).toHaveTextContent(coach.sessionPlan.summary);
    expect(within(section).getByText('Burnout risk')).toBeInTheDocument();
    expect(within(section).getByText(/^\d+\/100$/)).toBeInTheDocument();
    expect(section).toHaveTextContent(coach.fatigueReason);
    for (const alert of coach.alerts) {
      expect(section).toHaveTextContent(alert.title);
      expect(section).toHaveTextContent(alert.detail);
    }
    // Merged pacing-only card: progress tiles and action buttons are gone
    // (they duplicated Home/Fast); headline/burnout/alerts are what remain.
    expect(within(section).queryByText('100% progress')).not.toBeInTheDocument();
    expect(within(section).queryByText(/Platinum ·/)).not.toBeInTheDocument();
    expect(within(section).queryByText(/trophies left/)).not.toBeInTheDocument();
    expect(within(section).queryByText('Chunks done')).not.toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: 'Do next chunk' })).not.toBeInTheDocument();
    expect(within(section).queryByRole('button', { name: /Open map/ })).not.toBeInTheDocument();
  });

  it('compact/embedded keep the same pacing-only card (no tiles either way)', () => {
    const state = createInitialState();
    const analytics = computeAnalytics(state);
    const coach = analyseCoach(state, analytics, loadCoachMemory());
    const { rerender } = render(<CoachCard state={state} analytics={analytics} compact />);
    expect(screen.getByRole('region', { name: 'Coach' })).toHaveTextContent(coach.headline);
    expect(screen.getByText('Burnout risk')).toBeInTheDocument();
    expect(screen.queryByText('Chunks done')).not.toBeInTheDocument();
    expect(screen.queryByText('100% progress')).not.toBeInTheDocument();
    expect(screen.queryByText(/trophies left/)).not.toBeInTheDocument();
    rerender(<CoachCard state={state} analytics={analytics} embedded compact />);
    expect(screen.getByRole('region', { name: 'Coach' })).toHaveTextContent(coach.headline);
    expect(screen.queryByText('100% progress')).not.toBeInTheDocument();
  });

  it('renders nothing when Coach is disabled in settings', () => {
    const state = createInitialState();
    state.settings.coachEnabled = false;
    const { container } = render(<CoachCard state={state} analytics={computeAnalytics(state)} onNavigate={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('region', { name: 'Coach' })).not.toBeInTheDocument();
  });

  it('no action buttons even when onNavigate is supplied (pacing-only)', () => {
    const state = createInitialState();
    const onNavigate = vi.fn();
    const { rerender } = render(
      <CoachCard state={state} analytics={computeAnalytics(state)} onNavigate={onNavigate} />,
    );
    expect(screen.queryByRole('button', { name: 'Do next chunk' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open map/ })).not.toBeInTheDocument();
    expect(onNavigate).not.toHaveBeenCalled();
    rerender(<CoachCard state={state} analytics={computeAnalytics(state)} />);
    expect(screen.queryByRole('button', { name: 'Do next chunk' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open map/ })).not.toBeInTheDocument();
  });

  it('progressed state reflects real analytics in headline/alerts (no 100% tile)', () => {
    const state = createInitialState();
    const first = CHECKLIST_ITEMS[0];
    state.checklist[first.id] = { ...state.checklist[first.id], current: first.requiredCount, completed: true };
    const analytics = computeAnalytics(state);
    expect(analytics.story100WeightedPercent).toBeGreaterThan(0);
    const coach = analyseCoach(state, analytics, loadCoachMemory());
    render(<CoachCard state={state} analytics={analytics} />);
    const section = screen.getByRole('region', { name: 'Coach' });
    expect(section).toHaveTextContent(coach.headline);
    expect(section).toHaveTextContent(coach.sessionPlan.summary);
    for (const alert of coach.alerts) {
      expect(section).toHaveTextContent(alert.title);
    }
    expect(within(section).queryByText('100% progress')).not.toBeInTheDocument();
    expect(within(section).queryByText('Chunks done')).not.toBeInTheDocument();
  });

  it('tapping Coach headline/burnout opens its explanation sheet; Escape closes it', () => {
    const state = createInitialState();
    render(<CoachCard state={state} analytics={computeAnalytics(state)} onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Explain Coach · on-device' }));
    const dialog = screen.getByRole('dialog', { name: 'Explain: Coach · on-device' });
    expect(within(dialog).getByText(/not a chatbot/)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Explain Burnout risk' }));
    expect(screen.getByRole('dialog', { name: 'Explain: Burnout risk' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Explain Coach headline' }));
    expect(screen.getByRole('dialog', { name: 'Explain: Coach headline' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('corrupt coach memory in localStorage does not crash the card', () => {
    window.localStorage.setItem('gta6-coach-memory-v1', '{broken json');
    const state = createInitialState();
    render(<CoachCard state={state} analytics={computeAnalytics(state)} />);
    expect(screen.getByRole('region', { name: 'Coach' })).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* DeadlinePlanCard                                                    */
/* ------------------------------------------------------------------ */
const plan = (over: Partial<DeadlinePlan> = {}): DeadlinePlan => ({
  enabled: true,
  deadlineDate: '2027-01-03',
  hoursPerDay: 7,
  daysLeft: 6,
  overdue: false,
  remainingPercent: 82.5,
  remainingTrophies: 40,
  remainingPins: 12000,
  totalChunksRemaining: 240,
  percentPerDay: 13.75,
  trophiesPerDay: 7,
  pinsPerDay: 2000,
  chunksPerDay: 40,
  chunksPerHour: 6,
  phase: 'story',
  phaseLabel: 'Story push',
  warning: null,
  suggestedDeadlineDate: null,
  ...over,
});

const chunk = (label: string, gain = 0.42): FastChunk => ({
  task: {
    item: CHECKLIST_ITEMS[0],
    current: 0,
    remainingFraction: 1,
    remainingCount: CHECKLIST_ITEMS[0].requiredCount,
    gainPercent: gain,
    tags: [],
    primaryRegion: 'statewide',
    proximity: 1,
    linkedPin: null,
  } as FastChunk['task'],
  kind: 'story',
  chunkCount: 3,
  remainingCount: 10,
  targetCount: 13,
  gainPercent: gain,
  score: 1,
  reasons: [],
  label,
});

describe('DeadlinePlanCard', () => {
  it('renders nothing with no plan/computeFrom, and nothing when plan disabled', () => {
    const { container, rerender } = render(<DeadlinePlanCard />);
    expect(container).toBeEmptyDOMElement();
    rerender(<DeadlinePlanCard plan={plan({ enabled: false })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows deadline, days left, phase/hours/remaining and daily targets', () => {
    render(<DeadlinePlanCard plan={plan()} chunksDoneToday={10} gainToday={3.5} />);
    expect(screen.getByText(/Deadline Plan · 3 Jan 2027/)).toBeInTheDocument();
    expect(screen.getByText('6 days left')).toBeInTheDocument();
    expect(screen.getByText(/Story push · 7 h\/day · 82\.5% \+ 40 trophies to go/)).toBeInTheDocument();
    expect(screen.getByText('10/40')).toBeInTheDocument();
    expect(screen.getByText('chunks today')).toBeInTheDocument();
    expect(screen.getByText('+13.75%')).toBeInTheDocument();
    expect(screen.getByText('target today')).toBeInTheDocument();
    expect(screen.getByText('7/day')).toBeInTheDocument();
    expect(screen.getByText('trophies')).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('singular day label for daysLeft=1', () => {
    render(<DeadlinePlanCard plan={plan({ daysLeft: 1 })} />);
    expect(screen.getByText('1 day left')).toBeInTheDocument();
  });

  it('computeFrom builds a real plan from fresh state (deadline toggle on by default)', () => {
    const state = createInitialState();
    render(
      <DeadlinePlanCard computeFrom={{ state, analytics: computeAnalytics(state), tasks: [] }} />,
    );
    expect(screen.getByText(/Deadline Plan ·/)).toBeInTheDocument();
    expect(screen.getByText(/days? left/)).toBeInTheDocument();
  });

  it('computeFrom with deadline plan disabled in settings renders nothing', () => {
    const state = createInitialState();
    state.settings.deadlinePlanEnabled = false;
    const { container } = render(
      <DeadlinePlanCard computeFrom={{ state, analytics: computeAnalytics(state), tasks: [] }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('explicit plan prop wins over computeFrom', () => {
    const state = createInitialState();
    render(
      <DeadlinePlanCard
        plan={plan({ deadlineDate: '2027-02-14', daysLeft: 30 })}
        computeFrom={{ state, analytics: computeAnalytics(state), tasks: [] }}
      />,
    );
    expect(screen.getByText(/Deadline Plan · 14 Feb 2027/)).toBeInTheDocument();
    expect(screen.getByText('30 days left')).toBeInTheDocument();
  });

  it('warning banner shows for tight/overdue plans and explains itself', () => {
    render(
      <DeadlinePlanCard plan={plan({ overdue: true, warning: 'Deadline passed — extend it in Settings.' })} />,
    );
    expect(screen.getByText('Deadline passed — extend it in Settings.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/Deadline passed/);
    fireEvent.click(screen.getByRole('button', { name: 'Explain Deadline passed' }));
    expect(screen.getByRole('dialog', { name: 'Explain: Deadline passed' })).toBeInTheDocument();
  });

  it('no warning banner when warning is null', () => {
    render(<DeadlinePlanCard plan={plan()} />);
    expect(screen.queryByRole('button', { name: /Explain (Deadline passed|Very tight)/ })).not.toBeInTheDocument();
  });

  it("today's list renders numbered chunks with kind + gain; compact hides it; empty hides it", () => {
    const dayList = [chunk('Main Story Missions ×3'), chunk('Bank Jobs ×2', 0.18)];
    const { rerender } = render(<DeadlinePlanCard plan={plan()} dayList={dayList} />);
    expect(screen.getByText(/TODAY'S LIST · first 2 of 40 chunks/)).toBeInTheDocument();
    expect(screen.getByText('Main Story Missions ×3')).toBeInTheDocument();
    expect(screen.getByText('+0.42%')).toBeInTheDocument();
    expect(screen.getByText('+0.18%')).toBeInTheDocument();
    rerender(<DeadlinePlanCard plan={plan()} dayList={dayList} compact />);
    expect(screen.queryByText(/TODAY'S LIST/)).not.toBeInTheDocument();
    rerender(<DeadlinePlanCard plan={plan()} dayList={[]} />);
    expect(screen.queryByText(/TODAY'S LIST/)).not.toBeInTheDocument();
  });

  it('quota met → status reports target done; complete plan reports completion', () => {
    const { rerender } = render(
      <DeadlinePlanCard plan={plan()} chunksDoneToday={40} gainToday={13.75} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(/Today's target done/);
    rerender(
      <DeadlinePlanCard plan={plan({ remainingPercent: 0, remainingTrophies: 0, chunksPerDay: 0 })} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(/Platinum \+ 100% complete/);
  });

  it('no pace variant: embedded renders the full deadline card with no pace line', () => {
    const state = createInitialState();
    render(
      <DeadlinePlanCard
        embedded
        plan={plan()}
        computeFrom={{ state, analytics: computeAnalytics(state), tasks: [] }}
      />,
    );
    expect(screen.getByText(/Deadline Plan · 3 Jan 2027/)).toBeInTheDocument();
    expect(screen.getByText('6 days left')).toBeInTheDocument();
    expect(screen.queryByText(/Pace:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Ch 1 by/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Explain Chapter pace for your deadline' })).not.toBeInTheDocument();
  });

  it('overdue plan still renders the card (no pace-only empty state)', () => {
    const state = createInitialState();
    const { container } = render(
      <DeadlinePlanCard
        embedded
        plan={plan({ overdue: true, daysLeft: 0, warning: 'Deadline passed — extend it in Settings.' })}
        computeFrom={{ state, analytics: computeAnalytics(state), tasks: [] }}
      />,
    );
    expect(container).not.toBeEmptyDOMElement();
    expect(screen.getByText(/Deadline Plan ·/)).toBeInTheDocument();
    expect(screen.getByText('Deadline passed — extend it in Settings.')).toBeInTheDocument();
    expect(screen.queryByText(/Pace:/)).not.toBeInTheDocument();
  });

  it('escapes XSS in warning, phase label and day-list labels', () => {
    const { container } = render(
      <DeadlinePlanCard plan={plan({ warning: XSS, phaseLabel: XSS })} dayList={[chunk(XSS)]} />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img[onerror]')).toBeNull();
    expect(screen.getAllByText(XSS, { exact: false }).length).toBeGreaterThanOrEqual(3);
  });

  // BUG: src/components/coach/DeadlinePlanCard.tsx:23-28 — fmtDate does not
  // validate its input: a malformed deadlineDate renders "Invalid Date" in
  // the card header instead of a fallback.
  it('BUG DeadlinePlanCard: malformed deadlineDate does not render "Invalid Date"', () => {
    render(<DeadlinePlanCard plan={plan({ deadlineDate: 'not-a-date' })} />);
    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
  });

  // The pace variant is gone: a plan alone (no computeFrom) renders the
  // full deadline card, never a pace-only line or an invisible no-op.
  it('plan alone (no computeFrom) renders full card, no pace line', () => {
    render(<DeadlinePlanCard plan={plan()} />);
    expect(screen.getByText(/Deadline Plan · 3 Jan 2027/)).toBeInTheDocument();
    expect(screen.queryByText(/Pace:/)).not.toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* LegalView                                                           */
/* ------------------------------------------------------------------ */
describe('LegalView', () => {
  it('renders title, legal version, app version and every policy section heading', () => {
    render(<LegalView />);
    expect(screen.getByRole('heading', { level: 2, name: 'About, FAQ, Policies & Attributions' })).toBeInTheDocument();
    expect(screen.getByText(/Version 2026-12-27 \(v1\.2\)/)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`App v${APP_VERSION.replace(/\./g, '\\.')}`))).toBeInTheDocument();
    for (const h of [
      'Unofficial Fan Disclaimer',
      'Attributions & Licences',
      'Privacy Policy',
      'Data Deletion',
      'Terms of Use',
      'About & FAQ',
      'Accessibility & Security',
    ]) {
      expect(screen.getByRole('heading', { level: 3, name: h })).toBeInTheDocument();
    }
  });

  it('states the unofficial-fan disclaimer and key privacy/terms facts', () => {
    render(<LegalView />);
    expect(screen.getByText(/not affiliated with, endorsed by, sponsored by, or connected to Rockstar Games/)).toBeInTheDocument();
    expect(screen.getByText(/When signed out, all progress stays strictly on your device/)).toBeInTheDocument();
    expect(screen.getByText(/We do not sell, rent, or share personal data/)).toBeInTheDocument();
    expect(screen.getByText(/provided "as is" without warranty/)).toBeInTheDocument();
    expect(screen.getAllByText(/CC BY 4\.0/).length).toBeGreaterThan(0);
  });

  it('data-deletion steps and FAQ answers are present', () => {
    render(<LegalView />);
    expect(screen.getByText(/Delete cloud save/)).toBeInTheDocument();
    expect(screen.getByText(/Clear Map Cache/)).toBeInTheDocument();
    expect(screen.getByText(/Sign out to clear your active session/)).toBeInTheDocument();
    expect(screen.getByText('Do I need to sign in?')).toBeInTheDocument();
    expect(screen.getByText(/55 trophies/)).toBeInTheDocument();
    expect(screen.getByText(/14,159 pins/)).toBeInTheDocument();
  });

  it('feedback/changelog links open safely in a new tab with encoded issue URLs', () => {
    render(<LegalView />);
    for (const name of ['Report a bug', 'Report a wrong pin', 'Suggest a feature']) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
      expect(link.getAttribute('rel')).toContain('noreferrer');
      expect(link.getAttribute('href')).toContain('/issues/new?title=');
      expect(link.getAttribute('href')).not.toContain(' ');
    }
    const changelog = screen.getByRole('link', { name: new RegExp(`Changelog · v${APP_VERSION.replace(/\./g, '\\.')}`) });
    expect(changelog.getAttribute('href')).toContain('CHANGELOG.md');
    expect(changelog).toHaveAttribute('target', '_blank');
    expect(changelog.getAttribute('rel')).toContain('noopener');
  });

  it('security.txt link points at the well-known path', () => {
    render(<LegalView />);
    expect(screen.getByRole('link', { name: '/.well-known/security.txt' }))
      .toHaveAttribute('href', '/.well-known/security.txt');
  });

  it('every section has an explain (?) button; Privacy explanation opens and Escape closes', () => {
    render(<LegalView />);
    for (const title of [
      'Legal version & date',
      'Policies, Disclaimers & Attributions',
      'Unofficial Fan Disclaimer',
      'Attributions & Licences',
      'Privacy Policy',
      'Data Deletion',
      'Terms of Use',
      'About & FAQ',
      'Accessibility & Security',
    ]) {
      expect(screen.getByRole('button', { name: `Explain ${title}` })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Explain Privacy Policy' }));
    const dialog = screen.getByRole('dialog', { name: 'Explain: Privacy Policy' });
    expect(within(dialog).getByText(/Nothing is sold/)).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('contains no injected/script markup and no javascript: links', () => {
    const { container } = render(<LegalView />);
    expect(container.querySelector('script')).toBeNull();
    for (const a of container.querySelectorAll('a')) {
      expect(a.getAttribute('href') ?? '').not.toMatch(/^javascript:/i);
    }
  });
});
