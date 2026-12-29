/*
 * ============================================================================
 * FILE: src/data/mapPins.ts — Map Pin Coordinates, Categories & Route Logic
 * ============================================================================
 * In plain English:
 *   Contains the verified Leonida map pins (core + gtadb.org CC BY 4.0) (calibrated to real in-game
 *   positions using CC BY 4.0 data from gtadb.org), category icons/colors,
 *   region zoom presets (Vice City, Port Gellhorn, Keys, etc.), pin clustering
 *   for clean zoomed-out views, and the shortest-path route builder.
 * ============================================================================
 */
import type { MapPin, MapPinCategory } from '../types';

export const MAP_WIDTH = 768;
export const MAP_HEIGHT = 1024;

export interface PinCategoryMeta {
  label: string;
  color: string;
  short: string;
  linkedChecklistId?: string;
  linkedTrophyId?: string;
  isWaink?: boolean;
}

export const PIN_CATEGORY_META: Record<MapPinCategory, PinCategoryMeta> = {
  vault: { label: 'Large Bank Vaults', color: '#f59e0b', short: 'Vaults', linkedChecklistId: 'vaults-hit' },
  small_bank: { label: 'Small Banks', color: '#22c55e', short: 'Banks', linkedChecklistId: 'bank-jobs' },
  payday: { label: 'Payday Loan Jobs', color: '#84cc16', short: 'Payday', linkedChecklistId: 'payday-loan-jobs' },
  gang: { label: 'Gang Operations', color: '#f97316', short: 'Gang Ops', linkedChecklistId: 'gang-operations' },
  dropoff: { label: 'Fencing & Drop-Offs', color: '#eab308', short: 'Drop-Offs', linkedChecklistId: 'fenced-narcotics' },
  drone: { label: 'Top Fun Drone Vans', color: '#38bdf8', short: 'Drones', linkedChecklistId: 'drone-time-trials' },
  shooting: { label: 'Shooting Ranges', color: '#fb7185', short: 'Ranges', linkedChecklistId: 'shooting-range' },
  yoga: { label: 'Yoga & Meditation', color: '#10b981', short: 'Yoga', linkedChecklistId: 'meditation-spots', linkedTrophyId: 'positive-mental-attitude' },
  stunt: { label: 'Stunt Jumps', color: '#06b6d4', short: 'Stunts', linkedChecklistId: 'stunts' },
  race: { label: 'Races & Tracks', color: '#f43f5e', short: 'Races', linkedChecklistId: 'unique-races' },
  garage: { label: 'Garages & Mod Shops', color: '#a78bfa', short: 'Garages', linkedTrophyId: 'little-boxes' },
  safehouse: { label: 'Safehouses', color: '#6366f1', short: 'Safehouses' },
  shop: { label: 'Shops & Services', color: '#64748b', short: 'Shops', linkedChecklistId: 'styles-discovered' },
  weapon: { label: 'Gun Stores & Weapons', color: '#ef4444', short: 'Weapons', linkedChecklistId: 'weapons-found' },
  landmark: { label: 'Landmarks', color: '#0284c7', short: 'Landmarks', linkedChecklistId: 'waink-locations', isWaink: true },
  waink: { label: 'WAiNK Locations', color: '#60a5fa', short: 'WAiNK', linkedChecklistId: 'waink-locations', isWaink: true },
  flamingo: { label: 'Cocaine Flamingos', color: '#f472b6', short: 'Flamingos', linkedChecklistId: 'cocaine-flamingos' },
  card: { label: 'Collectible Cards', color: '#c084fc', short: 'Cards', linkedChecklistId: 'collectible-cards' },
  meteorite: { label: 'Meteorites', color: '#7c3aed', short: 'Meteorites' },
  doubloon: { label: 'Gold Doubloons', color: '#d97706', short: 'Doubloons' },
  underwater: { label: 'Underwater', color: '#0ea5e9', short: 'Underwater', linkedChecklistId: 'underwater-discoveries' },
  street_art: { label: 'Street Art & Murals', color: '#ec4899', short: 'Street Art' },
  legendary_animal: { label: 'Legendary Animals', color: '#16a34a', short: 'Wildlife', linkedChecklistId: 'animals-studied' },
  collectible: { label: 'Books & Magazines', color: '#818cf8', short: 'Books', linkedChecklistId: 'magazines-books-comics' },
  encounter: { label: 'Encounters', color: '#94a3b8', short: 'Encounters', linkedChecklistId: 'optional-tasks' },
  secret: { label: 'Secrets & Trophies', color: '#ec4899', short: 'Secrets' },
  loot: { label: 'Yellow Loot Boxes', color: '#eab308', short: 'Loot' },
  vehicle: { label: 'Standout Vehicles', color: '#38bdf8', short: 'Vehicles', linkedChecklistId: 'vehicles-scanned' },
  hidden_package: { label: 'Hidden Packages', color: '#a3e635', short: 'Packages' },
  scoop: { label: 'Scoop Containers', color: '#fb923c', short: 'Scoop', linkedChecklistId: 'kenton-sets' },
  safe: { label: 'Safes', color: '#facc15', short: 'Safes' },
  bridge: { label: 'Under the Bridge', color: '#22d3ee', short: 'Bridges', linkedChecklistId: 'stunts' },
  clothing: { label: 'Clothing Pickups', color: '#f472b6', short: 'Clothing', linkedChecklistId: 'styles-discovered' },
  tow_atm: { label: 'Towable ATMs', color: '#4ade80', short: 'Tow ATMs', linkedChecklistId: 'fenced-narcotics' },
  hoop: { label: 'Basketball Hoops', color: '#fb923c', short: 'Hoops', linkedChecklistId: 'basketball-hoops' },
  basejump: { label: 'BASE Jumps & Parachuting', color: '#60a5fa', short: 'BASE', linkedChecklistId: 'stunts' },
  watch: { label: 'Luxury Watches', color: '#fde68a', short: 'Watches' },
  treasure: { label: 'Treasures', color: '#f59e0b', short: 'Treasure', linkedChecklistId: 'kenton-sets' },
  smash: { label: 'Smash and Grabs', color: '#f87171', short: 'Smash', linkedChecklistId: 'smash-n-grabs' },
  kittylab: { label: 'Kitty Litter Labs', color: '#c084fc', short: 'Kitty Labs', linkedChecklistId: 'gang-operations' },
  target_deck: { label: 'Bret Target Decks', color: '#fda4af', short: 'Target Decks', linkedChecklistId: 'bret-target-decks' },
  arcade: { label: 'Arcade, Pool & Mini Golf', color: '#818cf8', short: 'Arcade', linkedChecklistId: 'video-games' },
  knife_flight: { label: 'Knife Flights', color: '#94a3b8', short: 'Knife Flights', linkedChecklistId: 'stunts' },
  fishing: { label: 'Fishing Spots', color: '#2dd4bf', short: 'Fishing' },
  food: { label: 'Food & Drink', color: '#fb7185', short: 'Food' },
  atm: { label: 'ATMs', color: '#4ade80', short: 'ATMs' },
  fuel: { label: 'Gas & EV Charging', color: '#f97316', short: 'Fuel' },
  transit: { label: 'Transit & Marinas', color: '#38bdf8', short: 'Transit' },
  airport: { label: 'Airports & Helipads', color: '#60a5fa', short: 'Airports' },
  parking: { label: 'Parking Garages', color: '#94a3b8', short: 'Parking' },
  gym: { label: 'Gyms', color: '#34d399', short: 'Gyms' },
  playlist: { label: 'Unique Playlists', color: '#e879f9', short: 'Playlists', linkedChecklistId: 'unique-playlists' },
  custom: { label: 'Custom Pins', color: '#14b8a6', short: 'Custom' },
};

export interface PinCategoryGroup {
  id: string;
  label: string;
  categories: MapPinCategory[];
}

export const PIN_CATEGORY_GROUPS: PinCategoryGroup[] = [
  { id: 'places', label: 'Places', categories: ['safehouse', 'landmark', 'encounter', 'secret'] },
  { id: 'robberies', label: 'Robberies & Crime', categories: ['vault', 'small_bank', 'payday', 'gang', 'dropoff', 'smash', 'kittylab', 'tow_atm', 'safe'] },
  { id: 'collectibles', label: 'Collectibles', categories: ['waink', 'flamingo', 'card', 'meteorite', 'doubloon', 'underwater', 'street_art', 'collectible', 'hidden_package', 'loot', 'scoop', 'clothing', 'watch', 'treasure', 'target_deck', 'playlist'] },
  { id: 'activities', label: 'Activities & Races', categories: ['drone', 'shooting', 'yoga', 'gym', 'stunt', 'race', 'bridge', 'basejump', 'knife_flight', 'hoop', 'arcade', 'fishing', 'legendary_animal'] },
  { id: 'shops', label: 'Shops, Food & Services', categories: ['shop', 'food', 'weapon', 'atm'] },
  { id: 'travel', label: 'Travel & Vehicles', categories: ['vehicle', 'garage', 'fuel', 'transit', 'airport', 'parking'] },
  { id: 'custom', label: 'Personal Markers', categories: ['custom'] },
];

export type MapBaseStyle = 'day' | 'night' | 'tactical';

export type FoundMarkerMode = 'dim' | 'check' | 'hide' | 'only';
export type MarkerOrder = 'game' | 'route' | 'name';
export type CountyBorderMode = 'always' | 'hover' | 'never';
export type CityLabelMode = 'all' | 'main' | 'off';

export interface MapPreferences {
  baseStyle: MapBaseStyle;
  showGrid: boolean;
  separateOverlaps: boolean;
  markerScale: number; // 0.7..2.0
  markerOpacity: number; // 0.35..1
  clustering: boolean; // group nearby markers (default OFF, clean map)
  foundMode: FoundMarkerMode;
  markerOrder: MarkerOrder;
  detailMode: 'popup' | 'panel';
  showMarkerNames: boolean;
  countyBorders: CountyBorderMode;
  countyLabels: boolean;
  cityLabels: CityLabelMode;
  openWhereLeftOff: boolean;
  heatmap: boolean;
}

const MAP_PREFS_KEY = 'gta6-map-prefs-v4'; // v4: map rebuild — group nearby Auto + found Dim by default

export const DEFAULT_MAP_PREFS: MapPreferences = {
  baseStyle: 'day',
  showGrid: true,
  separateOverlaps: false,
  markerScale: 1.0,
  markerOpacity: 1.0,
  clustering: true, // Group nearby: Auto (only when >=150 pins on screen)
  foundMode: 'dim',
  markerOrder: 'game',
  detailMode: 'panel',
  showMarkerNames: false,
  countyBorders: 'hover',
  countyLabels: true,
  cityLabels: 'main',
  openWhereLeftOff: true,
  heatmap: false,
};

export function loadMapPrefs(): MapPreferences {
  try {
    const raw = window.localStorage.getItem(MAP_PREFS_KEY);
    if (!raw) return DEFAULT_MAP_PREFS;
    const parsed = JSON.parse(raw) as Partial<MapPreferences>;
    return {
      baseStyle:
        parsed.baseStyle === 'day' || parsed.baseStyle === 'night' || parsed.baseStyle === 'tactical'
          ? parsed.baseStyle
          : DEFAULT_MAP_PREFS.baseStyle,
      showGrid: typeof parsed.showGrid === 'boolean' ? parsed.showGrid : DEFAULT_MAP_PREFS.showGrid,
      separateOverlaps:
        typeof parsed.separateOverlaps === 'boolean'
          ? parsed.separateOverlaps
          : DEFAULT_MAP_PREFS.separateOverlaps,
      markerScale:
        typeof parsed.markerScale === 'number' && Number.isFinite(parsed.markerScale)
          ? Math.max(0.7, Math.min(2.0, parsed.markerScale))
          : DEFAULT_MAP_PREFS.markerScale,
      markerOpacity:
        typeof parsed.markerOpacity === 'number' && Number.isFinite(parsed.markerOpacity)
          ? Math.max(0.35, Math.min(1, parsed.markerOpacity))
          : DEFAULT_MAP_PREFS.markerOpacity,
      clustering:
        typeof parsed.clustering === 'boolean' ? parsed.clustering : DEFAULT_MAP_PREFS.clustering,
      foundMode:
        parsed.foundMode === 'dim' || parsed.foundMode === 'check' || parsed.foundMode === 'hide' || parsed.foundMode === 'only'
          ? parsed.foundMode : DEFAULT_MAP_PREFS.foundMode,
      markerOrder:
        parsed.markerOrder === 'game' || parsed.markerOrder === 'route' || parsed.markerOrder === 'name'
          ? parsed.markerOrder : DEFAULT_MAP_PREFS.markerOrder,
      detailMode: parsed.detailMode === 'popup' ? 'popup' : 'panel',
      showMarkerNames: typeof parsed.showMarkerNames === 'boolean' ? parsed.showMarkerNames : DEFAULT_MAP_PREFS.showMarkerNames,
      countyBorders:
        parsed.countyBorders === 'always' || parsed.countyBorders === 'hover' || parsed.countyBorders === 'never'
          ? parsed.countyBorders : DEFAULT_MAP_PREFS.countyBorders,
      countyLabels: typeof parsed.countyLabels === 'boolean' ? parsed.countyLabels : DEFAULT_MAP_PREFS.countyLabels,
      cityLabels:
        parsed.cityLabels === 'all' || parsed.cityLabels === 'main' || parsed.cityLabels === 'off'
          ? parsed.cityLabels : DEFAULT_MAP_PREFS.cityLabels,
      openWhereLeftOff: typeof parsed.openWhereLeftOff === 'boolean' ? parsed.openWhereLeftOff : DEFAULT_MAP_PREFS.openWhereLeftOff,
      heatmap: typeof parsed.heatmap === 'boolean' ? parsed.heatmap : false,
    };
  } catch {
    return DEFAULT_MAP_PREFS;
  }
}

export function saveMapPrefs(prefs: MapPreferences): void {
  try {
    window.localStorage.setItem(MAP_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

let allPinsCache: MapPin[] | null = null;
let pinAliasesCache: Record<string, string> = {};

/**
 * Lazily loads the generated GTA6Help pin dataset (15k pins, keeps initial
 * JS under budget). Matched pins carry legacy ids/links; unmatched legacy
 * pins are included flagged approximate. See docs/pin-coordinate-diagnosis.md.
 */
export async function loadAllMapPins(): Promise<{ pins: MapPin[]; aliases: Record<string, string> }> {
  if (!allPinsCache) {
    const mod = await import('./gta6helpPins');
    allPinsCache = mod.GTA6HELP_PINS;
    pinAliasesCache = mod.PIN_ID_ALIASES;
  }
  return { pins: allPinsCache, aliases: pinAliasesCache };
}
export const VAULT_ROUTE_PIN_IDS = [
  'pin-vlt-fleeca-vcia',
  'pin-vlt-fleeca-teq',
  'pin-vlt-lombank-dt',
  'pin-vlt-fleeca-dt',
  'pin-vlt-lombank-obn',
  'pin-vlt-shorefront-ob',
  'pin-vlt-lombank-obs',
  'pin-vlt-fleeca-ob',
];

export const DRONE_ROUTE_PIN_IDS = [
  'pin-tf-3',
  'pin-tf-1',
  'pin-g6h-game-drone-races-2bff75a9-xznqu7',
  'pin-tf-4',
  'pin-g6h-game-drone-races-5512c89a-fk4unv',
  'pin-tf-7',
  'pin-open-drone-race-003',
  'pin-g6h-game-drone-races-649bf62a-1tvhnpp',
  'pin-tf-12',
  'pin-tf-11',
  'pin-tf-5',
  'pin-tf-8',
  'pin-tf-9',
  'pin-tf-10',
];

export function toGtadbWorldCoords(x: number, y: number): { wx: number; wy: number; grid: string } {
  const wx = Math.round(x * 32 - 16384);
  const wy = Math.round(16384 - y * 32);
  const col = Math.max(1, Math.min(6, Math.floor((x - 212) / ((582 - 212) / 6)) + 1));
  const rowIdx = Math.max(0, Math.min(7, Math.floor((y - 216) / ((743 - 216) / 8))));
  const rowChar = 'ABCDEFGH'[rowIdx] ?? 'A';
  return { wx, wy, grid: `${rowChar}${col}` };
}

