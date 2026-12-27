import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, Map as MapIcon, Route, Share2, Sparkles } from 'lucide-react';
import { loadAllMapPins, PIN_CATEGORY_META } from '../../data/mapPins';
import type { MapPin, NavSection, TrackerState } from '../../types';
import { isPinFound } from '../../utils/countySweep';
import { buildCountySpotlights, dailySpotlight, type CountySpotlight } from '../../utils/countySpotlight';
import { shareOrDownloadCountyCard } from '../../utils/shareCard';
import { ExplainInfoButton } from '../common/Explain';
import { CategoryIcon } from '../map/categoryIcons';

interface Props {
  state: TrackerState;
  onNavigate: (section: NavSection) => void;
  onShowOnMap: (pinId: string) => void;
  onOpenCountyMap: (countyId: string) => void;
  onMigratePinIds?: (aliases: Record<string, string>) => void;
}

const PAGE = 40;

function CountyCard({ spot, today, expanded, onToggle, state, onNavigate, onShowOnMap, onOpenCountyMap }: {
  spot: CountySpotlight; today: boolean; expanded: boolean; onToggle: () => void;
  state: TrackerState; onNavigate: Props['onNavigate']; onShowOnMap: Props['onShowOnMap'];
  onOpenCountyMap: Props['onOpenCountyMap'];
}) {
  const [bucket, setBucket] = useState<string>('all');
  const [visible, setVisible] = useState(PAGE);
  const [sharing, setSharing] = useState(false);
  const hidden = useMemo(() => new Set(state.hiddenPinIds), [state.hiddenPinIds]);
  const items = useMemo(() => {
    const cats = bucket === 'all' ? null
      : spot.topCategories.filter((c) => c.category === bucket).map((c) => c.category);
    const list = cats ? spot.pins.filter((p) => cats.includes(p.category)) : spot.pins;
    const rank = (c: string) => {
      const order = ['vehicle','vault','small_bank','payday','gang','smash','card','safe','dropoff','treasure','watch','doubloon','meteorite','hidden_package','loot','race','stunt'];
      const i = order.indexOf(c);
      return i === -1 ? order.length : i;
    };
    return [...list].sort((a, b) =>
      Number(isPinFound(a, state, hidden)) - Number(isPinFound(b, state, hidden))
      || rank(a.category) - rank(b.category));
  }, [spot, bucket, state, hidden]);

  const share = async () => {
    setSharing(true);
    await shareOrDownloadCountyCard({
      name: spot.name, headline: spot.headline, percent: spot.percent,
      found: spot.found, total: spot.total, remaining: spot.remaining, color: spot.color,
      lines: spot.buckets.slice(0, 5).map((b) => `${b.label}: ${b.remaining.toLocaleString()} left`),
    });
    setSharing(false);
  };

  return (
    <section className="glass-card overflow-hidden" aria-label={`${spot.name} spotlight`}>
      <button type="button" onClick={onToggle} aria-expanded={expanded}
        className="block w-full p-4 text-left">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: spot.color }} />
              <h2 className="text-lg font-extrabold tracking-tight">{spot.name}</h2>
              {today && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft-primary)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-primary-ink)]">
                  <Sparkles className="h-3 w-3" /> Today
                </span>
              )}
            </div>
            <p className="mt-1 text-[15px] font-bold leading-snug">{spot.headline}</p>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{spot.sub}</p>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-2xl font-extrabold tabular-nums">{spot.percent.toFixed(1)}%</div>
            <div className="text-[11px] text-[var(--text-muted)]">{spot.remaining.toLocaleString()} left</div>
            <ChevronDown className={`ml-auto mt-1 h-4 w-4 text-[var(--text-muted)] transition ${expanded ? 'rotate-180' : ''}`} />
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
          <div className="h-full rounded-full" style={{ width: `${spot.percent}%`, background: spot.color }} />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {spot.buckets.map((b) => (
            <span key={b.id} className="rounded-full glass-well px-2.5 py-1 text-[11px] font-semibold tabular-nums">
              {b.label} · {b.remaining.toLocaleString()} left
            </span>
          ))}
          {spot.trophyPins > 0 && (
            <span className="rounded-full glass-well px-2.5 py-1 text-[11px] font-semibold tabular-nums">
              🏆 Trophy pins · {spot.trophyRemaining.toLocaleString()} left
            </span>
          )}
        </div>
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-[var(--border-hairline)] p-4 pt-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold">Everything valuable here, mapped</div>
            <ExplainInfoButton className="-my-2" explanation={{
              title: `${spot.name} mapped items`,
              meaning: `${spot.found.toLocaleString()} of ${spot.total.toLocaleString()} mapped items found in ${spot.name}. Counts come from your tracker pins and ticks, so they update as you play. Approximate pins are labelled in Map/Sweep.`,
              action: 'Filter by type below, tap an item to see it on the Map, or open the whole county in Map or Sweep.',
            }} />
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1" data-no-swipe>
            <button type="button" onClick={() => { setBucket('all'); setVisible(PAGE); }}
              className={`min-h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-xs font-bold ${bucket === 'all' ? 'glass-primary' : 'glass-pill'}`}>
              All · {spot.remaining.toLocaleString()} left
            </button>
            {spot.topCategories.map((c) => (
              <button key={c.category} type="button" onClick={() => { setBucket(c.category); setVisible(PAGE); }}
                className={`min-h-11 shrink-0 whitespace-nowrap rounded-full px-3 text-xs font-bold ${bucket === c.category ? 'glass-primary' : 'glass-pill'}`}>
                {c.label} · {c.remaining.toLocaleString()}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            {items.slice(0, visible).map((pin) => {
              const found = isPinFound(pin, state, hidden);
              return (
                <button key={pin.id} type="button" onClick={() => onShowOnMap(pin.id)}
                  className="flex min-h-11 w-full items-center gap-2.5 rounded-2xl glass-well px-3 py-2 text-left">
                  <CategoryIcon category={pin.category} size={18} />
                  <span className={`min-w-0 flex-1 truncate text-xs font-semibold ${found ? 'text-[var(--text-muted)] line-through' : ''}`}>
                    {pin.title}
                  </span>
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                    {PIN_CATEGORY_META[pin.category].short}
                  </span>
                  {found && <Check className="h-4 w-4 shrink-0 text-emerald-500" />}
                </button>
              );
            })}
          </div>
          {visible < items.length && (
            <button type="button" onClick={() => setVisible((v) => v + PAGE)}
              className="glass-pill min-h-11 w-full text-xs font-bold">
              Show more ({(items.length - visible).toLocaleString()} more)
            </button>
          )}
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => onOpenCountyMap(spot.id)}
              className="glass-primary flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap px-2 text-xs font-bold">
              <MapIcon className="h-4 w-4" /> Map
            </button>
            <button type="button" onClick={() => {
              try {
                const raw = JSON.parse(window.localStorage.getItem('gta6-county-sweep-resume-v1') ?? '{}');
                window.localStorage.setItem('gta6-county-sweep-resume-v1', JSON.stringify({ ...raw, countyId: spot.id }));
              } catch { /* private mode */ }
              onNavigate('sweep');
            }} className="glass-pill flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap px-2 text-xs font-bold">
              <Route className="h-4 w-4" /> Sweep
            </button>
            <button type="button" disabled={sharing} onClick={() => void share()}
              className="glass-pill flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap px-2 text-xs font-bold">
              <Share2 className="h-4 w-4" /> {sharing ? 'Saving…' : 'Share'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function CountySpotlightView({ state, onNavigate, onShowOnMap, onOpenCountyMap, onMigratePinIds }: Props) {
  const [dataPins, setDataPins] = useState<MapPin[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadAllMapPins().then(({ pins, aliases }) => {
      if (!alive) return;
      setDataPins(pins);
      onMigratePinIds?.(aliases);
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

  const spotlights = useMemo(() => buildCountySpotlights(allPins, state), [allPins, state]);
  const today = useMemo(() => dailySpotlight(spotlights), [spotlights]);
  const expandedId = expanded ?? today?.id ?? null;

  if (!dataPins.length) {
    return <div className="glass-card p-8 text-center text-xs text-[var(--text-muted)]">Loading county spotlights…</div>;
  }
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2 px-1">
        <p className="text-xs leading-relaxed text-[var(--text-muted)]">
          One card per county: what is valuable there, what you have found, and what is still hiding.
          A different county is spotlighted every day.
        </p>
        <ExplainInfoButton className="-my-2 shrink-0" explanation={{
          title: 'County Spotlight tab',
          meaning: 'Each county gets a spotlight card built from your own tracker data: vehicles, robberies, fronts, cards, collectibles, activities and trophy pins, with found/left counts. The “Today” county rotates daily.',
          action: 'Tap a county to see its mapped items, then jump to Map filtered to that county, Sweep it, or share its card.',
        }} />
      </div>
      {spotlights.map((spot) => (
        <CountyCard key={spot.id} spot={spot} today={spot.id === today?.id}
          expanded={spot.id === expandedId}
          onToggle={() => setExpanded(spot.id === expandedId ? '' : spot.id)}
          state={state} onNavigate={onNavigate} onShowOnMap={onShowOnMap}
          onOpenCountyMap={onOpenCountyMap} />
      ))}
    </div>
  );
}
