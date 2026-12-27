import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check, ChevronDown, ChevronLeft, ChevronRight, List, Map as MapIcon,
  Minus, Plus, Route, Share2, Sparkles, X,
} from 'lucide-react';
import { COUNTY_MAP, getCountyBounds } from '../../data/counties';
import { loadAllMapPins, MAP_HEIGHT, MAP_WIDTH, PIN_CATEGORY_META } from '../../data/mapPins';
import type { MapPin, NavSection, TrackerState } from '../../types';
import { isPinFound } from '../../utils/countySweep';
import {
  buildCountySpotlights, dailySpotlight, pinsForSlide, pinsInArea,
  SPOTLIGHT_AREAS, SPOTLIGHT_SLIDES, type CountySpotlight, type SpotlightAreaDef,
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
const CONDENSED = "'Arial Narrow', 'Helvetica Neue Condensed', system-ui, sans-serif";

interface Place {
  id: string; name: string; kind: 'county' | 'area'; color: string;
  pins: MapPin[]; total: number; found: number; remaining: number; percent: number;
  headline: string; sub: string; countyId: string; area?: SpotlightAreaDef;
  buckets: CountySpotlight['buckets'];
}

/**
 * Spot = swipeable carousel slides. Each slide is a full map zoomed to
 * the county/area (white outline), ONLY one category family's pins,
 * huge condensed title, yellow "N IN <PLACE>" subtitle, counter + dots.
 * Swipe or arrows move between the 8 category slides; the selector
 * above switches county / city / area. Original rendering from tracker
 * map, pins, icons and counts.
 */
export function CountySpotlightView({ state, onNavigate, onShowOnMap, onOpenCountyMap, onMigratePinIds }: Props) {
  const [dataPins, setDataPins] = useState<MapPin[]>([]);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const touchRef = useRef<{ x: number; y: number; t: number } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawnRef = useRef<{ sx: number; sy: number; pin: MapPin }[]>([]);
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
  const hidden = useMemo(() => new Set(state.hiddenPinIds), [state.hiddenPinIds]);

  const places = useMemo<Place[]>(() => {
    const counties: Place[] = spotlights.map((s) => ({
      id: s.id, name: s.name, kind: 'county', color: s.color, pins: s.pins,
      total: s.total, found: s.found, remaining: s.remaining, percent: s.percent,
      headline: s.headline, sub: s.sub, countyId: s.id, buckets: s.buckets,
    }));
    const areas: Place[] = SPOTLIGHT_AREAS.map((area) => {
      const pins = pinsInArea(allPins, area);
      const found = pins.filter((p) => isPinFound(p, state, hidden)).length;
      const county = spotlights.find((s) => s.id === area.countyId);
      return {
        id: area.id, name: area.name, kind: 'area' as const,
        color: county?.color ?? '#f59e0b', pins, total: pins.length, found,
        remaining: pins.length - found,
        percent: pins.length ? (found / pins.length) * 100 : 0,
        headline: `${area.name}, up close.`,
        sub: `Pins within the ${area.name} area circle — no invented boundary.`,
        countyId: area.countyId, area, buckets: county?.buckets ?? [],
      };
    }).filter((a) => a.total > 0);
    return [...counties, ...areas];
  }, [spotlights, allPins, state, hidden]);

  const place: Place | null =
    places.find((p) => p.id === placeId)
    ?? places.find((p) => p.id === today?.id)
    ?? places[0] ?? null;
  const slide = SPOTLIGHT_SLIDES[slideIdx % SPOTLIGHT_SLIDES.length];
  const mapPins = useMemo(
    () => (place ? pinsForSlide(place.pins, slide.id) : []),
    [place, slide.id],
  );
  const slideFound = useMemo(
    () => mapPins.filter((p) => isPinFound(p, state, hidden)).length,
    [mapPins, state, hidden],
  );
  const slideRemaining = mapPins.length - slideFound;
  const foundSet = useMemo(
    () => new Set(mapPins.filter((p) => isPinFound(p, state, hidden)).map((p) => p.id)),
    [mapPins, state, hidden],
  );
  const selected = mapPins.find((p) => p.id === selectedId) ?? null;
  const goSlide = (dir: 1 | -1) => {
    setSlideIdx((i) => (i + dir + SPOTLIGHT_SLIDES.length) % SPOTLIGHT_SLIDES.length);
    setSelectedId(null);
  };

  const ready = dataPins.length > 0;
  useEffect(() => {
    if (!ready || !containerRef.current || mapRef.current) return;
    const bounds: L.LatLngBoundsExpression = [[0, 0], [MAP_HEIGHT, MAP_WIDTH]];
    const map = L.map(containerRef.current, {
      crs: L.CRS.Simple, minZoom: 0, maxZoom: 5, zoomSnap: 0.5, zoomDelta: 1,
      touchZoom: true, doubleClickZoom: true, dragging: false,
      zoomControl: false, attributionControl: false,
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

  /* Zoom to county outline / area circle. */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !place) return;
    if (place.kind === 'county' && COUNTY_MAP[place.id]) {
      const b = getCountyBounds(COUNTY_MAP[place.id]);
      map.fitBounds([[MAP_HEIGHT - b.maxY, b.minX], [MAP_HEIGHT - b.minY, b.maxX]],
        { padding: [26, 26], animate: true, duration: 0.55 });
    } else if (place.area) {
      const { x, y, radius } = place.area;
      map.fitBounds(
        [[MAP_HEIGHT - (y + radius), x - radius], [MAP_HEIGHT - (y - radius), x + radius]],
        { padding: [30, 30], animate: true, duration: 0.55 },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place?.id, ready]);

  useEffect(() => {
    drawRef.current = () => {
      const map = mapRef.current; const canvas = canvasRef.current;
      if (!map || !canvas || !place) return;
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

      /* White outline: county polygon, or dashed area circle. */
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 6;
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
      if (place.kind === 'county' && COUNTY_MAP[place.id]) {
        ctx.beginPath();
        COUNTY_MAP[place.id].polygon.forEach(([x, y], i) => {
          const pt = project(x, y);
          if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
        });
        ctx.closePath(); ctx.stroke();
      } else if (place.area) {
        const c = project(place.area.x, place.area.y);
        const edge = project(place.area.x + place.area.radius, place.area.y);
        ctx.setLineDash([10, 8]);
        ctx.beginPath(); ctx.arc(c.x, c.y, Math.abs(edge.x - c.x), 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      const onScreen = mapPins.filter((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY);
      const drawn: { sx: number; sy: number; pin: MapPin }[] = [];
      const dense = onScreen.length > 260 && zoom < 3.5;
      const sorted = [...onScreen].sort((a, c) =>
        Number(foundSet.has(a.id)) - Number(foundSet.has(c.id))
        || Number(a.id === selectedId) - Number(c.id === selectedId));
      for (const pin of sorted) {
        const pt = project(pin.x, pin.y);
        const found = foundSet.has(pin.id);
        ctx.save();
        ctx.globalAlpha = found ? 0.38 : 1;
        if (dense) {
          ctx.beginPath(); ctx.arc(pt.x, pt.y, pin.id === selectedId ? 7 : 4.6, 0, Math.PI * 2);
          ctx.fillStyle = PIN_CATEGORY_META[pin.category].color; ctx.fill();
          ctx.lineWidth = pin.id === selectedId ? 2.5 : 1.1;
          ctx.strokeStyle = pin.id === selectedId ? '#ffffff' : 'rgba(20,25,34,0.8)';
          ctx.stroke();
        } else {
          const r = zoom < 2 ? 9 : zoom < 3 ? 10.5 : 12;
          ctx.beginPath(); ctx.arc(pt.x, pt.y + 1.5, r, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fill();
          ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.fillStyle = PIN_CATEGORY_META[pin.category].color; ctx.fill();
          ctx.lineWidth = pin.id === selectedId ? 3.5 : 2.2;
          ctx.strokeStyle = '#ffffff'; ctx.stroke();
          drawCategoryGlyph(ctx, pin.category, pt.x, pt.y, r * 1.35);
        }
        ctx.restore();
        drawn.push({ sx: pt.x, sy: pt.y, pin });
      }
      drawnRef.current = drawn;
    };
    drawRef.current();
  }, [place, mapPins, foundSet, selectedId]);

  clickRef.current = (sx, sy) => {
    let best: { sx: number; sy: number; pin: MapPin } | null = null; let bestD = 30;
    for (const d of drawnRef.current) {
      const dist = Math.hypot(d.sx - sx, d.sy - sy);
      if (dist < bestD) { bestD = dist; best = d; }
    }
    setSelectedId(best ? best.pin.id : null);
  };

  if (!ready || !place) {
    return <div className="glass-card p-8 text-center text-xs text-[var(--text-muted)]">Loading county map…</div>;
  }

  const share = async () => {
    setSharing(true);
    await shareOrDownloadCountyCard({
      name: place.name, headline: place.headline, percent: place.percent,
      found: place.found, total: place.total, remaining: place.remaining, color: place.color,
      lines: SPOTLIGHT_SLIDES.slice(0, 5).map((s) => {
        const pins = pinsForSlide(place.pins, s.id);
        const left = pins.filter((p) => !isPinFound(p, state, hidden)).length;
        return `${s.title}: ${left.toLocaleString()} left`;
      }),
    });
    setSharing(false);
  };
  const listItems = [...mapPins]
    .sort((a, c) => Number(foundSet.has(a.id)) - Number(foundSet.has(c.id)))
    .slice(0, 30);

  return (
    <div className="space-y-2.5">
      {/* County + city/area selector */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5" data-no-swipe role="tablist" aria-label="County or area">
        <span className="flex shrink-0 items-center text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">County</span>
        {places.filter((p) => p.kind === 'county').map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={p.id === place.id}
            onClick={() => { setPlaceId(p.id); setSlideIdx(0); setSelectedId(null); }}
            className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold ${p.id === place.id ? 'glass-primary' : 'glass-pill'}`}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
            {p.name}
            {p.id === today?.id && <Sparkles className="h-3.5 w-3.5" aria-label="Today's spotlight" />}
          </button>
        ))}
        <span className="flex shrink-0 items-center pl-2 text-[10px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">City / Area</span>
        {places.filter((p) => p.kind === 'area').map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={p.id === place.id}
            onClick={() => { setPlaceId(p.id); setSlideIdx(0); setSelectedId(null); }}
            className={`flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold ${p.id === place.id ? 'glass-primary' : 'glass-pill'}`}>
            <span className="h-2.5 w-2.5 rounded-full border-2 border-dashed" style={{ borderColor: p.color }} />
            {p.name}
          </button>
        ))}
      </div>

      {/* CAROUSEL SLIDE — full map, one category, reference style */}
      <section aria-label={`${place.name} ${slide.title} map slide`}
        className="map-zoom-isolated relative overflow-hidden rounded-3xl border border-black/30 bg-black shadow-lg"
        style={{ height: 'min(66dvh, 640px)', minHeight: 500 }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchRef.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, t: Date.now() } : null;
        }}
        onTouchEnd={(e) => {
          const start = touchRef.current; touchRef.current = null;
          if (!start) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - start.x; const dy = t.clientY - start.y;
          if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - start.t < 700) {
            goSlide(dx < 0 ? 1 : -1);
          }
        }}>
        <div ref={containerRef} className="absolute inset-0" data-no-swipe />
        {/* Top gradient + huge condensed title */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] bg-gradient-to-b from-black/75 via-black/35 to-transparent px-4 pb-10 pt-3.5 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-white/85">
                {place.name}{place.kind === 'area' ? ' · Area' : ''}{place.id === today?.id ? ' · Today' : ''}
              </div>
              <h2 className="uppercase leading-[0.92] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
                style={{ fontFamily: CONDENSED, fontWeight: 900, fontSize: 'clamp(38px, 11vw, 54px)', letterSpacing: '-0.01em' }}>
                {slide.title}
              </h2>
              <div className="mt-1 text-[15px] font-extrabold uppercase tracking-[0.14em] text-[#ffd400] drop-shadow-[0_1px_6px_rgba(0,0,0,0.7)]">
                {slideRemaining > 0
                  ? `${slideRemaining.toLocaleString()} in ${place.name}`
                  : `All found in ${place.name}`}
                <span className="ml-2 text-[11px] tracking-normal text-white/85">
                  {slideFound.toLocaleString()}/{mapPins.length.toLocaleString()} done
                </span>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-lg font-extrabold tabular-nums drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)]">
                {slideIdx + 1}/{SPOTLIGHT_SLIDES.length}
              </div>
              <div className="pointer-events-auto mt-1 rounded-full bg-black/45 backdrop-blur-md">
                <ExplainInfoButton className="text-white!" explanation={{
                  title: 'County Spotlight slides',
                  meaning: `Each slide is one category in ${place.name} on the map — swipe or use arrows for vehicles, robberies, illegal operations, cards, exploration, WAiNK, activities and trophy pins. Yellow number is how many are left; found pins are dimmed. Cities/areas use a dashed area circle (no invented boundary).`,
                  action: 'Swipe left/right between slides, pick a county or city above, pinch to zoom, tap a pin for details.',
                }} />
              </div>
            </div>
          </div>
        </div>
        {/* Arrows */}
        <button type="button" aria-label="Previous slide" onClick={() => goSlide(-1)}
          className="absolute left-2 top-1/2 z-[500] flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md">
          <ChevronLeft className="h-6 w-6" />
        </button>
        <button type="button" aria-label="Next slide" onClick={() => goSlide(1)}
          className="absolute right-2 top-1/2 z-[500] flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md">
          <ChevronRight className="h-6 w-6" />
        </button>
        {/* Zoom */}
        <div className="absolute bottom-16 right-2.5 z-[500] flex flex-col gap-1.5">
          <button type="button" aria-label="Zoom in" onClick={() => mapRef.current?.zoomIn()}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md">
            <Plus className="h-5 w-5" />
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => mapRef.current?.zoomOut()}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md">
            <Minus className="h-5 w-5" />
          </button>
        </div>
        {/* Dots */}
        <div className="absolute inset-x-0 bottom-0 z-[500] flex items-center justify-center gap-1.5 bg-gradient-to-t from-black/65 to-transparent pb-3.5 pt-8">
          {SPOTLIGHT_SLIDES.map((s, i) => (
            <button key={s.id} type="button" aria-label={`Slide ${i + 1}: ${s.title}`}
              aria-current={i === slideIdx}
              onClick={() => { setSlideIdx(i); setSelectedId(null); }}
              className={`h-2 rounded-full transition-all ${i === slideIdx ? 'w-7 bg-[#ffd400]' : 'w-2 bg-white/55'}`} />
          ))}
        </div>
        {/* Selected pin card */}
        {selected && (
          <div className="absolute inset-x-2.5 bottom-14 z-[600] flex items-center gap-2.5 rounded-2xl bg-black/75 p-3 text-white backdrop-blur-md">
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

      {/* Compact actions below the slide */}
      <div className="glass-card space-y-2.5 p-3.5">
        <p className="text-xs leading-relaxed text-[var(--text-muted)]">
          <span className="font-bold text-[var(--text)]">{place.headline}</span> {place.sub}{' '}
          {place.percent.toFixed(1)}% done · {place.remaining.toLocaleString()} left overall. Swipe the map for the next category.
        </p>
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={() => onOpenCountyMap(place.countyId)}
            className="glass-primary flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap px-2 text-xs font-bold">
            <MapIcon className="h-4 w-4" /> Full Map
          </button>
          <button type="button" onClick={() => {
            try {
              const raw = JSON.parse(window.localStorage.getItem('gta6-county-sweep-resume-v1') ?? '{}');
              window.localStorage.setItem('gta6-county-sweep-resume-v1', JSON.stringify({ ...raw, countyId: place.countyId }));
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
        <button type="button" aria-expanded={listOpen} onClick={() => setListOpen((v) => !v)}
          className="glass-pill flex min-h-11 w-full items-center justify-center gap-1.5 text-xs font-bold">
          <List className="h-4 w-4" /> {listOpen ? 'Hide list' : `${slide.title} list (${mapPins.length.toLocaleString()} on slide)`}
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
              Showing {listItems.length} of {mapPins.length.toLocaleString()} on this slide. Tap one to fly to it.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
