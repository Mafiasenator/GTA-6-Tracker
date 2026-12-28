/*
 * Fast tab — one-task-at-a-time coach.
 * Breaks big checklist requirements into small chunks, mixes activity kinds
 * to avoid burnout, and dynamically assigns the
 * next chunk after Done / Skip / Partial. Progress syncs to checklist counts.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  BellOff, Check, MapPin, Mic, Minus, Plus, RotateCcw, Share2, Shuffle, SlidersHorizontal, Smartphone, Sparkles, Trophy, Undo2, Zap,
} from 'lucide-react';
import { CHECKLIST_ITEMS } from '../../data/checklist';
import { nextUntickedChallenges } from '../../data/challenges';
import { DEFAULT_MAP_PINS } from '../../data/mapPins';
import type { MapPinCategory, RegionTag, TrackerState } from '../../types';
import { buildFastTaskQueue } from '../../utils/fastQueue';
import {
  burnoutMeter, dailySeed, pickNextChunk, previewMix, skipCooldownUntil,
  type FastHistoryEntry, type FastIntensity, type FastSkipRecord,
} from '../../utils/fastScheduler';
import type { TrackerAnalytics } from '../../utils/progress';
import { isPlatinumFocus, platinumChecklistIds, platinumStats } from '../../utils/focus';
import {
  analyseCoach, loadCoachMemory, recordCoachCompletion, recordCoachSkip, saveCoachMemory,
  type CoachMemory,
} from '../../utils/coach';
import { CoachCard } from '../coach/CoachCard';
import { DeadlinePlanCard } from '../coach/DeadlinePlanCard';
import { computeDeadlinePlan } from '../../utils/deadlinePlan';
import { categoryProgress, missableWarnings, parseVoiceCommand, trophyForChecklist, trophyProximity } from '../../utils/playPlus';
import { Explainable, ExplainInfoButton } from '../common/Explain';
import { playSfx } from '../../utils/sfx';
import {
  GlassBottomSheet, GlassCard, GlassSegmentedControl, GlassToggle, LiquidProgressRing, triggerHaptic,
} from '../ui/LiquidGlass';

interface Fast100ViewProps {
  state: TrackerState;
  analytics: TrackerAnalytics;
  onToggleChecklistComplete: (id: string) => void;
  onSetValue: (id: string, value: number) => void;
  onToggleSnoozeTask: (id: string) => void;
  onClearSnoozed: () => void;
  onSetCurrentRegion: (region: RegionTag) => void;
  onShowOnMap: (pinId: string, focus?: { checklistId?: string; category?: MapPinCategory; source: string; label?: string }) => void;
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
  intensity: FastIntensity;
  sessionGain: number;
  sessionChunks: number;
  excludeCars: boolean;
  excludeHunting: boolean;
  excludeWeapons: boolean;
  excludeMainStory: boolean;
  nearbyOnly: boolean;
  huntMode: boolean;
  /** Categories skipped via "I'm stuck" for this session. */
  stuckCategories: string[];
  lastActionLabel?: string;
  shuffleNonce: number;
  sessionSeed: string;
  mutedToday: { date: string; categories: string[] };
  /** Deadline Plan progress for today (local date key). */
  todayPlan: { date: string; chunks: number; gain: number };
}

const DEFAULT_COACH: CoachState = {
  history: [], cooldownUntil: {}, recentSkips: [], step: 0,
  intensity: 'balanced', sessionGain: 0, sessionChunks: 0,
  excludeCars: false, excludeHunting: false, excludeWeapons: false, excludeMainStory: false, nearbyOnly: false, huntMode: false,
  stuckCategories: [], shuffleNonce: 0, sessionSeed: '', mutedToday: { date: '', categories: [] }, todayPlan: { date: '', chunks: 0, gain: 0 },
};

function loadCoach(): CoachState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_COACH;
    const merged = { ...DEFAULT_COACH, ...(JSON.parse(raw) as Partial<CoachState>) };
    if (!merged.sessionSeed) merged.sessionSeed = Math.random().toString(36).slice(2, 9);
    return merged;
  } catch {
    return DEFAULT_COACH;
  }
}

export function Fast100View({
  state, analytics, onSetValue, onClearSnoozed, onSetCurrentRegion, onShowOnMap, onJumpToChecklist, canUndo, onUndo,
}: Fast100ViewProps) {
  const [coach, setCoach] = useState<CoachState>(() => { const c = loadCoach(); return c.sessionSeed ? c : { ...c, sessionSeed: Math.random().toString(36).slice(2, 9) }; });
  const [memory, setMemory] = useState<CoachMemory>(loadCoachMemory);
  const coachEnabled = state.settings.coachEnabled !== false;
  const analysis = useMemo(
    () => analyseCoach(state, analytics, memory),
    [state, analytics, memory],
  );
  // Burnout protection: tired/burnout-risk forces chill chunk sizing.
  const effectiveIntensity: FastIntensity = coachEnabled && analysis.fatigueScore >= 45 ? 'chill' : coach.intensity;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [wakeLocked, setWakeLocked] = useState(false);
  useEffect(() => {
    if (!wakeLocked) return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } };
    if (typeof nav.wakeLock?.request !== 'function') {
      setWakeLocked(false);
      setVoiceNote('Wake Lock is not available in this browser — the screen may still sleep.');
      return;
    }
    nav.wakeLock.request('screen').then((l) => { lock = l; }).catch(() => setWakeLocked(false));
    return () => { void lock?.release().catch(() => undefined); };
  }, [wakeLocked]);
  const [partial, setPartial] = useState<number | null>(null);
  const [celebration, setCelebration] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(coach)); } catch { /* private mode */ }
  }, [coach]);

  const currentRegion: RegionTag = state.fastCurrentRegion ?? 'Leonida Keys';
  const snoozedIds = useMemo(() => new Set(state.snoozedTaskIds ?? []), [state.snoozedTaskIds]);

  const allTasks = useMemo(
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
    }),
    [state.checklist, state.settings.currentChapter, state.settings.spoilerFree, currentRegion, coach.excludeCars, coach.excludeHunting, coach.excludeWeapons, coach.excludeMainStory, snoozedIds],
  );

  // "I'm stuck": whole categories parked for this session only.
  const stuckCategories = coach.stuckCategories ?? [];
  const tasks = useMemo(
    () => allTasks.filter((t) => !stuckCategories.includes(t.item.category)),
    [allTasks, stuckCategories],
  );

  const platinum = isPlatinumFocus(state);
  // Deadline Plan chases Platinum + 100% together: trophy tasks always boost,
  // and only narrow the pool in Platinum focus mode.
  const platinumIds = useMemo(() => platinumChecklistIds(state), [state]);
  const plan = useMemo(
    () => computeDeadlinePlan(state, analytics, tasks, effectiveIntensity),
    [state, analytics, tasks, effectiveIntensity],
  );
  const todayPlan = coach.todayPlan?.date === dailySeed()
    ? coach.todayPlan : { date: dailySeed(), chunks: 0, gain: 0 };

  const trophyNearIds = useMemo(
    () => new Set(trophyProximity(state, 99).flatMap((t) => t.checklistIds)),
    [state],
  );
  const mutedCategories = coach.mutedToday?.date === dailySeed() ? coach.mutedToday.categories : [];
  const schedOpts = {
    intensity: effectiveIntensity, history: coach.history,
    cooldownUntil: coach.cooldownUntil, recentSkips: coach.recentSkips, step: coach.step,
    platinumIds: platinum || plan.enabled ? platinumIds : undefined, platinumFocus: platinum, deadlinePhase: plan.enabled ? plan.phase : undefined,
    nearbyOnly: coach.nearbyOnly, huntMode: coach.huntMode, trophyNearIds,
    seed: `${dailySeed()}:${coach.sessionSeed}`, shuffleNonce: coach.shuffleNonce ?? 0,
    mutedCategories,
  };
  const current = useMemo(
    () => pickNextChunk(tasks, schedOpts),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, coach, platinumIds, memory, effectiveIntensity, coachEnabled],
  );
  const mixPreview = useMemo(
    () => previewMix(tasks, schedOpts, 5),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, coach, platinumIds, effectiveIntensity],
  );
  const dayList = useMemo(
    () => (plan.enabled ? previewMix(tasks, schedOpts, Math.min(12, Math.max(1, plan.chunksPerDay))) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, coach, platinumIds, effectiveIntensity, plan.chunksPerDay, plan.enabled],
  );
  const burnout = burnoutMeter(coach.history);
  const shuffle = () => { triggerHaptic('light'); setCoach((c) => ({ ...c, shuffleNonce: (c.shuffleNonce ?? 0) + 1 })); };
  const muteTypeToday = () => {
    if (!current) return;
    const cat = current.task.item.category;
    setCoach((c) => ({ ...c, step: c.step + 1,
      mutedToday: { date: dailySeed(), categories: [...new Set([...(c.mutedToday?.date === dailySeed() ? c.mutedToday.categories : []), cat])] } }));
    setVoiceNote(`No ${cat} today — Fast will mix other types.`);
  };

  useEffect(() => { setPartial(null); }, [current?.task.item.id, coach.step]);

  const platStats = platinum ? platinumStats(state) : null;
  const currentPct = platStats ? platStats.percent : analytics.story100WeightedPercent;

  const recordAndAdvance = (doneCount: number) => {
    if (!current || doneCount <= 0) return;
    const item = current.task.item;
    // Partial/Done both write the checklist count immediately (absolute
    // value from the latest checklist state, not the chunk snapshot), so
    // the 100% checklist and % reflect it straight away.
    if (doneCount > 0) {
      const latest = state.checklist[item.id]?.current ?? current.task.current;
      onSetValue(item.id, Math.min(item.requiredCount, latest + doneCount));
      const entry = {
        itemId: item.id, category: item.category, kind: current.kind,
        gainPercent: item.weightPercent * (doneCount / item.requiredCount),
        at: Date.now(),
      };
      setMemory((m) => {
        const next = recordCoachCompletion(m, entry);
        saveCoachMemory(next);
        return next;
      });
    }
    if (doneCount > 0) {
      const latest = state.checklist[item.id]?.current ?? current.task.current;
      const finishesItem = latest + doneCount >= item.requiredCount;
      const cat = categoryProgress(state).find((c) => c.category === item.category);
      if (finishesItem && cat && cat.remainingItems.length === 1) {
        setCelebration(`${item.category} complete!`);
      } else if (finishesItem) {
        setCelebration(`${item.name} complete!`);
      }
    }
    setCoach((c) => ({
      ...c,
      step: c.step + 1,
      lastActionLabel: doneCount > 0 ? `${doneCount >= current.chunkCount ? 'Done' : 'Partial'}: ${item.name}` : c.lastActionLabel,
      sessionChunks: c.sessionChunks + (doneCount > 0 ? 1 : 0),
      sessionGain: c.sessionGain + (doneCount > 0 ? item.weightPercent * (doneCount / item.requiredCount) : 0),
      todayPlan: doneCount > 0
        ? {
            date: dailySeed(),
            chunks: (c.todayPlan?.date === dailySeed() ? c.todayPlan.chunks : 0) + 1,
            gain: (c.todayPlan?.date === dailySeed() ? c.todayPlan.gain : 0)
              + item.weightPercent * (doneCount / item.requiredCount),
          }
        : c.todayPlan,
      history: doneCount > 0
        ? [...c.history.slice(-29), {
            itemId: item.id, category: item.category, kind: current.kind,
            gainPercent: item.weightPercent * (doneCount / item.requiredCount),
            at: Date.now(),
          }]
        : c.history,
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

  const stuckOnCategory = () => {
    if (!current) return;
    triggerHaptic('light');
    const category = current.task.item.category;
    setCoach((c) => ({
      ...c,
      step: c.step + 1,
      stuckCategories: [...new Set([...(c.stuckCategories ?? []), category])],
    }));
    setVoiceNote(`Parked ${category} for this session — Fast will give you other types. Restore anytime below.`);
  };

  const voiceCheckOff = () => {
    const Rec = (window as unknown as { SpeechRecognition?: new () => {
      lang: string; interimResults: boolean; maxAlternatives: number;
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null; start: () => void;
    }; webkitSpeechRecognition?: unknown }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: new () => {
      lang: string; interimResults: boolean; maxAlternatives: number;
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null; start: () => void;
    } }).webkitSpeechRecognition;
    if (!Rec || !current) {
      setVoiceNote('Voice is not available in this browser — tap Done, Partial or Skip instead.');
      return;
    }
    setVoiceNote('Listening… say “done”, “partial”, “skip” or “map”.');
    const rec = new Rec();
    rec.lang = 'en-IN'; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onerror = () => setVoiceNote('Did not catch that — tap a button instead.');
    rec.onresult = (e) => {
      const said = e.results[0]?.[0]?.transcript ?? '';
      const cmd = parseVoiceCommand(said);
      setVoiceNote(cmd ? `Heard “${said}”` : `Heard “${said}” — try done, partial, skip or map.`);
      if (cmd === 'done') recordAndAdvance(current.chunkCount);
      else if (cmd === 'partial') setPartial(Math.max(1, Math.floor(current.chunkCount / 2)));
      else if (cmd === 'skip') skip();
      else if (cmd === 'map' && current.task.linkedPin) onShowOnMap(current.task.linkedPin.id, { checklistId: current.task.item.id, category: current.task.linkedPin!.category, source: 'Showing Fast task', label: current.label });
      else if (cmd === 'undo' && canUndo) onUndo();
    };
    try { rec.start(); } catch { setVoiceNote('Voice could not start — tap a button instead.'); }
  };

  const shareRecap = async () => {
    const text = `GTA 6 Tracker session: ${coach.sessionChunks} chunks, +${coach.sessionGain.toFixed(2)}% · now ${currentPct.toFixed(1)}%`;
    try {
      if (navigator.share) await navigator.share({ title: 'GTA 6 session recap', text });
      else await navigator.clipboard.writeText(text);
      setVoiceNote('Session recap ready to share.');
    } catch (err) {
      // A user cancelling the share sheet is not a failure; anything else
      // (clipboard denied, share unsupported) must tell the user.
      if ((err as { name?: string } | null)?.name !== 'AbortError') {
        setVoiceNote('Could not share recap — try again.');
      }
    }
  };

  const resetSession = () => setCoach((c) => ({ ...c, history: [], cooldownUntil: {}, recentSkips: [], stuckCategories: [], step: 0, sessionGain: 0, sessionChunks: 0, shuffleNonce: 0, sessionSeed: Math.random().toString(36).slice(2, 9) }));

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
              title: platStats ? 'Platinum session' : 'Session',
              meaning: platStats
                ? `Platinum focus is on: ${platStats.remaining} trophies left. Fast gives one trophy chunk at a time, mixed to avoid burnout.`
                : `${coach.sessionChunks} chunks done this session for +${coach.sessionGain.toFixed(2)}%. Fast gives one chunk at a time, mixed to avoid burnout.`,
              action: 'Stopping early is fine — progress is saved.',
            }}>
              {platStats ? `Platinum focus · ${platStats.remaining} trophies left` : `${coach.sessionChunks} chunks · +${coach.sessionGain.toFixed(2)}% this session`} · one chunk at a time, mixed to avoid burnout
            </Explainable>
          </div>
        </div>
      </GlassCard>

      <CoachCard state={state} analytics={analytics} compact />

      <DeadlinePlanCard plan={plan} chunksDoneToday={todayPlan.chunks} gainToday={todayPlan.gain} dayList={dayList} />

      {missableWarnings(state, 1).map((m) => (
        <Explainable key={m.id} className="block w-full rounded-2xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs" explanation={{
          title: 'Missable warning',
          meaning: `${m.title}: ${m.whatCanBeMissed} It can become unavailable ${m.whenUnavailable}.`,
          action: m.howToPrevent,
        }}>
          <span className="font-bold text-amber-700 dark:text-amber-300">⚠ Missable: </span>
          <span className="text-[var(--text-secondary)]">{m.title} — check before advancing the story.</span>
        </Explainable>
      ))}

      {celebration && (
        <div className="relative overflow-hidden rounded-3xl bg-[var(--accent-soft-primary)] px-4 py-4 text-center" role="status">
          <div className="pointer-events-none absolute inset-0 flex items-start justify-around text-lg" aria-hidden>
            {['🎉', '✨', '🏆', '✨', '🎉'].map((e, i) => (
              <span key={i} className="animate-bounce" style={{ animationDelay: `${i * 120}ms` }}>{e}</span>
            ))}
          </div>
          <div className="relative text-base font-bold">{celebration}</div>
          <button type="button" onClick={() => setCelebration(null)} className="relative mt-2 min-h-11 rounded-full glass-pill px-4 text-xs font-bold">
            Nice — keep going
          </button>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center gap-2">
        <label className="flex-1 min-w-0 glass-well rounded-full flex items-center gap-1.5 px-2.5 min-h-[44px]">
          <MapPin className="h-4 w-4 text-[var(--accent-secondary-ink)] shrink-0" />
          <select
            value={currentRegion}
            onChange={(e) => onSetCurrentRegion(e.target.value as RegionTag)}
            aria-label="Current region"
            className="w-full bg-transparent text-[11px] font-semibold outline-none truncate"
          >
            {REGIONS.map((r) => <option key={r} value={r}>From: {r}</option>)}
          </select>
        </label>
        <ExplainInfoButton className="-mx-2.5" explanation={{
          title: 'From: county',
          meaning: `Tell Fast where you are in the game (now: ${currentRegion}). It prefers tasks nearby.`,
          action: 'Tap the county name and pick where you actually are.',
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
          meaning: 'Mood (Chill / Mixed / Grind), and things to exclude like cars, hunting, weapons or main story.',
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

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <GlassSegmentedControl fullWidth ariaLabel="Mood mode"
              options={[{ value: 'chill', label: 'Chill' }, { value: 'balanced', label: 'Mixed' }, { value: 'grind', label: 'Grind' }]}
              value={coach.intensity}
              onChange={(v) => setCoach((c) => ({ ...c, intensity: v as FastIntensity, shuffleNonce: (c.shuffleNonce ?? 0) + 1 }))} />
          </div>
          <button type="button" onClick={shuffle} aria-label="Shuffle next task"
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full glass-pill px-3 text-xs font-bold active:scale-95 transition">
            <Shuffle className="h-4 w-4" /> Shuffle
          </button>
          <ExplainInfoButton className="-mx-2.5" explanation={{
            title: 'Mood & Shuffle',
            meaning: 'Chill = tiny chunks, max variety. Mixed = max 3 of a collectible, 1–2 activities, kinds rotate. Grind = up to 5, still never back-to-back same type. Shuffle re-rolls the pick with a weighted mix of variety, county, trophy and your skip/done history.',
            action: 'Not feeling this task? Shuffle. Tired? Chill.',
          }} />
        </div>
        <Explainable className="glass-well block w-full rounded-2xl px-3.5 py-2.5" explanation={{
          title: 'Burnout meter',
          meaning: `Burnout is ${burnout.label.toLowerCase()} (${burnout.score}/100) based on how repetitive your recent chunks were. Fast auto-switches kinds and gives a reward chunk after 3 grinds.${burnout.breakSuggested ? ' A short break would help.' : ''}`,
          action: burnout.breakSuggested ? 'Consider a break, or switch to Chill.' : 'Nothing to do — Fast keeps the mix varied.',
        }}>
          <span className="flex items-center justify-between text-[11px] font-semibold">
            <span>Burnout meter</span><span>{burnout.label}{burnout.breakSuggested ? ' · break?' : ''}</span>
          </span>
          <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-black/20">
            <span className="block h-full rounded-full bg-[var(--accent-primary)] transition-all" style={{ width: `${Math.max(4, burnout.score)}%` }} />
          </span>
        </Explainable>
        {mixPreview.length > 1 && (
          <div className="flex items-center gap-1.5">
            <Explainable className="glass-well flex min-w-0 flex-1 flex-wrap items-center gap-1.5 rounded-2xl px-3 py-2 text-[11px] font-semibold" explanation={{
              title: 'Session mix preview',
              meaning: `Your next ${mixPreview.length} chunk types: ${mixPreview.map((m) => m.kind).join(' → ')}. Kinds rotate so nothing repeats back-to-back.`,
              action: 'Tap Shuffle to reshuffle the mix.',
            }}>
              <span className="text-[var(--text-muted)]">Mix:</span>
              {mixPreview.map((m, i) => (
                <span key={i} className="rounded-full bg-[var(--accent-soft-primary)] px-2 py-0.5 capitalize">{m.kind}</span>
              ))}
            </Explainable>
            <button type="button" onClick={shuffle} aria-label="Reshuffle session mix"
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full glass-pill active:scale-95 transition">
              <Shuffle className="h-4 w-4" />
            </button>
          </div>
        )}
        {mutedCategories.length > 0 && (
          <div className="glass-well flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-xs">
            <span className="min-w-0 truncate text-[var(--text-muted)]">Not today: {mutedCategories.join(', ')}</span>
            <button type="button" onClick={() => setCoach((c) => ({ ...c, mutedToday: { date: dailySeed(), categories: [] } }))}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 font-semibold text-[var(--accent-primary-ink)]">
              <RotateCcw className="h-3.5 w-3.5" /> Restore
            </button>
          </div>
        )}
      </div>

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
              meaning: `One small piece of a bigger requirement: ${current.label}, for +${current.gainPercent.toFixed(2)}%. You do not need to finish the whole category.`,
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
              action: 'Higher is not always better — Fast balances gain and variety so you do not burn out.',
            }}>+{current.gainPercent.toFixed(2)}%</Explainable>
            <Explainable className="rounded-full glass-well px-2 py-0.5 tabular-nums" explanation={{
              title: 'Chunk size',
              meaning: `This chunk is ${current.chunkCount.toLocaleString()} ${current.task.item.unit}. Change mood above: Chill smaller, Grind bigger (max 5).`,
              action: 'Too big? Skip it, or switch mood to Chill.',
            }}>{current.chunkCount.toLocaleString()} {current.task.item.unit}</Explainable>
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

          {(() => { const near = trophyForChecklist(state, current.task.item.id); return near ? (
            <Explainable className="flex w-full items-center gap-1.5 rounded-2xl bg-amber-500/10 px-3 py-2 text-xs font-semibold" explanation={{
              title: 'Trophy proximity',
              meaning: `This chunk feeds “${near.name}”, which is ${near.remaining} step${near.remaining === 1 ? '' : 's'} from unlocking.`,
              action: 'Finish this chunk to get closer to that trophy.',
            }}>
              <Trophy className="h-4 w-4 shrink-0 text-amber-500" />
              <span>{near.remaining} step{near.remaining === 1 ? '' : 's'} from “{near.name}”</span>
            </Explainable>
          ) : null; })()}

          <div className="h-2 rounded-full glass-well overflow-hidden" aria-hidden>
            <div
              className="h-full bg-[var(--accent-primary)] transition-all"
              style={{ width: `${Math.min(100, (current.targetCount / current.task.item.requiredCount) * 100)}%` }}
            />
          </div>

          {current.task.item.id === 'challenges' && (() => {
            const picks = nextUntickedChallenges(state.checklist['challenges']?.subChecked ?? [], current.chunkCount);
            return picks.length ? (
              <ul className="space-y-1 text-xs text-[var(--text-secondary)]" aria-label="Suggested challenges">
                {picks.map((ch) => (
                  <li key={ch.id}><strong>{ch.name}</strong> ({ch.category}) — {ch.requirement}</li>
                ))}
              </ul>
            ) : null;
          })()}

          {current.reasons.length > 0 && (
            <ul className="space-y-1 text-[11px] text-[var(--text-muted)]">
              {current.reasons.map((r) => (
                <li key={r}>
                  <Explainable className="flex w-full items-start gap-1.5" explanation={{
                    title: 'Why this chunk?',
                    meaning: `Fast picked this chunk partly because: ${r} It balances gain, nearby tasks, variety and burnout risk.`,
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

          <div className="space-y-2">
            <button
              type="button"
              disabled={partial === 0}
              onClick={() => { triggerHaptic('success'); playSfx('complete'); recordAndAdvance(partial ?? current.chunkCount); }}
              className="flex min-h-[52px] w-full min-w-0 items-center justify-center gap-2 whitespace-nowrap rounded-full glass-primary px-4 text-base font-bold active:scale-[0.98] transition disabled:opacity-50"
            >
              <Check className="h-5 w-5 shrink-0" />
              <span className="whitespace-nowrap">{partial !== null ? 'Save partial & next' : 'Done — next task'}</span>
            </button>
            <div className="flex items-stretch gap-2">
              {partial === null && current.chunkCount > 1 && (
                <button type="button" onClick={() => setPartial(Math.max(1, Math.floor(current.chunkCount / 2)))}
                  className="flex min-h-[48px] min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-full glass-pill px-3 text-sm font-semibold active:scale-95 transition">
                  Partial
                </button>
              )}
              {current.task.linkedPin && (
                <button type="button" onClick={() => onShowOnMap(current.task.linkedPin!.id, { checklistId: current.task.item.id, category: current.task.linkedPin!.category, source: 'Showing Fast task', label: current.label })}
                  className="flex min-h-[48px] min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full glass-pill px-3 text-sm font-semibold text-[var(--accent-secondary-ink)] active:scale-95 transition"
                  aria-label={`Open ${current.task.item.name} on map`}>
                  <MapPin className="h-4 w-4 shrink-0" /> Map
                </button>
              )}
              <button type="button" onClick={skip}
                className="flex min-h-[48px] min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full glass-pill px-3 text-sm font-semibold text-[var(--text-muted)] active:scale-95 transition"
                aria-label={`Skip ${current.task.item.name} for now`} title="Skip — snoozes for the next 15 tasks">
                <BellOff className="h-4 w-4 shrink-0" /> Skip
              </button>
              <ExplainInfoButton className="shrink-0 self-center" explanation={{
                title: 'Done, Partial & Skip',
                meaning: 'Done ticks the whole chunk and gives you the next task. Partial is for when you only did some of it. Map shows where it is. The bell is Skip: it snoozes this task for the next 15 chunks without ticking anything.',
                action: 'Finished it? Done. Did some? Partial. Not in the mood? Skip — it will come back later.',
              }} />
            </div>
            <div className="flex w-full min-w-0 items-center gap-1">
              <button type="button" onClick={stuckOnCategory}
                className="flex min-h-[44px] min-w-0 flex-1 items-center justify-center rounded-2xl glass-well px-3 py-2 text-center text-xs font-semibold leading-snug text-[var(--text-muted)] active:scale-95 transition">
                <span className="min-w-0 break-words">I&apos;m stuck — skip {current.task.item.category} this session</span>
              </button>
              <ExplainInfoButton className="shrink-0" explanation={{
                title: "I'm stuck",
                meaning: `Parks every ${current.task.item.category} task for this session, so Fast only gives other types. Nothing is ticked or deleted, and other tabs still show them.`,
                action: 'Tap it when a whole type is frustrating you. Restore parked types anytime, or reset the session.',
              }} />
            </div>
            <button type="button" onClick={muteTypeToday}
              className="flex min-h-[44px] w-full min-w-0 items-center justify-center rounded-2xl glass-well px-3 py-2 text-center text-xs font-semibold leading-snug text-[var(--text-muted)] active:scale-95 transition">
              <span className="min-w-0 break-words">Not {current.task.item.category} today</span>
            </button>
          </div>
        </GlassCard>
      )}

      {stuckCategories.length > 0 && (
        <div className="glass-well rounded-2xl px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="min-w-0 truncate text-[var(--text-muted)]">Parked this session: {stuckCategories.join(', ')}</span>
          <span className="flex shrink-0 items-center">
            <ExplainInfoButton className="-my-2" explanation={{
              title: 'Parked categories',
              meaning: `Fast is not assigning ${stuckCategories.join(', ')} this session because you tapped “I'm stuck”. Your progress in them is untouched.`,
              action: 'Tap Restore to bring them back into Fast.',
            }} />
            <button type="button" onClick={() => setCoach((c) => ({ ...c, stuckCategories: [] }))}
              className="inline-flex min-h-11 items-center gap-1 font-semibold text-[var(--accent-primary-ink)]">
              <RotateCcw className="h-3.5 w-3.5" /> Restore
            </button>
          </span>
        </div>
      )}


      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={voiceCheckOff} className="min-h-11 flex-1 whitespace-nowrap rounded-full glass-pill px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5">
          <Mic className="h-4 w-4" /> Voice check-off
        </button>
        {canUndo && (
          <button type="button" onClick={onUndo} className="min-h-11 flex-1 whitespace-nowrap rounded-full glass-pill px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5">
            <Undo2 className="h-4 w-4" /> Undo{coach.lastActionLabel ? ` ${coach.lastActionLabel.split(':')[0]}` : ' last'}
          </button>
        )}
        <button type="button" onClick={() => void shareRecap()} className="min-h-11 flex-1 whitespace-nowrap rounded-full glass-pill px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5">
          <Share2 className="h-4 w-4" /> Session recap
        </button>
        <ExplainInfoButton explanation={{
          title: 'Voice, undo & recap',
          meaning: 'Voice check-off listens for “done”, “partial”, “skip” or “map” if your browser supports it. Undo reverses your last Done/Partial. Session recap shares your chunks and % gain as text.',
          action: 'Tap Voice and speak, or just use the buttons — they do the same thing.',
        }} />
      </div>
      {voiceNote && <p className="text-xs text-[var(--text-muted)]" role="status">{voiceNote}</p>}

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

      <GlassBottomSheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Fast 100% Filters" subtitle="Chunk size & exclusions" initialSnap="full">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <span className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)]">Chunk size
              <ExplainInfoButton className="-my-2" explanation={{
                title: 'Intensity',
                meaning: 'Chill gives tiny chunks (max 2 collectibles), Mixed max 3 with kind rotation, Grind up to 5 — never 11 of one type, never same type back-to-back. High burnout forces Chill.',
                action: 'Pick Chill on tired days, Grind when you want to push.',
              }} />
            </span>
            <GlassSegmentedControl fullWidth ariaLabel="Chunk size"
              options={[{ value: 'chill', label: 'Chill' }, { value: 'balanced', label: 'Mixed' }, { value: 'grind', label: 'Grind' }]}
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
            <GlassToggle label="Nearby only (From county)" checked={coach.nearbyOnly} onChange={(v) => setCoach((c) => ({ ...c, nearbyOnly: v }))} />
            <GlassToggle label="Finish-it hunt (nearly done first)" checked={coach.huntMode} onChange={(v) => setCoach((c) => ({ ...c, huntMode: v }))} />
          </div>
          </div>
          <Explainable className="block w-full text-[11px] text-[var(--text-muted)] leading-relaxed" explanation={{
            title: 'How chunks work',
            meaning: 'Big requirements are split into chunks, and kinds rotate so you never grind one thing back-to-back.',
            action: 'Nothing to set here — just finish chunks.',
          }}>
            Big requirements are split into chunks; kinds rotate so you never grind one thing back-to-back.
          </Explainable>
        </div>
      </GlassBottomSheet>
    </div>
  );
}
