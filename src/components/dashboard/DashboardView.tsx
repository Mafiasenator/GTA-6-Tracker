/*
 * ============================================================================
 * FILE: src/components/dashboard/DashboardView.tsx — Liquid Glass Overview
 * ============================================================================
 */
import { lazy, Suspense, useMemo, useState } from 'react';
import {
  ArrowRight,
  Compass,
  Layers,
  Map as MapIcon,
  Save,
  Share2,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { CHAPTER_MAP, CHAPTERS } from '../../data/chapters';
import { CHECKLIST_ITEMS } from '../../data/checklist';
import { MANUAL_SAVE_PLAN } from '../../data/missables';
import { TROPHIES } from '../../data/trophies';
import type { ChapterId, JournalEntry, NavSection, TrackerState } from '../../types';
import { GRADE_META } from '../../utils/format';
import { PLATINUM_TROPHY_ID, type TrackerAnalytics } from '../../utils/progress';
import { ShareSheet } from '../common/ShareSheet';
import { isPlatinumFocus, platinumStats } from '../../utils/focus';
import { ScrollReveal, useScrollMetrics } from '../common/ScrollReveal';
import { LiquidProgressRing } from '../ui/LiquidGlass';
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
  onNotify,
  onAddJournal,
  onDeleteJournal,
  onJumpToGuide,
  isLocalOnly = false,
}: DashboardViewProps) {
  const currentChapter = CHAPTER_MAP[state.settings.currentChapter];
  const { scrollY } = useScrollMetrics();
  const [shareOpen, setShareOpen] = useState(false);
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
                onClick={() => setShareOpen(true)}
                className="glass-pill inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-11 text-xs font-semibold"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
              <ExplainInfoButton explanation={{
                title: 'Hero shortcuts',
                meaning: 'Continue 100% opens the checklist, Open Map opens the Leonida map, Fast gives you one small task at a time, and Share opens the one share sheet (progress card or session recap).',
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

      <section className="glass-card flex items-center gap-4 p-5" aria-label="Do this next">
        <Explainable className="shrink-0 rounded-full" explanation={{
          title: 'Big completion ring',
          meaning: `Your Story 100% completion at a glance: ${analytics.story100WeightedPercent.toFixed(1)}%. The ring fills as you tick goals.`,
          action: 'Nothing to tap on the ring. Start the chunk beside it.',
        }}>
          <LiquidProgressRing percent={analytics.story100WeightedPercent} size={128} strokeWidth={11}
            strokeColor="var(--accent-tertiary)" label={`${analytics.story100WeightedPercent.toFixed(1)}%`} sublabel="story 100%" />
        </Explainable>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-center gap-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent-primary-ink)]">Do this next</span>
            <ExplainInfoButton className="-my-2" explanation={{
              title: 'Do this next',
              meaning: nextChunkPreview
                ? `The one next step: ${nextChunkPreview.label}, worth +${nextChunkPreview.gainPercent.toFixed(2)}%. Fast, Platinum focus, Deadline Plan and Coach all feed this single pick invisibly.`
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
          {isPlatinumFocus(state) && (() => { const ps = platinumStats(state); return (
            <p className="text-xs font-semibold tabular-nums text-[var(--text-muted)]">
              Platinum focus · {ps.percent.toFixed(1)}% · {ps.remaining} trophies left
            </p> ); })()}
          <button type="button" onClick={() => onNavigate('fast')}
            className="glass-primary inline-flex min-h-11 items-center gap-1.5 px-4 text-sm font-bold">
            <Zap className="h-4 w-4" /> Start chunk
          </button>
          {almostThereTrophies.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1" aria-label="Almost there">
              <span className="w-full text-[11px] font-semibold text-[var(--text-muted)]">Almost there</span>
              {almostThereTrophies.map(({ trophy, cur, target, left }) => (
                <button key={trophy.id} type="button" onClick={() => onJumpToTrophy(trophy.id)}
                  className="min-h-11 rounded-full glass-pill px-3 text-xs font-semibold tabular-nums">
                  🏆 {trophy.name} · {cur}/{target} ({left} left)
                </button>
              ))}
            </div>
          )}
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

      <section className="glass-card space-y-4 p-5" aria-label="Pacing">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold tracking-tight">Pacing</h2>
          <ExplainInfoButton className="-my-2" explanation={{
            title: 'Pacing',
            meaning: 'One place for how much today: your daily goal and streak, the Deadline Plan target, and Coach burnout advice. Fast keeps only mood and shuffle controls.',
            action: 'Follow the daily target, or stop guilt-free when the goal is done.',
          }} />
        </div>
        <Explainable className="flex w-full items-center gap-4" explanation={{
          title: 'Daily goal & streak',
          meaning: `A gentle goal: tick ${daily.goal} things a day. Today: ${daily.todayTicks}/${daily.goal}. Streak: ${daily.streak} day${daily.streak === 1 ? '' : 's'} in a row hitting the goal. Missing a day only resets the streak — no progress is ever lost.`,
          action: daily.doneToday ? 'Goal done today. Play more if you want, or stop guilt-free.' : 'Start the chunk above and finish a chunk or two.',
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
        <Suspense fallback={null}>
          <DeadlinePlanCard embedded computeFrom={{ state, analytics, tasks: fastTasks }}
            chunksDoneToday={todayPlan.chunks} gainToday={todayPlan.gain} compact />
        </Suspense>
        <Suspense fallback={null}><CoachCard embedded state={state} analytics={analytics} /></Suspense>
      </section>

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

          <button type="button" onClick={() => onNavigate('guides')}
            className="glass-card flex min-h-11 w-full items-center gap-3 p-4 text-left" aria-label="Save Strategy in Guides">
            <Save className="h-5 w-5 shrink-0 text-[var(--accent-secondary-ink)]" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold">Save Strategy</span>
              <span className="block text-xs text-[var(--text-muted)] tabular-nums">
                {state.settings.manualSavesCreated.length} / {MANUAL_SAVE_PLAN.length} manual saves · full plan in Guides → Saves
              </span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          </button>
        </section>
      </ScrollReveal>

      {/* Trophy Grade Breakdown */}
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

        </section>
      </ScrollReveal>

      {/* Journal notes & history (merged from former Journal section; data unchanged) */}
      <div id="journal-notes" className="scroll-mt-24">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold tracking-tight">Journal — photos &amp; free notes</h2>
          <ExplainInfoButton className="-my-2" explanation={{
            title: 'Journal — photos & free notes',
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
      <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} state={state} analytics={analytics}
        handleName={handleName} county={currentChapter.location} onNotify={onNotify} />
    </div>
  );
}
