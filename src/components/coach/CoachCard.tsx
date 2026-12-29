import { useMemo } from 'react';
import { AlertTriangle, BrainCircuit, Sparkles } from 'lucide-react';
import type { TrackerState } from '../../types';
import { analyseCoach, loadCoachMemory } from '../../utils/coach';
import type { TrackerAnalytics } from '../../utils/progress';
import { Explainable } from '../common/Explain';

/** On-device Coach card: live analysis, fatigue, alerts, session plan. */
export function CoachCard({
  state, analytics,
}: {
  state: TrackerState;
  analytics: TrackerAnalytics;
  /** @deprecated pacing-only now; kept for call-site compatibility. */
  embedded?: boolean;
  compact?: boolean;
  onNavigate?: (section: never) => void;
}) {
  const coach = useMemo(
    () => analyseCoach(state, analytics, loadCoachMemory()),
    [state, analytics],
  );
  if (!coach.enabled) return null;

  return (
    <section className="space-y-3" aria-label="Coach">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Explainable className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary-ink)]" explanation={{
            title: 'Coach · on-device',
            meaning: 'The Coach analyses your progress and burnout risk with rules that run entirely on this device. It is not a chatbot and sends nothing anywhere.',
            action: 'Follow its headline and session plan, or turn Coach off in Settings.',
          }}>
            <BrainCircuit className="h-3.5 w-3.5" /> Coach · on-device
          </Explainable>
          <Explainable className="mt-1 block w-full" explanation={{
            title: 'Coach headline',
            meaning: `This is the Coach's main advice right now: “${coach.headline}” It looks at your progress, trophies and burnout risk, all on this device.`,
            action: 'Follow the plan, or start the Do-this-next chunk above.',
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

      {coach.alerts.length > 0 && (
        <ul className="space-y-1.5">
          {coach.alerts.map((alert) => (
            <li key={alert.id}>
              <Explainable className="flex w-full items-start gap-2 rounded-2xl glass-well px-3 py-2 text-xs" explanation={{
                title: alert.title,
                meaning: alert.detail,
                action: 'Start the Do-this-next chunk above — Fast already prioritises this. The alert clears when it no longer applies.',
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

    </section>
  );
}
