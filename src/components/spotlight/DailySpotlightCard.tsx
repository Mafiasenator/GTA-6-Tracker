import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { loadAllMapPins } from '../../data/mapPins';
import type { MapPin, NavSection, TrackerState } from '../../types';
import { buildCountySpotlights, dailySpotlight } from '../../utils/countySpotlight';
import { ExplainInfoButton } from '../common/Explain';

export function DailySpotlightCard({ state, onNavigate }: {
  state: TrackerState;
  onNavigate: (section: NavSection) => void;
}) {
  const [dataPins, setDataPins] = useState<MapPin[]>([]);
  useEffect(() => {
    let alive = true;
    loadAllMapPins().then(({ pins }) => { if (alive) setDataPins(pins); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const spot = useMemo(() => {
    if (!dataPins.length) return null;
    const all = [...dataPins, ...state.customPins];
    return dailySpotlight(buildCountySpotlights(all, state));
  }, [dataPins, state]);
  if (!spot) return null;
  return (
    <section className="glass-card p-4 space-y-2" aria-label="County spotlight of the day">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary-ink)]">
          <Sparkles className="h-3.5 w-3.5" /> County Spotlight · Today
        </div>
        <ExplainInfoButton className="-my-2" explanation={{
          title: 'County Spotlight of the day',
          meaning: `Today's county is ${spot.name}: ${spot.found.toLocaleString()} of ${spot.total.toLocaleString()} mapped items found, ${spot.remaining.toLocaleString()} left. It rotates daily through every county.`,
          action: 'Tap Open Spotlight to see everything valuable there, then jump to its Map or Sweep.',
        }} />
      </div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold tracking-tight">{spot.name}</h2>
          <p className="text-sm font-semibold leading-snug">{spot.headline}</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {spot.buckets.slice(0, 3).map((b) => `${b.label} ${b.remaining.toLocaleString()} left`).join(' · ')}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-2xl font-extrabold tabular-nums">{spot.percent.toFixed(1)}%</div>
          <div className="text-[11px] text-[var(--text-muted)]">{spot.remaining.toLocaleString()} left</div>
        </div>
      </div>
      <button type="button" onClick={() => onNavigate('spotlight')}
        className="glass-primary flex min-h-11 w-full items-center justify-center gap-1.5 whitespace-nowrap text-sm font-bold">
        Open Spotlight <ArrowRight className="h-4 w-4" />
      </button>
    </section>
  );
}
