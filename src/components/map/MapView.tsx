/*
 * ============================================================================
 * FILE: src/components/map/MapView.tsx — Interactive Leonida Map Screen
 * ============================================================================
 * Map rebuild v2: the map fills the space between the slim app header and
 * the bottom tab bar, edge to edge. The only surface controls are Filters
 * (top-left), View (top-right), zoom + fullscreen (right edge) and a small
 * data credit (bottom-left). Everything else lives in the Filters panel
 * (search, county, category groups) or the View sheet (found display,
 * grouping, names, tools, attribution, reset).
 *
 * Pins render on a single canvas with viewport culling: only on-screen
 * pins are drawn, glyphs are centred on the exact coordinate, and nearby
 * pins group into plain count clusters only when 150+ are on screen
 * (Group nearby: Auto). Pin data is the generated GTA6Help dataset
 * (src/data/gta6helpPins.ts) with legacy ids/links preserved.
 * ============================================================================
 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Bookmark,
  Filter,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Route,
  Ruler,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { COUNTY_MAP, getCountyForPin, LEONIDA_COUNTIES } from '../../data/counties';
import {
  DRONE_ROUTE_PIN_IDS,
  loadAllMapPins,
  loadMapPrefs,
  MAP_HEIGHT,
  MAP_WIDTH,
  PIN_CATEGORY_META,
  saveMapPrefs,
  VAULT_ROUTE_PIN_IDS,
  type MapPreferences,
} from '../../data/mapPins';
import type { MapPin as MapPinType, MapPinCategory, TrackerState } from '../../types';
import { buildGtadbTileUrl, MAP_TILE_BOUNDS } from '../../utils/mapPipeline';
import { feedbackIssueUrl } from '../../utils/feedback';
import { exportStateAsJson } from '../../utils/storage';
import { CategoryIcon, GangIcon, drawCategoryGlyph, drawGangGlyph, resolveIconCategory } from './categoryIcons';
import { gangCounts, gangOfPin } from '../../utils/gangIcons';
import { APP_VERSION } from '../../constants/version';
import { pinsForMapFocus, type MapFocusRequest } from '../../utils/mapFocus';
import { isPinFound } from '../../utils/pinState';
import { heatmapCells } from '../../utils/playPlus';
import { MAP_FILTER_GROUPS, cardSetCounts, cardSetOf } from '../../utils/mapFilterGroups';
import { clusterBadgeRadius, shouldClusterPins } from '../../utils/nextPack';
import { fileToProofDataUrl } from '../../utils/photo';
import type { JournalEntry } from '../../types';
import { isPlatinumFocus, platinumChecklistIds } from '../../utils/focus';
import { Explainable, ExplainInfoButton, type Explanation } from '../common/Explain';

/** ExplainInfoButton's muted colour is for light sheets; map panels are dark. */
const DARK_INFO = 'text-white/60!';

interface MapViewProps {
  state: TrackerState;
  mapFocus?: MapFocusRequest | null;
  onClearMapFocus?: () => void;
  onToggleChecklistSubItem: (checklistId: string, subId: string) => void;
  onToggleTrophySubItem: (trophyId: string, subId: string) => void;
  onToggleTrophyUnlocked: (trophyId: string, unlocked: boolean) => void;
  onToggleDroneCell: (vanId: string, raceNum: 1 | 2 | 3) => void;
  onToggleCustomPinDone: (pinId: string) => void;
  onMigratePinIds?: (aliases: Record<string, string>) => void;
  onAddCustomPin: (pin: Omit<MapPinType, 'id' | 'isCustom'>) => void;
  onDeleteCustomPin: (pinId: string) => void;
  onClearAllCustomPins: () => void;
  onMovePin: (pinId: string, x: number, y: number) => void;
  onResetPinPositions: () => void;
  onImportPins: (pins: MapPinType[], overrides: Record<string, { x: number; y: number }>) => void;
  onJumpToChecklist: (id: string) => void;
  onJumpToTrophy: (id: string) => void;
  onNotify: (title: string, detail?: string, tone?: 'info' | 'success' | 'warning') => void;
  onExitMap?: () => void;
  onOpenFast?: () => void;
  onAddJournal?: (entry: Omit<JournalEntry, 'id' | 'createdAt'>) => void;
}

const ALL_CATEGORIES = Object.keys(PIN_CATEGORY_META) as MapPinCategory[];
const FILTERS_KEY = 'gta6-map-filters-v3'; // v3: rebuild — first visit safehouses only
const FAVOURITES_KEY = 'gta6-map-favourites-v1';
const CAMERA_KEY = 'gta6-map-camera-v1';
const OCEAN_TILE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='256' height='256'%3E%3Crect width='256' height='256' fill='%232f90ae'/%3E%3C/svg%3E";
const ISLAND_FIT: L.LatLngBoundsExpression = [
  [250, 195],
  [825, 595],
];

/** District labels: [name, logical x, logical y, major]. */
const DISTRICT_LABELS: [string, number, number, boolean][] = [
  ['MOREAU', 415, 255, true], ['MILLPORT', 488, 295, false],
  ['WANING SANDS', 530, 355, false], ['AMBROSIA', 436, 378, true],
  ['BELVILLE', 484, 422, false], ['DRAPER ISLAND', 274, 338, false],
  ['PORT GELLHORN', 310, 392, true], ['KELLY COUNTY', 370, 420, false],
  ['BUCKSKIN SWAMP', 392, 470, false], ['BALSERO', 442, 486, false],
  ['CAPRI', 312, 504, false], ['VICE CITY', 494, 514, true],
  ['VCIA', 428, 540, false], ['VICE BEACH', 562, 485, false],
  ['OCEAN BEACH', 566, 526, false], ['DALTON ISLAND', 568, 560, false],
  ['PEACOCK BAY', 488, 588, false], ['WATSON BAY', 370, 622, false],
  ['HAMLET', 428, 616, false], ['KEY LENTO', 432, 686, true],
  ['MILE ZERO', 298, 708, true],
];

interface PersistedFilters {
  categories: MapPinCategory[];
  county: string;
  cardSets?: string[] | null;
  gangs?: string[] | null;
}

function loadPersistedFilters(): PersistedFilters | null {
  try {
    const raw = window.localStorage.getItem(FILTERS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<PersistedFilters>) : null;
    const categories = Array.isArray(parsed?.categories)
      ? parsed.categories.filter((c): c is MapPinCategory => Object.hasOwn(PIN_CATEGORY_META, c))
      : null;
    const county =
      parsed?.county && (parsed.county === 'all' || LEONIDA_COUNTIES.some((c) => c.id === parsed.county))
        ? parsed.county
        : 'all';
    const cardSets = Array.isArray(parsed?.cardSets) ? parsed.cardSets.filter((v): v is string => typeof v === 'string') : null;
    const gangs = Array.isArray(parsed?.gangs) ? parsed.gangs.filter((v): v is string => typeof v === 'string') : null;
    return { categories: categories ?? ['safehouse'], county, cardSets, gangs };
  } catch {
    return null;
  }
}

function loadFavourites(): string[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(FAVOURITES_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}


interface DrawnItem {
  kind: 'pin' | 'cluster';
  sx: number;
  sy: number;
  pinId?: string;
  count?: number;
  x: number;
  y: number;
}

const panelBtn =
  'pointer-events-auto flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-white/25 bg-[#101623]/85 px-4 text-xs font-bold text-white shadow-[0_8px_24px_rgba(0,0,0,0.35)] backdrop-blur-xl transition hover:bg-[#1a2336]/90 active:scale-95 disabled:opacity-40';

function Seg<T extends string>({
  label,
  options,
  value,
  onChange,
  explanation,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (v: T) => void;
  explanation: Explanation;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <span className="flex min-w-0 items-center text-sm text-white/85">
        {label}
        <ExplainInfoButton className={`-mx-1.5 -my-2 ${DARK_INFO}`} explanation={explanation} />
      </span>
      <span className="flex shrink-0 overflow-hidden rounded-full border border-white/25" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            aria-pressed={value === v}
            className={`min-h-11 px-3.5 text-xs font-bold transition ${
              value === v ? 'bg-white text-[#141922]' : 'text-white/75 active:bg-white/10'
            }`}
          >
            {text}
          </button>
        ))}
      </span>
    </div>
  );
}

/** Acting tool button with its own adjacent ? so explaining never triggers it. */
function ToolBtn({
  label,
  icon,
  onClick,
  explanation,
}: {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  explanation: Explanation;
}) {
  return (
    <div className="flex items-center">
      <button
        type="button"
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-white/20 px-3 text-left text-xs font-bold text-white/90"
        onClick={onClick}
      >
        {icon}
        <span className="min-w-0">{label}</span>
      </button>
      <ExplainInfoButton className={`-mx-1.5 ${DARK_INFO}`} explanation={explanation} />
    </div>
  );
}

export function MapView(props: MapViewProps) {
  const { state, onNotify } = props;
  const wrapRef = useRef<HTMLDivElement>(null);

  // Page zoom is banned globally in main.tsx/index.html; Leaflet handles
  // pinch internally, so map zoom never scales header/tabs/other UI.
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef<() => void>(() => {});
  const drawnRef = useRef<DrawnItem[]>([]);
  const clickRef = useRef<(x: number, y: number, sx: number, sy: number) => void>(() => {});
  const importRef = useRef<HTMLInputElement>(null);
  const migratedRef = useRef(false);

  const [prefs, setPrefs] = useState<MapPreferences>(() => loadMapPrefs());
  const [dataPins, setDataPins] = useState<MapPinType[]>([]);
  const [attribution, setAttribution] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [activeCategories, setActiveCategories] = useState<MapPinCategory[]>(
    () => loadPersistedFilters()?.categories ?? ['safehouse'],
  );
  const [activeCounty, setActiveCounty] = useState<string>(
    () => loadPersistedFilters()?.county ?? 'all',
  );
  const [search, setSearch] = useState('');
  const [favouriteIds, setFavouriteIds] = useState<string[]>(() => loadFavourites());
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  // Temporary focus from Fast/etc: suspends user filters, never mutates them.
  // Starts null even when props.mapFocus is set: the effect below applies it
  // only after validating that it matches at least one loaded pin, so a
  // bogus deep link cannot empty the map behind a "Showing linked pin" banner.
  const [focusOverride, setFocusOverride] = useState<MapFocusRequest | null>(null);
  const [revealedIds, setRevealedIds] = useState<string[]>([]);
  const [filterGroup, setFilterGroup] = useState<string>('robberies');
  const [filterTab, setFilterTab] = useState<'full' | '100' | 'trophies'>('full');
  const [cardSets, setCardSets] = useState<string[] | null>(
    () => loadPersistedFilters()?.cardSets ?? null,
  );
  const [cardsExpanded, setCardsExpanded] = useState(true);
  const [activeGangs, setActiveGangs] = useState<string[] | null>(
    () => loadPersistedFilters()?.gangs ?? null,
  );
  const [gangsExpanded, setGangsExpanded] = useState(true);
  const [myFiltersSaved, setMyFiltersSaved] = useState<boolean>(() => {
    try { return Boolean(window.localStorage.getItem('gta6-map-my-filters-v1')); } catch { return false; }
  });
  const [fullscreen, setFullscreen] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(0);
  const [routeIds, setRouteIds] = useState<string[]>([]);
  const [addMode, setAddMode] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [measurePts, setMeasurePts] = useState<{ x: number; y: number }[]>([]);
  const [pendingCoords, setPendingCoords] = useState<{ x: number; y: number } | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<MapPinCategory>('custom');
  const [confirmReset, setConfirmReset] = useState(false);

  const updatePrefs = (patch: Partial<MapPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveMapPrefs(next);
      return next;
    });
  };

  /* Load generated pin data + apply id-alias migration once. */
  useEffect(() => {
    let alive = true;
    loadAllMapPins()
      .then(async ({ pins, aliases }) => {
        if (!alive) return;
        setDataPins(pins);
        if (!migratedRef.current) {
          migratedRef.current = true;
          props.onMigratePinIds?.(aliases);
          setFavouriteIds((prev) => [...new Set(prev.map((id) => aliases[id] ?? id))]);
        }
        const mod = await import('../../data/gta6helpPins');
        if (alive) setAttribution(mod.MAP_DATA_ATTRIBUTION);
      })
      .catch(() => onNotify('Map data failed to load', 'Reload the app to retry.', 'warning'));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const platinum = isPlatinumFocus(state);
  const platinumCategories = useMemo<MapPinCategory[]>(() => {
    const ids = platinumChecklistIds(state);
    return ALL_CATEGORIES.filter((cat) => {
      const meta = PIN_CATEGORY_META[cat];
      return Boolean(meta.linkedTrophyId) || (meta.linkedChecklistId ? ids.has(meta.linkedChecklistId) : false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.trophies]);
  const prevPlatinumRef = useRef<boolean | null>(null);
  useEffect(() => {
    // Switching focus to Platinum applies the trophy-linked preset once;
    // manual filter changes afterwards are left alone.
    if (platinum && prevPlatinumRef.current !== true) {
      setActiveCategories(platinumCategories);
    }
    prevPlatinumRef.current = platinum;
  }, [platinum, platinumCategories]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        FILTERS_KEY,
        JSON.stringify({ categories: activeCategories, county: activeCounty, cardSets, gangs: activeGangs }),
      );
    } catch { /* quota */ }
  }, [activeCategories, activeCounty, cardSets, activeGangs]);

  useEffect(() => {
    try {
      window.localStorage.setItem(FAVOURITES_KEY, JSON.stringify(favouriteIds));
    } catch { /* quota */ }
  }, [favouriteIds]);

  const allPins = useMemo<MapPinType[]>(() => {
    const builtIn = dataPins.map((pin) => {
      const ov = state.pinOverrides[pin.id];
      return ov ? { ...pin, x: ov.x, y: ov.y, isApprox: false } : pin;
    });
    return [...builtIn, ...state.customPins];
  }, [dataPins, state.pinOverrides, state.customPins]);

  const pinsById = useMemo(() => new Map(allPins.map((p) => [p.id, p])), [allPins]);
  const hiddenSet = useMemo(() => new Set(state.hiddenPinIds), [state.hiddenPinIds]);
  const foundSet = useMemo(() => {
    const set = new Set<string>();
    for (const pin of allPins) if (isPinFound(pin, state, hiddenSet)) set.add(pin.id);
    return set;
  }, [allPins, state, hiddenSet]);

  const pinCounty = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const pin of allPins) map.set(pin.id, getCountyForPin(pin));
    return map;
  }, [allPins]);

  const countyScoped = useMemo(
    () => (activeCounty === 'all' ? allPins : allPins.filter((p) => pinCounty.get(p.id) === activeCounty)),
    [allPins, activeCounty, pinCounty],
  );

  const categoryCounts = useMemo(() => {
    const map = new Map<MapPinCategory, { found: number; total: number }>();
    for (const pin of countyScoped) {
      const entry = map.get(pin.category) ?? { found: 0, total: 0 };
      entry.total += 1;
      if (foundSet.has(pin.id)) entry.found += 1;
      map.set(pin.category, entry);
    }
    return map;
  }, [countyScoped, foundSet]);

  const focusPins = useMemo(
    () => (focusOverride ? pinsForMapFocus(allPins, focusOverride, getCountyForPin) : null),
    [allPins, focusOverride],
  );
  const visiblePins = useMemo(() => {
    if (focusPins) return focusPins;
    const cats = new Set(activeCategories);
    const favs = favouritesOnly ? new Set(favouriteIds) : null;
    return countyScoped.filter((pin) => {
      if (!cats.has(pin.category)) return false;
      if (pin.category === 'card' && cardSets && !cardSets.includes(cardSetOf(pin))) return false;
      if (pin.category === 'gang' && activeGangs && !activeGangs.includes(gangOfPin(pin)?.id ?? '')) return false;
      if (favs && !favs.has(pin.id)) return false;
      if (prefs.foundMode === 'hide' && foundSet.has(pin.id)) return false;
      return true;
    });
  }, [focusPins, countyScoped, activeCategories, favouritesOnly, favouriteIds, prefs.foundMode, foundSet, cardSets, activeGangs]);

  const selectedPin = selectedPinId ? pinsById.get(selectedPinId) ?? null : null;
  const namesOn = prefs.countyLabels && prefs.cityLabels !== 'off';

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2) return [];
    const out: MapPinType[] = [];
    for (const pin of allPins) {
      if (
        pin.title.toLowerCase().includes(q) ||
        PIN_CATEGORY_META[pin.category].label.toLowerCase().includes(q) ||
        (pin.region ?? '').toLowerCase().includes(q)
      ) {
        out.push(pin);
        if (out.length >= 30) break;
      }
    }
    return out;
  }, [search, allPins]);

  const toLatLng = (x: number, y: number): L.LatLngExpression => [MAP_HEIGHT - y, x];
  const flyToPin = (pin: MapPinType, zoom = 4) => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo(toLatLng(pin.x, pin.y), Math.max(map.getZoom(), zoom), { duration: 0.55 });
  };
  const selectPin = (pin: MapPinType, fly = false) => {
    setFocusOverride(null);
    setActiveCategories((prev) => (prev.includes(pin.category) ? prev : [...prev, pin.category]));
    if (activeCounty !== 'all' && pinCounty.get(pin.id) !== activeCounty) setActiveCounty('all');
    setSelectedPinId(pin.id);
    if (fly) flyToPin(pin);
  };

  /* Focus from other tabs / deep links: show ONLY those pins. The user's
     own filters are suspended untouched (not mutated or persisted), so
     Restore brings them back exactly. */
  const applyMapFocus = (focus: MapFocusRequest) => {
    const pins = pinsForMapFocus(allPins, focus, getCountyForPin);
    if (!pins.length) {
      // Unvalidated/bogus focus (e.g. deep-link pin/category/county that
      // matches nothing): keep the user's own filters instead of an
      // empty map.
      setFocusOverride(null);
      return;
    }
    setFocusOverride(focus);
    setFiltersOpen(false);
    setViewOpen(false);
    const centre = (focus.pinId && pinsById.get(focus.pinId)) || pins[0];
    setSelectedPinId(centre.id);
    const map = mapRef.current;
    if (map) {
      if (pins.length > 1) {
        const bounds = L.latLngBounds(pins.map((pin) => toLatLng(pin.x, pin.y) as L.LatLngExpression));
        map.flyToBounds(bounds.pad(0.18), { duration: 0.55, maxZoom: 4 });
      } else {
        flyToPin(centre);
      }
    }
  };
  useEffect(() => {
    if (!props.mapFocus || dataPins.length === 0) return;
    applyMapFocus(props.mapFocus);
    props.onClearMapFocus?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.mapFocus, dataPins.length]);
  useEffect(() => {
    if (dataPins.length === 0 || props.mapFocus) return;
    const params = new URLSearchParams(window.location.search);
    const pinId = params.get('pin');
    const cat = params.get('category') as MapPinCategory | null;
    const county = params.get('county');
    if (pinId || cat || county) applyMapFocus({ pinId: pinId ?? undefined, category: cat && PIN_CATEGORY_META[cat] ? cat : undefined, county: county && LEONIDA_COUNTIES.some((c) => c.id === county) ? county : undefined, source: county && !pinId ? 'Showing county' : 'Showing linked pin', label: county ? COUNTY_MAP[county]?.name : undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataPins.length]);
  const restoreMyFilters = () => {
    setFocusOverride(null);
    setSelectedPinId(null);
  };

  /* Escape closes the topmost aria-modal map dialog (custom-pin form,
     then filters, then view options). */
  useEffect(() => {
    if (!filtersOpen && !viewOpen && !pendingCoords) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingCoords) setPendingCoords(null);
      else if (filtersOpen) setFiltersOpen(false);
      else if (viewOpen) setViewOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filtersOpen, viewOpen, pendingCoords]);

  /* ---- Leaflet init (once) ---- */
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const bounds: L.LatLngBoundsExpression = [
      [0, 0],
      [MAP_HEIGHT, MAP_WIDTH],
    ];
    const map = L.map(containerRef.current, {
      crs: L.CRS.Simple,
      minZoom: 0,
      maxZoom: 5,
      zoomSnap: 0.5,
      zoomDelta: 1,
      touchZoom: true,
      doubleClickZoom: true,
      inertia: true,
      inertiaDeceleration: 2600,
      wheelDebounceTime: 25,
      wheelPxPerZoomLevel: 90,
      zoomControl: false,
      attributionControl: false,
      maxBounds: [
        [-64, -64],
        [MAP_HEIGHT + 64, MAP_WIDTH + 64],
      ],
      maxBoundsViscosity: 0.78,
    });

    class GtadbTileLayer extends L.TileLayer {
      getTileUrl(coords: L.Coords): string {
        const z = coords.z;
        const b = MAP_TILE_BOUNDS[z];
        if (!b) return OCEAN_TILE;
        const fileCol = coords.x;
        const fileRow = 4 * Math.pow(2, z) + coords.y;
        if (fileCol < b.minX || fileCol > b.maxX || fileRow < b.minY || fileRow > b.maxY) {
          return OCEAN_TILE;
        }
        return buildGtadbTileUrl(import.meta.env.BASE_URL, z, fileRow, fileCol);
      }
    }
    new GtadbTileLayer('', {
      tileSize: 256, minZoom: 0, maxZoom: 5, minNativeZoom: 0, maxNativeZoom: 1,
      noWrap: true, bounds, keepBuffer: 4, zIndex: 150, className: 'gta6-raster-base',
    }).addTo(map);
    const tiles = new GtadbTileLayer('', {
      tileSize: 256, minZoom: 0, maxZoom: 5, minNativeZoom: 0, maxNativeZoom: 5,
      noWrap: true, bounds, keepBuffer: 6, zIndex: 200, className: 'gta6-raster-base',
    }).addTo(map);
    tiles.on('tileerror', (ev) => {
      const img = ev.tile as HTMLImageElement | undefined;
      if (!img || img.dataset.retried === '1' || !img.src || img.src.startsWith('data:')) return;
      img.dataset.retried = '1';
      window.setTimeout(() => { img.src = `${img.src.split('?')[0]}?r=1`; }, 150);
    });

    /* Pin canvas in the overlay pane, redrawn on move/zoom. */
    const canvas = L.DomUtil.create('canvas', 'gta6-pin-canvas') as HTMLCanvasElement;
    canvas.style.pointerEvents = 'none';
    map.getPanes().overlayPane.appendChild(canvas);
    canvasRef.current = canvas;

    let restored = false;
    try {
      const params = new URLSearchParams(window.location.search);
      const z = Number(params.get('z'));
      const x = Number(params.get('x'));
      const y = Number(params.get('y'));
      if (params.get('z') !== null && [z, x, y].every(Number.isFinite)) {
        map.setView(
          [Math.max(0, Math.min(MAP_HEIGHT, MAP_HEIGHT - y)), Math.max(0, Math.min(MAP_WIDTH, x))],
          Math.max(0, Math.min(5, z)),
          { animate: false },
        );
        restored = true;
      } else {
        const saved = window.localStorage.getItem(CAMERA_KEY);
        if (saved && !params.get('pin')) {
          const cam = JSON.parse(saved) as { lat?: number; lng?: number; zoom?: number };
          if ([cam.lat, cam.lng, cam.zoom].every((v) => typeof v === 'number' && Number.isFinite(v))) {
            map.setView([cam.lat as number, cam.lng as number], cam.zoom as number, { animate: false });
            restored = true;
          }
        }
      }
    } catch { /* ignore bad camera cache */ }
    if (!restored) map.fitBounds(ISLAND_FIT);
    setZoomLevel(map.getZoom());

    let raf = 0;
    const scheduleDraw = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => drawRef.current());
    };
    const persistCamera = () => {
      setZoomLevel(map.getZoom());
      scheduleDraw();
      try {
        const c = map.getCenter();
        window.localStorage.setItem(
          CAMERA_KEY,
          JSON.stringify({ lat: c.lat, lng: c.lng, zoom: map.getZoom() }),
        );
      } catch { /* quota */ }
    };
    map.on('move zoom resize', scheduleDraw);
    map.on('moveend zoomend', persistCamera);
    map.on('click', (e: L.LeafletMouseEvent) => {
      const pt = map.latLngToContainerPoint(e.latlng);
      clickRef.current(e.latlng.lng, MAP_HEIGHT - e.latlng.lat, pt.x, pt.y);
    });

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      scheduleDraw();
    });
    ro.observe(containerRef.current);
    mapRef.current = map;
    scheduleDraw();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      map.off();
      map.remove();
      mapRef.current = null;
      canvasRef.current = null;
    };
  }, []);

  /* ---- Canvas drawing (viewport-culled) ---- */
  const routeIndex = useMemo(() => new Map(routeIds.map((id, i) => [id, i + 1])), [routeIds]);
  const masked = (pin: MapPinType) =>
    state.settings.spoilerFree && pin.category === 'secret' && !revealedIds.includes(pin.id);

  useEffect(() => {
    drawRef.current = () => {
      const map = mapRef.current;
      const canvas = canvasRef.current;
      if (!map || !canvas) return;
      const size = map.getSize();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== size.x * dpr || canvas.height !== size.y * dpr) {
        canvas.width = size.x * dpr;
        canvas.height = size.y * dpr;
        canvas.style.width = `${size.x}px`;
        canvas.style.height = `${size.y}px`;
      }
      const topLeft = map.containerPointToLayerPoint([0, 0]);
      L.DomUtil.setPosition(canvas, topLeft);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.x, size.y);

      const zoom = map.getZoom();
      const b = map.getBounds();
      const minX = b.getWest() - 20;
      const maxX = b.getEast() + 20;
      const minY = MAP_HEIGHT - b.getNorth() - 20;
      const maxY = MAP_HEIGHT - b.getSouth() + 20;
      const onScreen = visiblePins.filter(
        (p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY,
      );
      const project = (x: number, y: number) => map.latLngToContainerPoint([MAP_HEIGHT - y, x]);
      const drawn: DrawnItem[] = [];

      /* Selected county outline */
      if (activeCounty !== 'all' && COUNTY_MAP[activeCounty]) {
        ctx.beginPath();
        COUNTY_MAP[activeCounty].polygon.forEach(([x, y], i) => {
          const pt = project(x, y);
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.closePath();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      /* Route line */
      if (routeIds.length > 1) {
        ctx.beginPath();
        let started = false;
        for (const id of routeIds) {
          const pin = pinsById.get(id);
          if (!pin) continue;
          const pt = project(pin.x, pin.y);
          if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.strokeStyle = 'rgba(20,25,34,0.85)';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      /* Measure line */
      if (measurePts.length > 1) {
        ctx.beginPath();
        measurePts.forEach((p, i) => {
          const pt = project(p.x, p.y);
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.strokeStyle = '#141922';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      /* Remaining-pin heatmap: warm glow where unfound pins cluster. */
      if (prefs.heatmap) {
        for (const cell of heatmapCells(allPins, state)) {
          const cx = ((cell.x + 0.5) / 16) * MAP_WIDTH;
          const cy = ((cell.y + 0.5) / 22) * MAP_HEIGHT;
          if (cx < minX - 60 || cx > maxX + 60 || cy < minY - 60 || cy > maxY + 60) continue;
          const pt = project(cx, cy);
          const r = 34 + cell.intensity * 70;
          const grad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
          grad.addColorStop(0, `rgba(255,${Math.round(120 - cell.intensity * 70)},40,${0.20 + cell.intensity * 0.45})`);
          grad.addColorStop(1, 'rgba(255,80,40,0)');
          ctx.fillStyle = grad;
          ctx.beginPath(); ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2); ctx.fill();
        }
      }

      const group = shouldClusterPins(onScreen.length, zoom, prefs.clustering);
      if (group) {
        /* Plain count clusters, no coloured rings. */
        const cell = 56 / Math.pow(2, zoom);
        const buckets = new Map<string, MapPinType[]>();
        for (const pin of onScreen) {
          const key = `${Math.floor(pin.x / cell)},${Math.floor(pin.y / cell)}`;
          const list = buckets.get(key);
          if (list) list.push(pin);
          else buckets.set(key, [pin]);
        }
        for (const list of buckets.values()) {
          if (list.length === 1) {
            const pin = list[0];
            const pt = project(pin.x, pin.y);
            drawPin(ctx, pin, pt.x, pt.y, zoom, foundSet.has(pin.id), pin.id === selectedPinId);
            drawn.push({ kind: 'pin', sx: pt.x, sy: pt.y, pinId: pin.id, x: pin.x, y: pin.y });
            continue;
          }
          const cx = list.reduce((s, p) => s + p.x, 0) / list.length;
          const cy = list.reduce((s, p) => s + p.y, 0) / list.length;
          const pt = project(cx, cy);
          const r = clusterBadgeRadius(list.length);
          ctx.save();
          ctx.beginPath();
          ctx.arc(pt.x, pt.y + 1.5, r, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.fill();
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
          ctx.fillStyle = '#141922';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = `700 ${list.length >= 1000 ? 11 : 12}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(list.length), pt.x, pt.y + 0.5);
          ctx.restore();
          drawn.push({ kind: 'cluster', sx: pt.x, sy: pt.y, count: list.length, x: cx, y: cy });
        }
      } else {
        const sorted = [...onScreen].sort((a, b2) =>
          Number(foundSet.has(a.id)) - Number(foundSet.has(b2.id)) ||
          Number(a.id === selectedPinId) - Number(b2.id === selectedPinId),
        );
        for (const pin of sorted) {
          const pt = project(pin.x, pin.y);
          drawPin(ctx, pin, pt.x, pt.y, zoom, foundSet.has(pin.id), pin.id === selectedPinId);
          drawn.push({ kind: 'pin', sx: pt.x, sy: pt.y, pinId: pin.id, x: pin.x, y: pin.y });
        }
      }
      drawnRef.current = drawn;

      /* County / city names */
      if (namesOn) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const [name, x, y, major] of DISTRICT_LABELS) {
          if (!major && zoom < 2) continue;
          if (x < minX || x > maxX || y < minY || y > maxY) continue;
          const pt = project(x, y);
          ctx.font = `${major ? 700 : 600} ${major ? 12 : 10}px system-ui, sans-serif`;
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = 'rgba(20,25,34,0.55)';
          ctx.strokeText(name, pt.x, pt.y);
          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          ctx.fillText(name, pt.x, pt.y);
        }
        ctx.restore();
      }
    };

    function drawPin(
      ctx: CanvasRenderingContext2D,
      pin: MapPinType,
      sx: number,
      sy: number,
      zoom: number,
      found: boolean,
      selected: boolean,
    ) {
      const r = zoom < 1 ? 4 : zoom < 2 ? 5 : zoom < 3 ? 6.5 : zoom < 4 ? 7.5 : 9;
      const dim = found && prefs.foundMode === 'dim';
      const tick = found && prefs.foundMode === 'check';
      ctx.save();
      ctx.globalAlpha = dim ? 0.45 : 1;
      ctx.beginPath();
      ctx.arc(sx, sy + 1.5, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      const gang = gangOfPin(pin);
      ctx.fillStyle = gang
        ? gang.color
        : pin.color && /^#[0-9a-f]{6}$/i.test(pin.color)
          ? pin.color
          : PIN_CATEGORY_META[pin.category].color;
      ctx.fill();
      ctx.lineWidth = selected ? 2.5 : 1.6;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, r + 1.2, 0, Math.PI * 2);
      ctx.lineWidth = selected ? 2.5 : 1.3;
      ctx.strokeStyle = selected ? '#141922' : 'rgba(13,15,23,0.8)';
      ctx.stroke();
      const routeNum = routeIndex.get(pin.id);
      if (routeNum) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.round(r * 1.05)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(routeNum), sx, sy + 0.5);
      } else if (masked(pin)) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 ${Math.round(r * 1.15)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', sx, sy + 0.5);
      } else if (r >= 6.5) {
        if (gang) drawGangGlyph(ctx, gang.id, sx, sy, r * 1.5);
        else drawCategoryGlyph(ctx, resolveIconCategory(pin.icon, pin.category), sx, sy, r * 1.42);
      }
      ctx.restore();
      if (tick) {
        const br = Math.max(4.5, r * 0.45);
        const bx = sx + r * 0.78;
        const by = sy + r * 0.78;
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fillStyle = '#10b981';
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(bx - br * 0.48, by);
        ctx.lineTo(bx - br * 0.14, by + br * 0.38);
        ctx.lineTo(bx + br * 0.52, by - br * 0.4);
        ctx.lineWidth = Math.max(1.6, br * 0.34);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      }
    }

    drawRef.current();
  }, [visiblePins, foundSet, selectedPinId, prefs, namesOn, activeCounty, routeIds, routeIndex, pinsById, measurePts, state, allPins, revealedIds]);

  /* Tile base style filter */
  useEffect(() => {
    const el = containerRef.current?.querySelector('.leaflet-tile-pane') as HTMLElement | null;
    if (el) {
      el.style.filter = prefs.baseStyle === 'night'
        ? 'brightness(0.55) contrast(1.2) saturate(0.75) hue-rotate(192deg)'
        : 'none';
    }
  }, [prefs.baseStyle, dataPins.length]);

  /* ---- Map click: pin / cluster / tool / close card ---- */
  useEffect(() => {
    clickRef.current = (x, y, sx, sy) => {
      const cx = Math.max(0, Math.min(MAP_WIDTH, x));
      const cy = Math.max(0, Math.min(MAP_HEIGHT, y));
      if (addMode) {
        setPendingCoords({ x: Math.round(cx), y: Math.round(cy) });
        return;
      }
      if (measureMode) {
        setMeasurePts((prev) => [...prev, { x: cx, y: cy }]);
        return;
      }
      let best: DrawnItem | null = null;
      let bestD = 24;
      for (const item of drawnRef.current) {
        const d = Math.hypot(item.sx - sx, item.sy - sy);
        if (d < bestD) { bestD = d; best = item; }
      }
      if (!best) {
        setSelectedPinId(null);
        return;
      }
      if (best.kind === 'cluster') {
        const map = mapRef.current;
        if (map) map.flyTo(toLatLng(best.x, best.y), Math.min(5, map.getZoom() + 1.5), { duration: 0.5 });
        return;
      }
      if (best.pinId) setSelectedPinId(best.pinId);
    };
  }, [addMode, measureMode]);

  /* ---- Actions ---- */
  const toggleCategory = (cat: MapPinCategory) =>
    setActiveCategories((prev) => (prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]));

  const toggleFound = (pin: MapPinType) => {
    if (pin.droneVanId) {
      const doneAll = foundSet.has(pin.id);
      ([1, 2, 3] as const).forEach((r) => {
        const cur = Boolean(state.droneMatrix[`${pin.droneVanId}-${r}`]);
        if (doneAll === cur) props.onToggleDroneCell(pin.droneVanId as string, r);
      });
      return;
    }
    if (pin.checklistId && pin.subItemId) return props.onToggleChecklistSubItem(pin.checklistId, pin.subItemId);
    if (pin.trophyId && pin.subItemId) return props.onToggleTrophySubItem(pin.trophyId, pin.subItemId);
    if (pin.trophyId) return props.onToggleTrophyUnlocked(pin.trophyId, !foundSet.has(pin.id));
    props.onToggleCustomPinDone(pin.id);
  };

  const toggleFavourite = (pinId: string) =>
    setFavouriteIds((prev) => (prev.includes(pinId) ? prev.filter((id) => id !== pinId) : [...prev, pinId]));

  const loadRoute = (ids: string[], cat: MapPinCategory, label: string) => {
    const existing = ids.filter((id) => pinsById.has(id));
    setRouteIds(existing);
    setActiveCategories((prev) => (prev.includes(cat) ? prev : [...prev, cat]));
    setViewOpen(false);
    const first = pinsById.get(existing[0]);
    if (first) selectPin(first, true);
    onNotify(`${label} loaded`, `${existing.length} stops in order.`, 'info');
  };

  const exportPins = () => {
    const payload = {
      type: 'gta6-map-pins-v1',
      exportedAt: new Date().toISOString(),
      customPins: state.customPins,
      pinOverrides: state.pinOverrides,
      hiddenPinIds: state.hiddenPinIds,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `gta-vi-map-pins-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Pins exported', 'Custom pins, moved positions and found-ticks saved.', 'success');
  };

  const importPinsFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 1024 * 1024) return onNotify('File too large', 'Pin pack JSON must be 1 MB or smaller.', 'warning');
    try {
      const parsed = JSON.parse(await file.text()) as { customPins?: unknown; pinOverrides?: unknown };
      if (!parsed || typeof parsed !== 'object' || (!Array.isArray(parsed.customPins) && !parsed.pinOverrides)) {
        return onNotify('Invalid pin file', 'Expected customPins and/or pinOverrides JSON.', 'warning');
      }
      props.onImportPins(
        Array.isArray(parsed.customPins) ? (parsed.customPins as MapPinType[]) : [],
        parsed.pinOverrides && typeof parsed.pinOverrides === 'object'
          ? (parsed.pinOverrides as Record<string, { x: number; y: number }>)
          : {},
      );
    } catch {
      onNotify('Import failed', 'Could not parse pin pack JSON.', 'warning');
    }
  };

  const submitNewPin = () => {
    if (!pendingCoords || !newTitle.trim()) return;
    props.onAddCustomPin({
      title: newTitle.trim(),
      category: newCategory,
      x: pendingCoords.x,
      y: pendingCoords.y,
      icon: newCategory,
    });
    setActiveCategories((prev) => (prev.includes(newCategory) ? prev : [...prev, newCategory]));
    setPendingCoords(null);
    setNewTitle('');
    setAddMode(false);
  };

  const resetProgress = () => {
    setActiveCategories(['safehouse']);
    setActiveCounty('all');
    setSearch('');
    setFavouriteIds([]);
    setFavouritesOnly(false);
    setRouteIds([]);
    setMeasurePts([]);
    setSelectedPinId(null);
    props.onClearAllCustomPins();
    try { window.localStorage.removeItem(CAMERA_KEY); } catch { /* ignore */ }
    mapRef.current?.fitBounds(ISLAND_FIT);
    setConfirmReset(false);
    setViewOpen(false);
    onNotify('Map progress reset', 'Filters, favourites and custom pins cleared. Found ticks kept.', 'info');
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await wrapRef.current?.requestFullscreen();
    } catch {
      onNotify('Fullscreen unavailable', 'Your browser blocked fullscreen.', 'warning');
    }
  };
  useEffect(() => {
    const onChange = () => {
      setFullscreen(Boolean(document.fullscreenElement));
      window.setTimeout(() => mapRef.current?.invalidateSize({ animate: false }), 80);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const measureMiles = useMemo(() => {
    let px = 0;
    for (let i = 1; i < measurePts.length; i++) {
      px += Math.hypot(measurePts[i].x - measurePts[i - 1].x, measurePts[i].y - measurePts[i - 1].y);
    }
    return px / 48;
  }, [measurePts]);

  const siblings = useMemo(() => {
    if (!selectedPin) return [];
    return (focusPins ?? countyScoped)
      .filter((p) => focusPins || p.category === selectedPin.category)
      .sort((a, b) => b.y - a.y || a.x - b.x);
  }, [selectedPin, countyScoped, focusPins]);
  const siblingIndex = selectedPin ? siblings.findIndex((p) => p.id === selectedPin.id) : -1;
  const stepSibling = (dir: 1 | -1) => {
    if (!siblings.length || siblingIndex < 0) return;
    const next = siblings[(siblingIndex + dir + siblings.length) % siblings.length];
    setSelectedPinId(next.id);
    flyToPin(next, 3.5);
  };

  const countyLabel = activeCounty === 'all' ? 'Leonida' : COUNTY_MAP[activeCounty]?.name ?? activeCounty;
  /* Segregated filter rail: tab scopes which categories each group shows. */
  const filterTabCats = useMemo<Set<MapPinCategory> | null>(() => {
    if (filterTab === 'full') return null;
    if (filterTab === 'trophies') return new Set(platinumCategories);
    return new Set(ALL_CATEGORIES.filter((c) => PIN_CATEGORY_META[c].linkedChecklistId));
  }, [filterTab, platinumCategories]);
  const railGroups = useMemo(() => MAP_FILTER_GROUPS
    .map((g) => ({ ...g, categories: g.categories.filter((c) => !filterTabCats || filterTabCats.has(c)) }))
    .filter((g) => g.categories.length > 0), [filterTabCats]);
  const activeRailGroup = railGroups.find((g) => g.id === filterGroup) ?? railGroups[0];
  const cardSetsList = useMemo(() => cardSetCounts(countyScoped, foundSet), [countyScoped, foundSet]);
  const gangList = useMemo(() => gangCounts(countyScoped, foundSet), [countyScoped, foundSet]);
  const groupCounts = (cats: MapPinCategory[]) => cats.reduce(
    (acc, c) => {
      const e = categoryCounts.get(c) ?? { found: 0, total: 0 };
      return { found: acc.found + e.found, total: acc.total + e.total };
    }, { found: 0, total: 0 });
  const toggleGroupEye = (cats: MapPinCategory[]) => {
    const allOn = cats.every((c) => activeCategories.includes(c));
    setActiveCategories((prev) => allOn
      ? prev.filter((c) => !cats.includes(c))
      : [...new Set([...prev, ...cats])]);
    if (cats.includes('card')) setCardSets(null);
  };
  const saveMyFilters = () => {
    try {
      window.localStorage.setItem('gta6-map-my-filters-v1',
        JSON.stringify({ categories: activeCategories, cardSets, county: activeCounty }));
      setMyFiltersSaved(true);
      onNotify('My filters saved', 'Tap My filters anytime to re-apply this setup.', 'success');
    } catch { /* quota */ }
  };
  const applyMyFilters = () => {
    try {
      const raw = window.localStorage.getItem('gta6-map-my-filters-v1');
      if (!raw) { saveMyFilters(); return; }
      const parsed = JSON.parse(raw) as { categories?: MapPinCategory[]; cardSets?: string[] | null; county?: string };
      if (Array.isArray(parsed.categories)) {
        setActiveCategories(parsed.categories.filter((c) => Object.hasOwn(PIN_CATEGORY_META, c)));
      }
      setCardSets(Array.isArray(parsed.cardSets) ? parsed.cardSets : null);
      // Validate like loadPersistedFilters: a stale/corrupt county id must
      // not scope the map to zero pins under a raw-id label.
      if (parsed.county) {
        setActiveCounty(
          parsed.county === 'all' || LEONIDA_COUNTIES.some((c) => c.id === parsed.county)
            ? parsed.county
            : 'all',
        );
      }
    } catch { /* ignore */ }
  };
  const selectedFound = selectedPin ? foundSet.has(selectedPin.id) : false;
  const selectedMasked = selectedPin ? masked(selectedPin) : false;
  const selectedCounty = selectedPin ? pinCounty.get(selectedPin.id) : null;

  return (
    <div ref={wrapRef} className="map-clean map-zoom-isolated relative h-full w-full overflow-hidden bg-[#2f90ae]">
      <div ref={containerRef} className="absolute inset-0" aria-label="Leonida map" />

      {/* Surface controls: Filters TL, View TR, zoom+fullscreen right, credit BL */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[500] flex items-start justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-1">
          <button type="button" className={panelBtn} aria-label="Open filters" onClick={() => { if (focusOverride) restoreMyFilters(); setFiltersOpen(true); setViewOpen(false); }}>
            <Filter className="h-4 w-4" aria-hidden />
            Filters
            <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">{focusOverride ? 'paused' : activeCategories.length}</span>
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className={panelBtn} aria-label="Open view options" onClick={() => { setViewOpen(true); setFiltersOpen(false); }}>
            <Eye className="h-4 w-4" aria-hidden />
            View
          </button>
        </div>
      </div>

      {focusOverride && (
        <div className="absolute inset-x-3 top-[calc(max(0.75rem,env(safe-area-inset-top))+3.5rem)] z-[550] mx-auto flex max-w-md items-center gap-2 rounded-full border border-amber-300/40 bg-[#141922]/92 py-1.5 pl-4 pr-1.5 text-white shadow-[0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur-xl" role="status">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-extrabold">{focusOverride.source}{focusOverride.label ? ` · ${focusOverride.label}` : ''}</span>
            <span className="block text-[11px] text-white/65">Only {visiblePins.length.toLocaleString()} pin{visiblePins.length === 1 ? '' : 's'} shown — your filters are paused</span>
          </span>
          <button type="button" onClick={restoreMyFilters}
            className="min-h-11 shrink-0 rounded-full bg-amber-400 px-3.5 text-xs font-extrabold text-[#141922] transition active:scale-95">
            Restore my filters
          </button>
        </div>
      )}

      <div className="pointer-events-none absolute right-3 top-1/2 z-[500] flex -translate-y-1/2 flex-col gap-2">
        <button type="button" className={`${panelBtn} !px-0`} aria-label="Zoom in" disabled={zoomLevel >= 5} onClick={() => mapRef.current?.zoomIn(1)}>
          <Plus className="h-5 w-5" aria-hidden />
        </button>
        <button type="button" className={`${panelBtn} !px-0`} aria-label="Zoom out" disabled={zoomLevel <= 0} onClick={() => mapRef.current?.zoomOut(1)}>
          <Minus className="h-5 w-5" aria-hidden />
        </button>
        <button
          type="button"
          className={`${panelBtn} !px-0`}
          aria-label={fullscreen ? 'Exit full-screen' : 'Enter full-screen'}
          onClick={() => void toggleFullscreen()}
        >
          {fullscreen ? <Minimize2 className="h-4.5 w-4.5" aria-hidden /> : <Maximize2 className="h-4.5 w-4.5" aria-hidden />}
        </button>
      </div>

      {!selectedPin && (
      <Explainable
        ariaLabel="Explain map data credits"
        className="absolute bottom-2 left-2 z-[500] flex items-center rounded-lg bg-[#141922]/85 px-2.5 text-[10px] font-medium text-white/85"
        explanation={{
          title: 'Map data credit',
          meaning: 'The map tiles and pin locations come from gtadb.org and GTA6Help under a CC BY 4.0 licence, which means they can be reused as long as the source is credited like this.',
          action: 'Tap View, then read “Map data” at the bottom for the full credit and the total number of locations.',
        }}
      >
        gtadb.org · GTA6Help · CC BY 4.0 · v{APP_VERSION}
      </Explainable>
      )}

      {dataPins.length === 0 && (
        <Explainable
          className="absolute left-1/2 top-16 z-[500] flex -translate-x-1/2 items-center rounded-full bg-[#141922] px-4 text-xs font-bold text-white"
          explanation={{
            title: 'Loading pins',
            meaning: 'The pin dataset is still being read, so categories, counts and pins are not ready yet.',
            action: 'Wait a moment. If this never clears, reload the app.',
          }}
        >
          Loading pins…
        </Explainable>
      )}

      {(addMode || measureMode) && (
        <div className="absolute left-1/2 top-16 z-[500] flex -translate-x-1/2 items-center gap-2 rounded-full bg-[#141922] py-1 pl-4 pr-1 text-xs font-bold text-white shadow-lg">
          {addMode ? 'Tap the map to drop your pin' : `Measure: ${measureMiles.toFixed(2)} mi — tap to add points`}
          <ExplainInfoButton
            className={`-mx-1.5 -my-1 ${DARK_INFO}`}
            explanation={addMode ? {
              title: 'Adding your own pin',
              meaning: 'You are placing a personal marker. It is yours only — it does not change the shared map data or anyone else’s tracker.',
              action: 'Tap the exact spot on the map, then give the pin a name and category. Tap Done to cancel without saving.',
            } : {
              title: 'Measuring distance',
              meaning: `The dashed line joins the points you tapped; ${measureMiles.toFixed(2)} mi is its total length in in-game miles.`,
              action: 'Keep tapping to extend the line. Tap Done to clear it — measuring never changes progress.',
            }}
          />
          <button
            type="button"
            className="min-h-11 rounded-full bg-white px-3 text-xs font-bold text-[#141922]"
            onClick={() => { setAddMode(false); setMeasureMode(false); setMeasurePts([]); }}
          >
            Done
          </button>
        </div>
      )}

      {/* ---- Filters panel: segregated icon rail + subcategories ---- */}
      {filtersOpen && (
        <div className="absolute inset-0 z-[600]" role="dialog" aria-modal="true" aria-label="Map filters">
          <button type="button" aria-label="Dismiss filters" className="absolute inset-0 h-full w-full bg-black/40 backdrop-blur-[2px]" onClick={() => setFiltersOpen(false)} />
          <aside className="map-dark-panel map-drawer-in absolute inset-y-0 left-0 flex w-[94%] max-w-[392px] flex-col overflow-hidden rounded-r-[28px] border-r border-white/15 shadow-[24px_0_60px_rgba(0,0,0,0.45)]">
            <div className="flex items-center px-4 pb-1 pt-[max(1rem,env(safe-area-inset-top))]">
              <h2 className="text-lg font-extrabold tracking-tight">Filters</h2>
              <ExplainInfoButton
                className={`-my-2 ${DARK_INFO}`}
                explanation={{
                  title: 'Filters',
                  meaning: 'Left rail groups pin types (Personal, Robberies, Activities, Exploration, Cards, Vehicles, Guns, Clothing store, Food, Animals, Local). Selecting a group shows its subcategories with found/total counts. Eye shows/hides the whole group, ONLY isolates one row.',
                  action: 'Full list / 100% / Trophies scope the rail. My filters re-applies your saved setup (bookmark saves current). Hide found and Show all work as before.',
                }}
              />
              <span className="ml-1 text-[11px] tabular-nums text-white/55">
                {visiblePins.length.toLocaleString()} shown · {countyLabel}
              </span>
              <button type="button" aria-label="Close filters" className="ml-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/10" onClick={() => setFiltersOpen(false)}>
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>
            {/* Top tabs */}
            <div className="mx-3 flex rounded-full border border-white/12 bg-white/[0.06] p-1 shadow-inner" role="tablist" aria-label="Filter scope">
              {([['full', 'Full list'], ['100', '100%'], ['trophies', 'Trophies']] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={filterTab === id}
                  onClick={() => setFilterTab(id)}
                  className={`min-h-11 flex-1 rounded-full text-xs font-bold transition-all duration-200 ${filterTab === id ? 'bg-white text-[#141922] shadow' : 'text-white/75 active:bg-white/10'}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="flex gap-2 px-3 pt-2">
              <input
                type="text" inputMode="search" value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search places"
                aria-label="Search places and categories"
                className="h-11 min-w-0 flex-1 rounded-2xl border border-white/15 bg-white/[0.07] px-4 text-sm text-white outline-none transition placeholder:text-white/45 focus:border-white/45 focus:bg-white/10"
              />
              <select aria-label="Select county filter" value={activeCounty}
                onChange={(e) => setActiveCounty(e.target.value)}
                className="h-11 w-[132px] shrink-0 rounded-2xl border border-white/15 bg-[#1e2635] px-3 text-xs font-semibold text-white outline-none">
                <option value="all">All Leonida</option>
                {LEONIDA_COUNTIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            {/* Actions */}
            <div className="flex items-center gap-1.5 px-3 pt-2">
              <button type="button" onClick={applyMyFilters}
                className="min-h-11 flex-1 rounded-full border border-white/25 px-1 text-[11px] font-bold text-white/90">
                My filters{myFiltersSaved ? '' : ' (save)'}
              </button>
              <button type="button" aria-label="Save current as My filters" onClick={saveMyFilters}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 text-white/90">
                <Bookmark className="h-4 w-4" aria-hidden />
              </button>
              <button type="button" aria-pressed={prefs.foundMode === 'hide'}
                onClick={() => updatePrefs({ foundMode: prefs.foundMode === 'hide' ? 'dim' : 'hide' })}
                className={`min-h-11 flex-1 rounded-full border px-1 text-[11px] font-bold ${prefs.foundMode === 'hide' ? 'border-white bg-white text-[#141922]' : 'border-white/25 text-white/85'}`}>
                Hide found
              </button>
              <button type="button"
                onClick={() => { setActiveCategories(ALL_CATEGORIES); setCardSets(null); setActiveGangs(null); }}
                className="min-h-11 flex-1 rounded-full border border-white/25 px-1 text-[11px] font-bold text-white/85">
                Show all
              </button>
              <button type="button"
                onClick={() => { setActiveCategories([]); setCardSets(null); setActiveGangs(null); }}
                className="min-h-11 flex-1 rounded-full border border-white/25 px-1 text-[11px] font-bold text-white/85">
                Hide all
              </button>
            </div>

            {search.trim().length >= 2 ? (
              <div className="flex-1 overflow-y-auto px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-white/60">
                  {searchResults.length ? 'Places' : 'No places found'}
                </div>
                {searchResults.map((pin) => (
                  <button key={pin.id} type="button"
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left active:bg-white/10"
                    onClick={() => { setFiltersOpen(false); selectPin(pin, true); }}>
                    {gangOfPin(pin) ? <GangIcon gang={gangOfPin(pin)!} size={28} done={foundSet.has(pin.id)} /> : <CategoryIcon category={pin.category} size={26} done={foundSet.has(pin.id)} />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">{pin.title}</span>
                      <span className="block truncate text-[11px] text-white/55">
                        {PIN_CATEGORY_META[pin.category].label}{pin.region ? ` · ${pin.region}` : ''}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 pt-2">
                {/* Left icon rail */}
                <nav aria-label="Filter groups"
                  className="flex w-[82px] shrink-0 flex-col gap-1.5 overflow-y-auto px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  {railGroups.map((group) => {
                    const counts = groupCounts(group.categories);
                    const anyOn = group.categories.some((c) => activeCategories.includes(c));
                    const selectedGroup = activeRailGroup?.id === group.id;
                    return (
                      <button key={group.id} type="button" aria-pressed={selectedGroup}
                        aria-label={`${group.label} filters, ${counts.found} of ${counts.total} found`}
                        onClick={() => setFilterGroup(group.id)}
                        className={`flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-[20px] px-1 py-2 text-center transition-all duration-200 active:scale-95 ${selectedGroup ? 'bg-gradient-to-b from-white to-white/85 text-[#141922] shadow-[0_10px_24px_rgba(0,0,0,0.35)]' : 'bg-white/[0.04] text-white/80 hover:bg-white/10'}`}>
                        <span className={anyOn ? '' : 'opacity-40'}>
                          <CategoryIcon category={group.icon} size={30} />
                        </span>
                        <span className="text-[10px] font-bold leading-tight">{group.label}</span>
                        <span className={`text-[9px] tabular-nums ${selectedGroup ? 'text-black/55' : 'text-white/45'}`}>
                          {counts.found.toLocaleString()}/{counts.total.toLocaleString()}
                        </span>
                      </button>
                    );
                  })}
                </nav>
                {/* Subcategories */}
                <div className="min-w-0 flex-1 overflow-y-auto px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  {activeRailGroup && (() => {
                    const group = activeRailGroup;
                    const counts = groupCounts(group.categories);
                    const allOn = group.categories.every((c) => activeCategories.includes(c));
                    const anyOn = group.categories.some((c) => activeCategories.includes(c));
                    return (
                      <>
                        <div className="flex items-center gap-1 px-1 pb-1 pt-1">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-extrabold text-white">{group.label}</div>
                            <div className="text-[11px] tabular-nums text-white/55">
                              {counts.found.toLocaleString()}/{counts.total.toLocaleString()} found in {countyLabel}
                            </div>
                          </div>
                          <button type="button"
                            aria-label={`${allOn ? 'Hide' : 'Show'} all ${group.label}`}
                            aria-pressed={anyOn}
                            onClick={() => toggleGroupEye(group.categories)}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 text-white/90">
                            {anyOn ? <Eye className="h-5 w-5" aria-hidden /> : <EyeOff className="h-5 w-5" aria-hidden />}
                          </button>
                          <button type="button" aria-label={`Show only ${group.label}`}
                            onClick={() => { setActiveCategories(group.categories); if (group.id === 'cards') setCardSets(null); }}
                            className="min-h-11 shrink-0 rounded-full bg-gradient-to-b from-[#ffe14d] to-[#ffd400] px-3.5 text-[11px] font-extrabold tracking-wide text-black shadow transition active:scale-95">
                            ONLY
                          </button>
                        </div>
                        {group.categories.map((cat) => {
                          const meta = PIN_CATEGORY_META[cat];
                          const c = categoryCounts.get(cat) ?? { found: 0, total: 0 };
                          const on = activeCategories.includes(cat);
                          return (
                            <div key={cat}>
                              <div className={`mb-1.5 flex min-h-11 items-center gap-2 rounded-[20px] border px-2 py-1.5 transition-all duration-200 ${on ? 'border-white/15 bg-white/[0.08] shadow-[0_6px_18px_rgba(0,0,0,0.25)]' : 'border-white/[0.06] bg-white/[0.03]'}`}>
                                <button type="button" role="switch" aria-checked={on}
                                  aria-label={`Toggle ${meta.label}`}
                                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left"
                                  onClick={() => toggleCategory(cat)}>
                                  <CategoryIcon category={cat} size={28} />
                                  <span className="min-w-0 flex-1">
                                    <span title={meta.label} className={`block truncate text-[13px] font-semibold ${on ? 'text-white' : 'text-white/55'}`}>{meta.short}</span>
                                    <span className="block text-[11px] tabular-nums text-white/50">
                                      {c.found.toLocaleString()}/{c.total.toLocaleString()} found
                                    </span>
                                  </span>
                                  <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${on ? 'bg-emerald-500' : 'bg-white/20'}`} aria-hidden>
                                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
                                  </span>
                                </button>
                                {(cat === 'card' || cat === 'gang') && (
                                  <button type="button" aria-expanded={cat === 'card' ? cardsExpanded : gangsExpanded}
                                    aria-label={cat === 'card' ? 'Expand collectible card sets' : 'Expand gangs'}
                                    onClick={() => (cat === 'card' ? setCardsExpanded((v) => !v) : setGangsExpanded((v) => !v))}
                                    className="flex h-11 w-9 shrink-0 items-center justify-center rounded-full text-white/80 transition active:scale-90">
                                    <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${(cat === 'card' ? cardsExpanded : gangsExpanded) ? 'rotate-180' : ''}`} aria-hidden />
                                  </button>
                                )}
                                <button type="button" aria-label={`Show only ${meta.label}`}
                                  className="min-h-11 shrink-0 rounded-full border border-white/25 px-2.5 text-[10px] font-extrabold tracking-wide text-white/85 active:bg-white active:text-[#141922]"
                                  onClick={() => { setActiveCategories([cat]); if (cat === 'card') setCardSets(null); if (cat === 'gang') setActiveGangs(null); }}>
                                  ONLY
                                </button>
                              </div>
                              {cat === 'card' && cardsExpanded && (
                                <div className="mb-1 ml-9 space-y-0.5 border-l border-white/15 pl-2">
                                  <div className="px-1 py-1 text-[10px] font-bold uppercase tracking-wider text-white/50">
                                    Card sets (from pin names)
                                  </div>
                                  {cardSetsList.map(({ set, found, total }) => {
                                    const setOn = on && (!cardSets || cardSets.includes(set));
                                    return (
                                      <div key={set} className="flex min-h-11 items-center gap-2 rounded-lg px-1.5">
                                        <button type="button" role="switch" aria-checked={setOn}
                                          aria-label={`Toggle ${set} cards`}
                                          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left"
                                          onClick={() => {
                                            if (!on) setActiveCategories((prev) => [...new Set([...prev, 'card' as MapPinCategory])]);
                                            setCardSets((prev) => {
                                              const all = cardSetsList.map((x) => x.set);
                                              const cur = prev ?? all;
                                              const next = cur.includes(set) ? cur.filter((x) => x !== set) : [...cur, set];
                                              return next.length === all.length ? null : next;
                                            });
                                          }}>
                                          <span className={`h-3 w-3 shrink-0 rounded-full border-2 ${setOn ? 'border-[#ffd400] bg-[#ffd400]' : 'border-white/40'}`} aria-hidden />
                                          <span className="min-w-0 flex-1">
                                            <span className={`block truncate text-xs font-semibold ${setOn ? 'text-white' : 'text-white/55'}`}>{set}</span>
                                            <span className="block text-[10px] tabular-nums text-white/50">
                                              {found.toLocaleString()}/{total.toLocaleString()} found
                                            </span>
                                          </span>
                                        </button>
                                        <button type="button" aria-label={`Show only ${set} cards`}
                                          className="min-h-11 shrink-0 rounded-full border border-white/25 px-2.5 text-[10px] font-extrabold tracking-wide text-white/85"
                                          onClick={() => { setActiveCategories(['card']); setCardSets([set]); }}>
                                          ONLY
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              {cat === 'gang' && gangsExpanded && (
                                <div className="mb-2 ml-4 space-y-1.5 border-l border-white/12 pl-2.5">
                                  <div className="px-1 py-1 text-[10px] font-bold uppercase tracking-wider text-white/50">
                                    Gangs — each with its own icon
                                  </div>
                                  {gangList.map(({ gang, found, total }) => {
                                    const gangOn = on && (!activeGangs || activeGangs.includes(gang.id));
                                    return (
                                      <div key={gang.id} className={`flex min-h-11 items-center gap-2 rounded-2xl border px-2 py-1 transition-all duration-200 ${gangOn ? 'border-white/12 bg-white/[0.06]' : 'border-transparent'}`}>
                                        <button type="button" role="switch" aria-checked={gangOn}
                                          aria-label={`Toggle ${gang.name}`}
                                          className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left"
                                          onClick={() => {
                                            if (!on) setActiveCategories((prev) => [...new Set([...prev, 'gang' as MapPinCategory])]);
                                            setActiveGangs((prev) => {
                                              const all = gangList.map((x) => x.gang.id);
                                              const cur = prev ?? all;
                                              const next = cur.includes(gang.id) ? cur.filter((x) => x !== gang.id) : [...cur, gang.id];
                                              return next.length === all.length ? null : next;
                                            });
                                          }}>
                                          <GangIcon gang={gang} size={30} />
                                          <span className="min-w-0 flex-1">
                                            <span className={`block truncate text-xs font-bold ${gangOn ? 'text-white' : 'text-white/55'}`}>{gang.name}</span>
                                            <span className="block text-[10px] tabular-nums text-white/50">
                                              {found.toLocaleString()}/{total.toLocaleString()} found
                                            </span>
                                          </span>
                                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: gangOn ? gang.color : 'rgba(255,255,255,0.25)' }} aria-hidden />
                                        </button>
                                        <button type="button" aria-label={`Show only ${gang.name}`}
                                          className="min-h-11 shrink-0 rounded-full border border-white/25 px-2.5 text-[10px] font-extrabold tracking-wide text-white/85 transition active:scale-95"
                                          onClick={() => { setActiveCategories(['gang']); setActiveGangs([gang.id]); }}>
                                          ONLY
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                        <div className="mt-2 flex items-center gap-2 border-t border-white/10 px-1 pt-2">
                          <button type="button" aria-pressed={favouritesOnly}
                            onClick={() => setFavouritesOnly((v) => !v)}
                            className={`min-h-11 flex-1 rounded-full border px-3 text-xs font-bold ${favouritesOnly ? 'border-white bg-white text-[#141922]' : 'border-white/25 text-white/85'}`}>
                            Favourites only ({favouriteIds.length})
                          </button>
                          <button type="button"
                            onClick={() => setActiveCategories(platinumCategories)}
                            className={`min-h-11 flex-1 rounded-full border px-2 text-xs font-bold ${platinum ? 'border-white bg-white text-[#141922]' : 'border-white/25 text-white/85'}`}>
                            🏆 Platinum preset
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* ---- View sheet ---- */}
      {viewOpen && (
        <div className="absolute inset-0 z-[600]" role="dialog" aria-modal="true" aria-label="Map view options">
          <button type="button" aria-label="Dismiss view options" className="absolute inset-0 h-full w-full bg-black/35" onClick={() => setViewOpen(false)} />
          <div className="map-dark-panel map-sheet-in absolute inset-x-0 bottom-0 max-h-[84%] overflow-y-auto rounded-t-3xl px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/30" aria-hidden />
            <div className="flex items-center">
              <h2 className="text-base font-bold">View</h2>
              <ExplainInfoButton
                className={`-my-2 ${DARK_INFO}`}
                explanation={{
                  title: 'View sheet',
                  meaning: 'Display choices (found pins, grouping, names, style) plus tools: routes, your own pins, measuring, backup/import/export, map data credit and reset.',
                  action: 'Tap an option to apply it straight away — there is no Save button. Close the sheet to see the result on the map.',
                }}
              />
              <button type="button" aria-label="Close view options" className="ml-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/10" onClick={() => setViewOpen(false)}>
                <X className="h-5 w-5" aria-hidden />
              </button>
            </div>

            <div className="divide-y divide-white/10">
              <Seg
                label="Found"
                options={[['dim', 'Dim'], ['check', 'Tick'], ['hide', 'Hide']]}
                value={prefs.foundMode === 'only' ? 'dim' : prefs.foundMode}
                onChange={(v) => updatePrefs({ foundMode: v })}
                explanation={{
                  title: 'Found pins: Dim / Tick / Hide',
                  meaning: 'How pins you already found look. Dim fades them, Tick keeps them bright with a small green tick, Hide removes them so only what is left shows.',
                  action: 'Pick Hide for a clean “what remains” map, Tick if you still want to see finished spots, Dim for a middle ground. Progress is kept in all three.',
                }}
              />
              <div>
                <Seg
                  label="Group nearby"
                  options={[['auto', 'Auto'], ['off', 'Off']]}
                  value={prefs.clustering ? 'auto' : 'off'}
                  onChange={(v) => updatePrefs({ clustering: v === 'auto' })}
                  explanation={{
                    title: 'Group nearby pins',
                    meaning: 'Auto merges nearby pins into one numbered count badge — earlier when zoomed right out, and whenever 150+ pins are on screen — so the map stays readable. The number is how many pins are inside. Off always draws every pin separately.',
                    action: 'Leave Auto on for crowded categories. Tap a numbered circle to zoom into it. Choose Off if you want every pin visible even when zoomed out.',
                  }}
                />
                <p className="-mt-1 pb-2 text-[11px] text-white/50">Auto shows count badges when zoomed out or crowded. Tap a badge to zoom in.</p>
              </div>
              <Seg
                label="County & city names"
                options={[['on', 'On'], ['off', 'Off']]}
                value={namesOn ? 'on' : 'off'}
                onChange={(v) => updatePrefs({ countyLabels: v === 'on', cityLabels: v === 'on' ? 'main' : 'off' })}
                explanation={{
                  title: 'County & city name labels',
                  meaning: 'Place names written on the map itself, like VICE CITY or PORT GELLHORN. Smaller names only appear once you zoom in.',
                  action: 'Turn Off for a clean map with no text, On when you need to orient yourself. This does not affect pin names or search.',
                }}
              />
              <Seg
                label="Map style"
                options={[['day', 'Day'], ['night', 'Night']]}
                value={prefs.baseStyle === 'night' ? 'night' : 'day'}
                onChange={(v) => updatePrefs({ baseStyle: v })}
                explanation={{
                  title: 'Map style: Day / Night',
                  meaning: 'Day is the normal bright map. Night darkens and re-colours the map tiles, which is easier on the eyes in a dark room; pins stay the same.',
                  action: 'Pick whichever is easier to read. It is only a colour filter — locations and progress do not change.',
                }}
              />
            </div>

            <Seg
              label="Remaining heatmap"
              options={[['off', 'Off'], ['on', 'On']]}
              value={prefs.heatmap ? 'on' : 'off'}
              onChange={(v) => updatePrefs({ heatmap: v === 'on' })}
              explanation={{
                title: 'Remaining heatmap',
                meaning: 'Warm glow where pins you have not found yet cluster together. Brighter means more remaining nearby, so you can pick a dense area to clear.',
                action: 'Turn On to spot busy areas, Off for the clean map. It never changes progress.',
              }}
            />

            <div className="mt-4 flex items-center text-[11px] font-bold uppercase tracking-wider text-white/60">
              Tools
              <ExplainInfoButton
                className={`-my-2.5 ${DARK_INFO}`}
                explanation={{
                  title: 'Map tools',
                  meaning: 'Ready-made routes, adding your own pins, measuring distance, and moving pin data in or out of the tracker. Each tool has its own ? beside it.',
                  action: 'Tap a tool to use it. Routes and measuring are temporary overlays; only adding/importing pins changes your saved data.',
                }}
              />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <ToolBtn
                label="Vault Loop"
                icon={<Route className="h-4 w-4 shrink-0" aria-hidden />}
                onClick={() => loadRoute(VAULT_ROUTE_PIN_IDS, 'vault', 'Vault Loop')}
                explanation={{
                  title: 'Vault Loop route',
                  meaning: 'Draws a numbered route through the large bank vaults in a sensible visiting order, joined by a line on the map. The numbers are the stop order.',
                  action: 'Tap it, then follow the numbers and mark each vault found from its card. Clear the route here in View when you are done.',
                }}
              />
              <ToolBtn
                label="Drone Loop"
                icon={<Route className="h-4 w-4 shrink-0" aria-hidden />}
                onClick={() => loadRoute(DRONE_ROUTE_PIN_IDS, 'drone', 'Drone Loop')}
                explanation={{
                  title: 'Drone Loop route',
                  meaning: 'Draws a numbered route through the Top Fun drone vans in a sensible visiting order, joined by a line on the map. The numbers are the stop order.',
                  action: 'Tap it, then follow the numbers and mark each van found from its card. Clear the route here in View when you are done.',
                }}
              />
              {routeIds.length > 0 && (
                <ToolBtn
                  label="Clear route"
                  icon={<X className="h-4 w-4 shrink-0" aria-hidden />}
                  onClick={() => setRouteIds([])}
                  explanation={{
                    title: 'Clear route',
                    meaning: `Removes the current ${routeIds.length}-stop route line and its numbers from the map.`,
                    action: 'Tap it when you finish or want a clean map. Found ticks you made along the way are kept.',
                  }}
                />
              )}
              <ToolBtn
                label="Add custom pin"
                icon={<Plus className="h-4 w-4 shrink-0" aria-hidden />}
                onClick={() => { setAddMode(true); setMeasureMode(false); setViewOpen(false); }}
                explanation={{
                  title: 'Add custom pin (personal marker)',
                  meaning: 'Your own marker for anything the map does not include — a spawn, a stash, a spot to revisit. It lives under Filters → Personal Markers → Custom Pins.',
                  action: 'Tap this, tap the spot on the map, then name it and pick a category. Delete it later from its pin card.',
                }}
              />
              <ToolBtn
                label="Measure distance"
                icon={<Ruler className="h-4 w-4 shrink-0" aria-hidden />}
                onClick={() => { setMeasureMode(true); setAddMode(false); setMeasurePts([]); setViewOpen(false); }}
                explanation={{
                  title: 'Measure distance',
                  meaning: 'Lets you tap points on the map and see the total distance between them in in-game miles, drawn as a dashed line.',
                  action: 'Tap this, then tap each point of your path. Tap Done in the banner to clear it. Nothing is saved.',
                }}
              />
              <ToolBtn
                label="Export progress backup"
                icon={<Download className="h-4 w-4 shrink-0" aria-hidden />}
                onClick={() => exportStateAsJson(state)}
                explanation={{
                  title: 'Export progress backup',
                  meaning: 'Downloads a JSON file with your whole tracker progress — checklist, trophies and pins — as a safety copy.',
                  action: 'Tap it before big changes or switching devices, and keep the file somewhere safe. Exporting changes nothing in the app.',
                }}
              />
              <ToolBtn
                label="Export pins"
                icon={<Download className="h-4 w-4 shrink-0" aria-hidden />}
                onClick={exportPins}
                explanation={{
                  title: 'Export pins',
                  meaning: 'Downloads just your pin data as JSON: custom pins, moved pin positions and found-ticks stored on pins.',
                  action: 'Tap it to back up or share your personal markers. Use Import pins to load the file back in.',
                }}
              />
              <ToolBtn
                label="Import pins"
                icon={<Upload className="h-4 w-4 shrink-0" aria-hidden />}
                onClick={() => importRef.current?.click()}
                explanation={{
                  title: 'Import pins',
                  meaning: 'Loads a pin JSON file (from Export pins) — custom pins and moved positions are merged into your tracker.',
                  action: 'Tap it and choose the file. Only import files you exported or trust; a bad file is rejected without changing anything.',
                }}
              />
              {Object.keys(state.pinOverrides).length > 0 && (
                <ToolBtn
                  label="Reset moved pins"
                  icon={<Trash2 className="h-4 w-4 shrink-0" aria-hidden />}
                  onClick={props.onResetPinPositions}
                  explanation={{
                    title: 'Reset moved pins',
                    meaning: `Puts the ${Object.keys(state.pinOverrides).length} pin${Object.keys(state.pinOverrides).length === 1 ? '' : 's'} you manually moved back to their original dataset positions.`,
                    action: 'Tap it if a moved pin ended up in the wrong place. Found ticks and custom pins are not affected.',
                  }}
                />
              )}
            </div>
            <input ref={importRef} type="file" accept="application/json" className="hidden" aria-label="Import pins file" onChange={(e) => void importPinsFile(e)} />

            <h3 className="mt-5 text-[11px] font-bold uppercase tracking-wider text-white/60">Map data</h3>
            <Explainable
              className="mt-1 block w-full text-[11px] leading-relaxed text-white/60"
              explanation={{
                title: 'Map data & attribution',
                meaning: `There are ${allPins.length.toLocaleString()} locations in total, including your own pins. Tiles and pin data come from the credited open sources under CC BY 4.0. Pins marked Exact have verified positions; Approximate pins are area-level hints.`,
                action: 'Nothing to do here — this is the credit the licence requires. Use Filters to narrow what is drawn.',
              }}
            >
              {allPins.length.toLocaleString()} locations. Tiles: gtadb.org (CC BY 4.0).{' '}
              {attribution || 'Map data: GTA6Help (CC BY 4.0), Open GTA 6 Map, GTAVIMap, gtadb.'}
            </Explainable>

            <div className="mt-5 border-t border-white/10 pt-4">
              {!confirmReset ? (
                <div className="flex items-center">
                  <button type="button" className="min-h-11 min-w-0 flex-1 rounded-full border border-rose-400/50 px-4 text-xs font-bold text-rose-300" onClick={() => setConfirmReset(true)}>
                    Reset progress
                  </button>
                  <ExplainInfoButton
                    className={`-mx-1.5 ${DARK_INFO}`}
                    explanation={{
                      title: 'Reset progress (map only)',
                      meaning: 'Despite the name, this only resets the map: filters back to Safehouses, favourites cleared, your custom pins deleted, and the camera back to the full island.',
                      action: 'Found ticks, checklist and trophy progress are kept. Tap Reset progress, read the warning, and only then confirm — or Cancel to back out.',
                    }}
                  />
                </div>
              ) : (
                <div>
                  <div className="flex items-start">
                    <p className="min-w-0 flex-1 pt-2.5 text-xs leading-relaxed text-white/70">
                      Reset filters, favourites, custom pins and camera? Found ticks and checklist progress are kept.
                    </p>
                    <ExplainInfoButton
                      className={`-mx-1.5 ${DARK_INFO}`}
                      explanation={{
                        title: 'Reset progress (map only)',
                        meaning: 'Filters go back to Safehouses only, favourites are cleared, your custom pins are deleted, and the camera returns to the full island view.',
                        action: 'Found ticks, checklist and trophy progress are kept. Tap Confirm reset only if you are sure; Cancel leaves everything as it is.',
                      }}
                    />
                  </div>
                  <div className="mt-2 flex shrink-0 gap-2">
                    <button type="button" className="min-h-11 flex-1 rounded-full bg-rose-600 px-4 text-xs font-bold text-white" onClick={resetProgress}>
                      Confirm reset
                    </button>
                    <button type="button" className="min-h-11 flex-1 rounded-full border border-white/25 px-4 text-xs font-bold text-white/85" onClick={() => setConfirmReset(false)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---- Pin card ---- */}
      {selectedPin && !filtersOpen && !viewOpen && (
        <div
          className="map-dark-panel map-sheet-in absolute inset-x-2 bottom-2 z-[550] flex max-h-[72dvh] flex-col rounded-[28px] border border-white/15 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.5)]"
          role="dialog"
          aria-label={selectedMasked ? 'Hidden pin' : selectedPin.title}
        >
          <div className="flex min-h-0 items-start gap-2 overflow-y-auto overscroll-contain pr-0.5">
            <Explainable
              className="shrink-0 rounded-full"
              ariaLabel={`Explain ${PIN_CATEGORY_META[selectedPin.category].label} pin icon`}
              explanation={{
                title: `${PIN_CATEGORY_META[selectedPin.category].label} icon`,
                meaning: `This coloured icon is how ${PIN_CATEGORY_META[selectedPin.category].label} pins look on the map, so you can spot them while zoomed out.${selectedFound ? ' The tick means you have already found this one.' : ''} The ring shows this is the pin you selected.`,
                action: 'Use Filters to show or hide this whole category, or Only there to isolate it.',
              }}
            >
              {gangOfPin(selectedPin) ? <GangIcon gang={gangOfPin(selectedPin)!} size={42} done={selectedFound} /> : <CategoryIcon category={selectedPin.category} size={40} done={selectedFound} selected />}
            </Explainable>
            <div className="min-w-0 flex-1">
              <Explainable
                className="block w-full"
                ariaLabel={selectedMasked ? 'Explain hidden pin' : `Explain ${selectedPin.title}`}
                explanation={selectedMasked ? {
                  title: 'Hidden pin (spoiler-free)',
                  meaning: 'This is a secret pin, so its name and description are hidden while spoiler-free mode is on. Its category and area are still shown so you can decide whether to look.',
                  action: 'Tap Reveal pin below only if you want the spoiler. Leaving it hidden changes nothing.',
                } : {
                  title: selectedPin.title,
                  meaning: `A ${PIN_CATEGORY_META[selectedPin.category].label} pin${selectedCounty ? ` in ${COUNTY_MAP[selectedCounty]?.name ?? selectedCounty}` : ''}${selectedPin.region ? `, around ${selectedPin.region}` : ''}. The line under the name is category · county · region.`,
                  action: 'Go to the pin on the map, do or collect the thing, then tap Mark found. Use the arrows below to step to the next one in this category.',
                }}
              >
                <span className="block break-words text-[15px] font-bold leading-tight text-white">
                  {selectedMasked ? 'Hidden pin' : selectedPin.title}
                </span>
                <span className="mt-0.5 block break-words text-xs leading-relaxed text-white/60">
                  {gangOfPin(selectedPin) ? `${gangOfPin(selectedPin)!.name} · ` : ''}
                  {PIN_CATEGORY_META[selectedPin.category].label}
                  {selectedCounty ? ` · ${COUNTY_MAP[selectedCounty]?.name ?? selectedCounty}` : ''}
                  {selectedPin.region ? ` · ${selectedPin.region}` : ''}
                </span>
              </Explainable>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {selectedPin.isCustom ? (
                  <Explainable
                    className="inline-flex items-center rounded-full bg-teal-400/20 px-3 text-[11px] font-bold text-teal-300"
                    explanation={{
                      title: 'Your pin (personal marker)',
                      meaning: 'You added this pin yourself, so it only exists in your tracker — it is not part of the shared map data.',
                      action: 'Mark it found when done, or Delete pin below to remove it. Export pins in View backs it up.',
                    }}
                  >
                    Your pin
                  </Explainable>
                ) : selectedPin.isApprox ? (
                  <Explainable
                    className="inline-flex items-center rounded-full bg-amber-400/20 px-3 text-[11px] font-bold text-amber-300"
                    explanation={{
                      title: 'Approximate position',
                      meaning: 'This pin’s position is an area-level estimate, not the exact spot. The real location is somewhere nearby, so do not expect it under the pin centre.',
                      action: 'Zoom in and search the area around the pin. Once you find the real spot, Mark found as usual.',
                    }}
                  >
                    Approximate
                  </Explainable>
                ) : (
                  <Explainable
                    className="inline-flex items-center rounded-full bg-emerald-400/20 px-3 text-[11px] font-bold text-emerald-300"
                    explanation={{
                      title: 'Exact position',
                      meaning: 'This pin has a verified position — the centre of the pin is the spot, not just the general area.',
                      action: 'Zoom right in and head for the pin centre. If it still looks off, it may be above or below you (roof, tunnel, underwater).',
                    }}
                  >
                    Exact
                  </Explainable>
                )}
                {selectedPin.isLegacy && (
                  <Explainable
                    className="inline-flex items-center rounded-full bg-white/10 px-3 text-[11px] font-bold text-white/70"
                    explanation={{
                      title: 'Legacy pin',
                      meaning: 'This pin was kept from the older map dataset so your found progress carried over. Its position is flagged approximate and may be less precise than newer pins.',
                      action: 'Treat it as an area hint and search around it. Marking it found works exactly like any other pin.',
                    }}
                  >
                    Legacy pin
                  </Explainable>
                )}
                {siblingIndex >= 0 && siblings.length > 1 && (
                  <Explainable
                    className="inline-flex items-center rounded-full bg-white/10 px-3 text-[11px] font-bold tabular-nums text-white/70"
                    explanation={{
                      title: `${siblingIndex + 1} of ${siblings.length}`,
                      meaning: `This is number ${siblingIndex + 1} of ${siblings.length} ${PIN_CATEGORY_META[selectedPin.category].label} pins in ${countyLabel}, ordered south to north so you can clear the map in one direction.`,
                      action: 'Use the ‹ › arrows below to step to the previous or next pin in this category — the map flies to it for you.',
                    }}
                  >
                    {siblingIndex + 1} of {siblings.length}
                  </Explainable>
                )}
              </div>
              {!selectedMasked && selectedPin.notes && (
                <Explainable
                  className="mt-1 block w-full whitespace-pre-wrap break-words text-xs leading-relaxed text-white/65"
                  ariaLabel="Explain pin description"
                  explanation={{
                    title: 'Pin description',
                    meaning: 'Extra detail for this spot — what to do, what it pays or unlocks, or where exactly to look. It comes with the pin data and is not something you wrote.',
                    action: 'Read it before heading there; it often saves a wasted trip. Then Mark found once you are done.',
                  }}
                >
                  {selectedPin.notes}
                </Explainable>
              )}
            </div>
            <button type="button" aria-label="Close pin details" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10" onClick={() => setSelectedPinId(null)}>
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <div className="mt-3 flex shrink-0 items-center gap-2">
            {selectedMasked ? (
              <button
                type="button"
                className="min-h-11 flex-1 rounded-full bg-white px-4 text-sm font-bold text-[#141922]"
                onClick={() => setRevealedIds((prev) => [...prev, selectedPin.id])}
              >
                Reveal pin
              </button>
            ) : (
              <button
                type="button"
                aria-pressed={selectedFound}
                className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-bold ${
                  selectedFound ? 'bg-emerald-500 text-white' : 'bg-white text-[#141922]'
                }`}
                onClick={() => toggleFound(selectedPin)}
              >
                {selectedFound && <Check className="h-4 w-4" aria-hidden />}
                {selectedFound ? 'Found' : 'Mark found'}
              </button>
            )}
            <ExplainInfoButton
              className={`-mx-1.5 ${DARK_INFO}`}
              explanation={selectedMasked ? {
                title: 'Reveal, favourite & stepping',
                meaning: 'Reveal pin shows this secret pin’s name and description. The star favourites the pin so Filters → Favourites only can isolate it. The ‹ › arrows step to the previous/next pin in this category.',
                action: 'Reveal only if you want the spoiler. Star pins you plan to revisit; use the arrows to work through a category in order.',
              } : {
                title: 'Mark found, favourite & stepping',
                meaning: `${selectedFound ? 'Found means this pin is ticked off — on the map, and in its linked checklist/trophy item if it has one.' : 'Mark found ticks this pin off — on the map, and in its linked checklist/trophy item if it has one.'} The star favourites the pin for Filters → Favourites only. The ‹ › arrows step to the previous/next pin in this category.`,
                action: selectedFound
                  ? 'Tap Found again to undo if you tapped it by mistake. Star pins you plan to revisit; arrows move through the category south to north.'
                  : 'Tap Mark found when you have done or collected it. Star pins you plan to revisit; arrows move through the category south to north.',
              }}
            />
            <button
              type="button"
              aria-label={favouriteIds.includes(selectedPin.id) ? 'Remove from favourites' : 'Add to favourites'}
              aria-pressed={favouriteIds.includes(selectedPin.id)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25"
              onClick={() => toggleFavourite(selectedPin.id)}
            >
              <Star className={`h-4.5 w-4.5 ${favouriteIds.includes(selectedPin.id) ? 'fill-amber-400 text-amber-400' : 'text-white/80'}`} aria-hidden />
            </button>
            {siblings.length > 1 && (
              <>
                <button type="button" aria-label="Previous in category" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25" onClick={() => stepSibling(-1)}>
                  <ChevronLeft className="h-5 w-5" aria-hidden />
                </button>
                <button type="button" aria-label="Next in category" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25" onClick={() => stepSibling(1)}>
                  <ChevronRight className="h-5 w-5" aria-hidden />
                </button>
              </>
            )}
          </div>
          {!selectedPin.isCustom && (
            <a href={feedbackIssueUrl('wrong-pin', { id: selectedPin.id, title: selectedMasked ? 'Hidden pin' : selectedPin.title, category: PIN_CATEGORY_META[selectedPin.category].label, county: selectedCounty ? (COUNTY_MAP[selectedCounty]?.name ?? selectedCounty) : null, approximate: selectedPin.isApprox })}
              target="_blank" rel="noopener noreferrer"
              className="mt-2 flex min-h-11 items-center justify-center rounded-full border border-white/15 px-3 text-xs font-semibold text-white/70">
              Report wrong pin
            </a>
          )}
          {props.onAddJournal && !selectedMasked && (
            <label className="mt-2 flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-white/15 px-3 text-xs font-semibold text-white/80">
              📷 Add photo proof to Journal
              <input type="file" accept="image/*" className="sr-only" aria-label="Add photo proof for this pin"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const imageDataUrl = await fileToProofDataUrl(f);
                  if (!imageDataUrl) { onNotify('Photo not added', 'That image could not be read.', 'warning'); return; }
                  props.onAddJournal?.({
                    title: `Proof: ${selectedPin.title}`,
                    body: `${PIN_CATEGORY_META[selectedPin.category].label}${selectedPin.region ? ` · ${selectedPin.region}` : ''}`,
                    chapter: state.settings.currentChapter,
                    tags: ['photo-proof'],
                    imageDataUrl,
                    pinId: selectedPin.id,
                  });
                  onNotify('Photo proof saved', 'Find it in Home → Journal.', 'success');
                }} />
            </label>
          )}
          {(selectedPin.checklistId || selectedPin.trophyId || selectedPin.isCustom) && (
            <div className="mt-2 flex items-center gap-2">
              {selectedPin.checklistId && (
                <button type="button" className="min-h-11 flex-1 rounded-full border border-white/20 px-3 text-xs font-bold text-white/85" onClick={() => props.onJumpToChecklist(selectedPin.checklistId as string)}>
                  Open in 100% checklist
                </button>
              )}
              {selectedPin.trophyId && (
                <button type="button" className="min-h-11 flex-1 rounded-full border border-white/20 px-3 text-xs font-bold text-white/85" onClick={() => props.onJumpToTrophy(selectedPin.trophyId as string)}>
                  Open trophy
                </button>
              )}
              {selectedPin.isCustom && (
                <button
                  type="button"
                  aria-label="Delete custom pin"
                  className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-rose-400/50 px-3 text-xs font-bold text-rose-300"
                  onClick={() => { props.onDeleteCustomPin(selectedPin.id); setSelectedPinId(null); }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden /> Delete pin
                </button>
              )}
              <ExplainInfoButton
                className={`-mx-1.5 ${DARK_INFO}`}
                explanation={{
                  title: selectedPin.isCustom ? 'Delete pin' : 'Open checklist / trophy',
                  meaning: [
                    selectedPin.checklistId ? '“Open in 100% checklist” jumps to the 100% item this pin belongs to, so you can see the full requirement and its other sub-items.' : '',
                    selectedPin.trophyId ? '“Open trophy” jumps to the trophy this pin counts towards.' : '',
                    selectedPin.isCustom ? '“Delete pin” permanently removes this personal marker you added.' : '',
                  ].filter(Boolean).join(' '),
                  action: selectedPin.isCustom
                    ? 'Delete only if you no longer need the marker — there is no undo. Export pins in View first if you might want it back.'
                    : 'Use these jumps to check overall progress; marking the pin found here already ticks the linked item.',
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* ---- Custom pin form ---- */}
      {pendingCoords && (
        <div className="absolute inset-0 z-[650]" role="dialog" aria-modal="true" aria-label="Add custom pin">
          <button type="button" aria-label="Dismiss custom pin" className="absolute inset-0 h-full w-full bg-black/35" onClick={() => setPendingCoords(null)} />
          <div className="map-dark-panel map-sheet-in absolute inset-x-0 bottom-0 rounded-t-3xl px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 shadow-2xl">
            <div className="flex items-center">
              <h2 className="text-base font-bold">Add custom pin</h2>
              <ExplainInfoButton
                className={`-my-2 ${DARK_INFO}`}
                explanation={{
                  title: 'Add custom pin (personal marker)',
                  meaning: 'Saves your own marker at the spot you tapped. It appears under Filters → Personal Markers and only exists in your tracker.',
                  action: 'Name it something you will recognise, pick the closest category for its icon, then Save pin. Cancel discards it.',
                }}
              />
            </div>
            <div className="mt-3 flex items-center gap-1">
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Pin name"
                aria-label="Custom pin name"
                className="h-11 min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3.5 text-sm text-white outline-none placeholder:text-white/50"
              />
              <ExplainInfoButton
                className={`-mx-1.5 ${DARK_INFO}`}
                explanation={{
                  title: 'Pin name',
                  meaning: 'The label shown on this pin’s card and in search results. Save pin stays disabled until you type a name.',
                  action: 'Use a short, recognisable name — you can search for it later in Filters.',
                }}
              />
            </div>
            <div className="mt-2 flex items-center gap-1">
              <select
                aria-label="Custom pin category"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as MapPinCategory)}
                className="h-11 min-w-0 flex-1 rounded-xl border border-white/20 bg-[#1e2635] px-3 text-sm font-semibold text-white outline-none"
              >
                {ALL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{PIN_CATEGORY_META[cat].label}</option>
                ))}
              </select>
              <ExplainInfoButton
                className={`-mx-1.5 ${DARK_INFO}`}
                explanation={{
                  title: 'Pin category',
                  meaning: `Chooses this marker’s icon and colour on the map (now: ${PIN_CATEGORY_META[newCategory].label}), and which Filters category switch shows or hides it.`,
                  action: 'Pick the closest match, or Custom Pins for a generic marker. It does not link your pin to any checklist or trophy.',
                }}
              />
            </div>
            <div className="mt-3 flex items-center gap-2">
              <button type="button" className="min-h-11 flex-1 rounded-full bg-white px-4 text-sm font-bold text-[#141922] disabled:opacity-40" disabled={!newTitle.trim()} onClick={submitNewPin}>
                Save pin
              </button>
              <button type="button" className="min-h-11 flex-1 rounded-full border border-white/25 px-4 text-sm font-bold text-white/85" onClick={() => setPendingCoords(null)}>
                Cancel
              </button>
              <ExplainInfoButton
                className={`-mx-1.5 ${DARK_INFO}`}
                explanation={{
                  title: 'Save pin / Cancel',
                  meaning: 'Save pin stores this personal marker at the tapped spot and switches its category on so you can see it. Cancel throws the marker away.',
                  action: 'Save once the name and category look right. You can delete the pin later from its card if you change your mind.',
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
