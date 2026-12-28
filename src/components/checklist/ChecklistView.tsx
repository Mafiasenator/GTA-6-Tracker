/*
 * ============================================================================
 * FILE: src/components/checklist/ChecklistView.tsx — Liquid Glass 100% Checklist
 * ============================================================================
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Check,
  ChevronRight,
  EyeOff,
  LayoutList,
  MapPin,
  Minus,
  Pin,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import { CHECKLIST_ITEMS, CHECKLIST_MAP } from '../../data/checklist';
import { CHAPTERS } from '../../data/chapters';
import { findPinIdForChecklist } from '../../data/pinLinks';
import { TROPHY_MAP } from '../../data/trophies';
import type { ChecklistCategory, ChecklistItem, RegionTag, TrackerState } from '../../types';
import { CONFIDENCE_META, formatNumber, MISSABLE_META } from '../../utils/format';
import { characterTag, type CharacterTag } from '../../utils/playPlus';
import { getChecklistItemFraction, type TrackerAnalytics } from '../../utils/progress';
import { Explainable, ExplainInfoButton } from '../common/Explain';
import { GlassBadge } from '../common/GlassBadge';
import { ScrollReveal } from '../common/ScrollReveal';
import {
  CheckBounce,
  GlassBottomSheet,
  GlassChip,
  GlassSegmentedControl,
  triggerHaptic,
} from '../ui/LiquidGlass';
import { ChallengesDropdown } from './ChallengesDropdown';
import {
  DroneRaceMatrix,
  ShootingRangeMatrix,
  WainkCategoryCounters,
} from './GranularTrackers';

type StatusFilter = 'all' | 'incomplete' | 'completed' | 'pinned' | 'post_game';
type SortMode = 'official' | 'order' | 'alpha' | 'priority' | 'missable' | 'incomplete_first' | 'completed_first';

interface ChecklistViewProps {
  state: TrackerState;
  analytics: TrackerAnalytics;
  highlightedId: string | null;
  onClearHighlight: () => void;
  onSetValue: (id: string, val: number) => void;
  onToggleComplete: (id: string) => void;
  onToggleSubItem: (itemId: string, subId: string) => void;
  onToggleDroneCell: (vanId: string, raceNum: 1 | 2 | 3) => void;
  onToggleShootingCell: (courseId: string, tier: number) => void;
  onSetWainkCategory: (catId: string, val: number) => void;
  onToggleFocusItem: (itemId: string) => void;
  onSetNote: (itemId: string, note: string) => void;
  onSetCustomStatus: (itemId: string, status: 'default' | 'pinned' | 'deferred') => void;
  onJumpToTrophy: (trophyId: string) => void;
  onShowOnMap: (pinId: string, focus?: { checklistId?: string; source: string; label?: string }) => void;
}

const CATEGORIES: ('All' | ChecklistCategory)[] = [
  'All',
  'Main Story',
  'Optional Missions & Tasks',
  'Strangers & Freaks',
  'Robberies',
  'Fencing & Laundering',
  'Collectibles',
  'Exploration',
  'Challenges',
  'Races',
  'Shooting Activities',
  'Sports & Recreation',
  'Wildlife & Animal Research',
  'Discoveries',
  'Character-Specific',
];

const REGIONS: ('All' | RegionTag)[] = [
  'All',
  'Leonida Keys',
  'Port Gellhorn',
  'Vice City',
  'Kelly County',
  'Balsero',
  'Ambrosia',
  'Moreau',
  'Statewide',
];

export function ChecklistView({
  state,
  analytics,
  highlightedId,
  onClearHighlight,
  onSetValue,
  onToggleComplete,
  onToggleSubItem,
  onToggleDroneCell,
  onToggleShootingCell,
  onSetWainkCategory,
  onToggleFocusItem,
  onSetNote,
  onSetCustomStatus,
  onJumpToTrophy,
  onShowOnMap,
}: ChecklistViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | ChecklistCategory>('All');
  const [region, setRegion] = useState<'All' | RegionTag>('All');
  const [chapter, setChapter] = useState<'all' | number>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [hideCompleted, setHideCompleted] = useState(false);
  const [missableOnly, setMissableOnly] = useState(false);
  const [numericalOnly, setNumericalOnly] = useState(false);
  const [character, setCharacter] = useState<'all' | CharacterTag>('all');
  const [upToChapter, setUpToChapter] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('official');
  const [viewMode, setViewMode] = useState<'cards' | 'mirror'>('cards');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (highlightedId) {
      if (highlightedId === 'challenges') {
        // Home/search arrival: show the existing Challenges Completed card
        // (clear anything that could filter it out) with its embedded
        // 80-challenges dropdown expanded, instead of the detail sheet.
        setViewMode('cards');
        clearFilters();
        const scrollTimer = window.setTimeout(() => {
          document.getElementById('chk-challenges')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
        const timer = window.setTimeout(onClearHighlight, 2500);
        return () => { window.clearTimeout(scrollTimer); window.clearTimeout(timer); };
      } else {
        setSelectedId(highlightedId);
        const el = document.getElementById(`chk-${highlightedId}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      const timer = window.setTimeout(onClearHighlight, 2500);
      return () => window.clearTimeout(timer);
    }
  }, [highlightedId, onClearHighlight]);

  const clearFilters = () => {
    setSearch('');
    setCategory('All');
    setRegion('All');
    setChapter('all');
    setStatusFilter('all');
    setHideCompleted(false);
    setMissableOnly(false);
    setNumericalOnly(false);
    setCharacter('all');
    setUpToChapter(false);
    setSortMode('official');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const prioRank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    const riskRank: Record<string, number> = {
      confirmed_missable: 0,
      story_decision: 1,
      disputed_potential: 2,
      time_sensitive: 3,
      safe_post_game: 4,
    };

    const items = CHECKLIST_ITEMS.filter((item) => {
      const p = state.checklist[item.id];
      const done = Boolean(p?.completed);

      if (category !== 'All' && item.category !== category) return false;
      if (region !== 'All' && !item.regions.includes(region)) return false;
      if (chapter !== 'all' && item.chapter !== chapter) return false;
      if (hideCompleted && done) return false;
      if (statusFilter === 'completed' && !done) return false;
      if (statusFilter === 'incomplete' && done) return false;
      if (statusFilter === 'pinned' && p?.customStatus !== 'pinned') return false;
      if (statusFilter === 'post_game' && (done || item.chapter !== 6)) return false;
      if (missableOnly && item.missableRisk === 'safe_post_game') return false;
      if (numericalOnly && !item.isNumerical) return false;
      if (character !== 'all' && characterTag(item) !== character) return false;
      // Spoiler-safe per chapter: hide future-chapter requirements on request.
      if (upToChapter && item.chapter > state.settings.currentChapter && item.chapter !== 0) return false;

      if (q) {
        const hay = `${item.name} ${item.oneLiner} ${item.category} ${item.officialGroup} ${item.instructions.join(' ')} ${item.tips.join(' ')} ${item.subItems?.map((s) => s.label).join(' ') ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    items.sort((a, b) => {
      const aDone = Boolean(state.checklist[a.id]?.completed);
      const bDone = Boolean(state.checklist[b.id]?.completed);
      if (sortMode === 'alpha') return a.name.localeCompare(b.name);
      if (sortMode === 'priority') return prioRank[a.priority] - prioRank[b.priority];
      if (sortMode === 'missable') return riskRank[a.missableRisk] - riskRank[b.missableRisk];
      if (sortMode === 'incomplete_first') return Number(aDone) - Number(bDone) || a.officialOrder - b.officialOrder;
      if (sortMode === 'completed_first') return Number(bDone) - Number(aDone) || a.officialOrder - b.officialOrder;
      if (sortMode === 'official') return a.officialOrder - b.officialOrder;
      return a.order - b.order;
    });

    return items;
  }, [search, category, region, chapter, hideCompleted, statusFilter, missableOnly, numericalOnly, character, upToChapter, sortMode, state.checklist, state.settings.currentChapter]);

  const activeFilterCount =
    (category !== 'All' ? 1 : 0) +
    (region !== 'All' ? 1 : 0) +
    (chapter !== 'all' ? 1 : 0) +
    (sortMode !== 'official' ? 1 : 0) +
    (hideCompleted ? 1 : 0) +
    (missableOnly ? 1 : 0) +
    (numericalOnly ? 1 : 0) + (character !== 'all' ? 1 : 0) + (upToChapter ? 1 : 0);

  const officialOrderedAll = useMemo(
    () => [...CHECKLIST_ITEMS].sort((a, b) => a.officialOrder - b.officialOrder),
    []
  );

  const selectedItem = selectedId ? CHECKLIST_MAP[selectedId] ?? null : null;

  return (
    <div className="space-y-4">
      {/* Frosted Summary Card */}
      <div className="glass-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <Explainable className="min-w-0 space-y-1" explanation={{
            title: 'Your 100% completion',
            meaning: `The big number is your weighted 100% progress: each of the ${analytics.story100ItemsTotal} requirements counts for its own share (its “weight”), so finishing a big one moves this more than a small one. ${analytics.story100ItemsCompleted} of ${analytics.story100ItemsTotal} requirements are fully complete. The split underneath is how the game divides the 100%: Story & Tasks 77%, Exploration 20%, Discovery 3%.`,
            action: 'Work through the requirements below — every count you raise nudges this number up. The bar underneath shows the same percentage.',
          }}>
            <span className="flex items-baseline gap-2.5">
              <span className="text-3xl sm:text-4xl font-bold tracking-tight tabular-nums" style={{ color: 'var(--accent-tertiary)' }}>
                {analytics.story100WeightedPercent.toFixed(1)}%
              </span>
              <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                {analytics.story100ItemsCompleted} / {analytics.story100ItemsTotal} complete
              </span>
            </span>
            <span className="block text-xs text-[var(--text-secondary)]">
              Story &amp; Tasks 77% · Exploration 20% · Discovery 3%
            </span>
          </Explainable>
          <div className="flex items-center gap-1">
            <GlassSegmentedControl
              ariaLabel="Checklist view mode"
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: 'cards', label: 'Cards', icon: <LayoutList className="h-3.5 w-3.5" /> },
                { value: 'mirror', label: 'Game Mirror', icon: <Table2 className="h-3.5 w-3.5" /> },
              ]}
            />
            <ExplainInfoButton className="-my-2 -mx-2" explanation={{
              title: 'Cards or Game Mirror?',
              meaning: 'Cards is the friendly view: one card per requirement with details, filters and steppers. Game Mirror copies the exact order of the PS5 Stats → 100% Completion screen in the game, so you can copy numbers across line by line.',
              action: 'Use Cards day to day. Switch to Game Mirror when you want to check your numbers against the game screen.',
            }} />
          </div>
        </div>
        <Explainable className="flex w-full items-center -mb-3" ariaLabel="Explain overall progress bar" explanation={{
          title: 'Overall progress bar',
          meaning: `This bar fills as your weighted 100% rises — it is currently ${analytics.story100WeightedPercent.toFixed(1)}% full. It is the same number as the big percentage above, just drawn as a bar.`,
          action: 'Nothing to tap here beyond this explanation — raise any requirement count below and watch it grow.',
        }}>
          <span className="block h-2 w-full rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
            <span
              className="block h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.min(100, analytics.story100WeightedPercent)}%`,
                background: 'var(--scroll-gradient)',
              }}
            />
          </span>
        </Explainable>
      </div>

      {viewMode === 'mirror' ? (
        <div className="glass-card overflow-hidden">
          <Explainable className="flex w-full items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-hairline)] text-xs text-[var(--text-muted)]" explanation={{
            title: 'Game Mirror order',
            meaning: `These rows follow the same order as PS5 Stats → 100% Completion in the game, grouped the same way. The percentage on the right is your weighted 100% progress (${analytics.story100WeightedPercent.toFixed(1)}%).`,
            action: 'Open that screen in the game and copy each number into the matching row here, top to bottom.',
          }}>
            <span>PS5 Stats → 100% Completion order</span>
            <span className="font-bold tabular-nums text-[var(--text-primary)]">{analytics.story100WeightedPercent.toFixed(1)}%</span>
          </Explainable>
          <div className="divide-y divide-[var(--border-hairline)]">
            {officialOrderedAll.map((item, idx) => {
              const showGrp = idx === 0 || officialOrderedAll[idx - 1].officialGroup !== item.officialGroup;
              const cur = state.checklist[item.id]?.current ?? 0;
              const done = Boolean(state.checklist[item.id]?.completed);
              return (
                <div key={item.id}>
                  {showGrp && (
                    <Explainable className="flex w-full items-center bg-[var(--glass-well-bg)] px-4 py-2 text-[11px] font-semibold text-[var(--text-muted)] -my-1" explanation={{
                      title: `${item.officialGroup} group`,
                      meaning: `“${item.officialGroup}” is one of the game's own sections on the 100% Completion screen. The rows under this heading belong to that section, in the game's order.`,
                      action: 'Match this heading to the same heading in the game, then copy the numbers row by row.',
                    }}>
                      {item.officialGroup}
                    </Explainable>
                  )}
                  <div className={`px-4 py-2.5 flex items-center justify-between gap-2 ${done ? 'bg-emerald-500/6' : ''}`}>
                    <button
                      onClick={() => setSelectedId(item.id)}
                      className="flex items-center gap-2.5 min-w-0 text-left"
                    >
                      <span className="text-[11px] text-[var(--text-muted)] tabular-nums w-5 shrink-0">{item.officialOrder}</span>
                      <span className={`text-xs sm:text-sm font-medium truncate ${done ? 'text-emerald-700 dark:text-emerald-300' : ''}`}>
                        {item.name}
                      </span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={item.requiredCount}
                        value={cur}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          onSetValue(item.id, Number.isNaN(v) ? 0 : v);
                        }}
                        className="glass-well w-16 sm:w-20 rounded-xl px-2 py-1.5 text-right text-xs font-semibold tabular-nums outline-none"
                        aria-label={`${item.name} value`}
                      />
                      <span className="hidden sm:inline text-xs text-[var(--text-muted)] tabular-nums w-16">
                        / {formatNumber(item.requiredCount, item.isCurrency)}
                      </span>
                      <CheckBounce
                        checked={done}
                        onClick={() => onToggleComplete(item.id)}
                        ariaLabel={done ? `Mark ${item.name} incomplete` : `Mark ${item.name} complete`}
                      />
                      <ExplainInfoButton className="-my-2 -mx-2" explanation={{
                        title: item.name,
                        meaning: `Row ${item.officialOrder} in the game's order. You have ${formatNumber(cur, item.isCurrency)} of ${formatNumber(item.requiredCount, item.isCurrency)}${done ? ' — done, so the row is tinted green' : ''}. This requirement is worth ${item.weightPercent}% of the total 100%. ${item.oneLiner}`,
                        action: 'Type your in-game number into the box, tap the circle to mark it fully done or undo that, or tap the name for the full guide.',
                      }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          {/* Compact Glass Search + Filter Sheet Trigger */}
          <div className="flex items-center gap-2">
            <div className="glass-card min-w-0 flex-1 flex items-center gap-2.5 rounded-full px-4 py-2.5 min-h-[44px]">
              <Search className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Filter Story 100% checklist"
                placeholder="Search 35 requirements…"
                className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
              />
              {search && (
                <button type="button" aria-label="Clear checklist search" onClick={() => setSearch('')} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <ExplainInfoButton className="-mx-2" explanation={{
              title: 'Search & Filters',
              meaning: `Search matches requirement names, descriptions and sub-items. Filters narrows the ${CHECKLIST_ITEMS.length} requirements by category, region, chapter and more — the number badge on the Filters button is how many filters are switched on. Filtering only hides rows; it never changes your progress.`,
              action: 'Type to find one requirement fast, or tap Filters to show only what you need. Tap Reset (in the chip row) to show everything again.',
            }} />
            <button
              type="button"
              onClick={() => setFiltersOpen(true)}
              className={`glass-pill shrink-0 inline-flex items-center gap-1.5 px-4 min-h-[44px] text-xs font-semibold ${
                activeFilterCount > 0 ? 'text-[var(--accent-primary-ink)] border-[var(--border-strong)]' : ''
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              Filters
              {activeFilterCount > 0 && (
                <span className="inline-flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-1 text-[10px] font-bold text-white tabular-nums">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          {/* Quick Chip Rail */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                ['all', 'All'],
                ['incomplete', 'Remaining'],
                ['completed', 'Done'],
                ['pinned', 'Pinned'],
                ['post_game', 'Post-Game'],
              ] as [StatusFilter, string][]
            ).map(([val, label]) => (
              <GlassChip
                key={val}
                active={statusFilter === val}
                label={label}
                onClick={() => setStatusFilter(val)}
              />
            ))}
            <GlassChip
              active={hideCompleted}
              icon={<EyeOff className="h-3.5 w-3.5" />}
              label="Hide Done"
              onClick={() => setHideCompleted((v) => !v)}
            />
            <GlassChip
              active={missableOnly}
              label="Missable"
              onClick={() => setMissableOnly((v) => !v)}
            />
            {([['lucia', 'Lucia'], ['jason', 'Jason'], ['both', 'Both']] as ['lucia' | 'jason' | 'both', string][]).map(([val, label]) => (
              <GlassChip key={val} active={character === val} label={label}
                onClick={() => setCharacter(character === val ? 'all' : val)} />
            ))}
            <GlassChip active={upToChapter} label="Up to my chapter"
              onClick={() => setUpToChapter((v) => !v)} />
            <ExplainInfoButton className="-my-2 -mx-1 shrink-0" explanation={{
              title: 'Quick filter chips',
              meaning: 'All shows every requirement. Remaining hides finished ones, Done shows only finished ones, Pinned shows ones you pinned, and Post-Game shows unfinished endgame requirements. Hide Done and Missable stack on top: Missable keeps only things you could permanently lose by advancing the story.',
              action: 'Tap a chip to filter instantly; tap it again (or Reset) to clear. Check Missable before big story missions.',
            }} />
            {(activeFilterCount > 0 || statusFilter !== 'all' || search) && (
              <GlassChip
                icon={<RotateCcw className="h-3.5 w-3.5" />}
                label="Reset"
                onClick={clearFilters}
              />
            )}
          </div>

          {/* Checklist Cards */}
          <div className="space-y-3">
            {filtered.length === 0 ? (
              <div className="glass-card p-10 text-center space-y-3">
                <Explainable className="block w-full text-center" explanation={{
                  title: 'Nothing matches',
                  meaning: 'Your search and filters together hide every requirement. Nothing is deleted — your progress is untouched, the rows are just filtered out.',
                  action: 'Tap Reset Filters to clear the search and filters and show all requirements again.',
                }}>
                  <span className="text-sm font-medium text-[var(--text-secondary)]">
                    No requirements match your filters.
                  </span>
                </Explainable>
                <button onClick={clearFilters} className="glass-pill px-4 py-2 text-xs font-semibold">
                  Reset Filters
                </button>
              </div>
            ) : (
              filtered.map((item, idx) => {
                const showGroupHeader =
                  sortMode === 'official' &&
                  category === 'All' &&
                  (idx === 0 || filtered[idx - 1].officialGroup !== item.officialGroup);
                const groupStat = showGroupHeader
                  ? analytics.story100GroupStats.find((g) => g.group === item.officialGroup)
                  : null;
                return (
                  <div key={item.id} className="space-y-2.5">
                    {showGroupHeader && (
                      <Explainable className="flex w-full items-center justify-between gap-2 px-1 -my-1.5" explanation={{
                        title: `${item.officialGroup} group`,
                        meaning: groupStat
                          ? `“${item.officialGroup}” is one of the game's own 100% sections. ${groupStat.completed} of its ${groupStat.total} requirements are fully complete, and the ${groupStat.percent}% is this group's weighted progress — partial counts on big requirements count for more than small ones.`
                          : `“${item.officialGroup}” is one of the game's own 100% sections; the cards under this heading belong to it.`,
                        action: 'Work through the cards under this heading to raise the group percentage. It feeds into your overall 100% at the top.',
                      }}>
                        <span className="text-xs font-semibold text-[var(--text-muted)]">
                          {item.officialGroup}
                        </span>
                        {groupStat && (
                          <span className="text-xs font-semibold tabular-nums text-[var(--text-muted)]">
                            {groupStat.completed}/{groupStat.total} · {groupStat.percent}%
                          </span>
                        )}
                      </Explainable>
                    )}
                    <ScrollReveal delayMs={Math.min(idx, 5) * 24}>
                      <ChecklistCardRow
                        item={item}
                        progress={state.checklist[item.id]}
                        compact={state.settings.compactMode}
                        highlighted={highlightedId === item.id}
                        onOpenDetail={() => setSelectedId(item.id)}
                        onSetValue={(v) => onSetValue(item.id, v)}
                        onToggleComplete={() => onToggleComplete(item.id)}
                        embedded={item.id === 'challenges' ? (
                          <ChallengesDropdown
                            subChecked={state.checklist['challenges']?.subChecked ?? []}
                            manualCurrent={state.checklist['challenges']?.current ?? 0}
                            onToggle={(id) => onToggleSubItem('challenges', id)}
                            onJumpToTrophy={onJumpToTrophy}
                            forceOpen={highlightedId === 'challenges'}
                          />
                        ) : undefined}
                      />
                    </ScrollReveal>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Filters Bottom Sheet */}
      <GlassBottomSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filter & Sort"
        subtitle={`${filtered.length} of ${CHECKLIST_ITEMS.length} shown`}
        initialSnap="half"
        headerRight={
          activeFilterCount > 0 ? (
            <button
              onClick={clearFilters}
              className="text-xs font-semibold text-[var(--accent-primary-ink)] px-2 py-1"
            >
              Reset
            </button>
          ) : undefined
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-muted)]">Category</span>
                <ExplainInfoButton className="-my-2 -mx-2" explanation={{
              title: 'Category filter',
              meaning: 'Categories group requirements by kind of activity — collectibles, races, robberies and so on. Picking one shows only that kind.',
              action: 'Pick a category when you want a session of one activity type. Choose All Categories to see everything.',
            }} />
              </div>
              <select
                value={category}
                aria-label="Category"
                onChange={(e) => setCategory(e.target.value as 'All' | ChecklistCategory)}
                className="glass-well w-full rounded-2xl px-3.5 py-2.5 text-sm outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c} className="bg-white dark:bg-slate-900">
                    {c === 'All' ? 'All Categories' : c}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-muted)]">Region</span>
                <ExplainInfoButton className="-my-2 -mx-2" explanation={{
              title: 'Region filter',
              meaning: 'Shows only requirements tied to one area of Leonida, like Vice City or the Leonida Keys. Statewide ones can be done anywhere.',
              action: 'Pick the region you are playing in right now to see what is worth doing nearby.',
            }} />
              </div>
              <select
                value={region}
                aria-label="Region"
                onChange={(e) => setRegion(e.target.value as 'All' | RegionTag)}
                className="glass-well w-full rounded-2xl px-3.5 py-2.5 text-sm outline-none"
              >
                {REGIONS.map((r) => (
                  <option key={r} value={r} className="bg-white dark:bg-slate-900">
                    {r === 'All' ? 'All Regions' : r}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-muted)]">Chapter</span>
                <ExplainInfoButton className="-my-2 -mx-2" explanation={{
              title: 'Chapter filter',
              meaning: 'Shows requirements by the story chapter they belong to. Later chapters unlock as the story opens up; the last chapter is post-game clean-up.',
              action: 'Pick your current chapter to avoid spoilers and locked content, or All Chapters for the full list.',
            }} />
              </div>
              <select
                value={chapter}
                aria-label="Chapter"
                onChange={(e) => setChapter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                className="glass-well w-full rounded-2xl px-3.5 py-2.5 text-sm outline-none"
              >
                <option value="all" className="bg-white dark:bg-slate-900">All Chapters</option>
                {CHAPTERS.filter((c) => c.id > 0).map((c) => (
                  <option key={c.id} value={c.id} className="bg-white dark:bg-slate-900">
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--text-muted)]">Sort By</span>
                <ExplainInfoButton className="-my-2 -mx-2" explanation={{
              title: 'Sort order',
              meaning: 'Game Official Order matches the PS5 100% screen. Recommended Order is a sensible play order. Remaining/Completed First group by status, Priority puts the most important first, Missable Risk puts things you could lose first, and Alphabetical is A–Z.',
              action: 'Stay on Game Official Order to match the game, or pick Missable Risk before story missions. Sorting never changes progress.',
            }} />
              </div>
              <select
                value={sortMode}
                aria-label="Sort By"
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="glass-well w-full rounded-2xl px-3.5 py-2.5 text-sm outline-none"
              >
                <option value="official" className="bg-white dark:bg-slate-900">Game Official Order</option>
                <option value="order" className="bg-white dark:bg-slate-900">Recommended Order</option>
                <option value="incomplete_first" className="bg-white dark:bg-slate-900">Remaining First</option>
                <option value="completed_first" className="bg-white dark:bg-slate-900">Completed First</option>
                <option value="priority" className="bg-white dark:bg-slate-900">Priority</option>
                <option value="missable" className="bg-white dark:bg-slate-900">Missable Risk</option>
                <option value="alpha" className="bg-white dark:bg-slate-900">Alphabetical</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <GlassChip active={hideCompleted} label="Hide Completed" onClick={() => setHideCompleted((v) => !v)} />
            <GlassChip active={missableOnly} label="Missable Only" onClick={() => setMissableOnly((v) => !v)} />
            <GlassChip active={numericalOnly} label="Numerical Only" onClick={() => setNumericalOnly((v) => !v)} />
            <ExplainInfoButton className="-my-2 -mx-1" explanation={{
              title: 'Extra filter switches',
              meaning: 'Hide Completed removes finished requirements. Missable Only keeps things you could permanently lose. Numerical Only keeps requirements with a count to raise (like 12/50) and hides simple yes/no ones. They combine with the dropdowns above, and apply instantly.',
              action: 'Tap to switch each on or off, then tap Show Results to close this sheet and see the filtered list.',
            }} />
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen(false)}
            className="w-full glass-primary py-3 text-sm font-semibold"
          >
            Show {filtered.length} Results
          </button>
        </div>
      </GlassBottomSheet>

      {/* Checklist Item Detail Bottom Sheet */}
      {selectedItem && (
        <ChecklistDetailSheet
          item={selectedItem}
          progress={state.checklist[selectedItem.id]}
          droneMatrix={state.droneMatrix}
          shootingMatrix={state.shootingMatrix}
          wainkCounts={state.wainkCounts}
          inSession={state.session.focusChecklistIds.includes(selectedItem.id)}
          onClose={() => setSelectedId(null)}
          onSetValue={(v) => onSetValue(selectedItem.id, v)}
          onToggleComplete={() => onToggleComplete(selectedItem.id)}
          onToggleSubItem={(subId) => onToggleSubItem(selectedItem.id, subId)}
          onToggleDroneCell={onToggleDroneCell}
          onToggleShootingCell={onToggleShootingCell}
          onSetWainkCategory={onSetWainkCategory}
          onToggleFocus={() => onToggleFocusItem(selectedItem.id)}
          onSetNote={(note) => onSetNote(selectedItem.id, note)}
          onSetCustomStatus={(s) => onSetCustomStatus(selectedItem.id, s)}
          onJumpToTrophy={(tid) => {
            setSelectedId(null);
            onJumpToTrophy(tid);
          }}
          onShowOnMap={(pinId, focus) => {
            setSelectedId(null);
            onShowOnMap(pinId, focus);
          }}
        />
      )}
    </div>
  );
}

function ChecklistCardRow({
  item,
  progress,
  compact,
  highlighted,
  onOpenDetail,
  onSetValue,
  onToggleComplete,
  embedded,
}: {
  item: ChecklistItem;
  progress: TrackerState['checklist'][string];
  compact: boolean;
  highlighted: boolean;
  onOpenDetail: () => void;
  onSetValue: (val: number) => void;
  onToggleComplete: () => void;
  /** Extra content rendered inside this card (e.g. the 80-challenges dropdown). */
  embedded?: ReactNode;
}) {
  const current = progress?.current ?? 0;
  const done = Boolean(progress?.completed || current >= item.requiredCount);
  const pct = Math.round(getChecklistItemFraction(item, current) * 100);
  const step = item.stepSize ?? 1;
  const riskMeta = MISSABLE_META[item.missableRisk];

  return (
    <div
      id={`chk-${item.id}`}
      className={`glass-card ${compact ? 'p-3.5' : 'p-4'} ${
        highlighted ? 'ring-2 ring-[var(--accent-primary)]' : ''
      } ${done ? 'opacity-85' : ''}`}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5">
          <CheckBounce
            checked={done}
            onClick={onToggleComplete}
            ariaLabel={done ? `Mark ${item.name} incomplete` : `Mark ${item.name} complete`}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1">
            <button
              type="button"
              onClick={onOpenDetail}
              className="min-w-0 flex-1 text-left group"
              aria-label={`Open details for ${item.name}`}
            >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className={`text-[15px] font-semibold tracking-tight leading-snug ${done ? 'line-through text-[var(--text-muted)]' : ''}`}>
                  {item.name}
                </h3>
                {item.missableRisk !== 'safe_post_game' && (
                  <GlassBadge tone={riskMeta.tone}>{riskMeta.shortLabel}</GlassBadge>
                )}
                {progress?.customStatus === 'pinned' && (
                  <GlassBadge tone="info">
                    <Pin className="h-2.5 w-2.5" /> Pinned
                  </GlassBadge>
                )}
              </div>
              {!compact && (
                <p className="mt-0.5 break-words text-xs leading-relaxed text-[var(--text-muted)]">
                  {item.oneLiner}
                </p>
              )}
            </div>
            <ChevronRight className="h-4 w-4 text-[var(--text-muted)] shrink-0 mt-1 transition-transform group-hover:translate-x-0.5" />
          </div>

            </button>
            <ExplainInfoButton className="-my-2 -mx-2" explanation={{
              title: item.name,
              meaning: `${item.oneLiner}${item.missableRisk !== 'safe_post_game' ? ` The “${riskMeta.shortLabel}” badge means this can be lost or locked out if you advance the story past a certain point — do it before then.` : ' This one is safe to finish after the story.'}${progress?.customStatus === 'pinned' ? ' The Pinned badge means you pinned it, so it shows under the Pinned chip.' : ''} The circle on the left is its done tick${done ? ' — currently ticked, so the title is crossed out' : ''}.`,
              action: 'Tap the title (or the › arrow) to open the full guide. Tap the circle to mark it complete, or tap again to undo.',
            }} />
          </div>
          <Explainable className="mt-1 flex w-full items-center gap-2.5 -mb-2" ariaLabel={`Explain ${item.name} progress bar`} explanation={{
            title: `${item.name} progress`,
            meaning: `The bar and ${pct}% show how far through this one requirement you are: ${formatNumber(current, item.isCurrency)} of ${formatNumber(item.requiredCount, item.isCurrency)}. It turns green at 100%. This requirement is worth ${item.weightPercent}% of the total 100%, so you have earned about ${((item.weightPercent * pct) / 100).toFixed(1)}% of that from it so far.`,
            action: done ? 'Done — nothing more needed here. Tap the circle if you ticked it by mistake.' : 'Raise the count with the + button below as you do it in the game, and the bar fills up.',
          }}>
            <span className="flex-1 h-1.5 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
              <span
                className="block h-full rounded-full transition-all duration-300"
                style={{
                  width: `${pct}%`,
                  background: done ? '#10b981' : 'var(--scroll-gradient)',
                }}
              />
            </span>
            <span className="text-[11px] font-semibold tabular-nums text-[var(--text-secondary)] shrink-0">
              {pct}%
            </span>
          </Explainable>
        </div>
      </div>

      {/* Inline Quick Stepper */}
      <div className="mt-3 pl-9 flex items-center justify-between gap-2">
        <Explainable className="flex min-w-0 flex-1 items-center -my-2 pr-1 text-[11px] font-medium leading-tight text-[var(--text-muted)]" ariaLabel={`Explain ${item.category} and ${item.weightPercent}% weight`} explanation={{
          title: `${item.weightPercent}% weight`,
          meaning: `“${item.category}” is the kind of activity this is. The ${item.weightPercent}% is its weight: finishing ${item.name} completely adds ${item.weightPercent}% to your total 100%, and part-finishing adds part of that. Bigger weight = bigger jump.`,
          action: 'Short on time? Requirements with a bigger weight move your 100% the most.',
        }}>
          {item.category} · {item.weightPercent}%
        </Explainable>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="glass-well inline-flex items-center rounded-full p-0.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onSetValue(current - step);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-[var(--hover-btn-bg)] transition active:scale-90"
              aria-label={`Decrease ${item.name} by ${formatNumber(step, item.isCurrency)}, currently ${formatNumber(current, item.isCurrency)} of ${formatNumber(item.requiredCount, item.isCurrency)}`}
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span
              className="min-w-[52px] text-center text-xs font-bold tabular-nums px-1"
              role="status"
              aria-label={`${item.name} progress: ${formatNumber(current, item.isCurrency)} of ${formatNumber(item.requiredCount, item.isCurrency)}`}
            >
              {formatNumber(current, item.isCurrency)}/{formatNumber(item.requiredCount, item.isCurrency)}
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onSetValue(current + step);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-[var(--hover-btn-bg)] transition active:scale-90"
              aria-label={`Increase ${item.name} by ${formatNumber(step, item.isCurrency)}, currently ${formatNumber(current, item.isCurrency)} of ${formatNumber(item.requiredCount, item.isCurrency)}`}
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          {!done && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('success');
                onSetValue(item.requiredCount);
              }}
              className="glass-pill px-2.5 h-8 text-[11px] font-semibold"
              aria-label={`Set ${item.name} to maximum ${formatNumber(item.requiredCount, item.isCurrency)} of ${formatNumber(item.requiredCount, item.isCurrency)}`}
            >
              Max
            </button>
          )}
          <ExplainInfoButton className="-my-2 -mx-2" explanation={{
            title: 'Count, stepper & Max',
            meaning: `The number is your count out of the target: ${formatNumber(current, item.isCurrency)} of ${formatNumber(item.requiredCount, item.isCurrency)}. − and + change it by ${formatNumber(step, item.isCurrency)} at a time.${done ? '' : ` Max jumps straight to ${formatNumber(item.requiredCount, item.isCurrency)} and marks it complete.`}`,
            action: done
              ? 'Use − if you counted too many, or tap the circle at the top-left to untick it.'
              : 'Tap + each time you do one in the game. Only tap Max if you have genuinely finished it — you can undo with − or the circle.',
          }} />
        </div>
      </div>
      {embedded}
    </div>
  );
}

function ChecklistDetailSheet({
  item,
  progress,
  droneMatrix,
  shootingMatrix,
  wainkCounts,
  inSession,
  onClose,
  onSetValue,
  onToggleComplete,
  onToggleSubItem,
  onToggleDroneCell,
  onToggleShootingCell,
  onSetWainkCategory,
  onToggleFocus,
  onSetNote,
  onSetCustomStatus,
  onJumpToTrophy,
  onShowOnMap,
}: {
  item: ChecklistItem;
  progress: TrackerState['checklist'][string];
  droneMatrix: Record<string, boolean>;
  shootingMatrix: Record<string, boolean>;
  wainkCounts: Record<string, number>;
  inSession: boolean;
  onClose: () => void;
  onSetValue: (val: number) => void;
  onToggleComplete: () => void;
  onToggleSubItem: (subId: string) => void;
  onToggleDroneCell: (vanId: string, raceNum: 1 | 2 | 3) => void;
  onToggleShootingCell: (courseId: string, tier: number) => void;
  onSetWainkCategory: (catId: string, val: number) => void;
  onToggleFocus: () => void;
  onSetNote: (note: string) => void;
  onSetCustomStatus: (status: 'default' | 'pinned' | 'deferred') => void;
  onJumpToTrophy: (trophyId: string) => void;
  onShowOnMap: (pinId: string, focus?: { checklistId?: string; source: string; label?: string }) => void;
}) {
  const linkedPinId = findPinIdForChecklist(item.id);
  const current = progress?.current ?? 0;
  const done = Boolean(progress?.completed || current >= item.requiredCount);
  const pct = Math.round(getChecklistItemFraction(item, current) * 100);
  const step = item.stepSize ?? 1;
  const confMeta = CONFIDENCE_META[item.confidence];

  return (
    <GlassBottomSheet
      open
      onClose={onClose}
      title={item.name}
      subtitle={`${item.officialGroup} · ${item.weightPercent}% weight`}
      initialSnap="full"
      headerRight={
        <CheckBounce
          checked={done}
          onClick={onToggleComplete}
          ariaLabel={done ? `Mark ${item.name} incomplete` : `Mark ${item.name} complete`}
        />
      }
    >
      <div className="space-y-4 text-xs">
        <Explainable className="block w-full" explanation={{
          title: item.name,
          meaning: `${item.oneLiner} It sits in the “${item.officialGroup}” section, is worth ${item.weightPercent}% of the total 100%. You are at ${formatNumber(current, item.isCurrency)} of ${formatNumber(item.requiredCount, item.isCurrency)} (${pct}%).`,
          action: 'Follow “How to Complete” below, and keep the counter updated as you go.',
        }}>
          <span className="block text-sm text-[var(--text-secondary)] leading-relaxed">{item.oneLiner}</span>
        </Explainable>

        {/* Big Touch Counter */}
        <div className="glass-well rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-1">
            <Explainable className="flex flex-1 items-center justify-between gap-2 -my-2" ariaLabel={`Explain ${item.name} progress percent`} explanation={{
              title: 'Progress percent',
              meaning: `${pct}% is how far through ${item.name} you are (${formatNumber(current, item.isCurrency)} of ${formatNumber(item.requiredCount, item.isCurrency)}), not your overall 100%. Finishing it adds its full ${item.weightPercent}% weight to the total.`,
              action: 'Raise the count below as you do it in the game; at 100% this turns green and counts as complete.',
            }}>
              <span className="text-xs font-semibold text-[var(--text-muted)]">Progress</span>
              <span className="text-sm font-bold tabular-nums">
                {pct}%
              </span>
            </Explainable>
            <ExplainInfoButton className="-my-2 -mx-2" explanation={{
              title: 'Counter controls',
              meaning: `The box shows your count out of ${formatNumber(item.requiredCount, item.isCurrency)}. − lowers it by ${formatNumber(step, item.isCurrency)}, the + button raises it by ${formatNumber(step, item.isCurrency)}, and you can also type a number straight into the box. The circle at the top of this sheet marks the whole requirement done or not done.`,
              action: 'Update it right after doing each one in the game so you never lose count. Typed too much? Use − to fix it.',
            }} />
          </div>
          <Explainable className="flex w-full items-center -my-2" ariaLabel={`Explain ${item.name} progress bar`} explanation={{
            title: 'Progress bar',
            meaning: `The bar fills in step with the ${pct}% above — ${formatNumber(current, item.isCurrency)} of ${formatNumber(item.requiredCount, item.isCurrency)} done${done ? ', so it is green and complete' : ''}.`,
            action: 'Nothing to set here; it follows the counter below.',
          }}>
            <span className="block h-2 w-full rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
              <span
                className="block h-full rounded-full transition-all duration-300"
                style={{ width: `${pct}%`, background: done ? '#10b981' : 'var(--scroll-gradient)' }}
              />
            </span>
          </Explainable>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onSetValue(current - step);
              }}
              className="glass-pill h-11 w-11 flex items-center justify-center"
              aria-label={`Decrease ${item.name} by ${formatNumber(step, item.isCurrency)}, currently ${formatNumber(current, item.isCurrency)} of ${formatNumber(item.requiredCount, item.isCurrency)}`}
            >
              <Minus className="h-4 w-4" />
            </button>
            <input
              type="number"
              min={0}
              max={item.requiredCount}
              value={current}
              aria-label={`${item.name} count, out of ${formatNumber(item.requiredCount, item.isCurrency)}`}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                onSetValue(Number.isNaN(parsed) ? 0 : parsed);
              }}
              className="flex-1 h-11 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-center text-sm font-bold tabular-nums outline-none"
            />
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onSetValue(current + step);
              }}
              className="glass-primary h-11 px-4 text-xs font-semibold inline-flex items-center gap-1"
            >
              <Plus className="h-4 w-4" /> +{formatNumber(step, item.isCurrency)}
            </button>
          </div>
        </div>

        {/* Metadata Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Explainable className="inline-flex items-center rounded-full -my-2" ariaLabel={`Explain category ${item.category}`} explanation={{
            title: `${item.category} category`,
            meaning: `This requirement is grouped under “${item.category}” — the kind of activity it is. The Filters sheet can show only one category at a time.`,
            action: 'Use the Category filter when you want a session of just this kind of activity.',
          }}>
            <GlassBadge tone="neutral">{item.category}</GlassBadge>
          </Explainable>
          <Explainable className="inline-flex items-center rounded-full -my-2" ariaLabel={`Explain recommended stage ${item.recommendedStage}`} explanation={{
            title: 'Recommended stage',
            meaning: `“${item.recommendedStage}” is when we suggest doing this — the point in the game where it is unlocked and makes sense, so you do not waste trips or hit locked areas.`,
            action: 'If you are earlier than this stage, leave it for later; if you are past it, it is safe to mop up now.',
          }}>
            <GlassBadge tone="info">{item.recommendedStage}</GlassBadge>
          </Explainable>
          {item.confidence !== 'confirmed' && (
            <Explainable className="inline-flex items-center rounded-full -my-2" ariaLabel={`Explain confidence ${confMeta.label}`} explanation={{
              title: `${confMeta.label} info`,
              meaning: `This badge is about how sure we are of the details: “${confMeta.label}” means it comes from community reports or is still disputed/unconfirmed, rather than verified in the game. The requirement itself still counts toward 100%.`,
              action: 'Follow the steps, but if something does not match in-game, trust the game and report it from Settings if it seems wrong.',
            }}>
              <GlassBadge tone={confMeta.tone}>{confMeta.label}</GlassBadge>
            </Explainable>
          )}
        </div>

        {item.missableNote && (
          <Explainable className="block w-full rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-amber-800 dark:text-amber-200 leading-relaxed" explanation={{
            title: 'Missable warning',
            meaning: `${item.missableNote} In plain terms: if you advance the story past the wrong point without doing this, you may not be able to finish it on this save.`,
            action: 'Do this before the story point mentioned, and keep a spare save before big missions if you can.',
          }}>
            <strong>Warning:</strong> {item.missableNote}
          </Explainable>
        )}

        {item.disputedNote && (
          <Explainable className="block w-full rounded-2xl border border-orange-500/25 bg-orange-500/10 p-3.5 text-orange-800 dark:text-orange-200 leading-relaxed" explanation={{
            title: 'Disputed detail',
            meaning: `${item.disputedNote} Sources disagree on this detail, so treat the exact numbers/steps here as best-known rather than certain.`,
            action: 'Trust what the game shows you, and report the mismatch from Settings.',
          }}>
            <strong>Note:</strong> {item.disputedNote}
          </Explainable>
        )}

        {/* Quick Actions */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={onToggleFocus}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold border transition ${
              inSession
                ? 'bg-rose-500/14 border-rose-500/30 text-rose-600 dark:text-rose-300'
                : 'glass-pill text-[var(--text-primary)]'
            }`}
          >
            <Timer className="h-3.5 w-3.5" />
            {inSession ? 'In Session' : 'Add to Session'}
          </button>
          {linkedPinId && (
            <button
              onClick={() => onShowOnMap(linkedPinId, { checklistId: item.id, source: 'Showing 100% task', label: item.name })}
              className="glass-pill inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--accent-secondary-ink)]"
            >
              <MapPin className="h-3.5 w-3.5" />
              Show on Map
            </button>
          )}
          <ExplainInfoButton className="-my-2 -mx-1" explanation={{
            title: 'Quick action buttons',
            meaning: `“${inSession ? 'In Session' : 'Add to Session'}” ${inSession ? 'means this requirement is in your current play session list; tapping removes it' : 'puts this requirement into your current play session list so you can focus on a few things at once'}.${linkedPinId ? ' “Show on Map” jumps to its pin on the map.' : ''}`,
            action: 'Add it to your session if you plan to do it next.',
          }} />
        </div>

        {/* Instructions */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-[var(--text-muted)]">How to Complete</span>
            <ExplainInfoButton className="-my-2 -mx-2" explanation={{
              title: 'How to Complete steps',
              meaning: 'These are the steps to finish this requirement, in order. They describe what to do in the game — reading or tapping them does not tick anything off.',
              action: 'Work through them top to bottom, then update the counter (or sub-checklist) above as each part gets done.',
            }} />
          </div>
          <ul className="space-y-1.5 list-disc list-inside text-[var(--text-secondary)] leading-relaxed">
            {item.instructions.map((stepText, idx) => (
              <li key={idx}>{stepText}</li>
            ))}
          </ul>
        </div>

        {/* Granular Trackers */}
        {item.id === 'drone-time-trials' ? (
          <DroneRaceMatrix matrix={droneMatrix} onToggleCell={onToggleDroneCell} />
        ) : item.id === 'shooting-range' ? (
          <ShootingRangeMatrix matrix={shootingMatrix} onToggleCell={onToggleShootingCell} />
        ) : (
          <>
            {item.id === 'waink-locations' && (
              <WainkCategoryCounters counts={wainkCounts} onSetCategory={onSetWainkCategory} />
            )}
            {item.subItems && item.subItems.length > 0 && item.id !== 'waink-locations' && (
              <div>
                <Explainable className="flex w-full items-center justify-between gap-2 mb-1 -mt-1" ariaLabel="Explain sub-checklist" explanation={{
                  title: 'Sub-checklist',
                  meaning: `This requirement breaks into ${item.subItems.length} individual pieces; you have ticked ${progress.subChecked.length}. The fraction is pieces done out of pieces total. Headings inside group related pieces together.`,
                  action: 'Tick each piece below as you finish it in the game. If the main counter does not move on its own, raise it with the counter above too.',
                }}>
                  <span className="text-xs font-semibold text-[var(--text-muted)]">Sub-Checklist</span>
                  <span className="text-xs text-[var(--text-muted)] tabular-nums">
                    {progress.subChecked.length} / {item.subItems.length}
                  </span>
                </Explainable>
                <div className="grid grid-cols-1 gap-1.5">
                  {item.subItems.map((sub, sIdx) => {
                    const showSubGroup =
                      Boolean(sub.group) &&
                      (sIdx === 0 || item.subItems![sIdx - 1].group !== sub.group);
                    const checked = progress.subChecked.includes(sub.id);
                    return (
                      <div key={sub.id} className="contents">
                        {showSubGroup && (
                          <Explainable className="sm:col-span-2 block w-full pt-2 -mb-1 text-[11px] font-semibold text-[var(--accent-secondary-ink)]" explanation={{
                            title: `${sub.group} group`,
                            meaning: `“${sub.group}” groups the sub-items below it — usually the same area, type or set — so you can clear them together in one trip.`,
                            action: 'Finish the pieces under this heading together, then move to the next group.',
                          }}>
                            {sub.group}
                          </Explainable>
                        )}
                        <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            triggerHaptic(checked ? 'light' : 'success');
                            onToggleSubItem(sub.id);
                          }}
                          aria-label={`${checked ? 'Untick' : 'Tick'} ${sub.label}`}
                          className={`glass-well min-w-0 flex-1 rounded-2xl p-2.5 text-left flex items-start gap-2.5 transition ${
                            checked ? 'bg-emerald-500/12 border-emerald-500/25' : ''
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border ${
                              checked ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-[var(--text-muted)]/45'
                            }`}
                          >
                            {checked && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={`font-medium ${checked ? 'line-through opacity-70' : ''}`}>
                              {sub.label}
                            </span>
                            {sub.detail && (
                              <span className="block text-[11px] text-[var(--text-muted)]">{sub.detail}</span>
                            )}
                          </span>
                        </button>
                        <ExplainInfoButton className="-my-2 -mx-2" explanation={{
                          title: sub.label,
                          meaning: `One piece of ${item.name}${sub.group ? `, in the “${sub.group}” group` : ''}.${sub.detail ? ` ${sub.detail}` : ''} It is currently ${checked ? 'ticked (green, crossed out)' : 'not ticked yet'}.`,
                          action: checked
                            ? 'Tap the row to untick it if you marked it by mistake.'
                            : 'Do this piece in the game, then tap the row to tick it off.',
                        }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {item.tips.length > 0 && (
          <Explainable className="glass-well block w-full rounded-2xl p-3.5" explanation={{
            title: 'Tips',
            meaning: 'Shortcuts and gotchas for this requirement — faster routes, things that trip people up, and what to watch for. They are advice only; none of them tick anything off by themselves.',
            action: 'Skim these before starting; they usually save a repeat trip.',
          }}>
            <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-secondary-ink)] mb-1.5">
              <Sparkles className="h-3.5 w-3.5" /> Tips
            </span>
            <span className="block space-y-1 text-[var(--text-secondary)]">
              {item.tips.map((tip, i) => (
                <span key={i} className="block">• {tip}</span>
              ))}
            </span>
          </Explainable>
        )}

        {item.relatedTrophyIds.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[var(--text-muted)]">Related Trophies</span>
              <ExplainInfoButton className="-my-2 -mx-2" explanation={{
                title: 'Related trophies',
                meaning: 'These trophies are linked to this requirement — progressing or finishing it also progresses (or unlocks) them, so you get credit in both places.',
                action: 'Tap a trophy pill to jump to its page in the Trophy tab and see what else it needs.',
              }} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {item.relatedTrophyIds.map((tid) => {
                const t = TROPHY_MAP[tid];
                if (!t) return null;
                return (
                  <button
                    key={tid}
                    onClick={() => onJumpToTrophy(tid)}
                    className="glass-pill inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                  >
                    <Trophy className="h-3.5 w-3.5 text-amber-500" />
                    {t.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-muted)]">Priority Tag</span>
            <ExplainInfoButton className="-my-2 -mx-2" explanation={{
              title: 'Priority tag',
              meaning: `Your own label for this requirement. Pinned keeps it under the Pinned chip so it is easy to find${progress.customStatus === 'pinned' ? ' (currently pinned)' : ''}. Deferred marks it as “leave for later”. Default is no special label. The tag never changes your progress.`,
              action: 'Pin what you are actively working on; defer what you want to skip for now.',
            }} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['default', 'pinned', 'deferred'] as const).map((s) => (
              <GlassChip
                key={s}
                active={(progress.customStatus ?? 'default') === s}
                label={s.charAt(0).toUpperCase() + s.slice(1)}
                onClick={() => onSetCustomStatus(s)}
              />
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor={`chk-note-${item.id}`} className="text-xs font-semibold text-[var(--text-muted)]">
              Personal Note
            </label>
            <ExplainInfoButton className="-my-2 -mx-2" explanation={{
              title: 'Personal note',
              meaning: 'A private note just for you on this requirement — for example which areas you have already searched. It is saved with your progress and does not affect any percentage.',
              action: 'Type anything you want to remember next session; it saves as you type.',
            }} />
          </div>
          <textarea
            id={`chk-note-${item.id}`}
            value={progress.note}
            onChange={(e) => onSetNote(e.target.value)}
            rows={3}
            placeholder="Track missing areas, unmarked ops, or personal reminders…"
            className="glass-well w-full rounded-2xl p-3 text-xs outline-none resize-none placeholder:text-[var(--text-muted)]"
          />
        </div>

      </div>
    </GlassBottomSheet>
  );
}
