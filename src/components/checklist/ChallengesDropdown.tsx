import { useMemo, useState } from 'react';
import { Check, ChevronDown, Search, Trophy, X } from 'lucide-react';
import {
  CHALLENGE_100_TARGET,
  CHALLENGE_CATEGORIES,
  CHALLENGE_TROPHY_TARGET,
  challengeProgress,
  filterChallenges,
  type ChallengeCategory,
} from '../../data/challenges';
import { FoldableBody, useRememberedOpen } from '../common/Foldable';
import { GlassChip, triggerHaptic } from '../ui/LiquidGlass';

interface Props {
  subChecked: string[];
  manualCurrent: number;
  onToggle: (challengeId: string) => void;
  onJumpToTrophy: (trophyId: string) => void;
  /** Arriving from Home/search: open expanded. */
  forceOpen?: boolean;
}

/** All 80 Challenges dropdown, embedded inside the existing Challenges Completed checklist card. */
export function ChallengesDropdown({ subChecked, manualCurrent, onToggle, onJumpToTrophy, forceOpen = false }: Props) {
  const [open, setOpen] = useRememberedOpen('gta6-challenges-open-v1', false, forceOpen);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ChallengeCategory | 'All'>('All');
  const [hideDone, setHideDone] = useState(false);
  const progress = useMemo(
    () => challengeProgress(subChecked, manualCurrent),
    [subChecked, manualCurrent],
  );
  const visible = useMemo(
    () => filterChallenges(query, category, subChecked, hideDone),
    [query, category, subChecked, hideDone],
  );
  const checked = useMemo(() => new Set(subChecked), [subChecked]);

  return (
    <div className="mt-3 border-t border-[var(--border-hairline)] pt-3" aria-label="All 80 challenges">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => { triggerHaptic('light'); setOpen((v) => !v); }}
          aria-expanded={open}
          aria-controls="challenges-body"
          aria-label={`${open ? 'Collapse' : 'Expand'} all 80 challenges`}
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold tracking-tight">All 80 challenges</span>
            <span className="block text-xs text-[var(--text-secondary)]">
              Any {CHALLENGE_TROPHY_TARGET} = “One Last Thing” trophy · any {CHALLENGE_100_TARGET} = 100%.
              Skip the 10 hardest.
            </span>
            <span className="mt-1 block text-[11px] font-semibold text-[var(--accent-primary-ink)]">
              {open ? 'Tap to fold' : 'Tap to expand all 80'}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            className={`mt-1 h-5 w-5 shrink-0 text-[var(--text-muted)] transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          />
        </button>
        <div className="text-right">
          <div className="text-xl font-bold tabular-nums" style={{ color: 'var(--accent-tertiary)' }}>
            {progress.done}<span className="text-sm text-[var(--text-muted)]"> / {progress.total}</span>
          </div>
          <button
            type="button"
            onClick={() => onJumpToTrophy('one-last-thing')}
            className="glass-pill inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold"
          >
            <Trophy className="h-3 w-3 text-amber-500" />
            {progress.trophyDone
              ? 'Trophy target reached'
              : `${progress.toTrophy} to trophy`}
          </button>
        </div>
      </div>

      <div className="mt-4 space-y-4">

      <div aria-hidden className="relative h-2 rounded-full bg-slate-900/10 dark:bg-white/10">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${Math.min(100, (progress.done / progress.total) * 100)}%`,
            background: 'var(--accent-tertiary)',
          }}
        />
        {[CHALLENGE_TROPHY_TARGET, CHALLENGE_100_TARGET].map((mark) => (
          <span
            key={mark}
            className="absolute top-1/2 h-3.5 w-0.5 -translate-y-1/2 bg-[var(--text-primary)]/60"
            style={{ left: `${(mark / progress.total) * 100}%` }}
          />
        ))}
      </div>
      <p className="text-[11px] text-[var(--text-muted)] tabular-nums -mt-2">
        {progress.hundredDone
          ? '100% challenge target reached ✓'
          : `${progress.toHundred} more for the 100% target (${CHALLENGE_100_TARGET}/${progress.total})`}
      </p>

      </div>

      <FoldableBody open={open} id="challenges-body">
      <div className="glass-well flex items-center gap-2.5 rounded-full px-4 py-2.5 min-h-[44px]">
        <Search className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search 80 challenges…"
          aria-label="Search challenges"
          className="w-full bg-transparent text-base outline-none placeholder:text-[var(--text-muted)]"
        />
        {query && (
          <button type="button" aria-label="Clear challenge search" onClick={() => setQuery('')}>
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        <GlassChip
          active={category === 'All'}
          label={`All ${progress.done}/${progress.total}`}
          onClick={() => setCategory('All')}
        />
        {CHALLENGE_CATEGORIES.map((cat) => (
          <GlassChip
            key={cat}
            active={category === cat}
            label={`${cat} ${progress.perCategory[cat].done}/${progress.perCategory[cat].total}`}
            onClick={() => setCategory(cat)}
          />
        ))}
        <GlassChip active={hideDone} label="Hide done" onClick={() => setHideDone((v) => !v)} />
      </div>

      <div className="grid grid-cols-1 gap-1.5">
        {visible.map((ch, idx) => {
          const done = checked.has(ch.id);
          const showGroup = idx === 0 || visible[idx - 1].category !== ch.category;
          return (
            <div key={ch.id} className="contents">
              {showGroup && (
                <div className="pt-2 -mb-1 text-[11px] font-semibold text-[var(--accent-secondary-ink)]">
                  {ch.category} · {progress.perCategory[ch.category].done}/{progress.perCategory[ch.category].total}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(done ? 'light' : 'success');
                  onToggle(ch.id);
                }}
                aria-label={`${done ? 'Untick' : 'Tick'} challenge ${ch.name}`}
                aria-pressed={done}
                className={`glass-well min-w-0 w-full rounded-2xl p-2.5 text-left flex items-start gap-2.5 transition ${
                  done ? 'bg-emerald-500/12 border-emerald-500/25' : ''
                }`}
              >
                <span
                  className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border ${
                    done ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-[var(--text-muted)]/45'
                  }`}
                >
                  {done && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`text-sm font-medium ${done ? 'line-through opacity-70' : ''}`}>
                    {ch.name}
                  </span>
                  <span className="block text-[11px] text-[var(--text-muted)]">{ch.requirement}</span>
                </span>
              </button>
            </div>
          );
        })}
        {visible.length === 0 && (
          <p className="text-sm text-[var(--text-muted)] py-4 text-center">
            No challenges match — clear the search or filter.
          </p>
        )}
      </div>
      </FoldableBody>
    </div>
  );
}
