/*
 * Fast tab — one-task-at-a-time coach.
 * Breaks big checklist requirements into small chunks, mixes activity kinds
 * to avoid burnout, shows realistic time ranges, and dynamically assigns the
 * next chunk after Done / Skip / Partial. Progress syncs to checklist counts.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellOff, Check, Clock, MapPin, Minus, Plus, RotateCcw, SlidersHorizontal, Smartphone, Sparkles, Undo2, Zap,
} from 'lucide-react';
import { CHECKLIST_ITEMS } from '../../data/checklist';
import { DEFAULT_MAP_PINS } from '../../data/mapPins';
import type { RegionTag, TrackerState } from '../../types';
import { buildFastTaskQueue, formatMinutesCompact } from '../../utils/fastQueue';
import {
  pickNextChunk, skipCooldownUntil, updatePace,
  type ActivityKind, type FastHistoryEntry, type FastIntensity, type FastSkipRecord,
} from '../../utils/fastScheduler';
import type { TrackerAnalytics } from '../../utils/progress';
import { isPlatinumFocus, platinumChecklistIds, platinumStats } from '../../utils/focus';
import {
  analyseCoach, loadCoachMemory, recordCoachCompletion, recordCoachSkip, saveCoachMemory,
  type CoachMemory,
} from '../../utils/coach';
import { CoachCard } from '../coach/CoachCard';
import { Explainable, ExplainInfoButton } from '../common/Explain';
import {
  GlassBottomSheet, GlassCard, GlassSegmentedControl, GlassToggle, LiquidProgressRing, triggerHaptic,
} from '../ui/LiquidGlass';

interface Fast100ViewProps {
  state: TrackerState;
  analytics: TrackerAnalytics;
  onToggleChecklistComplete: (id: string) => void;
  onSetValue: (id: string, value: number) => void;
  onSetEstimateOverride: (id: string, minutes: number | null) => void;
  onToggleSnoozeTask: (id: string) => void;
  onClearSnoozed: () => void;
  onSetCurrentRegion: (region: RegionTag) => void;
  onShowOnMap: (pinId: string) => void;
  onJumpToChecklist: (id: string) => void;
  canUndo: boolean;
  onUndo: () => void;
}

const REGIONS: RegionTag[] = ['Leonida Keys', 'Port Gellhorn', 'Vice City', 'Kelly County', 'Balsero', 'Ambrosia', 'Moreau', 'Statewide'];
const STORAGE_KEY = 'fast-coach-v1';

interface CoachState {
  history: FastHistoryEntry[];
  cooldownUntil: Record<string, number>;
  recentSkips: FastSkipRecord[];
  step: number;
  paceByKind: Partial<Record<ActivityKind, number>>;
  intensity: FastIntensity;
  sessionMinutes: number;
  sessionGain: number;
  sessionChunks: number;
  excludeCars: boolean;
  excludeHunting: boolean;
  excludeWeapons: boolean;
  excludeMainStory: boolean;
}

const DEFAULT_COACH: CoachState = {
  history: [], cooldownUntil: {}, recentSkips: [], step: 0, paceByKind: {},
  intensity: 'balanced', sessionMinutes: 60, sessionGain: 0, sessionChunks: 0,
  excludeCars: false, excludeHunting: false, excludeWeapons: false, excludeMainStory: false,
};

function loadCoach(): CoachState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_COACH;
    return { ...DEFAULT_COACH, ...(JSON.parse(raw) as Partial<CoachState>) };
  } catch {
    return DEFAULT_COACH;
  }
}

export function Fast100View({
  state, analytics, onSetValue, onClearSnoozed, onSetCurrentRegion, onShowOnMap, onJumpToChecklist, canUndo, onUndo,
}: Fast100ViewProps) {
  const [coach, setCoach] = useState<CoachState>(loadCoach);
  const [memory, setMemory] = useState<CoachMemory>(loadCoachMemory);
  const coachEnabled = state.settings.coachEnabled !== false;
  const analysis = useMemo(
    () => analyseCoach(state, analytics, { ...memory, sessionMinutesTarget: coach.sessionMinutes }),
    [state, analytics, memory, coach.sessionMinutes],
  );
  // Burnout protection: tired/burnout-risk forces chill chunk sizing.
  const effectiveIntensity: FastIntensity = coachEnabled && analysis.fatigueScore >= 45 ? 'chill' : coach.intensity;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [wakeLocked, setWakeLocked] = useState(false);
  useEffect(() => {
    if (!wakeLocked) return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => setWakeLocked(false));
    return () => { void lock?.release().catch(() => undefined); };
  }, [wakeLocked]);
  const [partial, setPartial] = useState<number | null>(null);
  const shownAtRef = useRef<number>(Date.now());

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(coach)); } catch { /* private mode */ }
  }, [coach]);

  const currentRegion: RegionTag = state.fastCurrentRegion ?? 'Leonida Keys';
  const snoozedIds = useMemo(() => new Set(state.snoozedTaskIds ?? []), [state.snoozedTaskIds]);

  const tasks = useMemo(
    () => buildFastTaskQueue(CHECKLIST_ITEMS, state.checklist, DEFAULT_MAP_PINS, {
      currentChapter: state.settings.currentChapter,
      currentRegion,
      countyFilter: 'all',
      categoryFilter: 'all',
      excludeCars: coach.excludeCars,
      excludeHunting: coach.excludeHunting,
      excludeWeapons: coach.excludeWeapons,
      excludeMainStory: coach.excludeMainStory,
      currentChapterOnly: false,
      spoilerSafe: state.settings.spoilerFree,
      snoozedIds,
      overrides: state.fastEstimateOverrides,
    }),
    [state.checklist, state.settings.currentChapter, state.settings.spoilerFree, state.fastEstimateOverrides,
     currentRegion, coach.excludeCars, coach.excludeHunting, coach.excludeWeapons, coach.excludeMainStory, snoozedIds],
  );

  const platinum = isPlatinumFocus(state);
  const platinumIds = useMemo(
    () => (platinum ? platinumChecklistIds(state) : undefined),
    [platinum, state],
  );

  const current = useMemo(
    () => pickNextChunk(tasks, {
      intensity: effectiveIntensity, history: coach.history, paceByCategory: coachEnabled ? memory.paceByCategory : undefined,
      cooldownUntil: coach.cooldownUntil, recentSkips: coach.recentSkips, step: coach.step, paceByKind: coach.paceByKind,
      platinumIds,
    }),
    [tasks, coach, platinumIds, memory, effectiveIntensity, coachEnabled],
  );

  const nextPreview = useMemo(() => {
    if (!current) return null;
    const hypothetical: FastHistoryEntry = {
      itemId: current.task.item.id, category: current.task.item.category, kind: current.kind,
      minutes: current.estimateMid, gainPercent: current.gainPercent, at: Date.now(),
    };
    return pickNextChunk(tasks, {
      intensity: effectiveIntensity, history: [...coach.history, hypothetical], paceByCategory: coachEnabled ? memory.paceByCategory : undefined,
      cooldownUntil: coach.cooldownUntil, recentSkips: coach.recentSkips, step: coach.step + 1,
      paceByKind: coach.paceByKind, excludeItemId: current.task.item.id, platinumIds,
    });
  }, [tasks, coach, current, platinumIds]);

  useEffect(() => { shownAtRef.current = Date.now(); setPartial(null); }, [current?.task.item.id, coach.step]);

  const platStats = platinum ? platinumStats(state) : null;
  const currentPct = platStats ? platStats.percent : analytics.story100WeightedPercent;
  const sessionMinutesDone = coach.history.reduce((s, h) => s + h.minutes, 0);

  const recordAndAdvance = (doneCount: number) => {
    if (!current) return;
    const item = current.task.item;
    const actualMinutes = Math.min(180, Math.max(1, (Date.now() - shownAtRef.current) / 60000));
    // Only learn pace when the user plausibly spent time on it (>2 min on card).
    const learn = actualMinutes > 2 && doneCount > 0;
    if (doneCount > 0) {
      onSetValue(item.id, Math.min(item.requiredCount, current.task.current + doneCount));
    }
    if (doneCount > 0) {
      const entry = {
        itemId: item.id, category: item.category, kind: current.kind,
        minutes: current.estimateMid,
        gainPercent: item.weightPercent * (doneCount / item.requiredCount),
        at: Date.now(),
      };
      setMemory((m) => {
        const next = recordCoachCompletion(m, entry, learn ? actualMinutes : undefined, current.estimateMid);
        saveCoachMemory({ ...next, sessionMinutesTarget: coach.sessionMinutes });
        return next;
      });
    }
    setCoach((c) => ({
      ...c,
      step: c.step + 1,
      sessionChunks: c.sessionChunks + (doneCount > 0 ? 1 : 0),
      sessionGain: c.sessionGain + (doneCount > 0 ? item.weightPercent * (doneCount / item.requiredCount) : 0),
      history: doneCount > 0
        ? [...c.history.slice(-29), {
            itemId: item.id, category: item.category, kind: current.kind,
            minutes: current.estimateMid,
            gainPercent: item.weightPercent * (doneCount / item.requiredCount),
            at: Date.now(),
          }]
        : c.history,
      paceByKind: learn
        ? { ...c.paceByKind, [current.kind]: updatePace(c.paceByKind[current.kind] ?? 1, actualMinutes, current.estimateMid) }
        : c.paceByKind,
    }));
  };

  const skip = () => {
    if (!current) return;
    triggerHaptic('light');
    setMemory((m) => {
      const next = recordCoachSkip(m, {
        itemId: current.task.item.id, category: current.task.item.category, kind: current.kind, at: Date.now(),
      });
      saveCoachMemory(next);
      return next;
    });
    setCoach((c) => ({
      ...c,
      step: c.step + 1,
      // Long snooze (15 assignments) + decaying variety penalty, so
      // repeatedly skipping digs past the usual top 4–5 tasks.
      cooldownUntil: { ...c.cooldownUntil, [current.task.item.id]: skipCooldownUntil(c.step) },
      recentSkips: [
        ...(c.recentSkips ?? []).slice(-39),
        { itemId: current.task.item.id, category: current.task.item.category, step: c.step },
      ],
    }));
  };

  const resetSession = () => setCoach((c) => ({ ...c, history: [], cooldownUntil: {}, recentSkips: [], step: 0, sessionGain: 0, sessionChunks: 0 }));

  return (
    <div className="space-y-4">
      <GlassCard className="p-4">
        <div className="flex items-center gap-4">
          <Explainable className="shrink-0 rounded-full" explanation={{
            title: platinum ? 'Platinum progress' : 'Your completion now',
            meaning: platinum
              ? `You are ${currentPct.toFixed(1)}% of the way to the Platinum trophy. Platinum focus is on, so Fast prioritises trophy tasks.`
              : `You are at ${currentPct.toFixed(1)}% story completion. Story tasks count most (77%), then world activities (20%), then discovery (3%).`,
            action: 'Nothing to tap here. Finish the chunk below and watch this ring move.',
          }}>
            <LiquidProgressRing percent={currentPct} size={84} strokeWidth={8} label={`${currentPct.toFixed(1)}%`} sublabel={platinum ? 'platinum' : 'now'} />
          </Explainable>
          <div className="flex-1 min-w-0 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Explainable className="glass-well rounded-2xl px-2.5 py-2 w-full" explanation={{
                title: 'This session',
                meaning: `A session is one sitting of play. So far you finished ${coach.sessionChunks} chunk${coach.sessionChunks === 1 ? '' : 's'} and gained +${coach.sessionGain.toFixed(2)}% completion.`,
                action: 'Keep going chunk by chunk, or stop anytime — progress is saved. “Reset session rhythm” at the bottom starts a fresh session.',
              }}>
                <span className="block text-[10px] font-medium text-[var(--text-muted)]">Session</span>
                <span className="block text-sm font-bold tabular-nums">{coach.sessionChunks} chunks · +{coach.sessionGain.toFixed(2)}%</span>
              </Explainable>
              <Explainable className="glass-well rounded-2xl px-2.5 py-2 w-full" explanation={{
                title: 'After this session',
                meaning: `If you finish the chunk below, you will be at about ${Math.min(100, currentPct + (current?.gainPercent ?? 0)).toFixed(1)}%. Small steps, added up, are the whole game.`,
                action: 'Do the chunk below, tap “Done — next task”, and this becomes your new starting point.',
              }}>
                <span className="block text-[10px] font-medium text-[var(--text-muted)]">After this session</span>
                <span className="block text-sm font-bold tabular-nums text-[var(--accent-primary-ink)]">
                  {Math.min(100, currentPct + (current?.gainPercent ?? 0)).toFixed(1)}%
                </span>
              </Explainable>
            </div>
            <Explainable className="block w-full px-0.5 text-[11px] text-[var(--text-muted)] tabular-nums" explanation={{
              title: platStats ? 'Platinum session' : 'Session time',
              meaning: platStats
                ? `Platinum focus is on: ${platStats.remaining} trophies left, about ${formatMinutesCompact(platStats.etaMinutes)} at your pace. Fast gives one trophy chunk at a time, mixed to avoid burnout.`
                : `About ${formatMinutesCompact(sessionMinutesDone)} of your ${formatMinutesCompact(coach.sessionMinutes)} session used, based on chunk estimates. Fast gives one chunk at a time, mixed to avoid burnout.`,
              action: 'Change session length in Filters. Stopping early is fine — progress is saved.',
            }}>
              {platStats ? `Platinum focus · ${platStats.remaining} trophies left · ~${formatMinutesCompact(platStats.etaMinutes)} to Platinum` : `~${formatMinutesCompact(sessionMinutesDone)} of ${formatMinutesCompact(coach.sessionMinutes)} session`} · one chunk at a time, mixed to avoid burnout
            </Explainable>
          </div>
        </div>
      </GlassCard>

      <CoachCard state={state} analytics={analytics} compact />

      <div className="space-y-2">
        <div className="flex items-center gap-2">
        <label className="flex-1 min-w-0 glass-well rounded-full flex items-center gap-1.5 px-2.5 min-h-[44px]">
          <MapPin className="h-4 w-4 text-[var(--accent-secondary-ink)] shrink-0" />
          <select
            value={currentRegion}
            onChange={(e) => onSetCurrentRegion(e.target.value as RegionTag)}
            aria-label="Current region for travel time"
            className="w-full bg-transparent text-[11px] font-semibold outline-none truncate"
          >
            {REGIONS.map((r) => <option key={r} value={r}>From: {r}</option>)}
          </select>
        </label>
        <ExplainInfoButton className="-mx-2.5" explanation={{
          title: 'From: county',
          meaning: `Tell Fast where you are in the game (now: ${currentRegion}). It uses this to estimate travel time and prefer nearby tasks.`,
          action: 'Tap the county name and pick where you actually are. Wrong county only makes time estimates a bit off.',
        }} />
        </div>
        <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => { triggerHaptic('light'); setSettingsOpen(true); }}
          className="shrink-0 min-h-[44px] inline-flex items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold glass-pill active:scale-95 transition"
        >
          <SlidersHorizontal className="h-4 w-4" /> Filters
        </button>
        <ExplainInfoButton className="-mx-2.5" explanation={{
          title: 'Fast Filters',
          meaning: 'Session length, chunk size (Chill / Balanced / Grind), and things to exclude like cars, hunting, weapons or main story.',
          action: 'Tap Filters to change them. Excluded things are never assigned until you turn them back on.',
        }} />
        <button type="button" onClick={() => setWakeLocked((v) => !v)} aria-pressed={wakeLocked}
          className={`shrink-0 min-h-[44px] inline-flex items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold glass-pill active:scale-95 transition ${wakeLocked ? 'text-[var(--accent-primary-ink)]' : ''}`}>
          <Smartphone className="h-4 w-4" /> {wakeLocked ? 'Awake' : 'Wake'}
        </button>
        <ExplainInfoButton className="-mx-2.5" explanation={{
          title: 'Wake — keep screen on',
          meaning: wakeLocked
            ? 'Your phone screen is being kept awake while you play, so the tracker does not lock mid-task.'
            : 'Tap Wake and your phone screen stays on while you play, so the tracker does not lock mid-task. It uses a bit more battery.',
          action: wakeLocked ? 'Tap Awake to let the screen sleep normally again.' : 'Tap Wake before a session; tap Awake when you stop.',
        }} />
        {canUndo && (
          <>
          <button type="button" onClick={onUndo} aria-label="Undo last action"
            className="shrink-0 min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full glass-pill active:scale-95 transition">
            <Undo2 className="h-4 w-4" />
          </button>
          <ExplainInfoButton className="-mx-2.5" explanation={{
            title: 'Undo',
            meaning: 'Undoes your last tick or change, in case you tapped Done by mistake.',
            action: 'Tap the arrow to undo. It only goes back one step.',
          }} />
          </>
        )}
        </div>
      </div>

      {snoozedIds.size > 0 && (
        <div className="glass-well rounded-2xl px-3.5 py-2 flex items-center justify-between text-xs">
          <span className="text-[var(--text-muted)]">{snoozedIds.size} snoozed hidden</span>
          <span className="flex items-center">
          <ExplainInfoButton className="-my-2" explanation={{
            title: 'Snoozed tasks',
            meaning: `${snoozedIds.size} task${snoozedIds.size === 1 ? ' is' : 's are'} snoozed, so Fast will not assign ${snoozedIds.size === 1 ? 'it' : 'them'}. Nothing is deleted or ticked.`,
            action: 'Tap Restore all to bring snoozed tasks back into Fast.',
          }} />
          <button type="button" onClick={onClearSnoozed} className="inline-flex min-h-11 items-center gap-1 font-semibold text-[var(--accent-primary-ink)]">
            <RotateCcw className="h-3.5 w-3.5" /> Restore all
          </button>
          </span>
        </div>
      )}

      {!current ? (
        <GlassCard className="p-6 text-center space-y-2">
          <Explainable className="block w-full" explanation={{
            title: 'Queue clear',
            meaning: 'Fast has nothing to assign: everything matching your filters is done, snoozed or excluded.',
            action: 'Open Filters and turn an exclusion back on, or restore snoozed tasks.',
          }}>
            <span className="block text-sm font-bold">Queue clear!</span>
            <span className="mt-2 block text-xs text-[var(--text-muted)]">Everything matching is done or excluded. Loosen exclusions in Filters.</span>
          </Explainable>
        </GlassCard>
      ) : (
        <GlassCard className="p-4 space-y-3 ring-1 ring-[var(--accent-primary)]/45">
          <div className="flex items-center justify-between gap-2">
            <Explainable className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft-primary)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--accent-primary-ink)]" explanation={{
              title: 'Do this next',
              meaning: `Fast picked one small chunk for you: ${current.label}. It mixes task types (${current.kind} now) so you never grind one thing back-to-back.`,
              action: 'Do it in game, then tap “Done — next task”. Only did part? Tap Partial. Not in the mood? Tap the bell to skip it for the next 15 tasks.',
            }}>
              <Zap className="h-3 w-3" /> DO THIS NEXT · {current.kind.toUpperCase()}
            </Explainable>
            <ExplainInfoButton className="-my-2" explanation={{
              title: 'Next chunk',
              meaning: `One small piece of a bigger requirement: ${current.label}, about ${current.estimateLow}–${current.estimateHigh} minutes for +${current.gainPercent.toFixed(2)}%. You do not need to finish the whole category.`,
              action: '“Done — next task” ticks the whole chunk. “Partial” lets you enter how much you did, then “Save partial & next”. “Map” shows its pins. The bell skips it for the next 15 tasks (Skip). Tapping the title opens the checklist item.',
            }} />
          </div>
          <div className="flex items-start gap-1">
            <button
              type="button"
              onClick={() => onJumpToChecklist(current.task.item.id)}
              className="min-h-11 min-w-0 flex-1 text-left text-lg font-bold tracking-tight leading-snug"
            >
              {current.label}
            </button>
            <ExplainInfoButton className="-my-1 -mr-2" explanation={{
              title: 'Chunk title',
              meaning: `This chunk is part of “${current.task.item.name}”. You only need to do the amount in the title, not the whole requirement.`,
              action: 'Tap the title to open the full checklist item with instructions and tips.',
            }} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <Explainable className="rounded-full bg-[var(--accent-soft-primary)] px-2 py-0.5 text-[var(--accent-primary-ink)] tabular-nums" explanation={{
              title: 'Completion you gain',
              meaning: `Finishing this chunk adds +${current.gainPercent.toFixed(2)}% to your story completion.`,
              action: 'Higher is not always better — Fast balances gain, time and variety so you do not burn out.',
            }}>+{current.gainPercent.toFixed(2)}%</Explainable>
            <Explainable className="inline-flex items-center gap-1 rounded-full glass-well px-2 py-0.5 tabular-nums" explanation={{
              title: 'Time estimate',
              meaning: `About ${current.estimateLow}–${current.estimateHigh} minutes, including travel and setup. It learns your pace, so it gets more accurate over time.`,
              action: 'Short on time? Skip it, or set session length to 30m in Filters.',
            }}><Clock className="h-3 w-3" /> ~{current.estimateLow}–{current.estimateHigh} min</Explainable>
            <Explainable className="rounded-full glass-well px-2 py-0.5 text-[var(--text-muted)]" explanation={{
              title: 'Where it is',
              meaning: `This chunk is mainly in ${current.task.primaryRegion}.`,
              action: 'Tap Map on the chunk to see exact pins, or set “From” above to where you are.',
            }}>{current.task.primaryRegion}</Explainable>
            <Explainable className="rounded-full glass-well px-2 py-0.5 text-[var(--text-muted)] tabular-nums" explanation={{
              title: 'Chunk progress',
              meaning: `You have done ${current.task.current.toLocaleString()} of ${current.task.item.requiredCount.toLocaleString()} overall. This chunk takes you to ${current.targetCount.toLocaleString()} — not necessarily the end.`,
              action: 'Tap Partial if you only do some; Fast adjusts the next chunk.',
            }}>{current.task.current.toLocaleString()}/{current.task.item.requiredCount.toLocaleString()} → {current.targetCount.toLocaleString()}</Explainable>
          </div>

          <div className="h-2 rounded-full glass-well overflow-hidden" aria-hidden>
            <div
              className="h-full bg-[var(--accent-primary)] transition-all"
              style={{ width: `${Math.min(100, (current.targetCount / current.task.item.requiredCount) * 100)}%` }}
            />
          </div>

          {current.reasons.length > 0 && (
            <ul className="space-y-1 text-[11px] text-[var(--text-muted)]">
              {current.reasons.map((r) => (
                <li key={r}>
                  <Explainable className="flex w-full items-start gap-1.5" explanation={{
                    title: 'Why this chunk?',
                    meaning: `Fast picked this chunk partly because: ${r} It balances progress per minute, travel, variety and burnout risk.`,
                    action: 'Trust it and do the chunk, or tap the bell to skip it for the next 15 tasks.',
                  }}>
                    <Sparkles className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--accent-secondary-ink)]" /> <span>{r}</span>
                  </Explainable>
                </li>
              ))}
            </ul>
          )}

          {partial !== null && (
            <div className="glass-well rounded-2xl p-3 flex items-center justify-between gap-2">
              <span className="flex items-center text-xs font-semibold">Done so far
                <ExplainInfoButton className="-my-2 -mx-1" explanation={{
                  title: 'Partial count',
                  meaning: `How much of this chunk you actually did, out of ${current.chunkCount.toLocaleString()}. Use − and + to set it${current.task.item.isCurrency ? ' (money moves in $25,000 steps)' : ''}.`,
                  action: 'Set the amount, then tap “Save partial & next”. Only that amount is ticked.',
                }} />
              </span>
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Decrease partial count" className="min-h-[44px] min-w-[44px] glass-pill inline-flex items-center justify-center"
                  onClick={() => setPartial(Math.max(0, partial - (current.task.item.isCurrency ? 25000 : 1)))}>
                  <Minus className="h-4 w-4" />
                </button>
                <span className="min-w-[64px] text-center text-sm font-bold tabular-nums">
                  {partial.toLocaleString()} / {current.chunkCount.toLocaleString()}
                </span>
                <button type="button" aria-label="Increase partial count" className="min-h-[44px] min-w-[44px] glass-pill inline-flex items-center justify-center"
                  onClick={() => setPartial(Math.min(current.chunkCount, partial + (current.task.item.isCurrency ? 25000 : 1)))}>
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { triggerHaptic('success'); recordAndAdvance(partial ?? current.chunkCount); }}
              className="flex-1 min-h-[48px] glass-primary inline-flex items-center justify-center gap-1.5 px-3 text-sm font-semibold active:scale-95 transition"
            >
              <Check className="h-4 w-4" /> {partial !== null ? 'Save partial & next' : 'Done — next task'}
            </button>
            {partial === null && (
              <button type="button" onClick={() => setPartial(Math.floor(current.chunkCount / 2))}
                className="min-h-[48px] glass-pill px-3.5 text-xs font-semibold active:scale-95 transition">
                Partial
              </button>
            )}
            {current.task.linkedPin && (
              <button type="button" onClick={() => onShowOnMap(current.task.linkedPin!.id)}
                className="min-h-[48px] glass-pill inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-[var(--accent-secondary-ink)] active:scale-95 transition"
                aria-label={`Open ${current.task.item.name} on map`}>
                <MapPin className="h-4 w-4" /> Map
              </button>
            )}
            <button type="button" onClick={skip}
              className="min-h-[48px] min-w-[48px] glass-pill inline-flex items-center justify-center text-[var(--text-muted)] active:scale-95 transition"
              aria-label={`Skip ${current.task.item.name} for now`} title="Skip — snoozes for the next 15 tasks">
              <BellOff className="h-4 w-4" />
            </button>
            <ExplainInfoButton className="-mx-2" explanation={{
              title: 'Done, Partial & Skip',
              meaning: 'Done ticks the whole chunk and gives you the next task. Partial is for when you only did some of it. Map shows where it is. The bell is Skip: it snoozes this task for the next 15 chunks without ticking anything.',
              action: 'Finished it? Done. Did some? Partial. Not in the mood? Skip — it will come back later.',
            }} />
          </div>
        </GlassCard>
      )}

      {nextPreview && (
        <Explainable className="glass-well block w-full rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-muted)]" explanation={{
          title: 'After that',
          meaning: `A preview of the next chunk Fast will probably give you: ${nextPreview.label}. It can change if you skip or partly finish the current one.`,
          action: 'Ignore it for now — just do the current chunk. It is only there so nothing surprises you.',
        }}>
          <span className="font-semibold text-[var(--text-secondary)]">After that: </span>
          {nextPreview.label} · ~{nextPreview.estimateLow}–{nextPreview.estimateHigh} min
        </Explainable>
      )}

      <div className="flex items-center gap-1">
        <button type="button" onClick={resetSession} className="min-h-[44px] min-w-0 flex-1 glass-pill text-xs font-semibold">
          Reset session rhythm
        </button>
        <ExplainInfoButton explanation={{
          title: 'Reset session rhythm',
          meaning: 'Starts a fresh session: session chunks, gain and the recent task mix reset, so Fast stops avoiding kinds you did earlier. Your actual progress is never touched.',
          action: 'Tap it when you start playing again after a break.',
        }} />
      </div>

      <GlassBottomSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Fast 100% Filters" subtitle="Session, intensity & exclusions" initialSnap="full">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <span className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">Session length
              <ExplainInfoButton className="-my-2" explanation={{
                title: 'Session length',
                meaning: 'How long you plan to play: 30 minutes, 1 hour or 2 hours. Fast uses it to size chunks and pace the session.',
                action: 'Pick the closest one. You can stop earlier anytime.',
              }} />
            </span>
            <GlassSegmentedControl fullWidth ariaLabel="Session length"
              options={[{ value: '30', label: '30m' }, { value: '60', label: '1h' }, { value: '120', label: '2h' }]}
              value={String(coach.sessionMinutes)}
              onChange={(v) => setCoach((c) => ({ ...c, sessionMinutes: Number(v) }))} />
          </div>
          <div className="space-y-1.5">
            <span className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">Intensity (chunk size)
              <ExplainInfoButton className="-my-2" explanation={{
                title: 'Intensity',
                meaning: 'Chill gives small, easy chunks. Balanced is the normal mix. Grind gives bigger chunks for faster progress. If burnout risk gets high, Fast temporarily forces Chill.',
                action: 'Pick Chill on tired days, Grind when you want to push.',
              }} />
            </span>
            <GlassSegmentedControl fullWidth ariaLabel="Intensity"
              options={[{ value: 'chill', label: 'Chill' }, { value: 'balanced', label: 'Balanced' }, { value: 'grind', label: 'Grind' }]}
              value={coach.intensity}
              onChange={(v) => setCoach((c) => ({ ...c, intensity: v as FastIntensity }))} />
          </div>
          <div>
            <span className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">Exclusions
              <ExplainInfoButton className="-my-2" explanation={{
                title: 'Exclusions',
                meaning: 'Turned-on types are never assigned by Fast: cars & races, hunting & wildlife, weapons & robberies, or main story missions. They still count in 100% and can be ticked elsewhere.',
                action: 'Exclude what you dislike or cannot do yet. Turn it back on when ready.',
              }} />
            </span>
          <div className="divide-y divide-[var(--border-hairline)]">
            <GlassToggle label="Exclude cars & races" checked={coach.excludeCars} onChange={(v) => setCoach((c) => ({ ...c, excludeCars: v }))} />
            <GlassToggle label="Exclude hunting & wildlife" checked={coach.excludeHunting} onChange={(v) => setCoach((c) => ({ ...c, excludeHunting: v }))} />
            <GlassToggle label="Exclude weapons & robberies" checked={coach.excludeWeapons} onChange={(v) => setCoach((c) => ({ ...c, excludeWeapons: v }))} />
            <GlassToggle label="Exclude main story" checked={coach.excludeMainStory} onChange={(v) => setCoach((c) => ({ ...c, excludeMainStory: v }))} />
          </div>
          </div>
          <Explainable className="block w-full text-[11px] text-[var(--text-muted)] leading-relaxed" explanation={{
            title: 'How estimates work',
            meaning: 'Time ranges cover one chunk including travel and setup. They adjust to your actual pace over time, big requirements are split into chunks, and kinds rotate so you never grind one thing back-to-back.',
            action: 'Nothing to set here — just finish chunks and estimates get personal.',
          }}>
            Estimates are ranges for one chunk (travel + setup included), recalibrated per unit and
            adjusted by your actual pace over time. Big requirements are split; kinds rotate so you
            never grind one thing back-to-back.
          </Explainable>
        </div>
      </GlassBottomSheet>
    </div>
  );
}
