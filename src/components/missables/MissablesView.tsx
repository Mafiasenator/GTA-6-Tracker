/*
 * ============================================================================
 * FILE: src/components/missables/MissablesView.tsx — Liquid Glass Save Strategy
 * ============================================================================
 */
import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import { CHECKLIST_MAP } from '../../data/checklist';
import { MANUAL_SAVE_PLAN, MISSABLE_ENTRIES } from '../../data/missables';
import { TROPHY_MAP } from '../../data/trophies';
import type { MissableRisk, TrackerState } from '../../types';
import { CONFIDENCE_META, MISSABLE_META } from '../../utils/format';
import type { TrackerAnalytics } from '../../utils/progress';
import { GlassBadge } from '../common/GlassBadge';
import { Explainable, ExplainInfoButton } from '../common/Explain';
import { CheckBounce, GlassChip } from '../ui/LiquidGlass';
import { computeDeadlinePlan } from '../../utils/deadlinePlan';

interface MissablesViewProps {
  state: TrackerState;
  analytics: TrackerAnalytics;
  onToggleSaveSlot: (slotKey: string) => void;
  onJumpToTrophy: (id: string) => void;
  onJumpToChecklist: (id: string) => void;
}

const FILTER_OPTIONS: { id: 'all' | MissableRisk; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'story_decision', label: 'Story Decisions' },
  { id: 'disputed_potential', label: 'Safeguards' },
  { id: 'time_sensitive', label: 'Time-Sensitive' },
  { id: 'safe_post_game', label: 'Post-Game Safe' },
];

export function MissablesView({
  state,
  analytics,
  onToggleSaveSlot,
  onJumpToTrophy,
  onJumpToChecklist,
}: MissablesViewProps) {
  const [filter, setFilter] = useState<'all' | MissableRisk>('all');

  const deadlinePlan = useMemo(
    () => computeDeadlinePlan(state, analytics, [], 'balanced'),
    [state, analytics],
  );
  const filtered = useMemo(() => {
    const base = filter === 'all' ? MISSABLE_ENTRIES : MISSABLE_ENTRIES.filter((m) => m.classification === filter);
    if (!deadlinePlan.enabled) return base;
    // Deadline: current/upcoming chapter risks first, confirmed missables first.
    const risk: Record<string, number> = {
      confirmed_missable: 0, story_decision: 1, disputed_potential: 2, time_sensitive: 3, safe_post_game: 4,
    };
    const chapter = state.settings.currentChapter;
    return [...base].sort((a, b) => {
      const aWhen = a.chapter === 0 || a.chapter === chapter ? 0 : a.chapter > chapter ? 1 : 2;
      const bWhen = b.chapter === 0 || b.chapter === chapter ? 0 : b.chapter > chapter ? 1 : 2;
      return aWhen - bWhen || (risk[a.classification] ?? 4) - (risk[b.classification] ?? 4) || a.chapter - b.chapter;
    });
  }, [filter, deadlinePlan.enabled, state.settings.currentChapter]);

  const savesChecked = state.settings.manualSavesCreated.length;

  return (
    <div className="space-y-4">
      {deadlinePlan.enabled && (
        <Explainable className="glass-well block w-full rounded-2xl px-3.5 py-2.5 text-xs" explanation={{
          title: 'Deadline Plan: missables',
          meaning: `${deadlinePlan.daysLeft} days to ${deadlinePlan.deadlineDate}. This list is reordered for the deadline: risks in your current chapter first, confirmed missables before safer ones. ${deadlinePlan.warning ?? ''}`,
          action: 'Clear the top entries before advancing the story, and keep the manual saves below up to date.',
        }}>
          <span className="font-semibold">🎯 Deadline {deadlinePlan.deadlineDate}: </span>
          <span className="text-[var(--text-muted)]">
            current-chapter missables first · {deadlinePlan.daysLeft} days left
            {deadlinePlan.warning ? ` · ⚠ ${deadlinePlan.warning}` : ''}
          </span>
        </Explainable>
      )}
      <section className="glass-card p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Save className="h-4 w-4 text-[var(--accent-secondary-ink)]" />
            <h2 className="text-sm font-bold tracking-tight">15-Slot Manual Save Plan</h2>
            <ExplainInfoButton className="-my-2" explanation={{
              title: '15-Slot Manual Save Plan',
              meaning: 'A plan for using your in-game manual save slots at key story moments, so if something becomes missable you can reload an earlier save instead of restarting the game.',
              action: 'When you reach each moment in game, make that manual save, then tick the row here to record it.',
            }} />
          </div>
          <Explainable className="shrink-0 rounded-full px-2 text-xs font-semibold tabular-nums text-[var(--text-muted)]" explanation={{
            title: 'Saves recorded',
            meaning: `You have ticked ${savesChecked} of ${MANUAL_SAVE_PLAN.length} planned manual saves. This only tracks what you recorded here — it cannot see your actual game saves.`,
            action: 'Tick each row after making that save in game. Aim to keep up so no missable can trap you.',
          }}>
            {savesChecked} / {MANUAL_SAVE_PLAN.length} saved
          </Explainable>
        </div>
        <div className="grid grid-cols-1 gap-2.5">
          {MANUAL_SAVE_PLAN.map((slot) => {
            const key = slot.slotRange;
            const checked = state.settings.manualSavesCreated.includes(key);
            return (
              <div key={key} className="flex items-start gap-1">
              <div
                onClick={() => onToggleSaveSlot(key)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggleSaveSlot(key); } }}
                className={`glass-well min-h-11 min-w-0 flex-1 rounded-2xl p-3.5 text-left flex items-start gap-3 cursor-pointer transition ${
                  checked ? 'bg-emerald-500/12 border-emerald-500/25' : 'hover:bg-[var(--hover-btn-bg)]'
                }`}
              >
                <div className="mt-0.5">
                  <CheckBounce
                    size="sm"
                    checked={checked}
                    onClick={() => onToggleSaveSlot(key)}
                    ariaLabel={`Toggle save slot ${slot.label}`}
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[var(--accent-secondary-ink)]">
                    {slot.slotRange}
                  </div>
                  <div className="text-sm font-semibold mt-0.5">{slot.label}</div>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-snug">
                    {slot.whenToSave}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-1 leading-snug">
                    {slot.whyImportant}
                  </p>
                </div>
              </div>
              <ExplainInfoButton className="-mr-2 shrink-0" explanation={{
                title: `${slot.slotRange}: ${slot.label}`,
                meaning: `Make a manual save in ${slot.slotRange} ${slot.whenToSave.charAt(0).toLowerCase()}${slot.whenToSave.slice(1)} ${slot.whyImportant} ${checked ? 'This row is ticked, meaning you recorded making it.' : 'This row is not ticked yet.'}`,
                action: 'Create the save in game at that moment, then tap the row to tick it. Tap again to untick if it was a mistake.',
              }} />
              </div>
            );
          })}
        </div>
      </section>

      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {FILTER_OPTIONS.map((opt) => (
            <GlassChip
              key={opt.id}
              active={filter === opt.id}
              label={opt.label}
              onClick={() => setFilter(opt.id)}
            />
          ))}
        </div>
        <ExplainInfoButton className="-mr-2 shrink-0" explanation={{
          title: 'Missable filters',
          meaning: 'All shows everything. Story Decisions can be lost by a choice. Safeguards are disputed or precautionary. Time-Sensitive must be done before a point in the story. Post-Game Safe can still be done after the credits.',
          action: 'Tap a filter to narrow the list — check Story Decisions and Time-Sensitive before each chapter.',
        }} />
      </div>

      <div className="space-y-3">
        {filtered.map((entry) => {
          const meta = MISSABLE_META[entry.classification];
          const conf = CONFIDENCE_META[entry.confidence];
          const isSafe = entry.classification === 'safe_post_game';
          return (
            <div key={entry.id} className="glass-card p-5 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <GlassBadge tone={meta.tone}>
                      {isSafe ? <ShieldCheck className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
                      {meta.label}
                    </GlassBadge>
                    <GlassBadge tone={conf.tone}>{conf.label}</GlassBadge>
                    <GlassBadge tone="neutral">
                      {entry.chapter === 0 ? 'All Chapters' : entry.chapter === 6 ? 'Post-Game' : `Chapter ${entry.chapter}`}
                    </GlassBadge>
                  </div>
                  <h3 className="mt-2 text-base font-bold tracking-tight">{entry.title}</h3>
                </div>
                <span className="flex shrink-0 items-center gap-1">
                  {entry.manualSaveRecommended && (
                    <GlassBadge tone="info">
                      <Save className="h-3 w-3" /> Save Recommended
                    </GlassBadge>
                  )}
                  <ExplainInfoButton className="-my-2 -mr-2" explanation={{
                    title: entry.title,
                    meaning: `Classified as ${meta.label.toLowerCase()}, marked ${conf.label.toLowerCase()} for how sure the community is, relevant in ${entry.chapter === 0 ? 'all chapters' : entry.chapter === 6 ? 'post-game' : `chapter ${entry.chapter}`}.${entry.manualSaveRecommended ? ' A manual save is recommended before this point.' : ''} It is ${entry.postGameRecoverable ? 'still recoverable after the story' : 'not recoverable after the story'}.`,
                    action: 'Read What Can Be Missed, When Unavailable and How To Prevent below, and follow the save advice before playing past this point.',
                  }} />
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 text-xs">
                <Explainable className="glass-well block w-full rounded-2xl p-3.5" explanation={{ title: 'What Can Be Missed', meaning: 'Exactly what you could permanently lose here — a trophy, a checklist item, or both.', action: 'Check whether you already have it. If not, follow How To Prevent before moving on.' }}>
                  <div className="text-[11px] font-semibold text-[var(--text-muted)]">What Can Be Missed</div>
                  <p className="mt-1 text-[var(--text-secondary)] leading-relaxed">{entry.whatCanBeMissed}</p>
                </Explainable>
                <Explainable className="glass-well block w-full rounded-2xl p-3.5" explanation={{ title: 'When Unavailable', meaning: 'The point after which this can no longer be done in this playthrough.', action: 'Do it before that point, or keep a manual save from before it so you can reload.' }}>
                  <div className="text-[11px] font-semibold text-[var(--text-muted)]">When Unavailable</div>
                  <p className="mt-1 text-[var(--text-secondary)] leading-relaxed">{entry.whenUnavailable}</p>
                </Explainable>
                <Explainable className="glass-well block w-full rounded-2xl p-3.5" explanation={{ title: 'How To Prevent', meaning: 'The concrete steps that keep this missable safe.', action: 'Follow these steps in order, ideally right after making the recommended manual save.' }}>
                  <div className="text-[11px] font-semibold text-[var(--text-muted)]">How To Prevent</div>
                  <p className="mt-1 text-[var(--text-secondary)] leading-relaxed">{entry.howToPrevent}</p>
                </Explainable>
              </div>

              {entry.disputeExplanation && (
                <Explainable className="block w-full rounded-2xl border border-orange-500/25 bg-orange-500/10 p-3.5 text-xs text-orange-900 dark:text-orange-200 leading-relaxed" explanation={{
                  title: 'Community Context',
                  meaning: 'Players disagree or are unsure about this one, so the tracker shows the debate instead of pretending it is settled fact.',
                  action: 'Play it safe: follow the prevention steps anyway, since a manual save costs nothing.',
                }}>
                  <strong>Community Context:</strong> {entry.disputeExplanation}
                </Explainable>
              )}

              <Explainable className="block w-full text-xs text-[var(--text-muted)]" explanation={{
                title: 'Post-game recoverable',
                meaning: entry.postGameRecoverable
                  ? 'Yes means you can still get this after finishing the story, so there is no hard deadline.'
                  : 'No means once the story moves past it, only reloading an earlier save or a new playthrough can fix it.',
                action: entry.postGameRecoverable
                  ? 'No rush — mop it up in post-game if you prefer.'
                  : 'Treat this as urgent: do it in time and keep a manual save before the cutoff.',
              }}>
                Post-game recoverable:{' '}
                <strong className={entry.postGameRecoverable ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                  {entry.postGameRecoverable ? 'Yes' : 'No'}
                </strong>
                {entry.saveRecommendation && ` · ${entry.saveRecommendation}`}
              </Explainable>

              {(entry.relatedTrophyIds.length > 0 || entry.relatedChecklistIds.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <ExplainInfoButton className="-my-2" explanation={{
                    title: 'Linked trophies & checklist',
                    meaning: 'Trophy pills jump to the trophy at risk; tick pills jump to the related 100% checklist item.',
                    action: 'Tap a pill to jump there and check whether you already have it.',
                  }} />
                  {entry.relatedTrophyIds.map((tid) => {
                    const t = TROPHY_MAP[tid];
                    if (!t) return null;
                    return (
                      <button
                        key={tid}
                        onClick={() => onJumpToTrophy(tid)}
                        className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-medium"
                      >
                        <Trophy className="h-3.5 w-3.5 text-amber-500" />
                        {t.name}
                      </button>
                    );
                  })}
                  {entry.relatedChecklistIds.map((cid) => {
                    const c = CHECKLIST_MAP[cid];
                    if (!c) return null;
                    return (
                      <button
                        key={cid}
                        onClick={() => onJumpToChecklist(cid)}
                        className="glass-pill inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-medium"
                      >
                        <CheckSquare className="h-3.5 w-3.5 text-rose-500" />
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              )}

            </div>
          );
        })}
      </div>
    </div>
  );
}
