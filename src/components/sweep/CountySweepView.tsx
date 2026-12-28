import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronDown, MapPin as MapPinIcon, Navigation, Search } from 'lucide-react';
import { loadAllMapPins, PIN_CATEGORY_META } from '../../data/mapPins';
import { CHECKLIST_MAP } from '../../data/checklist';
import type { MapPin, MapPinCategory, TrackerState } from '../../types';
import {
  currentCounty, deadlinePinRank, groupPinsByCounty, isMissablePin, isPinFound, nextStop,
} from '../../utils/countySweep';
import { CategoryIcon } from '../map/categoryIcons';
import { isPlatinumFocus, isPlatinumPin, platinumChecklistIds } from '../../utils/focus';
import { analyseCoach, loadCoachMemory } from '../../utils/coach';
import { computeAnalyticsMemoized } from '../../utils/progress';
import { Explainable, ExplainInfoButton } from '../common/Explain';
import { nearestRoute } from '../../utils/playPlus';
import { computeDeadlinePlan } from '../../utils/deadlinePlan';
import { buildFastTaskQueue } from '../../utils/fastQueue';
import { CHECKLIST_ITEMS } from '../../data/checklist';

interface Props {
  state: TrackerState;
  onToggleChecklistSubItem: (checklistId: string, subId: string) => void;
  onToggleTrophySubItem: (trophyId: string, subId: string) => void;
  onToggleTrophyUnlocked: (trophyId: string, unlocked: boolean) => void;
  onToggleDroneCell: (vanId: string, raceNum: 1 | 2 | 3) => void;
  onToggleCustomPinDone: (pinId: string) => void;
  onSetChecklistValue: (itemId: string, value: number) => void;
  onMigratePinIds?: (aliases: Record<string, string>) => void;
  onShowOnMap: (pinId: string, focus?: { source: string; label?: string }) => void;
}

const RESUME_KEY = 'gta6-county-sweep-resume-v1';
const PAGE = 60;

interface Resume { countyId?: string; hideCompleted?: boolean; category?: string; lastPinId?: string; x?: number; y?: number }

function loadResume(): Resume {
  try { return JSON.parse(window.localStorage.getItem(RESUME_KEY) ?? '{}') as Resume; } catch { return {}; }
}

export function CountySweepView(props: Props) {
  const { state } = props;
  const [dataPins, setDataPins] = useState<MapPin[]>([]);
  const [search, setSearch] = useState('');
  const [resume, setResume] = useState<Resume>(() => loadResume());
  const [hideCompleted, setHideCompleted] = useState(Boolean(resume.hideCompleted));
  const [category, setCategory] = useState<string>(resume.category ?? 'all');
  const [expanded, setExpanded] = useState<string | null>(resume.countyId ?? null);
  const [visibleCount, setVisibleCount] = useState(PAGE);
  const platinum = isPlatinumFocus(state);
  const [platinumOnly, setPlatinumOnly] = useState(platinum);
  useEffect(() => { setPlatinumOnly(platinum); }, [platinum]);
  const platinumIds = useMemo(() => platinumChecklistIds(state), [state]);
  const coach = useMemo(
    () => analyseCoach(state, computeAnalyticsMemoized(state), loadCoachMemory()),
    [state],
  );
  const migratedRef = useRef(false);

  useEffect(() => {
    let alive = true;
    loadAllMapPins().then(({ pins, aliases }) => {
      if (!alive) return;
      setDataPins(pins);
      if (!migratedRef.current) { migratedRef.current = true; props.onMigratePinIds?.(aliases); }
    }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allPins = useMemo<MapPin[]>(() => {
    const builtIn = dataPins.map((pin) => {
      const ov = state.pinOverrides[pin.id];
      return ov ? { ...pin, x: ov.x, y: ov.y, isApprox: false } : pin;
    });
    return [...builtIn, ...state.customPins];
  }, [dataPins, state.pinOverrides, state.customPins]);

  const groups = useMemo(() => groupPinsByCounty(allPins, state), [allPins, state]);
  const current = useMemo(() => currentCounty(groups), [groups]);
  const expandedId = expanded ?? current?.id ?? null;
  const hiddenSet = useMemo(() => new Set(state.hiddenPinIds), [state.hiddenPinIds]);
  const totalFound = groups.reduce((s, g) => s + g.found, 0);
  const totalPins = groups.reduce((s, g) => s + g.total, 0);

  const persist = (patch: Resume) => {
    setResume((prev) => {
      const next = { ...prev, ...patch };
      try { window.localStorage.setItem(RESUME_KEY, JSON.stringify(next)); } catch { /* quota */ }
      return next;
    });
  };

  const togglePin = (pin: MapPin) => {
    const wasFound = isPinFound(pin, state, hiddenSet);
    persist({ countyId: expandedId ?? undefined, lastPinId: pin.id, x: pin.x, y: pin.y });
    if (pin.droneVanId) {
      ([1, 2, 3] as const).forEach((r) => {
        const cur = Boolean(state.droneMatrix[`${pin.droneVanId}-${r}`]);
        if (wasFound === cur) props.onToggleDroneCell(pin.droneVanId as string, r);
      });
      return;
    }
    if (pin.checklistId && pin.subItemId) return props.onToggleChecklistSubItem(pin.checklistId, pin.subItemId);
    if (pin.trophyId && pin.subItemId) return props.onToggleTrophySubItem(pin.trophyId, pin.subItemId);
    if (pin.trophyId) return props.onToggleTrophyUnlocked(pin.trophyId, !wasFound);
    props.onToggleCustomPinDone(pin.id);
    // Category-linked count sync: ticking a flamingo/card/etc. here moves the
    // 100% checklist count (and therefore Fast) by one, and vice versa.
    const linkedId = PIN_CATEGORY_META[pin.category]?.linkedChecklistId;
    if (linkedId && linkedId !== 'main-story' && CHECKLIST_MAP[linkedId] && !CHECKLIST_MAP[linkedId].isCurrency) {
      const cur = state.checklist[linkedId]?.current ?? 0;
      props.onSetChecklistValue(linkedId, cur + (wasFound ? -1 : 1));
    }
  };

  const categories = useMemo(() => {
    const set = new Set<MapPinCategory>();
    for (const g of groups) for (const p of g.pins) set.add(p.category);
    return [...set].sort((a, b) => PIN_CATEGORY_META[a].label.localeCompare(PIN_CATEGORY_META[b].label));
  }, [groups]);

  const matches = (pin: MapPin) => {
    if (platinumOnly && !isPlatinumPin(pin, platinumIds, PIN_CATEGORY_META[pin.category]?.linkedChecklistId)) return false;
    if (category !== 'all' && pin.category !== category) return false;
    if (hideCompleted && isPinFound(pin, state, hiddenSet)) return false;
    const q = search.trim().toLowerCase();
    if (q && !`${pin.title} ${PIN_CATEGORY_META[pin.category].label} ${pin.region ?? ''}`.toLowerCase().includes(q)) return false;
    return true;
  };

  const deadlinePlan = useMemo(() => computeDeadlinePlan(
    state, computeAnalyticsMemoized(state),
    buildFastTaskQueue(CHECKLIST_ITEMS, state.checklist, [], {
      currentChapter: state.settings.currentChapter, currentRegion: state.fastCurrentRegion ?? 'Leonida Keys',
      countyFilter: 'all', categoryFilter: 'all', excludeCars: false, excludeHunting: false,
      excludeWeapons: false, excludeMainStory: false, currentChapterOnly: false,
      spoilerSafe: state.settings.spoilerFree, snoozedIds: new Set(state.snoozedTaskIds ?? []),
    }), 'balanced',
  ), [state]);
  const deadlineOn = deadlinePlan.enabled;
  const next = current ? nextStop(current, state, resume.x != null ? { x: resume.x, y: resume.y ?? 0 } : null, deadlineOn) : null;
  const route5 = useMemo(
    () => (current && next ? nearestRoute(current.pins, state, { x: next.x, y: next.y }, 5, deadlineOn) : []),
    [current, next, state, deadlineOn],
  );

  if (!dataPins.length) {
    return (
      <Explainable className="glass-card block w-full p-8 text-center text-xs text-[var(--text-muted)]" explanation={{
        title: 'Loading county sweep',
        meaning: 'The full map pin list is loading so items can be grouped by county.',
        action: 'Wait a moment. If it never loads, check your connection and reopen Sweep.',
      }}>Loading county sweep…</Explainable>
    );
  }

  return (
    <div className="space-y-3">
      <Explainable className="glass-card block w-full rounded-3xl p-4" explanation={{
        title: 'County Sweep progress',
        meaning: `${totalFound.toLocaleString()} of ${totalPins.toLocaleString()} sweep items done (${totalPins ? Math.round((totalFound / totalPins) * 1000) / 10 : 0}%). This counts every collectible, activity and findable except main missions — it is not the official game percentage.`,
        action: 'Clear one county at a time, south to north. Ticks here sync Map, 100% and Fast automatically.',
      }}>
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">South → North sweep</div>
            <div className="text-2xl font-bold tabular-nums">{totalFound.toLocaleString()} / {totalPins.toLocaleString()}</div>
            <div className="text-xs text-[var(--text-muted)]">{platinum ? 'Platinum focus · trophy-needed items first' : 'Everything except main missions'} · ticks sync Map, 100% &amp; Fast</div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-bold tabular-nums">{totalPins ? Math.round((totalFound / totalPins) * 1000) / 10 : 0}%</div>
            <div className="text-xs text-[var(--text-muted)]">{(totalPins - totalFound).toLocaleString()} remaining</div>
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${totalPins ? (totalFound / totalPins) * 100 : 0}%` }} />
        </div>
      </Explainable>

      {deadlineOn && (
        <Explainable className="glass-well block w-full rounded-2xl px-3.5 py-2.5 text-xs" explanation={{
          title: 'Deadline Plan in Sweep',
          meaning: `${deadlinePlan.daysLeft} days to ${deadlinePlan.deadlineDate}: ${deadlinePlan.chunksPerDay} chunks/day, ${deadlinePlan.pinsPerDay.toLocaleString()} pins/day would clear every pin. Sweep order now puts missable pins first, then trophy pins, then the rest — next stop and route follow that. ${deadlinePlan.warning ?? ''}`,
          action: 'Follow Next stop / Route. Change date or hours in Settings and this reorders instantly.',
        }}>
          <span className="font-semibold">🎯 Deadline {deadlinePlan.deadlineDate}: </span>
          <span className="text-[var(--text-muted)]">
            {deadlinePlan.daysLeft} days left · {deadlinePlan.chunksPerDay} chunks/day · missable &amp; trophy pins first
            {deadlinePlan.warning ? ` · ⚠ ${deadlinePlan.warning}` : ''}
          </span>
        </Explainable>
      )}

      {coach.enabled && coach.countyFocus && (
        <Explainable className="glass-well block w-full rounded-2xl px-3.5 py-2.5 text-xs" ariaLabel="Explain Coach county focus" explanation={{
          title: 'Coach county focus',
          meaning: `The Coach suggests ${coach.countyFocus.name} next. Burnout risk is ${coach.fatigueScore}/100 (${coach.fatigueLevel}); ${coach.sessionPlan.summary}`,
          action: 'Sweep that county below, or ignore it and play anywhere — ticks still sync everywhere.',
        }}>
          <span className="font-semibold">Coach: </span>
          <span className="text-[var(--text-muted)]">
            {coach.headline} · burnout risk {coach.fatigueScore}/100 ({coach.fatigueLevel}) · {coach.sessionPlan.summary}
          </span>
        </Explainable>
      )}

      {next && current && (
        <div className="glass-card rounded-3xl p-4" aria-label="Next stop">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            <Navigation className="h-3.5 w-3.5" /> Next stop · {current.name}
            {isMissablePin(next) && <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400"><AlertTriangle className="h-3.5 w-3.5" /> Missable</span>}
            <ExplainInfoButton className="ml-auto -my-2" explanation={{
              title: 'Next stop',
              meaning: `The nearest remaining item in ${current.name}, with missable items first so you do not lose them. The icon is its type, and “Approximate” means the pin position is community-estimated, not exact. “Missable” means it can be lost after a story point.`,
              action: 'Go there in game, then tap “Mark done — next” to tick it and get the following stop. Tap Map to see exactly where it is.',
            }} />
          </div>
          <div className="mt-2 flex items-center gap-3">
            <CategoryIcon category={next.category} size={40} />
            <div className="min-w-0 flex-1">
              <div className="break-words font-bold leading-snug">{next.title}</div>
              <div className="break-words text-xs leading-relaxed text-[var(--text-muted)]">
                {PIN_CATEGORY_META[next.category].label}{next.region ? ` · ${next.region}` : ''}{next.isApprox ? ' · Approximate' : ''}
              </div>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => togglePin(next)} className="glass-primary min-h-11 min-w-0 flex-1 whitespace-nowrap px-4 text-sm font-bold">
              Mark done — next
            </button>
            <button type="button" onClick={() => props.onShowOnMap(next.id, { source: 'Showing Sweep stop', label: next.title })} className="glass-pill min-h-11 px-4 text-sm font-bold" aria-label={`Show ${next.title} on map`}>
              Map
            </button>
          </div>
        </div>
      )}

      {route5.length > 1 && current && (
        <section className="glass-card rounded-3xl p-4" aria-label="Next 5 route">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold">Route: next {route5.length} nearest</h2>
            <ExplainInfoButton className="-my-2" explanation={{
              title: 'Next 5 route',
              meaning: `The ${route5.length} nearest remaining stops in ${current.name}, ordered nearest-first from your next stop so you zig-zag less.`,
              action: 'Do them in order, ticking each in Sweep or Map. Tap a stop to see it on the Map.',
            }} />
          </div>
          <ol className="mt-2 space-y-1.5">
            {route5.map((pin, i) => (
              <li key={pin.id}>
                <button type="button" onClick={() => props.onShowOnMap(pin.id, { source: 'Showing Sweep stop', label: pin.title })}
                  className="flex min-h-11 w-full items-center gap-2.5 rounded-2xl glass-well px-3 text-left text-xs font-semibold">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full glass-primary text-[11px] font-bold">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{pin.title}</span>
                  <span className="shrink-0 text-[var(--text-muted)]">{PIN_CATEGORY_META[pin.category].label}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="glass-card space-y-2 rounded-3xl p-3">
        <label className="flex min-h-11 items-center gap-2 rounded-full bg-slate-900/5 px-3 dark:bg-white/10">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setVisibleCount(PAGE); }}
            placeholder="Search sweep items"
            aria-label="Search sweep items"
            className="w-full bg-transparent text-base outline-none"
          />
        </label>
        <div className="flex gap-2">
          <select
            value={category}
            aria-label="Filter by category"
            onChange={(e) => { setCategory(e.target.value); setVisibleCount(PAGE); persist({ category: e.target.value }); }}
            className="min-h-11 min-w-0 flex-1 rounded-full bg-slate-900/5 px-3 text-sm font-semibold dark:bg-white/10"
          >
            <option value="all">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{PIN_CATEGORY_META[c].label}</option>)}
          </select>
          <button
            type="button"
            aria-pressed={hideCompleted}
            onClick={() => { const v = !hideCompleted; setHideCompleted(v); persist({ hideCompleted: v }); }}
            className={`min-h-11 shrink-0 rounded-full px-3.5 text-sm font-bold ${hideCompleted ? 'glass-primary' : 'glass-pill'}`}
          >
            Hide done
          </button>
          <button
            type="button"
            aria-pressed={platinumOnly}
            onClick={() => { setPlatinumOnly(!platinumOnly); setVisibleCount(PAGE); }}
            className={`min-h-11 shrink-0 rounded-full px-3.5 text-sm font-bold ${platinumOnly ? 'glass-primary' : 'glass-pill'}`}
          >
            Platinum only
          </button>
          <ExplainInfoButton className="-mx-1" explanation={{
            title: 'Sweep filters',
            meaning: 'Search finds items by name, type or area. The category dropdown shows one type, like collectibles. Hide done hides ticked items. Platinum only shows just items needed for trophies. Filters only change what you see, never your progress.',
            action: 'Turn Platinum only on if you are trophy hunting; turn it off for full 100% sweeping. Set category back to All categories to see everything.',
          }} />
        </div>
      </div>

      {groups.map((group) => {
        const isOpen = expandedId === group.id;
        const filtered = isOpen
          ? [...group.pins.filter(matches)].sort((a, b) => deadlineOn
              ? deadlinePinRank(a) - deadlinePinRank(b)
                || Number(isPinFound(a, state, hiddenSet)) - Number(isPinFound(b, state, hiddenSet))
              : 0)
          : [];
        const shown = filtered.slice(0, visibleCount);
        return (
          <section key={group.id} className="glass-card overflow-hidden rounded-3xl" aria-label={group.name}>
            <div className="flex items-center">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => { setExpanded(isOpen ? '' : group.id); setVisibleCount(PAGE); persist({ countyId: group.id }); }}
              className="flex min-h-[64px] min-w-0 flex-1 items-center gap-3 p-4 pr-1 text-left"
            >
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: group.color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{group.name}{current?.id === group.id ? ' · current' : ''}</span>
                <span className="block text-xs tabular-nums text-[var(--text-muted)]">
                  {group.found.toLocaleString()}/{group.total.toLocaleString()} · {group.remaining.toLocaleString()} remaining
                </span>
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                  <span className="block h-full rounded-full" style={{ width: `${group.percent}%`, background: group.color }} />
                </span>
              </span>
              <span className="shrink-0 text-sm font-bold tabular-nums">{group.percent}%</span>
              <ChevronDown className={`h-5 w-5 shrink-0 transition ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            <ExplainInfoButton className="-mx-1" explanation={{
              title: `${group.name} county`,
              meaning: `${group.found.toLocaleString()} of ${group.total.toLocaleString()} items done here (${group.percent}%), ${group.remaining.toLocaleString()} remaining.${current?.id === group.id ? ' “Current” means this is the southernmost county with items left, so sweep it next.' : ''} The coloured dot and bar are just this county's colour.`,
              action: isOpen ? 'Tap the county name to collapse it. Tick items below as you find them.' : 'Tap the county name to open its item list.',
            }} />
            </div>
            {isOpen && (
              <div className="border-t border-[var(--border-hairline)]">
                {shown.length === 0 && (
                  <Explainable className="block w-full p-4 text-sm text-[var(--text-muted)]" explanation={{
                    title: 'Nothing matches here',
                    meaning: 'No items in this county match your search and filters. They may all be done, or hidden by Hide done / Platinum only / category.',
                    action: 'Clear the search, set category to All, or turn Hide done and Platinum only off.',
                  }}>Nothing matches here.</Explainable>
                )}
                {shown.map((pin) => {
                  const found = isPinFound(pin, state, hiddenSet);
                  return (
                    <div key={pin.id} className="flex min-h-[56px] items-center gap-2 border-b border-[var(--border-hairline)] px-3 py-2 last:border-b-0">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={found}
                        aria-label={`Mark ${pin.title} ${found ? 'not done' : 'done'}`}
                        onClick={() => togglePin(pin)}
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 transition ${found ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-400/50 text-transparent'}`}
                      >
                        <Check className="h-5 w-5" strokeWidth={3} />
                      </button>
                      <CategoryIcon category={pin.category} size={32} done={found} />
                      <Explainable className="min-w-0 flex-1" ariaLabel={`Explain ${pin.title}`} explanation={{
                        title: pin.title,
                        meaning: `${PIN_CATEGORY_META[pin.category].label}${pin.region ? ` in ${pin.region}` : ''}, in ${group.name}. ${found ? 'Already ticked as done.' : 'Not done yet.'}${pin.isApprox ? ' Approximate: the pin position is community-estimated, not exact.' : ''}${isPlatinumPin(pin, platinumIds, PIN_CATEGORY_META[pin.category]?.linkedChecklistId) ? ' Trophy: needed for a trophy / Platinum.' : ''}${isMissablePin(pin) ? ' Missable: it can be lost after a story point, so get it soon.' : ''}`,
                        action: 'Tap the round tick to mark it done or undo it. Tap the map pin button to see it on the Map. Ticks sync Map, 100% and Fast.',
                      }}>
                        <div className={`break-words text-sm font-semibold leading-snug ${found ? 'line-through opacity-55' : ''}`}>{pin.title}</div>
                        <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-[var(--text-muted)]">
                          <span>{PIN_CATEGORY_META[pin.category].label}</span>
                          {pin.region && <span>· {pin.region}</span>}
                          {pin.isApprox && <span>· Approximate</span>}
                          {isPlatinumPin(pin, platinumIds, PIN_CATEGORY_META[pin.category]?.linkedChecklistId) && <span className="font-bold text-[var(--accent-secondary-ink)]">· Trophy</span>}
                          {isMissablePin(pin) && <span className="inline-flex items-center gap-0.5 font-bold text-amber-600 dark:text-amber-400"><AlertTriangle className="h-3 w-3" /> Missable</span>}
                        </div>
                      </Explainable>
                      <button
                        type="button"
                        onClick={() => props.onShowOnMap(pin.id, { source: 'Showing Sweep stop', label: pin.title })}
                        aria-label={`Show ${pin.title} on map`}
                        className="glass-pill flex h-11 w-11 shrink-0 items-center justify-center"
                      >
                        <MapPinIcon className="h-4.5 w-4.5" />
                      </button>
                    </div>
                  );
                })}
                {filtered.length > shown.length && (
                  <div className="flex items-center">
                    <button type="button" onClick={() => setVisibleCount((v) => v + PAGE)} className="min-h-11 min-w-0 flex-1 text-sm font-bold text-[var(--accent-primary-ink)]">
                      Show more ({shown.length.toLocaleString()} of {filtered.length.toLocaleString()})
                    </button>
                    <ExplainInfoButton explanation={{
                      title: 'Show more',
                      meaning: `Only the first ${shown.length.toLocaleString()} matching items are shown so the list stays fast. ${filtered.length.toLocaleString()} match in total.`,
                      action: 'Tap Show more to load the next batch, or use search/category to narrow the list.',
                    }} />
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
