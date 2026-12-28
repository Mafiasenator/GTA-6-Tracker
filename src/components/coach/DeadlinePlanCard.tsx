import { AlertTriangle, CalendarClock, Target } from 'lucide-react';
import type { TrackerState } from '../../types';
import type { TrackerAnalytics } from '../../utils/progress';
import type { FastTaskEntry } from '../../utils/fastQueue';
import type { DeadlinePlan } from '../../utils/deadlinePlan';
import { chapterPace, computeDeadlinePlan, todayStatus } from '../../utils/deadlinePlan';
import type { FastChunk } from '../../utils/fastScheduler';
import { Explainable } from '../common/Explain';
import { GlassCard } from '../ui/LiquidGlass';

interface Props {
  plan?: DeadlinePlan;
  /** Compute the plan inside (keeps Dashboard's initial bundle lean via lazy). */
  computeFrom?: { state: TrackerState; analytics: TrackerAnalytics; tasks: FastTaskEntry[] };
  chunksDoneToday?: number;
  gainToday?: number;
  /** Today's mixed list (first chunks of the daily quota). */
  dayList?: FastChunk[];
  compact?: boolean;
  variant?: 'card' | 'pace';
}

function fmtDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!match) return 'date to set';
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(y, m - 1, d);
  // Reject impossible dates (e.g. 2027-02-31) that Date would roll over.
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    return 'date to set';
  }
  return date.toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

export function DeadlinePlanCard({ plan: planProp, computeFrom, chunksDoneToday = 0, gainToday = 0, dayList = [], compact = false, variant = 'card' }: Props) {
  const plan = planProp ?? (computeFrom
    ? computeDeadlinePlan(computeFrom.state, computeFrom.analytics, computeFrom.tasks, 'balanced')
    : null);
  if (!plan?.enabled) return null;
  if (variant === 'pace') {
    // Plan alone is enough for a pace line (chapter defaults to 1 when the
    // caller did not supply live state via computeFrom).
    const pace = chapterPace(computeFrom?.state.settings.currentChapter ?? 1, plan);
    if (!pace.length) return null;
    return (
      <Explainable className="mt-2 block w-full text-xs text-[var(--text-muted)]" explanation={{
        title: 'Chapter pace for your deadline',
        meaning: `To hit ${plan.deadlineDate} in ${plan.daysLeft} days, aim to finish: ${pace.map((c) => `${c.chapter === 6 ? 'Post-game cleanup' : `Chapter ${c.chapter}`} by ${c.byDate}`).join(', ')}. It recalculates when you change the date or chapter.`,
        action: 'If a chapter slips, extend the date in Settings or raise hours per day — daily targets adjust instantly.',
      }}>
        🎯 Pace: {pace.map((c) => `${c.chapter === 6 ? 'Post' : `Ch ${c.chapter}`} by ${c.byDate.slice(5)}`).join(' · ')}
      </Explainable>
    );
  }
  const today = todayStatus(plan, chunksDoneToday, gainToday);
  const quotaPct = plan.chunksPerDay
    ? Math.min(100, Math.round((chunksDoneToday / plan.chunksPerDay) * 100))
    : 100;
  return (
    <GlassCard className="p-4 space-y-3 ring-1 ring-[var(--accent-primary)]/35">
      <Explainable className="block w-full" explanation={{
        title: 'Deadline Plan',
        meaning: `Platinum + 100% by ${fmtDate(plan.deadlineDate)}, playing about ${plan.hoursPerDay} hours a day. ${plan.daysLeft} playing day${plan.daysLeft === 1 ? '' : 's'} left. Daily target: ${plan.chunksPerDay} chunks (+${plan.percentPerDay.toFixed(2)}%), about ${plan.trophiesPerDay} trophies a day. It recalculates from your real progress — fall behind and tomorrow's target rises, get ahead and it drops. Phase now: ${plan.phaseLabel}. Map pins left: ${plan.remainingPins.toLocaleString()} (${plan.pinsPerDay.toLocaleString()}/day would clear every pin; not every pin is needed for Platinum or 100%).`,
        action: 'Just follow Fast chunks — they are shuffled by type, with missable and trophy-critical tasks first. Change the date or hours in Settings.',
      }}>
        <span className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold">
            <CalendarClock className="h-4 w-4 text-[var(--accent-primary-ink)]" />
            Deadline Plan · {fmtDate(plan.deadlineDate)}
          </span>
          <span className="shrink-0 rounded-full bg-[var(--accent-soft-primary)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-primary-ink)]">
            {plan.daysLeft} day{plan.daysLeft === 1 ? '' : 's'} left
          </span>
        </span>
        <span className="mt-1 block text-xs text-[var(--text-muted)]">
          {plan.phaseLabel} · {plan.hoursPerDay} h/day · {plan.remainingPercent.toFixed(1)}% + {plan.remainingTrophies} trophies to go
        </span>
      </Explainable>

      {plan.warning && (
        <Explainable className="flex w-full items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs font-semibold" explanation={{
          title: plan.overdue ? 'Deadline passed' : 'Very tight deadline',
          meaning: plan.warning,
          action: 'Open Settings → Deadline Plan to extend the date or raise hours per day. Everything recalculates instantly.',
        }}>
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
          <span>{plan.warning}</span>
        </Explainable>
      )}

      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          [`${chunksDoneToday}/${plan.chunksPerDay}`, 'chunks today'],
          [`+${plan.percentPerDay.toFixed(2)}%`, 'target today'],
          [`${plan.trophiesPerDay}/day`, 'trophies'],
        ].map(([value, label]) => (
          <Explainable key={label} className="glass-well rounded-2xl px-2 py-2" explanation={{
            title: `Daily target: ${label}`,
            meaning: label === 'chunks today'
              ? `Finish ${plan.chunksPerDay} mixed Fast chunks today (${plan.chunksPerHour} per playing hour at ${plan.hoursPerDay} h/day). Done so far today: ${chunksDoneToday}.`
              : label === 'target today'
                ? `Gain +${plan.percentPerDay.toFixed(2)}% story completion today. Gained so far today: +${gainToday.toFixed(2)}%.`
                : `About ${plan.trophiesPerDay} trophies a day clears the ${plan.remainingTrophies} left by the deadline. Trophy tasks are boosted in Fast.`,
            action: 'Targets recalculate daily from your actual progress.',
          }}>
            <span className="block text-sm font-bold tabular-nums">{value}</span>
            <span className="block text-[10px] font-medium text-[var(--text-muted)]">{label}</span>
          </Explainable>
        ))}
      </div>

      <div>
        <div className="h-2 overflow-hidden rounded-full glass-well" aria-hidden>
          <div className="h-full bg-[var(--accent-primary)] transition-all" style={{ width: `${Math.max(3, quotaPct)}%` }} />
        </div>
        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold" role="status">
          <Target className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary-ink)]" />
          {today.label}
          {today.status !== 'done' && today.status !== 'complete' && today.percentLeftToday > 0
            ? <span className="font-medium text-[var(--text-muted)]">· +{today.percentLeftToday.toFixed(2)}% still needed today</span>
            : null}
        </p>
      </div>

      {!compact && dayList.length > 0 && (
        <Explainable className="block w-full" explanation={{
          title: "Today's list",
          meaning: `The first ${dayList.length} chunks of today's ${plan.chunksPerDay}-chunk target, shuffled so types rotate and nothing repeats back-to-back. Missable and trophy-critical chunks come first in the mix. The list reshuffles as you finish, skip or shuffle.`,
          action: 'Work top to bottom, or just use the big Fast chunk below — it is the same list, one at a time.',
        }}>
          <span className="block text-[11px] font-bold text-[var(--text-muted)]">
            TODAY&apos;S LIST · first {dayList.length} of {plan.chunksPerDay} chunks
          </span>
          <span className="mt-1.5 block space-y-1">
            {dayList.map((c, i) => (
              <span key={`${c.task.item.id}-${i}`} className="flex items-center gap-2 text-xs">
                <span className="w-5 shrink-0 text-right font-bold tabular-nums text-[var(--text-muted)]">{i + 1}</span>
                <span className="shrink-0 rounded-full bg-[var(--accent-soft-primary)] px-2 py-0.5 text-[10px] font-bold capitalize">
                  {c.kind}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{c.label}</span>
                <span className="shrink-0 font-semibold tabular-nums text-[var(--accent-primary-ink)]">
                  +{c.gainPercent.toFixed(2)}%
                </span>
              </span>
            ))}
          </span>
        </Explainable>
      )}
    </GlassCard>
  );
}
