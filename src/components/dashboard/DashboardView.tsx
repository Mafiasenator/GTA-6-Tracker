/*
 * ============================================================================
 * FILE: src/components/dashboard/DashboardView.tsx — Liquid Glass Overview
 * ============================================================================
 */
import { lazy, Suspense, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Layers,
  Map as MapIcon,
  RefreshCw,
  Save,
  Share2,
  Sparkles,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { CHAPTER_MAP, CHAPTERS } from '../../data/chapters';
import { CHECKLIST_ITEMS } from '../../data/checklist';
import { MANUAL_SAVE_PLAN } from '../../data/missables';
import { findPinIdForChecklist } from '../../data/pinLinks';
import { TROPHIES } from '../../data/trophies';
import type { ChapterId, JournalEntry, NavSection, TrackerState } from '../../types';
import { formatRelativeTime, GRADE_META } from '../../utils/format';
import { getChecklistItemFraction, PLATINUM_TROPHY_ID, type TrackerAnalytics } from '../../utils/progress';
import { shareOrDownloadProgressCard } from '../../utils/shareCard';
import { isPlatinumFocus, platinumStats } from '../../utils/focus';
import { GlassBadge } from '../common/GlassBadge';
import { ScrollReveal, useScrollMetrics } from '../common/ScrollReveal';
import { LiquidProgressRing, triggerHaptic } from '../ui/LiquidGlass';
import { JournalView } from '../journal/JournalView';
import { dailySeed } from '../../utils/fastScheduler';

const DeadlinePlanCard = lazy(() =>
  import('../coach/DeadlinePlanCard').then((m) => ({ default: m.DeadlinePlanCard })),
);
const CoachCard = lazy(() =>
  import('../coach/CoachCard').then((m) => ({ default: m.CoachCard })),
);
import { Explainable, ExplainInfoButton } from '../common/Explain';
import { dailyGoalState, loadDailyActivity } from '../../utils/dailyGoal';
import { characterSummary, dailyChallenge, missableWarnings, moneySummary, nearlyDoneItems, trophyProximity } from '../../utils/playPlus';
import { backupReminderDue, chapterRoadmap } from '../../utils/nextPack';
import { buildFastTaskQueue } from '../../utils/fastQueue';
import { pickNextChunk } from '../../utils/fastScheduler';

interface DashboardViewProps {
  state: TrackerState;
  analytics: TrackerAnalytics;
  isHydrating?: boolean;
  handleName?: string;
  onNavigate: (section: NavSection) => void;
  onChangeChapter: (ch: ChapterId) => void;
  onJumpToChecklist: (id: string) => void;
  onJumpToTrophy: (id: string) => void;
  onToggleChecklistComplete?: (id: string) => void;
  onShowOnMap?: (pinId: string) => void;
  onNotify?: (title: string, detail?: string, tone?: 'info' | 'success' | 'warning') => void;
  onAddJournal: (entry: Omit<JournalEntry, 'id' | 'createdAt'>) => void;
  onDeleteJournal: (id: string) => void;
  onJumpToGuide: (guideId: string, track: 'story_100' | 'platinum') => void;
  isLocalOnly?: boolean;
}

export function DashboardView({
  state,
  analytics,
  isHydrating = false,
  handleName,
  onNavigate,
  onChangeChapter,
  onJumpToChecklist,
  onJumpToTrophy,
  onToggleChecklistComplete,
  onShowOnMap,
  onNotify,
  onAddJournal,
  onDeleteJournal,
  onJumpToGuide,
  isLocalOnly = false,
}: DashboardViewProps) {
  const currentChapter = CHAPTER_MAP[state.settings.currentChapter];
  const recentHistory = state.history.slice(0, 6);
  const { scrollY } = useScrollMetrics();
  const [nbtIndex, setNbtIndex] = useState(0);
  const [sharingCard, setSharingCard] = useState(false);
  const daily = dailyGoalState(loadDailyActivity());
  const [backupDismissed, setBackupDismissed] = useState(() => {
    try {
      const at = Number(window.localStorage.getItem('gta6-backup-reminder-dismissed') ?? 0);
      return Date.now() - at < 7 * 24 * 60 * 60 * 1000;
    } catch { return false; }
  });
  const showBackupReminder = !backupDismissed && backupReminderDue(state, { isLocalOnly });

  const fastTasks = useMemo(() => buildFastTaskQueue(CHECKLIST_ITEMS, state.checklist, [], {
      currentChapter: state.settings.currentChapter,
      currentRegion: state.fastCurrentRegion ?? 'Leonida Keys',
      countyFilter: 'all', categoryFilter: 'all',
      excludeCars: false, excludeHunting: false, excludeWeapons: false, excludeMainStory: false,
      currentChapterOnly: false, spoilerSafe: state.settings.spoilerFree,
      snoozedIds: new Set(state.snoozedTaskIds ?? []),
    }), [state.checklist, state.settings.currentChapter, state.settings.spoilerFree, state.fastCurrentRegion, state.snoozedTaskIds]);
  const nextChunkPreview = useMemo(
    () => pickNextChunk(fastTasks, { intensity: 'balanced', history: [], cooldownUntil: {}, recentSkips: [], step: 0 }),
    [fastTasks],
  );
  const todayPlan = (() => {
    try {
      const raw = window.localStorage.getItem('fast-coach-v1');
      const parsed = raw ? JSON.parse(raw) as { todayPlan?: { date: string; chunks: number; gain: number } } : null;
      return parsed?.todayPlan?.date === dailySeed() ? parsed.todayPlan : { chunks: 0, gain: 0 };
    } catch { return { chunks: 0, gain: 0 }; }
  })();

  const nextBestOptions = useMemo(() => {
    return CHECKLIST_ITEMS.filter((item) => !state.checklist[item.id]?.completed)
      .map((item) => {
        const cur = state.checklist[item.id]?.current ?? 0;
        const fracLeft = Math.max(0, 1 - getChecklistItemFraction(item, cur));
        const pctLeft = item.weightPercent * fracLeft;
        return { item, cur, pctLeft, pinId: findPinIdForChecklist(item.id) ?? null };
      })
      .sort((a, b) => b.pctLeft - a.pctLeft)
      .slice(0, 8);
  }, [state.checklist]);

  const activeNbt = nextBestOptions.length > 0 ? nextBestOptions[nbtIndex % nextBestOptions.length] : null;

  const almostThereTrophies = useMemo(() => {
    return TROPHIES.filter((t) => t.id !== PLATINUM_TROPHY_ID && !state.trophies[t.id]?.unlocked && (t.targetCount ?? 0) > 1)
      .map((t) => {
        const cur = state.trophies[t.id]?.currentCount ?? 0;
        const target = t.targetCount ?? 1;
        const left = Math.max(0, target - cur);
        return { trophy: t, cur, target, left, frac: cur / target };
      })
      .filter((x) => x.cur > 0)
      .sort((a, b) => a.left - b.left || b.frac - a.frac)
      .slice(0, 3);
  }, [state.trophies]);

  const handleShareCard = async () => {
    setSharingCard(true);
    try {
      const result = await shareOrDownloadProgressCard({
        analytics,
        regionsSwept: state.completedRegions.length,
        totalRegions: 7,
        handle: handleName,
        streak: daily.streak,
        county: currentChapter.location,
      });
      const ok = result !== 'failed';
      onNotify?.(
        ok ? 'Progress card ready' : 'Could not create card',
        ok ? '1080×1920 image saved for sharing.' : 'Please try again.',
        ok ? 'success' : 'warning'
      );
    } catch {
      onNotify?.('Could not create card', 'Please try again.', 'warning');
    } finally {
      setSharingCard(false);
    }
  };

  const parallaxY = Math.min(20, scrollY * 0.08);
  const heroScale = Math.max(0.975, 1 - scrollY * 0.00014);

  return (
    <div className="space-y-5">
      {/* Luminous Frosted Hero Card */}
      <section
        className="relative overflow-hidden rounded-[28px] p-6 sm:p-8 backdrop-blur-2xl animate-fade-up"
        style={{
          background: 'var(--hero-bg)',
          color: 'var(--hero-text)',
          border: '1px solid var(--hero-border)',
          boxShadow: 'var(--hero-shadow)',
          transform: `translate3d(0, ${parallaxY * 0.35}px, 0) scale(${heroScale})`,
          transformOrigin: 'center top',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: 'var(--hero-glow)' }}
        />

        <div className="relative z-10 flex flex-col justify-between gap-5">
          <div className="space-y-3 max-w-xl">
            <Explainable
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
              explanation={{
                title: 'Current chapter',
                meaning: `You told the tracker you are in ${currentChapter.name} (${currentChapter.location}). It uses this for save advice and to avoid suggesting things you cannot reach yet.`,
                action: 'Change it in the Current Chapter card further down when you move on in the story.',
              }}
            >
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1"
                style={{
                  background: 'var(--hero-chip-bg)',
                  border: '1px solid var(--hero-chip-border)',
                  color: 'var(--hero-chip-text)',
                }}
              >
                <Compass className="h-3.5 w-3.5" />
                <span>{currentChapter.name} · {currentChapter.location}</span>
              </span>
            </Explainable>

            <h2 className="font-display text-[28px] sm:text-[38px] font-bold leading-[1.08] tracking-[-0.03em]">
              Road to <span style={{ color: 'var(--hero-accent)' }}>100% &amp; Platinum</span>
            </h2>

            <p className="text-[13px] sm:text-sm leading-relaxed" style={{ color: 'var(--hero-muted)' }}>
              {currentChapter.subtitle} — track every Story 100% goal, trophy, and Leonida discovery with instant cloud sync.
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                onClick={() => onNavigate('checklist')}
                className="glass-primary inline-flex items-center gap-1.5 px-5 py-2.5 min-h-11 text-xs sm:text-sm"
              >
                Continue 100%
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => onNavigate('map')}
                className="glass-pill inline-flex items-center gap-1.5 px-4 py-2.5 min-h-11 text-xs font-semibold"
              >
                <MapIcon className="h-3.5 w-3.5 text-[var(--accent-secondary-ink)]" />
                Open Map
              </button>
              <button
                onClick={() => onNavigate('fast')}
                className="glass-pill inline-flex items-center gap-1.5 px-4 py-2.5 min-h-11 text-xs font-semibold"
              >
                <TrendingUp className="h-3.5 w-3.5" />
                Fast
              </button>
              <button
                onClick={() => void handleShareCard()}
                disabled={sharingCard}
                className="glass-pill inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-11 text-xs font-semibold disabled:opacity-60"
              >
                <Share2 className="h-3.5 w-3.5" />
                {sharingCard ? 'Saving…' : 'Share'}
              </button>
              <ExplainInfoButton explanation={{
                title: 'Hero shortcuts',
                meaning: 'Continue 100% opens the checklist, Open Map opens the Leonida map, Fast gives you one small task at a time, and Share makes a progress picture you can post or send.',
                action: 'Not sure where to start? Use Fast — it picks for you.',
              }} />
            </div>
          </div>

          {/* Two-up Glass Summary Readouts */}
          <div className="grid grid-cols-2 gap-3 shrink-0">
            <div className="relative">
            <button
              onClick={() => onNavigate('checklist')}
              className="h-full w-full rounded-2xl p-4 text-left transition-transform duration-200 active:scale-[0.97] min-w-[140px] backdrop-blur-xl"
              style={{
                background: 'var(--hero-stat-a-bg)',
                border: '1px solid var(--hero-stat-a-border)',
              }}
            >
              <div className="text-[11px] font-semibold" style={{ color: 'var(--hero-red)' }}>
                Story 100%
              </div>
              {isHydrating ? (
                <>
                  <div className="mt-2 hud-skeleton h-8 w-20" />
                  <div className="mt-1.5 hud-skeleton h-3 w-16" />
                </>
              ) : (
                <>
                  <div className="mt-1 text-3xl sm:text-4xl font-bold tabular-nums tracking-tight" style={{ color: 'var(--hero-text)' }}>
                    {analytics.story100WeightedPercent.toFixed(1)}%
                  </div>
                  <div className="mt-0.5 text-[11px] tabular-nums font-medium" style={{ color: 'var(--hero-muted)' }}>
                    {analytics.story100ItemsCompleted} of {analytics.story100ItemsTotal} done
                  </div>
                </>
              )}
            </button>
            <span className="absolute -bottom-1 -right-1"><ExplainInfoButton explanation={{
              title: 'Story 100% (hero)',
              meaning: `Your official-style completion: ${analytics.story100WeightedPercent.toFixed(1)}%, with ${analytics.story100ItemsCompleted} of ${analytics.story100ItemsTotal} goals fully done. Story counts 77%, world 20%, discovery 3%.`,
              action: 'Tap the card to open the 100% checklist.',
            }} /></span>
            </div>

            <div className="relative">
            <button
              onClick={() => onNavigate('trophies')}
              className="h-full w-full rounded-2xl p-4 text-left transition-transform duration-200 active:scale-[0.97] min-w-[140px] backdrop-blur-xl"
              style={{
                background: 'var(--hero-stat-b-bg)',
                border: '1px solid var(--hero-stat-b-border)',
              }}
            >
              <div className="text-[11px] font-semibold" style={{ color: 'var(--hero-secondary)' }}>
                Trophies
              </div>
              {isHydrating ? (
                <>
                  <div className="mt-2 hud-skeleton h-8 w-16" />
                  <div className="mt-1.5 hud-skeleton h-3 w-14" />
                </>
              ) : (
                <>
                  <div className="mt-1 text-3xl sm:text-4xl font-bold tabular-nums tracking-tight" style={{ color: 'var(--hero-text)' }}>
                    {analytics.trophiesUnlocked}
                    <span className="text-lg font-medium opacity-60">/{analytics.trophiesTotal}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] tabular-nums font-medium" style={{ color: 'var(--hero-muted)' }}>
                    {analytics.platinumUnlocked ? 'Platinum earned' : `${analytics.nonPlatinumTotal - analytics.nonPlatinumUnlocked} remaining`}
                  </div>
                </>
              )}
            </button>
            <span className="absolute -bottom-1 -right-1"><ExplainInfoButton explanation={{
              title: 'Trophies (hero)',
              meaning: `${analytics.trophiesUnlocked} of ${analytics.trophiesTotal} trophies unlocked. Platinum is the last one and unlocks automatically when the other 54 are done.`,
              action: 'Tap the card to open the Trophy tab.',
            }} /></span>
            </div>
          </div>
        </div>
      </section>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onNavigate('fast')}
          className="glass-primary flex min-h-[56px] min-w-0 flex-1 items-center justify-center gap-2 px-5 text-base font-bold active:scale-[0.99] transition"
        >
          <Zap className="h-5 w-5" /> What do I do now?
        </button>
        <ExplainInfoButton explanation={{
          title: 'What do I do now?',
          meaning: 'Opens Fast, which picks one small, worthwhile task for you and mixes task types so you never grind one thing.',
          action: 'Tap it whenever you sit down to play and do not know where to start.',
        }} />
      </div>

      <section className="glass-card flex items-center gap-4 p-5" aria-label="Completion and next chunk">
        <Explainable className="shrink-0 rounded-full" explanation={{
          title: 'Big completion ring',
          meaning: `Your Story 100% completion at a glance: ${analytics.story100WeightedPercent.toFixed(1)}%. The ring fills as you tick goals.`,
          action: 'Nothing to tap on the ring. Use the next chunk beside it, or open Fast.',
        }}>
          <LiquidProgressRing percent={analytics.story100WeightedPercent} size={128} strokeWidth={11}
            strokeColor="var(--accent-tertiary)" label={`${analytics.story100WeightedPercent.toFixed(1)}%`} sublabel="story 100%" />
        </Explainable>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-primary-ink)]">Next chunk</span>
            <ExplainInfoButton className="-my-2" explanation={{
              title: 'Next chunk preview',
              meaning: nextChunkPreview
                ? `Fast would give you this next: ${nextChunkPreview.label}, worth +${nextChunkPreview.gainPercent.toFixed(2)}%. It can change with your Fast filters, skips and parked categories.`
                : 'Everything is done or snoozed, so Fast has no next chunk right now.',
              action: 'Tap Start chunk to open Fast and do it.',
            }} />
          </div>
          <p className="text-base font-bold leading-snug tracking-tight">
            {nextChunkPreview ? nextChunkPreview.label : 'Queue clear — nice work!'}
          </p>
          {nextChunkPreview && (
            <p className="text-xs font-semibold tabular-nums text-[var(--text-muted)]">
              +{nextChunkPreview.gainPercent.toFixed(2)}% · {nextChunkPreview.task.primaryRegion}
            </p>
          )}
          <button type="button" onClick={() => onNavigate('fast')}
            className="glass-primary inline-flex min-h-11 items-center gap-1.5 px-4 text-sm font-bold">
            <Zap className="h-4 w-4" /> Start chunk
          </button>
        </div>
      </section>

      {(() => { const doneCount = Math.min(80, Math.max(state.checklist['challenges']?.subChecked?.length ?? 0, state.checklist['challenges']?.current ?? 0));
          const cp = { done: doneCount, total: 80, trophyDone: doneCount >= 50, hundredDone: doneCount >= 70, toTrophy: Math.max(0, 50 - doneCount), toHundred: Math.max(0, 70 - doneCount) }; return (
        <button type="button" onClick={() => onJumpToChecklist('challenges')}
          className="glass-card flex w-full items-center gap-4 p-4 text-left" aria-label="Challenges progress">
          <Trophy className="h-6 w-6 shrink-0 text-amber-500" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-[var(--accent-primary-ink)]">Challenges</span>
            <span className="block text-base font-bold tracking-tight tabular-nums">{cp.done} / {cp.total} done</span>
            <span className="block text-xs text-[var(--text-muted)]">
              {cp.hundredDone ? '100% target reached ✓' : cp.trophyDone ? `Trophy target reached · ${cp.toHundred} more for 100%` : `${cp.toTrophy} to “One Last Thing” trophy · ${cp.toHundred} to 100%`}
            </span>
          </span>
          <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
        </button> ); })()}

      <div className="grid grid-cols-1 gap-4">
        <Explainable className="glass-card flex w-full items-center gap-4 p-4" explanation={{
          title: 'Daily goal & streak',
          meaning: `A gentle goal: tick ${daily.goal} things a day. Today: ${daily.todayTicks}/${daily.goal}. Streak: ${daily.streak} day${daily.streak === 1 ? '' : 's'} in a row hitting the goal. Missing a day only resets the streak — no progress is ever lost.`,
          action: daily.doneToday ? 'Goal done today. Play more if you want, or stop guilt-free.' : 'Tap “What do I do now?” and finish a chunk or two.',
        }}>
          <LiquidProgressRing percent={daily.percent} size={64} strokeWidth={7} label={`${daily.todayTicks}/${daily.goal}`} sublabel="today" />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-[var(--accent-primary-ink)]">Daily goal</span>
            <span className="block text-base font-bold tracking-tight">
              {daily.doneToday ? 'Done today — nice' : `${daily.goal - daily.todayTicks} tick${daily.goal - daily.todayTicks === 1 ? '' : 's'} to go today`}
            </span>
            <span className="block text-xs text-[var(--text-muted)]">
              {daily.streak > 0 ? `${daily.streak}-day streak · gentle, no punishment for missing a day` : 'Tick 3 things to start a streak'}
            </span>
          </span>
        </Explainable>

        {showBackupReminder && (
          <div className="glass-card flex items-center gap-3 p-4" role="note" aria-label="Backup reminder">
            <Save className="h-5 w-5 shrink-0 text-[var(--accent-secondary-ink)]" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold">Progress is only on this device</div>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                {state.settings.lastExportedAt ? 'Your last backup export is over a week old.' : 'You have not exported a backup yet.'} Sign in to sync, or export a backup file in Settings.
              </p>
            </div>
            <ExplainInfoButton className="-mx-1" explanation={{
              title: 'Backup reminder',
              meaning: 'Your progress is only in this browser and your last backup export is old or missing. Clearing browser data or losing the phone would erase it.',
              action: 'Tap Back up to sign in for cloud sync or export a backup file. Later hides this for a week.',
            }} />
            <button type="button" onClick={() => onNavigate('settings')} className="glass-pill min-h-11 shrink-0 px-3.5 text-xs font-bold">Back up</button>
            <button type="button" aria-label="Dismiss backup reminder for a week"
              onClick={() => {
                try { window.localStorage.setItem('gta6-backup-reminder-dismissed', String(Date.now())); } catch { /* ignore */ }
                setBackupDismissed(true);
              }}
              className="glass-pill min-h-11 shrink-0 px-3 text-xs font-bold">Later</button>
          </div>
        )}
      </div>

      {isPlatinumFocus(state) && (() => {
        const ps = platinumStats(state);
        return (
          <section className="glass-card p-5 space-y-3" aria-label="Platinum focus">
            <div className="flex items-center justify-between gap-3">
              <Explainable className="min-w-0" explanation={{
                title: 'Platinum focus',
                meaning: `The whole app is prioritising trophies: ${ps.percent.toFixed(1)}% there, ${ps.remaining} trophies left. Progress is shared with 100% mode.`,
                action: '“Trophy roadmap” opens trophies in safe order; “Next trophy chunk” opens Fast for one trophy task. Turn Platinum focus off anytime in Settings.',
              }}>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-secondary-ink)]">Platinum focus</div>
                <div className="text-2xl font-bold tabular-nums">{ps.percent.toFixed(1)}% <span className="text-sm font-medium text-[var(--text-muted)]">· {ps.remaining} trophies left</span></div>
                {ps.missableRemaining > 0 && (
                  <div className="text-xs text-[var(--text-muted)] tabular-nums">⚠ {ps.missableRemaining} missable-risk trophies remaining</div>
                )}
              </Explainable>
              <Trophy className="h-8 w-8 shrink-0 text-[var(--accent-secondary-ink)]" />
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
              <div className="h-full rounded-full bg-[var(--accent-secondary)] transition-all" style={{ width: `${ps.percent}%` }} />
            </div>
            <div className="flex gap-2">
              <button onClick={() => onNavigate('trophies')} className="glass-primary min-h-11 min-w-0 flex-1 whitespace-nowrap px-3 text-sm font-bold">Trophy roadmap</button>
              <button onClick={() => onNavigate('fast')} className="glass-pill min-h-11 min-w-0 flex-1 whitespace-nowrap px-3 text-sm font-bold">Next trophy chunk</button>
            </div>
          </section>
        );
      })()}

      <Suspense fallback={null}>
        <DeadlinePlanCard computeFrom={{ state, analytics, tasks: fastTasks }}
          chunksDoneToday={todayPlan.chunks} gainToday={todayPlan.gain} compact />
      </Suspense>

      <Suspense fallback={null}><CoachCard state={state} analytics={analytics} onNavigate={onNavigate} /></Suspense>


      {(() => {
        const challenge = dailyChallenge(state);
        const hunt = nearlyDoneItems(state, 3);
        const money = moneySummary(state);
        const chars = characterSummary(state);
        const warnings = missableWarnings(state, 2);
        const trophiesNear = trophyProximity(state, 2);
        return (
          <section className="glass-card p-4 space-y-3" aria-label="Today in Leonida">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold tracking-tight">Today in Leonida</h2>
              <ExplainInfoButton className="-my-2" explanation={{
                title: 'Today in Leonida',
                meaning: 'A daily fun challenge, things nearly finished, money progress, Lucia/Jason grouping, missable warnings and trophies close to unlocking. All from your saved progress.',
                action: 'Tap any row to jump to it. Nothing here ticks anything by itself.',
              }} />
            </div>
            <div className="block w-full rounded-2xl glass-well px-3.5 py-3 text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary-ink)]">Daily challenge</span>
                <ExplainInfoButton className="-my-2 -mr-2" explanation={{
                  title: 'Daily fun challenge',
                  meaning: `Today: ${challenge.fun}${challenge.item ? ` Tracker pick: ${challenge.item.name}.` : ''} It changes daily and is just for fun.`,
                  action: challenge.item ? 'Tap Tracker pick to open it, or just do the fun bit in game.' : 'Do it in game for fun.',
                }} />
              </div>
              <span className="mt-1 block text-sm font-semibold">{challenge.fun}</span>
              {challenge.item && (
                <button type="button" onClick={() => onJumpToChecklist(challenge.item!.id)} className="mt-1 min-h-11 text-left text-xs font-semibold text-[var(--accent-secondary-ink)]">
                  Tracker pick: {challenge.item.name} →
                </button>
              )}
            </div>
            {warnings.map((m) => (
              <div key={m.id} className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs">
                <span className="font-bold text-amber-700 dark:text-amber-300">⚠ Missable: </span>{m.title}
              </div>
            ))}
            {hunt.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Finish-it hunt</div>
                {hunt.map(({ item, remaining }) => (
                  <button key={item.id} type="button" onClick={() => onJumpToChecklist(item.id)}
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl glass-well px-3.5 text-left text-xs font-semibold">
                    <span className="min-w-0 truncate">{item.name}</span>
                    <span className="shrink-0 text-[var(--accent-primary-ink)]">{remaining === 1 ? 'Only 1 left!' : `${remaining} left`}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <Explainable className="glass-well rounded-2xl px-3 py-2.5 w-full" explanation={{
                title: 'Money tracker',
                meaning: `Fencing/laundering progress from your checklist: $${money.fenced.toLocaleString()} of $${money.fenceTarget.toLocaleString()} fenced, ${money.done}/${money.total} money requirements done. Property data is not in the tracker yet, so no property income is guessed.`,
                action: 'Tick fencing/laundering in 100% or Fast and this updates.',
              }}>
                <span className="block text-[10px] font-semibold text-[var(--text-muted)]">Money fenced</span>
                <span className="block text-sm font-bold tabular-nums">${money.fenced.toLocaleString()}</span>
                <span className="block text-[var(--text-muted)]">of ${money.fenceTarget.toLocaleString()} · {money.done}/{money.total} done</span>
              </Explainable>
              <Explainable className="glass-well rounded-2xl px-3 py-2.5 w-full" explanation={{
                title: 'Lucia / Jason',
                meaning: 'Grouped only where tracker text explicitly names Lucia or Jason; everything else is Both/Any, so nothing is guessed.',
                action: 'Use the character filter in 100% to see each list.',
              }}>
                <span className="block text-[10px] font-semibold text-[var(--text-muted)]">Lucia / Jason</span>
                <span className="block text-sm font-bold tabular-nums">{chars.lucia.done}/{chars.lucia.total} · {chars.jason.done}/{chars.jason.total}</span>
                <span className="block text-[var(--text-muted)]">Both/any {chars.both.done + chars.any.done}/{chars.both.total + chars.any.total}</span>
              </Explainable>
            </div>
            {trophiesNear.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {trophiesNear.map((t) => (
                  <button key={t.trophyId} type="button" onClick={() => onJumpToTrophy(t.trophyId)}
                    className="min-h-11 rounded-full glass-pill px-3 text-xs font-semibold">
                    🏆 {t.name} · {t.remaining} step{t.remaining === 1 ? '' : 's'} away
                  </button>
                ))}
              </div>
            )}
          </section>
        );
      })()}

      {/* Next Best Thing */}
      {activeNbt && (
        <ScrollReveal>
          <section className="grid grid-cols-1 gap-4">
            <div className="lg:col-span-2 glass-card p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary-ink)]">
                    <Zap className="h-3.5 w-3.5" /> Up Next · Best Value
                  </div>
                  <h3 className="mt-1 text-lg sm:text-xl font-bold tracking-tight truncate">
                    {activeNbt.item.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                    {activeNbt.item.oneLiner}
                  </p>
                </div>
                <button
                  onClick={() => {
                    triggerHaptic('light');
                    setNbtIndex((i) => i + 1);
                  }}
                  className="glass-pill shrink-0 inline-flex min-h-11 items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
                  aria-label="Show next suggestion"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Next
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums text-[var(--text-muted)]">
                <ExplainInfoButton className="-my-2" explanation={{
                  title: 'Up Next · Best Value',
                  meaning: `This task gives +${activeNbt.pctLeft.toFixed(1)}% completion. “Weight” is how much of the 100% this requirement counts for. The count shows how far through it you are.`,
                  action: '“Next” shows another suggestion. “Mark Done” ticks the whole goal, “Details” opens it, “Map” shows its pins, and “Fast Coach” chunks it into small tasks.',
                }} />
                <GlassBadge tone="platinum">+{activeNbt.pctLeft.toFixed(1)}% weight</GlassBadge>
                <span>{activeNbt.item.regions[0] ?? 'Statewide'}</span>
                <span>·</span>
                <span>{activeNbt.cur}/{activeNbt.item.requiredCount.toLocaleString()}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onToggleChecklistComplete && (
                  <button
                    onClick={() => {
                      triggerHaptic('success');
                      onToggleChecklistComplete(activeNbt.item.id);
                    }}
                    className="glass-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs min-h-11"
                  >
                    <Check className="h-3.5 w-3.5" /> Mark Done
                  </button>
                )}
                <button
                  onClick={() => onJumpToChecklist(activeNbt.item.id)}
                  className="glass-pill inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold min-h-11"
                >
                  Details <ArrowRight className="h-3.5 w-3.5" />
                </button>
                {activeNbt.pinId && onShowOnMap && (
                  <button
                    onClick={() => onShowOnMap(activeNbt.pinId!)}
                    className="glass-pill inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold min-h-11"
                  >
                    <MapIcon className="h-3.5 w-3.5" /> Map
                  </button>
                )}
                <button
                  onClick={() => onNavigate('fast')}
                  className="glass-pill inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold min-h-11 ml-auto"
                >
                  Fast Coach
                </button>
              </div>
            </div>

            <div className="glass-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-[var(--accent-secondary-ink)]">Almost There</div>
                <ExplainInfoButton className="-my-2" explanation={{
                  title: 'Almost There',
                  meaning: 'Trophies you have started and are close to unlocking, fewest steps left first.',
                  action: 'Each row shows done/total and how many are left. Tap one to open it and see exactly what is left.',
                }} />
              </div>
              {almostThereTrophies.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Close to Unlocking
                  </div>
                  {almostThereTrophies.map(({ trophy, cur, target, left }) => (
                    <button
                      key={trophy.id}
                      onClick={() => onJumpToTrophy(trophy.id)}
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl glass-well px-3 py-2 text-left text-xs hover:bg-[var(--hover-btn-bg)] transition"
                    >
                      <span className="font-semibold truncate">{trophy.name}</span>
                      <span className="tabular-nums font-medium text-[var(--accent-primary-ink)] shrink-0">
                        {cur}/{target} ({left} left)
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        </ScrollReveal>
      )}

      {/* Three Separate Liquid Progress Rings */}
      <ScrollReveal>
        <section className="grid grid-cols-1 gap-4">
          <div className="relative">
          <button
            onClick={() => onNavigate('checklist')}
            className="glass-card bento-interactive flex w-full items-center gap-4 p-5 text-left group"
          >
            <LiquidProgressRing
              percent={analytics.story100WeightedPercent}
              strokeColor="var(--accent-tertiary)"
              size={84}
              strokeWidth={7}
              label={`${analytics.story100WeightedPercent.toFixed(1)}%`}
              sublabel="story"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[var(--accent-red-ink)]">
                Story 100%
              </div>
              <div className="mt-0.5 text-base font-bold tracking-tight">
                {analytics.story100ItemsCompleted} / {analytics.story100ItemsTotal} goals
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)] leading-snug">
                Weighted: Story 77% · World 20% · Discovery 3%.
              </p>
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-primary)] group-hover:translate-x-1 transition-transform">
                Open Checklist <ArrowRight className="h-3 w-3" />
              </span>
            </div>
          </button>
          <span className="absolute right-1 top-1"><ExplainInfoButton explanation={{ title: 'Story 100% ring', meaning: 'The ring is your weighted completion. Below it: goals fully done, and the weighting — Story 77%, World 20%, Discovery 3%.', action: 'Tap the card to open the 100% checklist.' }} /></span>
          </div>

          <div className="relative">
          <button
            onClick={() => onNavigate('trophies')}
            className="glass-card bento-interactive flex w-full items-center gap-4 p-5 text-left group"
          >
            <LiquidProgressRing
              percent={analytics.trophiesPercent}
              strokeColor="var(--accent-secondary)"
              size={84}
              strokeWidth={7}
              label={`${analytics.trophiesUnlocked}/${analytics.trophiesTotal}`}
              sublabel="trophies"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[var(--accent-secondary-ink)]">
                Platinum Hunt
              </div>
              <div className="mt-0.5 text-base font-bold tracking-tight">
                {analytics.platinumUnlocked ? 'Platinum Earned' : `${analytics.nonPlatinumTotal - analytics.nonPlatinumUnlocked} to Platinum`}
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)] leading-snug">
                {analytics.trophiesPercent.toFixed(1)}% unlocked · zero online trophies.
              </p>
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-primary)] group-hover:translate-x-1 transition-transform">
                Open Trophies <ArrowRight className="h-3 w-3" />
              </span>
            </div>
          </button>
          <span className="absolute right-1 top-1"><ExplainInfoButton explanation={{ title: 'Platinum Hunt ring', meaning: 'The ring is trophies unlocked out of 55. There are no online trophies, so Platinum is fully doable solo.', action: 'Tap the card to open the Trophy tab.' }} /></span>
          </div>

          <Explainable className="glass-card bento-interactive flex w-full items-center gap-4 p-5" explanation={{
            title: 'Overall Index',
            meaning: `A simple combined count: ${analytics.personalTrackerCompleted} of ${analytics.personalTrackerTotal} checklist and trophy entries done (${analytics.personalTrackerPercent}%). It is not the official game percentage.`,
            action: 'Use Story 100% for the game percentage and Trophies for Platinum. This is just a quick overall feel.',
          }}>
            <LiquidProgressRing
              percent={analytics.personalTrackerPercent}
              size={84}
              strokeWidth={7}
              label={`${analytics.personalTrackerPercent}%`}
              sublabel="combined"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[var(--accent-primary-ink)]">
                Overall Index
              </div>
              <div className="mt-0.5 text-base font-bold tracking-tight">
                {analytics.personalTrackerCompleted} / {analytics.personalTrackerTotal} entries
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)] leading-snug">
                Combined count across checklists &amp; trophies.
              </p>
              <div className="mt-2 flex items-center gap-1 text-xs text-[var(--text-muted)]">
                <Clock className="h-3 w-3 shrink-0" />
                Updated {formatRelativeTime(state.lastSavedAt)}
              </div>
            </div>
          </Explainable>
        </section>
      </ScrollReveal>

      {/* Active Chapter & Manual Save Plan */}
      <ScrollReveal delayMs={40}>
        <section className="grid grid-cols-1 gap-4">
          <div className="glass-card lg:col-span-3 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[var(--text-muted)]">
                  Current Chapter
                </div>
                <h2 className="mt-0.5 text-lg font-bold tracking-tight">
                  {currentChapter.name}: <span className="font-medium text-[var(--text-secondary)]">{currentChapter.subtitle}</span>
                </h2>
              </div>
              <div className="flex items-center">
              <select
                value={state.settings.currentChapter}
                onChange={(e) => onChangeChapter(Number(e.target.value) as ChapterId)}
                className="glass-pill min-h-11 px-3.5 py-2 text-xs font-semibold outline-none cursor-pointer"
                aria-label="Select current chapter"
              >
                {CHAPTERS.map((c) => (
                  <option key={c.id} value={c.id} className="bg-white dark:bg-slate-900">
                    {c.name} — {c.location}
                  </option>
                ))}
              </select>
              <ExplainInfoButton className="-mx-1" explanation={{
                title: 'Chapter selector',
                meaning: 'Tell the tracker which story chapter you are in. It adjusts save advice, missable warnings and what Fast suggests.',
                action: 'Tap and pick your chapter. It does not tick or untick anything.',
              }} />
              </div>
            </div>
            <Explainable className="mt-2.5 block w-full" explanation={{
              title: 'Save advice',
              meaning: 'Where to keep manual saves in this chapter so missable trophies and choices can be replayed instead of lost.',
              action: 'Follow it before big missions, and see the full 15-slot plan in Guides.',
            }}>
              <span className="block text-xs text-[var(--text-secondary)] leading-relaxed">{currentChapter.saveAdvice}</span>
            </Explainable>

            <div className="mt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">Chapter roadmap</span>
                <ExplainInfoButton className="-my-2" explanation={{
                  title: 'Chapter roadmap',
                  meaning: 'Your story journey, chapter by chapter. Each step shows checklist goals and trophies for that chapter and how many are done. The highlighted step is where you are now.',
                  action: 'Tap a chapter to tell the tracker you are there. It only changes advice and suggestions — it never ticks or unticks progress.',
                }} />
              </div>
              <ol className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6" aria-label="Chapter roadmap">
                {chapterRoadmap(state).map((step) => (
                  <li key={step.id}>
                    <button type="button" onClick={() => onChangeChapter(step.id as ChapterId)}
                      aria-current={step.status === 'current' ? 'step' : undefined}
                      aria-label={`${step.name}, ${step.location}, ${step.percent}% done${step.status === 'current' ? ', current chapter' : ''}`}
                      className={`min-h-11 w-full rounded-2xl border px-2 py-2 text-left transition active:scale-95 ${step.status === 'current' ? 'border-[var(--accent-primary)] bg-[var(--accent-soft-primary)]' : 'border-[var(--border-hairline)] glass-well'} ${step.status === 'upcoming' ? 'opacity-70' : ''}`}>
                      <span className="flex items-center justify-between text-[11px] font-bold">
                        <span>{step.id === 6 ? 'Post' : `Ch ${step.id}`}</span>
                        <span aria-hidden>{step.status === 'done' ? '✓' : step.status === 'current' ? '●' : '○'}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[10px] font-medium text-[var(--text-muted)]">{step.location}</span>
                      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                        <span className="block h-full rounded-full bg-[var(--accent-primary)]" style={{ width: `${step.percent}%` }} />
                      </span>
                      <span className="mt-1 block text-[10px] font-semibold tabular-nums text-[var(--text-muted)]">
                        {step.percent}% · {step.checklistDone + step.trophiesDone}/{step.checklistTotal + step.trophiesTotal}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              <Suspense fallback={null}>
                <DeadlinePlanCard variant="pace" computeFrom={{ state, analytics, tasks: fastTasks }} />
              </Suspense>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5">
              {analytics.story100GroupStats.map((g) => (
                <Explainable key={g.group} className="glass-well block w-full rounded-2xl p-3.5" explanation={{
                  title: g.group,
                  meaning: `${g.completed} of ${g.total} goals done in this group (${g.percent}%). Groups have different weights in the official 100%: Story counts most.`,
                  action: 'Open the 100% tab to tick goals in this group, or let Fast choose for you.',
                }}>
                  <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
                    <span className="truncate">{g.group}</span>
                    <span className="tabular-nums font-bold text-[var(--text-primary)]">{g.percent}%</span>
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${g.percent}%`, background: 'var(--accent-tertiary)' }}
                    />
                  </div>
                  <div className="mt-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                    {g.completed} / {g.total} done
                  </div>
                </Explainable>
              ))}
            </div>
          </div>

          <div className="glass-card lg:col-span-2 p-5 sm:p-6 flex flex-col">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Save className="h-4 w-4 text-[var(--accent-secondary-ink)]" />
                <h2 className="text-sm font-bold tracking-tight">Save Strategy</h2>
              </div>
              <div className="flex items-center">
              <ExplainInfoButton className="-my-2" explanation={{
                title: 'Save Strategy',
                meaning: 'A plan for using 15 manual save slots at key story moments, so missable trophies can be replayed. Each card below is a save slot range and when to save there; green means you already made that save.',
                action: 'Tap a card or View All for the full plan in Guides, and tick slots as you create them.',
              }} />
              <button
                onClick={() => onNavigate('guides')}
                className="min-h-11 text-xs font-semibold text-[var(--accent-primary-ink)] hover:underline"
              >
                View All
              </button>
              </div>
            </div>
            <Explainable className="mt-3 block w-full glass-well rounded-2xl p-3.5" explanation={{
              title: '15-Slot Milestones',
              meaning: `You have created ${state.settings.manualSavesCreated.length} of ${MANUAL_SAVE_PLAN.length} planned manual saves. Each one is a safety net before a point of no return.`,
              action: 'Open Guides to tick slots as you make the saves in game.',
            }}>
              <span className="flex items-center justify-between text-xs font-semibold">
                <span>15-Slot Milestones</span>
                <span className="tabular-nums text-[var(--accent-secondary-ink)]">
                  {state.settings.manualSavesCreated.length} / {MANUAL_SAVE_PLAN.length}
                </span>
              </span>
              <span className="mt-2 block h-1.5 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                <span
                  className="block h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, (state.settings.manualSavesCreated.length / MANUAL_SAVE_PLAN.length) * 100)}%`,
                    background: 'var(--accent-secondary)',
                  }}
                />
              </span>
            </Explainable>
            <div className="mt-3 space-y-2 flex-1">
              {MANUAL_SAVE_PLAN.slice(0, 2).map((slot) => (
                <button
                  key={slot.slotRange}
                  onClick={() => onNavigate('guides')}
                  className="min-h-11 w-full glass-well rounded-2xl p-3 text-left hover:bg-[var(--hover-btn-bg)] transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{slot.label}</span>
                    <GlassBadge tone={state.settings.manualSavesCreated.includes(slot.slotRange) ? 'success' : 'info'}>
                      {slot.slotRange}
                    </GlassBadge>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)] line-clamp-1">
                    {slot.whenToSave}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Trophy Grade Breakdown & Recommended Next */}
      <ScrollReveal delayMs={60}>
        <section className="grid grid-cols-1 gap-4">
          <div className="glass-card p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-500" />
                <h2 className="text-sm font-bold tracking-tight">Trophy Breakdown</h2>
              </div>
              <div className="flex items-center">
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                {analytics.hiddenUnlocked}/{analytics.hiddenTotal} hidden
              </span>
              <ExplainInfoButton className="-my-2 -mr-2" explanation={{
                title: 'Trophy Breakdown',
                meaning: `Trophies by grade: Platinum, Gold, Silver and Bronze, unlocked/total for each. “Hidden” counts trophies PlayStation keeps secret until unlocked (${analytics.hiddenUnlocked} of ${analytics.hiddenTotal} found).`,
                action: 'Tap a grade row for detail, or open the Trophy tab to filter by grade.',
              }} />
              </div>
            </div>
            <div className="mt-4 space-y-3">
              {analytics.gradeBreakdown.map((g) => {
                const meta = GRADE_META[g.grade];
                const pct = g.total > 0 ? Math.round((g.unlocked / g.total) * 100) : 0;
                return (
                  <Explainable key={g.grade} className="block w-full" explanation={{
                    title: `${meta.label} trophies`,
                    meaning: `${g.unlocked} of ${g.total} ${meta.label} trophies unlocked (${pct}%). Higher grades are rarer and usually harder; Platinum is the final one for earning all others.`,
                    action: 'Open the Trophy tab and tap this grade to see only these trophies.',
                  }}>
                    <span className="flex items-center justify-between text-xs mb-1.5">
                      <span className={`font-semibold ${meta.color}`}>{meta.label}</span>
                      <span className="tabular-nums font-semibold text-[var(--text-secondary)]">
                        {g.unlocked} / {g.total}
                      </span>
                    </span>
                    <span className="block h-2 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                      <span
                        className="block h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: meta.ring }}
                      />
                    </span>
                  </Explainable>
                );
              })}
            </div>
            <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between text-xs text-[var(--text-muted)]">
              <Explainable className="min-w-0" explanation={{
                title: 'Trophies that advance 100%',
                meaning: `${analytics.dualTrophyCount} trophies also count toward Story 100%, so doing them moves both goals at once.`,
                action: 'Prioritise these if you want Platinum and 100% together. Fast already favours them.',
              }}>
                <span className="flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary-ink)]" />
                  {analytics.dualTrophyCount} advance Story 100%
                </span>
              </Explainable>
              <button
                onClick={() => document.getElementById('journal-notes')?.scrollIntoView({ behavior: 'smooth' })}
                className="min-h-11 shrink-0 text-[var(--accent-primary-ink)] font-semibold hover:underline"
              >
                View all
              </button>
            </div>
          </div>

          <div className="glass-card p-5 sm:p-6 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-rose-500" />
              <h2 className="text-sm font-bold tracking-tight">Recommended Next</h2>
              <ExplainInfoButton className="ml-auto -my-2 -mr-2" explanation={{
                title: 'Recommended Next',
                meaning: 'One suggested 100% goal and one suggested trophy, picked from what you have left. Badges show the type and trophy grade; counts show your progress; the stage says when in the game to do it.',
                action: 'Tap a card to open it. Prefer smaller steps? Use Fast instead.',
              }} />
            </div>

            {analytics.recommendedChecklist && (
              <button
                onClick={() => onJumpToChecklist(analytics.recommendedChecklist!.id)}
                className="min-h-11 glass-well rounded-2xl p-4 text-left hover:bg-[var(--hover-btn-bg)] transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <GlassBadge tone="vice">Story 100%</GlassBadge>
                  <span className="text-xs text-[var(--text-muted)] tabular-nums">
                    {state.checklist[analytics.recommendedChecklist.id]?.current ?? 0} /{' '}
                    {analytics.recommendedChecklist.requiredCount.toLocaleString()}
                  </span>
                </div>
                <div className="mt-2 text-sm font-bold">{analytics.recommendedChecklist.name}</div>
                <p className="mt-0.5 text-xs text-[var(--text-muted)] line-clamp-2">
                  {analytics.recommendedChecklist.oneLiner}
                </p>
              </button>
            )}

            {analytics.recommendedTrophy && (
              <button
                onClick={() => onJumpToTrophy(analytics.recommendedTrophy!.id)}
                className="min-h-11 glass-well rounded-2xl p-4 text-left hover:bg-[var(--hover-btn-bg)] transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <GlassBadge tone="info">Trophy · {analytics.recommendedTrophy.grade}</GlassBadge>
                  <span className="text-xs text-[var(--text-muted)]">
                    {analytics.recommendedTrophy.recommendedStage}
                  </span>
                </div>
                <div className="mt-2 text-sm font-bold flex items-center gap-1.5">
                  <Award className="h-4 w-4 text-amber-500 shrink-0" />
                  {analytics.recommendedTrophy.name}
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-muted)] line-clamp-2">
                  {state.settings.spoilerFree && analytics.recommendedTrophy.hidden
                    ? 'Hidden trophy — open to reveal details.'
                    : analytics.recommendedTrophy.unlockExplanation}
                </p>
              </button>
            )}

            {!analytics.recommendedChecklist && !analytics.recommendedTrophy && (
              <Explainable className="block w-full glass-well rounded-2xl p-6 text-center" explanation={{
                title: 'Everything Completed',
                meaning: 'Story 100% and Platinum are both finished. There is nothing left to recommend.',
                action: 'Share your progress card from the top of Home, or just enjoy Leonida.',
              }}>
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
                <span className="mt-2 block text-sm font-bold">Everything Completed</span>
                <span className="mt-1 block text-xs text-[var(--text-muted)]">
                  Both Story 100% and Platinum are finished.
                </span>
              </Explainable>
            )}
          </div>
        </section>
      </ScrollReveal>

      {/* Recent Activity */}
      <ScrollReveal delayMs={60}>
        <section className="glass-card p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold tracking-tight">Recent Activity</h2>
            <div className="flex items-center">
            <ExplainInfoButton className="-my-2" explanation={{
              title: 'Recent Activity',
              meaning: 'The last things you ticked or unlocked, newest first, with how long ago. It is a log only — tapping a row explains it and changes nothing.',
              action: 'Tap View History to jump to your journal and full history below.',
            }} />
            <button
              onClick={() => document.getElementById('journal-notes')?.scrollIntoView({ behavior: 'smooth' })}
              className="min-h-11 text-xs font-semibold text-[var(--accent-primary-ink)] hover:underline"
            >
              View History
            </button>
            </div>
          </div>
          {recentHistory.length === 0 ? (
            <Explainable className="mt-3 block w-full glass-well rounded-2xl p-5 text-center text-xs text-[var(--text-muted)]" explanation={{
              title: 'No activity yet',
              meaning: 'Nothing has been ticked or unlocked yet, so there is no history to show.',
              action: 'Tap “What do I do now?”, finish a chunk, and it will appear here.',
            }}>
              No progress logged yet. Start checking off goals or unlocking trophies.
            </Explainable>
          ) : (
            <div className="mt-3 divide-y divide-[var(--border-hairline)]">
              {recentHistory.map((h) => (
                <Explainable key={h.id} className="flex w-full items-center justify-between gap-3 py-3" explanation={{
                  title: h.title,
                  meaning: `${h.detail} Logged ${formatRelativeTime(h.timestamp)}.`,
                  action: 'Nothing to do — this is just your history. Undo is in Fast if the last tick was a mistake.',
                }}>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold truncate">{h.title}</span>
                    <span className="mt-0.5 block text-xs text-[var(--text-muted)] truncate">{h.detail}</span>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] shrink-0 tabular-nums">
                    {formatRelativeTime(h.timestamp)}
                  </span>
                </Explainable>
              ))}
            </div>
          )}
        </section>
      </ScrollReveal>

      {/* Journal notes & history (merged from former Journal section; data unchanged) */}
      <div id="journal-notes" className="scroll-mt-24">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold tracking-tight">Journal &amp; Notes</h2>
          <ExplainInfoButton className="-my-2" explanation={{
            title: 'Journal & Notes',
            meaning: 'Your own notes and full progress history. Notes can link to a checklist goal, trophy or guide so you can jump back to it.',
            action: 'Add a note for save slots, locations or plans. Delete notes you no longer need.',
          }} />
        </div>
        <JournalView
          state={state}
          onAddJournal={onAddJournal}
          onDeleteJournal={onDeleteJournal}
          onJumpToChecklist={onJumpToChecklist}
          onJumpToTrophy={onJumpToTrophy}
          onJumpToGuide={onJumpToGuide}
        />
      </div>
    </div>
  );
}
