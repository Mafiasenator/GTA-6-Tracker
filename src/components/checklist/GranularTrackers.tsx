/*
 * ============================================================================
 * FILE: src/components/checklist/GranularTrackers.tsx — Frosted Sub-Trackers
 * ============================================================================
 */
import { Check, Minus, Plus } from 'lucide-react';
import { DRONE_VANS, SHOOTING_COURSES, WAINK_CATEGORIES } from '../../data/companion';
import { Explainable, ExplainInfoButton } from '../common/Explain';
import { triggerHaptic } from '../ui/LiquidGlass';

export function DroneRaceMatrix({
  matrix,
  onToggleCell,
}: {
  matrix: Record<string, boolean>;
  onToggleCell: (vanId: string, raceNum: 1 | 2 | 3) => void;
}) {
  const totalChecked = DRONE_VANS.reduce(
    (sum, van) => sum + ([1, 2, 3] as const).filter((r) => matrix[`${van.id}-${r}`]).length,
    0,
  );
  const race1Checked = DRONE_VANS.filter((v) => matrix[`${v.id}-1`]).length;

  return (
    <div className="space-y-2.5">
      <Explainable className="flex w-full flex-wrap items-center justify-between gap-2 text-xs -my-1" ariaLabel="Explain drone race matrix totals" explanation={{
        title: 'Drone race matrix',
        meaning: `There are 14 drone vans, each with 3 races — 42 races in total. R1: ${race1Checked}/14 counts only the first race at each van; Total: ${totalChecked}/42 counts every race and is the number that feeds the main Drone Time Trials counter above.`,
        action: 'Tick R1/R2/R3 on each van row as you finish those races in the game. All 14 R1s also unlocks the Top Fun trophy.',
      }}>
        <span className="font-semibold text-[var(--text-muted)]">
          14 × 3 Drone Race Matrix
        </span>
        <span className="tabular-nums font-semibold text-[var(--accent-secondary-ink)]">
          R1: {race1Checked}/14 · Total: {totalChecked}/42
        </span>
      </Explainable>
      <div className="glass-well rounded-2xl overflow-hidden divide-y divide-[var(--border-hairline)]">
        {DRONE_VANS.map((van, idx) => (
          <div key={van.id} className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <Explainable className="flex min-w-0 flex-1 flex-col justify-center -my-1" ariaLabel={`Explain drone van ${van.name}`} explanation={{
              title: `${idx + 1}. ${van.name}`,
              meaning: `A drone van in ${van.region}. Its three races are: ${van.courses.join(', ')}. R1 is the first race here — the ★ marks it because finishing R1 at all 14 vans unlocks the Top Fun trophy.`,
              action: 'Go to this van in the game, run its races, then tick R1/R2/R3 on this row.',
            }}>
              <span className="block text-xs font-semibold truncate">
                {idx + 1}. {van.name}{' '}
                <span className="font-normal text-[var(--text-muted)]">· {van.region}</span>
              </span>
              <span className="block text-[11px] text-[var(--text-muted)] truncate">
                {van.courses.join(' / ')}
              </span>
            </Explainable>
            <div className="flex items-center gap-1.5 shrink-0">
              {([1, 2, 3] as const).map((r) => {
                const checked = Boolean(matrix[`${van.id}-${r}`]);
                return (
                  <button
                    key={r}
                    onClick={() => {
                      triggerHaptic(checked ? 'light' : 'success');
                      onToggleCell(van.id, r);
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition active:scale-95 inline-flex items-center gap-1 ${
                      checked
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : r === 1
                          ? 'bg-amber-500/12 border-amber-500/25 text-amber-700 dark:text-amber-300'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {checked && <Check className="h-3 w-3 stroke-[3]" />}
                    R{r}{r === 1 ? '★' : ''}
                  </button>
                );
              })}
              <ExplainInfoButton className="-my-2 -mx-2" explanation={{
                title: 'R1 / R2 / R3 race buttons',
                meaning: `Each button is one race at ${van.name}: R1★ is race 1 (the star = counts toward Top Fun), R2 race 2, R3 race 3. Green with a tick means done. Every ticked race adds 1 to the Total /42 and the main counter above.`,
                action: 'Tap a button after finishing that race; tap again to untick a mistake.',
              }} />
            </div>
          </div>
        ))}
      </div>
      <Explainable className="block w-full text-[11px] text-[var(--text-muted)] -my-2.5" explanation={{
        title: 'Top Fun trophy',
        meaning: `Top Fun unlocks when R1 is ticked at all 14 vans — you are at ${race1Checked}/14. You do not need R2/R3 for the trophy, but all 42 races count toward 100%.`,
        action: race1Checked >= 14 ? 'All 14 R1s done — Top Fun should already be unlocked. Mop up R2/R3 for 100%.' : 'Prioritise the R1★ button on each van first if you want the trophy early.',
      }}>
        Completing all 14 R1 cells unlocks <strong>Top Fun</strong> automatically.
      </Explainable>
    </div>
  );
}

export function ShootingRangeMatrix({
  matrix,
  onToggleCell,
}: {
  matrix: Record<string, boolean>;
  onToggleCell: (courseId: string, tier: number) => void;
}) {
  const totalChecked = SHOOTING_COURSES.reduce(
    (sum, course) =>
      sum + Array.from({ length: course.tiers }, (_, i) => (matrix[`${course.id}-${i + 1}`] ? 1 : 0))
        .reduce<number>((a, b) => a + b, 0),
    0,
  );
  const venues = ['Griffin Shooting Range', 'Rodgers Ranch'] as const;

  return (
    <div className="space-y-3">
      <Explainable className="flex w-full flex-wrap items-center justify-between gap-2 text-xs -my-1" ariaLabel="Explain shooting gold medal totals" explanation={{
        title: 'Gold medal tiers',
        meaning: `Shooting courses are split into tiers (T1, T2, T3…), and each tier needs a gold-medal score. There are 42 golds in total across both ranges; you have ${totalChecked}. That total feeds the main Shooting Range counter above.`,
        action: 'Earn gold on a tier in the game, then tick its T button below. Silver/bronze do not count here.',
      }}>
        <span className="font-semibold text-[var(--text-muted)]">
          42 Gold Medal Tiers
        </span>
        <span className="tabular-nums font-semibold text-amber-600 dark:text-amber-300">
          {totalChecked} / 42 Golds
        </span>
      </Explainable>
      {venues.map((venue) => {
        const courses = SHOOTING_COURSES.filter((c) => c.venue === venue);
        const venueMax = courses.reduce((s, c) => s + c.tiers, 0);
        const venueDone = courses.reduce(
          (s, c) =>
            s + Array.from({ length: c.tiers }, (_, i) => (matrix[`${c.id}-${i + 1}`] ? 1 : 0)).reduce<number>((a, b) => a + b, 0),
          0
        );
        return (
          <div key={venue} className="glass-well rounded-2xl overflow-hidden">
            <Explainable className="flex w-full items-center justify-between gap-2 px-3.5 py-2 border-b border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-secondary)] -my-0.5" ariaLabel={`Explain ${venue} progress`} explanation={{
              title: venue,
              meaning: `One of the two shooting ranges. ${venueDone} of its ${venueMax} gold-medal tiers are done; the courses under this heading are the ones at this range.`,
              action: 'Travel to this range in the game and clear its courses tier by tier.',
            }}>
              <span>{venue}</span>
              <span className="tabular-nums">{venueDone}/{venueMax}</span>
            </Explainable>
            <div className="divide-y divide-[var(--border-hairline)]">
              {courses.map((course) => (
                <div key={course.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <Explainable className="flex min-w-0 flex-1 items-center -my-1 text-xs font-medium" ariaLabel={`Explain course ${course.label}`} explanation={{
                    title: course.label,
                    meaning: `A shooting course at ${venue} with ${course.tiers} tier${course.tiers === 1 ? '' : 's'} to gold. Each T button on this row is one tier, in order.`,
                    action: 'Play this course at the range; when a tier hits gold, tick its T button.',
                  }}>
                    {course.label}
                  </Explainable>
                  <div className="flex items-center gap-1.5">
                    {Array.from({ length: course.tiers }, (_, idx) => {
                      const tier = idx + 1;
                      const checked = Boolean(matrix[`${course.id}-${tier}`]);
                      return (
                        <button
                          key={tier}
                          onClick={() => {
                            triggerHaptic(checked ? 'light' : 'success');
                            onToggleCell(course.id, tier);
                          }}
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition active:scale-95 inline-flex items-center gap-0.5 ${
                            checked
                              ? 'bg-amber-500 border-amber-500 text-white'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3 stroke-[3]" />}
                          T{tier}
                        </button>
                      );
                    })}
                    <ExplainInfoButton className="-my-2 -mx-2" explanation={{
                      title: 'Tier (T) buttons',
                      meaning: `T1, T2${course.tiers > 2 ? ', T3' : ''} are the difficulty tiers of ${course.label}. Gold with a tick means you have a gold medal on that tier. Each gold adds 1 to the /42 total and the main counter above.`,
                      action: 'Tap a T button only after earning gold on that tier; tap again to untick a mistake.',
                    }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function WainkCategoryCounters({
  counts,
  onSetCategory,
}: {
  counts: Record<string, number>;
  onSetCategory: (catId: string, val: number) => void;
}) {
  const total = WAINK_CATEGORIES.reduce((s, c) => s + (counts[c.id] ?? 0), 0);
  return (
    <div className="space-y-2.5">
      <Explainable className="flex w-full flex-wrap items-center justify-between gap-2 text-xs -my-1" ariaLabel="Explain WAiNK category totals" explanation={{
        title: 'WAiNK categories',
        meaning: `WAiNK locations come in 5 kinds, 108 in total across the map — but you only need any 100 of them for 100%. You have logged ${total}. The main counter above caps at 100, so the last 8 are spare.`,
        action: 'Log each WAiNK spot you find under its category below; stop at 100 total unless you want them all.',
      }}>
        <span className="font-semibold text-[var(--text-muted)]">
          5 WAiNK Categories (100 Needed)
        </span>
        <span className="tabular-nums font-semibold text-[var(--accent-secondary-ink)]">
          {total} / 108
        </span>
      </Explainable>
      <div className="grid grid-cols-1 gap-2">
        {WAINK_CATEGORIES.map((cat) => {
          const val = counts[cat.id] ?? 0;
          const done = val >= cat.total;
          return (
            <div
              key={cat.id}
              className={`glass-well rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                done ? 'bg-emerald-500/12 border-emerald-500/25' : ''
              }`}
            >
              <Explainable className="flex min-w-0 flex-1 flex-col justify-center -my-1" ariaLabel={`Explain WAiNK category ${cat.label}`} explanation={{
                title: cat.label,
                meaning: `One of the 5 WAiNK kinds. There are ${cat.total} of these on the map (that is the “Max ${cat.total}”), and you have logged ${val}. ${done ? 'This category is complete, so the row is green.' : 'You do not need every one — any mix totalling 100 across categories completes the requirement.'}`,
                action: 'Use the + button each time you find one of these in the game.',
              }}>
                <span className="block text-xs font-semibold truncate">{cat.label}</span>
                <span className="block text-[11px] text-[var(--text-muted)] tabular-nums">Max {cat.total}</span>
              </Explainable>
              <div className="inline-flex items-center gap-1 shrink-0">
                <button
                  onClick={() => {
                    triggerHaptic('light');
                    onSetCategory(cat.id, Math.max(0, val - 1));
                  }}
                  className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-[var(--hover-btn-bg)]"
                  aria-label={`Decrease ${cat.label}`}
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <input
                  type="number"
                  min={0}
                  max={cat.total}
                  value={val}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    onSetCategory(cat.id, Math.max(0, Math.min(cat.total, Number.isNaN(n) ? 0 : n)));
                  }}
                  className="w-10 bg-transparent text-center text-xs font-bold tabular-nums outline-none"
                  aria-label={`${cat.label} count, out of ${cat.total}`}
                />
                <span className="text-xs font-bold tabular-nums text-[var(--text-muted)]" aria-hidden="true">/{cat.total}</span>
                <button
                  onClick={() => {
                    triggerHaptic('light');
                    onSetCategory(cat.id, Math.min(cat.total, val + 1));
                  }}
                  className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-[var(--hover-btn-bg)]"
                  aria-label={`Increase ${cat.label}`}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <ExplainInfoButton className="-my-2 -mx-2" explanation={{
                  title: `${cat.label} counter`,
                  meaning: `The number is how many ${cat.label} you have found, out of ${cat.total} on the map. − and + change it by 1, and you can type a number directly. It cannot go below 0 or above ${cat.total}.`,
                  action: 'Tap + right after finding one so the count stays true; use − to fix an over-count.',
                }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
