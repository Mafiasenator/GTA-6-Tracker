import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, List, Map as MapIcon, Minus, Plus, Route, Share2, Sparkles, Trophy, X } from 'lucide-react';
import { COUNTY_MAP, getCountyBounds } from '../../data/counties';
import { loadAllMapPins, MAP_HEIGHT, MAP_WIDTH, PIN_CATEGORY_META } from '../../data/mapPins';
import type { MapPin, NavSection, TrackerState } from '../../types';
import { isPinFound } from '../../utils/countySweep';
import {
  buildCountySpotlights, dailySpotlight, spotlightPinsForBucket, type CountySpotlight,
} from '../../utils/countySpotlight';
import { buildGtadbTileUrl, MAP_TILE_BOUNDS } from '../../utils/mapPipeline';
import { shareOrDownloadCountyCard } from '../../utils/shareCard';
import { ExplainInfoButton } from '../common/Explain';
import { CategoryIcon, drawCategoryGlyph } from '../map/categoryIcons';

interface Props {
  state: TrackerState;
  onNavigate: (section: NavSection) => void;
  onShowOnMap: (pinId: string) => void;
  onOpenCountyMap: (countyId: string) => void;
  onMigratePinIds?: (aliases: Record<string, string>) => void;
}

const OCEAN_TILE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='256' height='256'%3E%3Crect width='256' height='256' fill='%232f90ae'/%3E%3C/svg%3E";

type Drawn =
  | { kind: 'pin'; sx: number; sy: number; pin: MapPin }
  | { kind: 'cluster'; sx: number; sy: number; count: number; x: number; y: number };

/**
 * Map-first County Spotlight: the map IS the tab. County chips pick a
 * county (highlighted + zoomed), bucket chips filter the valuable pins
 * drawn on it, tapping a pin/cluster opens/zooms. Counts are overlay
 * chips; the item list is a small secondary sheet below.
 */
export function CountySpotlightView({ state, onNavigate, onShowOnMap, onOpenCountyMap, onMigratePinIds }: Props) {
  const [dataPins, setDataPins] = useState<MapPin[]>([]);
  const [countyId, setCountyId] = useState<string | null>(null);
  const [bucket, setBucket] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [sharing, setSharing] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawnRef = useRef<Drawn[]>([]);
  const drawRef = useRef<() => void>(() => {});
  const clickRef = useRef<(sx: number, sy: number) => void>(() => {});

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
  const spot: CountySpotlight | null =
    spotlights.find((s) => s.id === countyId) ?? today ?? spotlights[0] ?? null;
  const hidden = useMemo(() => new Set(state.hiddenPinIds), [state.hiddenPinIds]);
  const mapPins = useMemo(
    () => (spot ? spotlightPinsForBucket(spot, bucket) : []),
    [spot, bucket],
  );
  const selected = useMemo(
    () => mapPins.find((p) => p.id === selectedId) ?? null,
    [mapPins, selectedId],
  );
  const foundSet = useMemo(
    () => new Set(mapPins.filter((p) => isPinFound(p, state, hidden)).map((p) => p.id)),
    [mapPins, state, hidden],
  );

  /* ---- Leaflet init (once, after pins load so first paint has a county) ---- */
  const ready = dataPins.length > 0;
  useEffect(() => {
    if (!ready || !containerRef.current || mapRef.current) return;
    const bounds: L.LatLngBoundsExpression = [[0, 0], [MAP_HEIGHT, MAP_WIDTH]];
    const map = L.map(containerRef.current, {
      crs: L.CRS.Simple, minZoom: 0, maxZoom: 5, zoomSnap: 0.5, zoomDelta: 1,
      touchZoom: true, doubleClickZoom: true, zoomControl: false, attributionControl: false,
      maxBounds: [[-64, -64], [MAP_HEIGHT + 64, MAP_WIDTH + 64]], maxBoundsViscosity: 0.78,
    });
    class GtadbTileLayer extends L.TileLayer {
      getTileUrl(coords: L.Coords): string {
        const b = MAP_TILE_BOUNDS[coords.z];
        if (!b) return OCEAN_TILE;
        const fileRow = 4 * Math.pow(2, coords.z) + coords.y;
        if (coords.x < b.minX || coords.x > b.maxX || fileRow < b.minY || fileRow > b.maxY) return OCEAN_TILE;
        return buildGtadbTileUrl(import.meta.env.BASE_URL, coords.z, fileRow, coords.x);
      }
    }
    new GtadbTileLayer('', {
      tileSize: 256, minZoom: 0, maxZoom: 5, minNativeZoom: 0, maxNativeZoom: 5,
      noWrap: true, bounds, keepBuffer: 4, zIndex: 200, className: 'gta6-raster-base',
    }).addTo(map);
    const canvas = L.DomUtil.create('canvas', 'gta6-pin-canvas') as HTMLCanvasElement;
    canvas.style.pointerEvents = 'none';
    map.getPanes().overlayPane.appendChild(canvas);
    canvasRef.current = canvas;
    map.setView([MAP_HEIGHT / 2, MAP_WIDTH / 2], 1, { animate: false });
    let raf = 0;
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => drawRef.current()); };
    map.on('move zoom resize', schedule);
    map.on('click', (e: L.LeafletMouseEvent) => {
      const pt = map.latLngToContainerPoint(e.latlng);
      clickRef.current(pt.x, pt.y);
    });
    const ro = new ResizeObserver(() => { map.invalidateSize({ animate: false }); schedule(); });
    ro.observe(containerRef.current);
    mapRef.current = map;
    schedule();
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); map.off(); map.remove();
      mapRef.current = null; canvasRef.current = null;
    };
  }, [ready]);

  /* Zoom/highlight to the selected county. */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !spot) return;
    const def = COUNTY_MAP[spot.id];
    if (def) {
      const b = getCountyBounds(def);
      map.fitBounds(
        [[MAP_HEIGHT - b.maxY, b.minX], [MAP_HEIGHT - b.minY, b.maxX]],
        { padding: [18, 18], animate: true, duration: 0.6 },
      );
    } else if (spot.pins.length) {
      const xs = spot.pins.map((p) => p.x); const ys = spot.pins.map((p) => p.y);
      map.fitBounds(
        [[MAP_HEIGHT - Math.max(...ys), Math.min(...xs)], [MAP_HEIGHT - Math.min(...ys), Math.max(...xs)]],
        { padding: [24, 24], animate: true, duration: 0.6 },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spot?.id, ready]);

  /* ---- Canvas: county highlight + pins/clusters ---- */
  useEffect(() => {
    drawRef.current = () => {
      const map = mapRef.current; const canvas = canvasRef.current;
      if (!map || !canvas || !spot) return;
      const size = map.getSize();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== size.x * dpr || canvas.height !== size.y * dpr) {
        canvas.width = size.x * dpr; canvas.height = size.y * dpr;
        canvas.style.width = `${size.x}px`; canvas.style.height = `${size.y}px`;
      }
      L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.x, size.y);
      const project = (x: number, y: number) => map.latLngToContainerPoint([MAP_HEIGHT - y, x]);
      const zoom = map.getZoom();
      const b = map.getBounds();
      const minX = b.getWest() - 24; const maxX = b.getEast() + 24;
      const minY = MAP_HEIGHT - b.getNorth() - 24; const maxY = MAP_HEIGHT - b.getSouth() + 24;

      /* Other counties faint, selected county highlighted. */
      for (const def of Object.values(COUNTY_MAP)) {
        const isSel = def.id === spot.id;
        ctx.beginPath();
        def.polygon.forEach(([x, y], i) => {
          const pt = project(x, y);
          if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
        });
        ctx.closePath();
        if (isSel) {
          ctx.fillStyle = `${spot.color}2e`; ctx.fill();
          ctx.strokeStyle = spot.color; ctx.lineWidth = 3; ctx.setLineDash([]);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2;
          ctx.setLineDash([7, 6]); ctx.stroke(); ctx.setLineDash([]);
        } else {
          ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1;
          ctx.setLineDash([5, 6]); ctx.stroke(); ctx.setLineDash([]);
        }
      }

      const onScreen = mapPins.filter((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY);
      const drawn: Drawn[] = [];
      const drawPin = (pin: MapPin, sx: number, sy: number) => {
        const r = zoom < 2 ? 7 : zoom < 3 ? 8.5 : zoom < 4 ? 10 : 11.5;
        const found = foundSet.has(pin.id);
        ctx.save();
        ctx.globalAlpha = found ? 0.4 : 1;
        ctx.beginPath(); ctx.arc(sx, sy + 1.5, r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill();
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fillStyle = PIN_CATEGORY_META[pin.category].color; ctx.fill();
        ctx.lineWidth = pin.id === selectedId ? 3.5 : 2;
        ctx.strokeStyle = pin.id === selectedId ? '#ffffff' : 'rgba(20,25,34,0.9)';
        ctx.stroke();
        drawCategoryGlyph(ctx, pin.category, sx, sy, r * 1.35);
        ctx.restore();
        drawn.push({ kind: 'pin', sx, sy, pin });
      };

      if (onScreen.length > 260 && zoom < 3.5) {
        /* Dense county: small coloured dots (map density), icons appear
           as you zoom in or filter a bucket. Still tap-to-select. */
        for (const pin of onScreen) {
          const pt = project(pin.x, pin.y);
          ctx.save();
          ctx.globalAlpha = foundSet.has(pin.id) ? 0.35 : 0.95;
          ctx.beginPath(); ctx.arc(pt.x, pt.y, pin.id === selectedId ? 7 : 4.2, 0, Math.PI * 2);
          ctx.fillStyle = PIN_CATEGORY_META[pin.category].color; ctx.fill();
          ctx.lineWidth = pin.id === selectedId ? 2.5 : 1;
          ctx.strokeStyle = pin.id === selectedId ? '#ffffff' : 'rgba(20,25,34,0.75)';
          ctx.stroke();
          ctx.restore();
          drawn.push({ kind: 'pin', sx: pt.x, sy: pt.y, pin });
        }
      } else {
        const sorted = [...onScreen].sort((a, c) =>
          Number(foundSet.has(a.id)) - Number(foundSet.has(c.id))
          || Number(a.id === selectedId) - Number(c.id === selectedId));
        for (const pin of sorted) {
          const pt = project(pin.x, pin.y);
          drawPin(pin, pt.x, pt.y);
        }
      }
      drawnRef.current = drawn;
    };
    drawRef.current();
  }, [spot, mapPins, foundSet, selectedId]);

  clickRef.current = (sx, sy) => {
    let best: Drawn | null = null; let bestD = 30;
    for (const d of drawnRef.current) {
      const dist = Math.hypot(d.sx - sx, d.sy - sy);
      if (dist < bestD) { bestD = dist; best = d; }
    }
    if (!best) { setSelectedId(null); return; }
    if (best.kind === 'pin') setSelectedId(best.pin.id);
    else mapRef.current?.flyTo([MAP_HEIGHT - best.y, best.x], Math.min(5, (mapRef.current?.getZoom() ?? 1) + 1.5), { duration: 0.5 });
  };

  if (!ready || !spot) {
    return <div className="glass-card p-8 text-center text-xs text-[var(--text-muted)]">Loading county map…</div>;
  }

  const share = async () => {
    setSharing(true);
    await shareOrDownloadCountyCard({
      name: spot.name, headline: spot.headline, percent: spot.percent,
      found: spot.found, total: spot.total, remaining: spot.remaining, color: spot.color,
      lines: spot.buckets.slice(0, 5).map((bk) => `${bk.label}: ${bk.remaining.toLocaleString()} left`),
    });
    setSharing(false);
  };
  const listItems = [...mapPins]
    .sort((a, c) => Number(foundSet.has(a.id)) - Number(foundSet.has(c.id)))
    .slice(0, 30);
  const bucketChips = [
    { id: 'all', label: 'All valuable', remaining: spot.remaining },
    ...spot.buckets.map((bk) => ({ id: bk.id, label: bk.label, remaining: bk.remaining })),
    ...(spot.trophyPins > 0 ? [{ id: 'trophy', label: 'Trophy', remaining: spot.trophyRemaining }] : []),
  ];

  return (
    <div className="space-y-2.5">
      {/* County selector */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5" data-no-swipe role="tablist" aria-label="County">
        {spotlights.map((s) => (
          <button key={s.id} type="button" role="tab" aria-selected={s.id === spot.id}
            onClick={() => { setCountyId(s.id); setBucket('all'); setSelectedId(null); }}
            className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold ${s.id === spot.id ? 'glass-primary' : 'glass-pill'}`}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
            {s.name}
            {s.id === today?.id && <Sparkles className="h-3.5 w-3.5" aria-label="Today's spotlight" />}
          </button>
        ))}
      </div>

      {/* THE MAP — first screen, primary visual */}
      <section aria-label={`${spot.name} spotlight map`}
        className="map-zoom-isolated relative overflow-hidden rounded-3xl border border-[var(--border-hairline)] shadow-lg"
        style={{ height: 'min(56dvh, 560px)', minHeight: 380 }}>
        <div ref={containerRef} className="absolute inset-0" data-no-swipe />
        {/* Headline overlay */}
        <div className="pointer-events-none absolute left-2.5 top-2.5 z-[500] max-w-[78%] rounded-2xl bg-black/55 px-3 py-2 text-white backdrop-blur-md">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide opacity-80">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: spot.color }} />
            {spot.name}{spot.id === today?.id ? ' · Today' : ''}
          </div>
          <div className="text-[15px] font-extrabold leading-tight">{spot.headline}</div>
          <div className="mt-0.5 text-[11px] font-semibold tabular-nums opacity-90">
            {spot.percent.toFixed(1)}% done · {spot.remaining.toLocaleString()} left · {mapPins.length.toLocaleString()} pins shown
          </div>
        </div>
        <div className="absolute right-2.5 top-2.5 z-[500] rounded-full bg-black/45 backdrop-blur-md">
          <ExplainInfoButton className="text-white!" explanation={{
            title: 'County Spotlight map',
            meaning: `Everything valuable in ${spot.name} on the map: vehicles, robberies, fronts, cards, collectibles, activities and trophy pins. The county is outlined in its colour; found pins are dimmed. Dense areas show as small dots — zoom in or filter a type to see pin icons.`,
            action: 'Pick a county above, filter by type below, tap a pin for details, or open the full Map/Sweep for this county.',
          }} />
        </div>
        {/* Zoom */}
        <div className="absolute right-2.5 top-16 z-[500] flex flex-col gap-1.5">
          <button type="button" aria-label="Zoom in" onClick={() => mapRef.current?.zoomIn()}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md">
            <Plus className="h-5 w-5" />
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => mapRef.current?.zoomOut()}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md">
            <Minus className="h-5 w-5" />
          </button>
        </div>
        {/* Bucket filters overlay */}
        <div className="absolute inset-x-0 bottom-0 z-[500] flex gap-1.5 overflow-x-auto p-2.5" data-no-swipe>
          {bucketChips.map((chip) => (
            <button key={chip.id} type="button" aria-pressed={bucket === chip.id}
              onClick={() => { setBucket(chip.id); setSelectedId(null); }}
              className={`flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-[11px] font-bold tabular-nums backdrop-blur-md ${bucket === chip.id ? 'bg-white text-black' : 'bg-black/55 text-white'}`}>
              {chip.id === 'trophy' && <Trophy className="h-3.5 w-3.5" />}
              {chip.label} · {chip.remaining.toLocaleString()} left
            </button>
          ))}
        </div>
        {/* Selected pin card */}
        {selected && (
          <div className="absolute inset-x-2.5 bottom-16 z-[600] flex items-center gap-2.5 rounded-2xl bg-black/70 p-3 text-white backdrop-blur-md">
            <CategoryIcon category={selected.category} size={34} done={foundSet.has(selected.id)} selected />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">{selected.title}</div>
              <div className="text-[11px] opacity-85">
                {PIN_CATEGORY_META[selected.category].label}
                {selected.isApprox ? ' · Approximate' : ' · Exact'}
                {foundSet.has(selected.id) ? ' · Found' : ''}
                {selected.trophyId ? ' · Trophy pin' : ''}
              </div>
            </div>
            <button type="button" onClick={() => onShowOnMap(selected.id)}
              className="glass-primary flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap px-3 text-xs font-bold">
              <MapIcon className="h-4 w-4" /> Map
            </button>
            <button type="button" aria-label="Close pin" onClick={() => setSelectedId(null)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </section>

      {/* Compact actions under the map */}
      <div className="glass-card space-y-2.5 p-3.5">
        <p className="text-xs leading-relaxed text-[var(--text-muted)]">{spot.sub}</p>
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={() => onOpenCountyMap(spot.id)}
            className="glass-primary flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap px-2 text-xs font-bold">
            <MapIcon className="h-4 w-4" /> Full Map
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
        {/* Secondary list sheet (collapsed by default — map is primary) */}
        <button type="button" aria-expanded={listOpen} onClick={() => setListOpen((v) => !v)}
          className="glass-pill flex min-h-11 w-full items-center justify-center gap-1.5 text-xs font-bold">
          <List className="h-4 w-4" /> {listOpen ? 'Hide list' : `List nearest the top (${mapPins.length.toLocaleString()} on map)`}
          <ChevronDown className={`h-4 w-4 transition ${listOpen ? 'rotate-180' : ''}`} />
        </button>
        {listOpen && (
          <div className="space-y-1.5">
            {listItems.map((pin) => (
              <button key={pin.id} type="button"
                onClick={() => {
                  setSelectedId(pin.id);
                  mapRef.current?.flyTo([MAP_HEIGHT - pin.y, pin.x], Math.max(mapRef.current.getZoom(), 3.5), { duration: 0.5 });
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="flex min-h-11 w-full items-center gap-2.5 rounded-2xl glass-well px-3 py-2 text-left">
                <CategoryIcon category={pin.category} size={18} done={foundSet.has(pin.id)} />
                <span className={`min-w-0 flex-1 truncate text-xs font-semibold ${foundSet.has(pin.id) ? 'text-[var(--text-muted)] line-through' : ''}`}>
                  {pin.title}
                </span>
                <span className="shrink-0 text-[11px] text-[var(--text-muted)]">{PIN_CATEGORY_META[pin.category].short}</span>
                {foundSet.has(pin.id) && <Check className="h-4 w-4 shrink-0 text-emerald-500" />}
              </button>
            ))}
            <p className="px-1 text-[11px] text-[var(--text-muted)]">
              Showing {listItems.length} of {mapPins.length.toLocaleString()} — the rest are on the map above. Tap one to fly to it.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
