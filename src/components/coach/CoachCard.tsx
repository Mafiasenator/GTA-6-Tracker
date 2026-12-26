import { useMemo } from 'react';
import { AlertTriangle, BrainCircuit, Compass, Sparkles } from 'lucide-react';
import type { NavSection, TrackerState } from '../../types';
import { analyseCoach, loadCoachMemory } from '../../utils/coach';
import { formatMinutesCompact } from '../../utils/fastQueue';
import type { TrackerAnalytics } from '../../utils/progress';
import { Explainable, ExplainInfoButton } from '../common/Explain';

/** On-device Coach card: live analysis, ETA, fatigue, alerts, session plan.
 *  No LLM/API — pure local rules over tracker state + learned pace. */
export function CoachCard({
  state, analytics, onNavigate, compact = false,
}: {
  state: TrackerState;
  analytics: TrackerAnalytics;
  onNavigate?: (section: NavSection) => void;
  compact?: boolean;
}) {
  const coach = useMemo(
    () => analyseCoach(state, analytics, loadCoachMemory()),
    [state, analytics],
  );
  if (!coach.enabled) return null;

  return (
    <section className="glass-card p-5 space-y-3" aria-label="Coach">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Explainable className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary-ink)]" explanation={{
            title: 'Coach · on-device',
            meaning: 'The Coach analyses your progress, pace, county and burnout risk with rules that run entirely on this device. It is not a chatbot and sends nothing anywhere.',
            action: 'Follow its headline and session plan, or turn Coach off in Settings.',
          }}>
            <BrainCircuit className="h-3.5 w-3.5" /> Coach · on-device
          </Explainable>
          <Explainable className="mt-1 block w-full" explanation={{
            title: 'Coach headline',
            meaning: `This is the Coach's main advice right now: “${coach.headline}” It looks at your progress, trophies, county, pace and burnout risk, all on this device.`,
            action: 'Follow the plan below it, or tap “Do next chunk” and just do the one task Fast gives you.',
          }}>
            <span className="block text-lg font-bold tracking-tight leading-snug">{coach.headline}</span>
            <span className="mt-0.5 block text-xs text-[var(--text-muted)] leading-relaxed">{coach.sessionPlan.summary}</span>
          </Explainable>
        </div>
        <Explainable className="shrink-0 text-right" explanation={{
          title: 'Burnout risk',
          meaning: `A 0–100 score for how repetitive your recent tasks were. You are at ${coach.fatigueScore}/100 (${coach.fatigueLevel}). ${coach.fatigueReason}`,
          action: 'You do not need to do anything. Above 45, Fast automatically gives smaller, varied chunks until it drops.',
        }}>
          <span className="block text-[10px] font-medium text-[var(--text-muted)]">Burnout risk</span>
          <span className="block text-sm font-bold tabular-nums">{coach.fatigueScore}/100</span>
          <span className="block text-[10px] font-semibold text-[var(--accent-secondary-ink)]">{coach.fatigueLevel}</span>
        </Explainable>
      </div>

      <Explainable className="block w-full" explanation={{
        title: 'Burnout bar',
        meaning: `The bar fills with burnout risk (${coach.fatigueScore}/100, ${coach.fatigueLevel}). ${coach.fatigueReason}`,
        action: 'Above 45, Fast automatically gives smaller, varied chunks. A break also brings it down.',
      }}>
        <span className="block h-2 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10" aria-hidden>
          <span
            className="block h-full rounded-full bg-[var(--accent-primary)] transition-all"
            style={{ width: `${coach.fatigueScore}%` }}
          />
        </span>
        <span className="mt-2 block text-[11px] text-[var(--text-muted)]">{coach.fatigueReason}</span>
      </Explainable>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <Explainable className="glass-well rounded-2xl px-3 py-2 w-full" explanation={{
          title: 'Time left to 100%',
          meaning: `You are at ${coach.completionPercent.toFixed(1)}% story completion. At your recent pace, the rest takes about ${formatMinutesCompact(coach.eta100Minutes)} of playing. It is an estimate, not a deadline.`,
          action: 'Ignore it day to day. Just do the next Fast chunk; this number shrinks as you tick things.',
        }}>
          <span className="block text-[10px] text-[var(--text-muted)]">ETA 100% · {coach.completionPercent.toFixed(1)}%</span>
          <span className="block font-bold tabular-nums">~{formatMinutesCompact(coach.eta100Minutes)}</span>
        </Explainable>
        <Explainable className="glass-well rounded-2xl px-3 py-2 w-full" explanation={{
          title: 'Time left to Platinum',
          meaning: `You have ${coach.trophiesRemaining} trophies left (${coach.platinumPercent.toFixed(1)}% of the way). At your recent pace that is about ${formatMinutesCompact(coach.etaPlatinumMinutes)} of playing.`,
          action: 'Want trophies first? Turn on Platinum focus in Settings and Fast will prioritise trophy tasks.',
        }}>
          <span className="block text-[10px] text-[var(--text-muted)]">ETA Platinum · {coach.platinumPercent.toFixed(1)}%</span>
          <span className="block font-bold tabular-nums">~{formatMinutesCompact(coach.etaPlatinumMinutes)} · {coach.trophiesRemaining} left</span>
        </Explainable>
        {!compact && (
          <>
            <Explainable className="glass-well rounded-2xl px-3 py-2 w-full" explanation={{
              title: 'Your pace',
              meaning: 'How much completion you gain per hour of playing, learned from chunks you finish in Fast. It makes the time estimates personal to you.',
              action: 'Nothing to do. Finish a few Fast chunks and it gets more accurate.',
            }}>
              <span className="block text-[10px] text-[var(--text-muted)]">Your pace</span>
              <span className="block font-bold tabular-nums">
                {coach.pacePercentPerHour !== null ? `${coach.pacePercentPerHour.toFixed(2)}%/hour` : 'Learning…'}
              </span>
            </Explainable>
            <Explainable className="glass-well rounded-2xl px-3 py-2 w-full" explanation={{
              title: 'County focus',
              meaning: 'The county the Coach suggests sweeping next, usually the southernmost county with items left, so you clear the map in order.',
              action: 'Open Sweep and tick items there, or ignore it and play anywhere — progress still syncs.',
            }}>
              <span className="block text-[10px] text-[var(--text-muted)]">County focus</span>
              <span className="block font-bold truncate">
                {coach.countyFocus ? `${coach.countyFocus.name} · ${coach.countyFocus.remaining} left` : 'All swept'}
              </span>
            </Explainable>
          </>
        )}
      </div>

      {coach.alerts.length > 0 && (
        <ul className="space-y-1.5">
          {coach.alerts.map((alert) => (
            <li key={alert.id}>
              <Explainable className="flex w-full items-start gap-2 rounded-2xl glass-well px-3 py-2 text-xs" explanation={{
                title: alert.title,
                meaning: alert.detail,
                action: 'Tap “Do next chunk” below if shown, or open Fast — it already prioritises this. Dismiss by just carrying on; the alert clears when it no longer applies.',
              }}>
              {alert.tone === 'warning'
                ? <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--accent-secondary-ink)]" />
                : <Sparkles className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--accent-primary-ink)]" />}
              <span><span className="font-semibold">{alert.title}. </span>
                <span className="text-[var(--text-muted)]">{alert.detail}</span></span>
              </Explainable>
            </li>
          ))}
        </ul>
      )}

      {onNavigate && (
        <div className="flex items-center gap-2">
          <button onClick={() => onNavigate('fast')} className="glass-primary min-h-11 min-w-0 flex-1 px-4 text-sm font-bold">
            Do next chunk
          </button>
          <button onClick={() => onNavigate('sweep')} className="glass-pill min-h-11 min-w-0 flex-1 px-4 text-sm font-bold inline-flex items-center justify-center gap-1.5">
            <Compass className="h-4 w-4 shrink-0" /> County sweep
          </button>
          <ExplainInfoButton className="-mx-1" explanation={{
            title: 'Coach actions',
            meaning: '“Do next chunk” opens Fast with one small task chosen for you. “County sweep” opens Sweep to clear your focus county area by area. Both share the same progress.',
            action: 'Pick Fast for guided play, Sweep for exploring one county.',
          }} />
        </div>
      )}
    </section>
  );
}
