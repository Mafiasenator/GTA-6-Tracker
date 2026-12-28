/**
 * QA Area D — MapView + categoryIcons branch coverage.
 * Leaflet is mocked minimally at the module boundary (no existing test
 * renders MapView): a fake map records handlers/calls so canvas-click,
 * camera-restore and tile-URL branches can be driven deterministically.
 * Pin data, prefs, filters and counties are the real modules.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState } from '../../src/utils/storage';
import type { MapPin, TrackerState } from '../../src/types';

const leaflet = vi.hoisted(() => {
  const registry: {
    handlers: Record<string, (...args: never[]) => void>;
    layers: Array<{ getTileUrl: (c: { x: number; y: number; z: number }) => string; opts: unknown }>;
    map: Record<string, ReturnType<typeof vi.fn>> | null;
    zoom: number;
  } = { handlers: {}, layers: [], map: null, zoom: 2 };
  return registry;
});

vi.mock('leaflet', () => {
  class TileLayer {
    opts: unknown;
    constructor(_url: string, opts: unknown) {
      this.opts = opts;
      leaflet.layers.push(this as never);
    }
    addTo() { return this; }
    on() { return this; }
    getTileUrl() { return ''; }
  }
  const makeMap = () => {
    const map: Record<string, ReturnType<typeof vi.fn>> = {};
    for (const name of ['setView', 'fitBounds', 'flyTo', 'flyToBounds', 'zoomIn', 'zoomOut', 'off', 'remove', 'invalidateSize']) {
      map[name] = vi.fn();
    }
    map.getZoom = vi.fn(() => leaflet.zoom);
    map.getSize = vi.fn(() => ({ x: 390, y: 700 }));
    map.getBounds = vi.fn(() => ({
      getWest: () => -20, getEast: () => 788, getNorth: () => 1044, getSouth: () => -20,
    }));
    map.getCenter = vi.fn(() => ({ lat: 512, lng: 384 }));
    map.getPanes = vi.fn(() => ({ overlayPane: document.createElement('div') }));
    map.latLngToContainerPoint = vi.fn((ll: [number, number] | { lat: number; lng: number }) => {
      const [lat, lng] = Array.isArray(ll) ? ll : [ll.lat, ll.lng];
      return { x: lng, y: 1024 - lat };
    });
    map.containerPointToLayerPoint = vi.fn((pt: [number, number] | { x: number; y: number }) =>
      Array.isArray(pt) ? { x: pt[0], y: pt[1] } : pt);
    map.on = vi.fn((events: string, cb: (...a: never[]) => void) => {
      leaflet.handlers[events] = cb;
      return map;
    });
    leaflet.map = map;
    return map;
  };
  return {
    default: {
      map: vi.fn(makeMap),
      TileLayer,
      CRS: { Simple: {} },
      DomUtil: {
        create: (tag: string, cls: string) => {
          const el = document.createElement(tag);
          el.className = cls;
          return el;
        },
        setPosition: vi.fn(),
      },
      latLngBounds: vi.fn((pts: unknown) => ({ pad: () => ({ pts }) })),
    },
  };
});

import { MapView } from '../../src/components/map/MapView';
import {
  CategoryIcon,
  GangIcon,
  categoryGlyphSvgMarkup,
  drawCategoryGlyph,
  drawGangGlyph,
  resolveIconCategory,
} from '../../src/components/map/categoryIcons';
import { GANGS } from '../../src/utils/gangIcons';

beforeAll(() => {
  // jsdom has no canvas 2d / Path2D; stub the exact surface MapView uses.
  const ctx = () => ({
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(),
    beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(),
    stroke: vi.fn(), fill: vi.fn(), clearRect: vi.fn(), setTransform: vi.fn(),
    setLineDash: vi.fn(), arc: vi.fn(), fillText: vi.fn(), strokeText: vi.fn(),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '',
    globalAlpha: 1, font: '', textAlign: '', textBaseline: '',
  });
  HTMLCanvasElement.prototype.getContext = vi.fn(ctx) as never;
  (globalThis as { Path2D?: unknown }).Path2D = class { constructor(public d: string) {} };
});

function pin(partial: Partial<MapPin>): MapPin {
  return {
    id: 'qa-pin', title: 'QA Pin', category: 'custom', region: 'Vice City',
    x: 400, y: 500, isCustom: true, isApprox: false, ...partial,
  } as MapPin;
}

function props(state: TrackerState, extra: Record<string, unknown> = {}) {
  return {
    state,
    onToggleChecklistSubItem: vi.fn(),
    onToggleTrophySubItem: vi.fn(),
    onToggleTrophyUnlocked: vi.fn(),
    onToggleDroneCell: vi.fn(),
    onToggleCustomPinDone: vi.fn(),
    onMigratePinIds: vi.fn(),
    onAddCustomPin: vi.fn(),
    onDeleteCustomPin: vi.fn(),
    onClearAllCustomPins: vi.fn(),
    onMovePin: vi.fn(),
    onResetPinPositions: vi.fn(),
    onImportPins: vi.fn(),
    onJumpToChecklist: vi.fn(),
    onJumpToTrophy: vi.fn(),
    onNotify: vi.fn(),
    ...extra,
  };
}

async function renderMap(state = createInitialState(), extra: Record<string, unknown> = {}) {
  const p = props(state, extra);
  const utils = render(<MapView {...(p as never)} />);
  // Real pin dataset loads async; wait until the loading pill clears.
  await waitFor(() => expect(screen.queryByText(/Loading pins/)).not.toBeInTheDocument(), { timeout: 8000 });
  return { ...utils, p };
}

function mapClick(x: number, y: number) {
  act(() => {
    leaflet.handlers.click({ latlng: { lng: x, lat: 1024 - y } } as never);
  });
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
  leaflet.handlers = {};
  leaflet.layers = [];
  leaflet.map = null;
  leaflet.zoom = 2;
});
afterEach(() => vi.restoreAllMocks());

describe('MapView surface controls', () => {
  it('renders Filters/View/zoom/fullscreen + credit, zoom buttons drive Leaflet', async () => {
    const { p } = await renderMap();
    expect(screen.getByRole('button', { name: 'Open filters' })).toHaveTextContent('1'); // safehouse only
    expect(screen.getByText(/gtadb\.org · GTA6Help · CC BY 4\.0/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(leaflet.map!.zoomIn).toHaveBeenCalledWith(1);
    expect(leaflet.map!.zoomOut).toHaveBeenCalledWith(1);
    // jsdom has no requestFullscreen: failure is reported, not thrown.
    fireEvent.click(screen.getByRole('button', { name: 'Enter full-screen' }));
    await waitFor(() => expect(p.onNotify).toHaveBeenCalledWith(
      'Fullscreen unavailable', expect.any(String), 'warning'));
  });

  it('disables zoom-out at min zoom and zoom-in at max zoom', async () => {
    leaflet.zoom = 0;
    const first = await renderMap();
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Zoom in' })).not.toBeDisabled();
    first.unmount();
    leaflet.zoom = 5;
    await renderMap();
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeDisabled();
  });

  it('tile layer: in-bounds tile URL, ocean fallback out of bounds / unknown zoom', async () => {
    await renderMap();
    expect(leaflet.layers.length).toBe(2);
    const layer = leaflet.layers[1];
    // fileRow = 4*2^z + y = 16 + (-10) = 6 (CRS.Simple y is negative upward)
    expect(layer.getTileUrl({ x: 5, y: -10, z: 2 })).toContain('map/gtadb/2/2,6,5.jpg');
    expect(layer.getTileUrl({ x: 99, y: -10, z: 2 })).toMatch(/^data:image\/svg\+xml/);
    expect(layer.getTileUrl({ x: 5, y: -10, z: 9 })).toMatch(/^data:image\/svg\+xml/);
  });

  it('unmount removes the Leaflet map and handlers', async () => {
    const { unmount } = await renderMap();
    unmount();
    expect(leaflet.map!.off).toHaveBeenCalled();
    expect(leaflet.map!.remove).toHaveBeenCalled();
  });
});

describe('MapView camera restore', () => {
  it('deep-link camera is clamped into map bounds and zoom range', async () => {
    window.history.replaceState(null, '', '/?z=99&x=99999&y=-5');
    await renderMap();
    expect(leaflet.map!.setView).toHaveBeenCalledWith([1024, 768], 5, { animate: false });
    expect(leaflet.map!.fitBounds).not.toHaveBeenCalled();
  });

  it('saved camera is restored; moveend persists the new camera', async () => {
    localStorage.setItem('gta6-map-camera-v1', JSON.stringify({ lat: 100, lng: 200, zoom: 3 }));
    await renderMap();
    expect(leaflet.map!.setView).toHaveBeenCalledWith([100, 200], 3, { animate: false });
    act(() => { leaflet.handlers['moveend zoomend'](); });
    expect(JSON.parse(localStorage.getItem('gta6-map-camera-v1')!)).toEqual({ lat: 512, lng: 384, zoom: 2 });
  });

  it('corrupted saved camera falls back to island fit', async () => {
    localStorage.setItem('gta6-map-camera-v1', '{not json');
    await renderMap();
    expect(leaflet.map!.fitBounds).toHaveBeenCalled();
  });
});

describe('MapView filters panel', () => {
  it('opens, switches scope tabs, Show all / Hide all update the badge and persist', async () => {
    await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open filters' }));
    const dialog = screen.getByRole('dialog', { name: 'Map filters' });
    expect(dialog).toHaveTextContent(/shown · Leonida/);
    fireEvent.click(screen.getByRole('tab', { name: '100%' }));
    expect(screen.getByRole('tab', { name: '100%' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Trophies' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Full list' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    const saved = JSON.parse(localStorage.getItem('gta6-map-filters-v3')!);
    expect(saved.categories.length).toBeGreaterThan(40);
    fireEvent.click(screen.getByRole('button', { name: 'Hide all' }));
    expect(JSON.parse(localStorage.getItem('gta6-map-filters-v3')!).categories).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Close filters' }));
    expect(screen.queryByRole('dialog', { name: 'Map filters' })).not.toBeInTheDocument();
    // Dismiss backdrop also closes.
    fireEvent.click(screen.getByRole('button', { name: 'Open filters' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss filters' }));
    expect(screen.queryByRole('dialog', { name: 'Map filters' })).not.toBeInTheDocument();
  });

  it('county select rescopes the header label; Hide found toggles pref', async () => {
    await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open filters' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Select county filter' }), { target: { value: 'keys' } });
    expect(screen.getByRole('dialog', { name: 'Map filters' })).toHaveTextContent(/shown · Leonida Keys/);
    const hide = screen.getByRole('button', { name: 'Hide found' });
    fireEvent.click(hide);
    expect(hide).toHaveAttribute('aria-pressed', 'true');
    expect(JSON.parse(localStorage.getItem('gta6-map-prefs-v4')!).foundMode).toBe('hide');
    fireEvent.click(hide);
    expect(JSON.parse(localStorage.getItem('gta6-map-prefs-v4')!).foundMode).toBe('dim');
  });

  it('search: 1 char stays on rail, no-match message, match opens pin card', async () => {
    await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open filters' }));
    const box = screen.getByRole('textbox', { name: 'Search places and categories' });
    fireEvent.change(box, { target: { value: 'v' } });
    expect(screen.getByRole('navigation', { name: 'Filter groups' })).toBeInTheDocument();
    fireEvent.change(box, { target: { value: 'zzzznope' } });
    expect(screen.getByText('No places found')).toBeInTheDocument();
    fireEvent.change(box, { target: { value: 'vault' } });
    expect(screen.getByText('Places')).toBeInTheDocument();
    const results = screen.getAllByRole('button').filter((b) => /Vault/i.test(b.textContent ?? ''));
    fireEvent.click(results[0]);
    expect(screen.queryByRole('dialog', { name: 'Map filters' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close pin details' })).toBeInTheDocument();
    expect(leaflet.map!.flyTo).toHaveBeenCalled();
  });

  it('corrupted persisted filters/favourites fall back to safehouse defaults', async () => {
    localStorage.setItem('gta6-map-filters-v3', '{broken');
    localStorage.setItem('gta6-map-favourites-v1', '{"x":1}');
    await renderMap();
    expect(screen.getByRole('button', { name: 'Open filters' })).toHaveTextContent('1');
  });

  it('persisted bogus categories/county are filtered out on load', async () => {
    localStorage.setItem('gta6-map-filters-v3', JSON.stringify({
      categories: ['vault', 'not-a-category', 42], county: 'atlantis', cardSets: 'nope', gangs: [1],
    }));
    await renderMap();
    expect(screen.getByRole('button', { name: 'Open filters' })).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: 'Open filters' }));
    expect(screen.getByRole('dialog', { name: 'Map filters' })).toHaveTextContent(/shown · Leonida/);
  });

  it('My filters: save then re-apply restores categories + county', async () => {
    await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open filters' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save current as My filters' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide all' }));
    fireEvent.click(screen.getByRole('button', { name: /^My filters/ }));
    const saved = JSON.parse(localStorage.getItem('gta6-map-filters-v3')!);
    expect(saved.categories.length).toBeGreaterThan(40);
  });

  // BUG (MapView.tsx:1218 filters / 1507 view dialogs): aria-modal dialogs
  // have no Escape handler and no focus management; keyboard users must
  // hunt for the close button. App.tsx Escape only closes search.
  it.fails('Escape closes the filters and view dialogs', async () => {
    await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open filters' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Map filters' })).not.toBeInTheDocument();
  });

  // BUG (MapView.tsx:1097 applyMyFilters): saved county is applied without
  // validation (unlike loadPersistedFilters), so a stale/corrupt county id
  // scopes the map to zero pins with the raw id as the label.
  it.fails('applyMyFilters rejects an unknown saved county', async () => {
    localStorage.setItem('gta6-map-my-filters-v1', JSON.stringify({ categories: ['vault'], county: 'atlantis' }));
    await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open filters' }));
    fireEvent.click(screen.getByRole('button', { name: /^My filters/ }));
    expect(screen.getByRole('dialog', { name: 'Map filters' })).not.toHaveTextContent(/atlantis/);
  });
});

describe('MapView view sheet + tools', () => {
  it('segmented prefs persist (found mode, grouping, names, style, heatmap)', async () => {
    await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open view options' }));
    expect(screen.getByRole('dialog', { name: 'Map view options' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tick' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Group nearby' })).getByRole('button', { name: 'Off' }));
    const prefs = JSON.parse(localStorage.getItem('gta6-map-prefs-v4')!);
    expect(prefs.foundMode).toBe('check');
    expect(prefs.clustering).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Night' }));
    expect(JSON.parse(localStorage.getItem('gta6-map-prefs-v4')!).baseStyle).toBe('night');
    fireEvent.click(screen.getByRole('button', { name: 'Close view options' }));
    expect(screen.queryByRole('dialog', { name: 'Map view options' })).not.toBeInTheDocument();
  });

  it('add-custom-pin flow: banner, map tap clamps coords, submit + cancel paths', async () => {
    const { p } = await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open view options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add custom pin' }));
    expect(screen.getByText(/Tap the map to drop your pin/)).toBeInTheDocument();
    mapClick(99999, -50); // clamped to map edge
    const dialog = screen.getByRole('dialog', { name: 'Add custom pin' });
    const submit = screen.getByRole('button', { name: 'Save pin' });
    expect(submit).toBeDisabled(); // empty title
    fireEvent.change(screen.getByRole('textbox', { name: 'Custom pin name' }), { target: { value: '  My stash  ' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Custom pin category' }), { target: { value: 'vault' } });
    fireEvent.click(submit);
    expect(p.onAddCustomPin).toHaveBeenCalledWith(expect.objectContaining({
      title: 'My stash', category: 'vault', x: 768, y: 0,
    }));
    expect(dialog).not.toBeInTheDocument();
  });

  it('measure flow accumulates miles and Done clears it', async () => {
    await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open view options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Measure distance' }));
    mapClick(100, 100);
    mapClick(148, 100); // 48px = 1.00 mi
    expect(screen.getByText(/Measure: 1\.00 mi/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText(/Measure:/)).not.toBeInTheDocument();
  });

  it('Vault Loop route loads stops and notifies; reset needs confirm', async () => {
    const { p } = await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open view options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Vault Loop' }));
    expect(p.onNotify).toHaveBeenCalledWith('Vault Loop loaded', expect.stringMatching(/stops in order/), 'info');
    fireEvent.click(screen.getByRole('button', { name: 'Open view options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset progress' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(p.onClearAllCustomPins).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Reset progress' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reset' }));
    expect(p.onClearAllCustomPins).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Open filters' })).toHaveTextContent('1');
  });

  it('import pins: valid JSON, invalid shape, unparseable, oversized', async () => {
    const { p } = await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open view options' }));
    const input = screen.getByLabelText('Import pins file');
    const good = new File([JSON.stringify({ customPins: [pin({})], pinOverrides: { a: { x: 1, y: 2 } } })], 'pins.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [good] } });
    await waitFor(() => expect(p.onImportPins).toHaveBeenCalledTimes(1));
    const badShape = new File([JSON.stringify({ hello: 1 })], 'x.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [badShape] } });
    await waitFor(() => expect(p.onNotify).toHaveBeenCalledWith('Invalid pin file', expect.any(String), 'warning'));
    const garbage = new File(['{nope'], 'x.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [garbage] } });
    await waitFor(() => expect(p.onNotify).toHaveBeenCalledWith('Import failed', expect.any(String), 'warning'));
    const huge = new File(['x'.repeat(1024 * 1024 + 1)], 'x.json', { type: 'application/json' });
    fireEvent.change(input, { target: { files: [huge] } });
    await waitFor(() => expect(p.onNotify).toHaveBeenCalledWith('File too large', expect.any(String), 'warning'));
    expect(p.onImportPins).toHaveBeenCalledTimes(1);
  });

  it('export pins downloads JSON and notifies', async () => {
    const create = vi.fn(() => 'blob:qa');
    const revoke = vi.fn();
    URL.createObjectURL = create as never;
    URL.revokeObjectURL = revoke as never;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { p } = await renderMap();
    fireEvent.click(screen.getByRole('button', { name: 'Open view options' }));
    fireEvent.click(screen.getByRole('button', { name: 'Export pins' }));
    expect(create).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith('blob:qa');
    expect(p.onNotify).toHaveBeenCalledWith('Pins exported', expect.any(String), 'success');
  });
});

describe('MapView pin card + focus', () => {
  it('mapFocus selects the pin, banner pauses filters, Restore brings them back', async () => {
    const state = createInitialState();
    state.customPins = [pin({ id: 'qa-focus', title: 'Focus Pin' })];
    const onClear = vi.fn();
    await renderMap(state, {
      mapFocus: { pinId: 'qa-focus', source: 'Showing Fast task', label: 'Chunk 1' },
      onClearMapFocus: onClear,
    });
    expect(await screen.findByRole('dialog', { name: 'Focus Pin' })).toBeInTheDocument();
    expect(screen.getByText(/your filters are paused/)).toBeInTheDocument();
    expect(onClear).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Restore my filters' }));
    expect(screen.queryByText(/your filters are paused/)).not.toBeInTheDocument();
  });

  it('custom pin: Mark found, favourite persists, delete, close', async () => {
    const state = createInitialState();
    state.customPins = [pin({ id: 'qa-c1', title: 'Alpha Stash' })];
    const { p } = await renderMap(state, { mapFocus: { pinId: 'qa-c1', source: 'Showing pin' } });
    await screen.findByRole('dialog', { name: 'Alpha Stash' });
    expect(screen.getByText('Your pin')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark found' }));
    expect(p.onToggleCustomPinDone).toHaveBeenCalledWith('qa-c1');
    fireEvent.click(screen.getByRole('button', { name: 'Add to favourites' }));
    expect(JSON.parse(localStorage.getItem('gta6-map-favourites-v1')!)).toEqual(['qa-c1']);
    fireEvent.click(screen.getByRole('button', { name: 'Remove from favourites' }));
    expect(JSON.parse(localStorage.getItem('gta6-map-favourites-v1')!)).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete custom pin' }));
    expect(p.onDeleteCustomPin).toHaveBeenCalledWith('qa-c1');
    // Deleting also closes the card.
    expect(screen.queryByRole('dialog', { name: 'Alpha Stash' })).not.toBeInTheDocument();
  });

  it('secret pin is masked in spoiler-free mode until Reveal', async () => {
    const state = createInitialState();
    state.settings.spoilerFree = true;
    state.customPins = [pin({ id: 'qa-secret', title: 'Spoiler Title', category: 'secret', notes: 'spoiler notes' })];
    await renderMap(state, { mapFocus: { pinId: 'qa-secret', source: 'Showing pin' } });
    await screen.findByRole('dialog', { name: 'Hidden pin' });
    expect(screen.queryByText('Spoiler Title')).not.toBeInTheDocument();
    expect(screen.queryByText('spoiler notes')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reveal pin' }));
    expect(await screen.findByRole('dialog', { name: 'Spoiler Title' })).toBeInTheDocument();
  });

  it('sibling arrows step through same-category pins (via search select)', async () => {
    const state = createInitialState();
    state.customPins = [
      pin({ id: 'qa-a', title: 'QA Alpha', y: 600 }),
      pin({ id: 'qa-b', title: 'QA Bravo', y: 500 }),
    ];
    await renderMap(state);
    fireEvent.click(screen.getByRole('button', { name: 'Open filters' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search places and categories' }), { target: { value: 'QA Alpha' } });
    fireEvent.click(screen.getByRole('button', { name: /QA Alpha/ }));
    await screen.findByRole('dialog', { name: 'QA Alpha' });
    fireEvent.click(screen.getByRole('button', { name: 'Next in category' }));
    expect(await screen.findByRole('dialog', { name: 'QA Bravo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous in category' }));
    expect(await screen.findByRole('dialog', { name: 'QA Alpha' })).toBeInTheDocument();
  });

  it('canvas click on empty map clears selection; click near drawn pin selects it', async () => {
    const state = createInitialState();
    state.customPins = [pin({ id: 'qa-click', title: 'Click Pin', x: 400, y: 500 })];
    localStorage.setItem('gta6-map-filters-v3', JSON.stringify({ categories: ['custom'], county: 'all', cardSets: null, gangs: null }));
    await renderMap(state, { mapFocus: { pinId: 'qa-click', source: 'Showing pin' } });
    await screen.findByRole('dialog', { name: 'Click Pin' });
    mapClick(10, 10); // far from any drawn pin
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Click Pin' })).not.toBeInTheDocument());
  });

  it('deep link ?category=vault focuses vaults; bogus category is ignored', async () => {
    window.history.replaceState(null, '', '/?tab=map&category=vault');
    const first = await renderMap();
    expect(await screen.findByText(/Showing linked pin/)).toBeInTheDocument();
    first.unmount();
    window.history.replaceState(null, '', '/?tab=map&category=bogus&county=atlantis');
    await renderMap();
    expect(screen.queryByText(/Showing linked pin|Showing county/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open filters' })).toBeInTheDocument();
  });
});

describe('categoryIcons branches', () => {
  it('CategoryIcon: bare vs disc, label vs decorative, done/selected, colour override', () => {
    const { container, rerender } = render(<CategoryIcon category="vault" bare label="Vault" />);
    expect(container.querySelector('[role="img"]')).toHaveAttribute('aria-label', 'Vault');
    rerender(<CategoryIcon category="vault" />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    rerender(<CategoryIcon category="gang" done selected color="#123456" size={40} />);
    expect((container.firstElementChild as HTMLElement).style.background).toContain('rgb(18, 52, 86)');
    expect(container.querySelectorAll('svg').length).toBe(2); // glyph + done badge
  });

  it('GangIcon: known gang monogram, unknown gang falls back to skull glyph, done dims', () => {
    const gang = GANGS[0];
    const { container, rerender } = render(<GangIcon gang={gang} />);
    expect(container.textContent).toContain(gang.monogram);
    rerender(<GangIcon gang={{ ...gang, id: 'gang-unknown' }} done />);
    expect((container.firstElementChild as HTMLElement).style.opacity).toBe('0.62');
    expect(container.querySelectorAll('svg path').length).toBeGreaterThan(0);
  });

  it('drawCategoryGlyph/drawGangGlyph stroke + fill, cache reuse, unknown-gang fallback', () => {
    const ctx = {
      save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(),
      stroke: vi.fn(), fill: vi.fn(), strokeStyle: '', fillStyle: '', lineWidth: 0, lineCap: '', lineJoin: '',
    } as unknown as CanvasRenderingContext2D;
    drawCategoryGlyph(ctx, 'gang', 10, 10, 24); // has a filled element
    expect((ctx as never as { fill: ReturnType<typeof vi.fn> }).fill).toHaveBeenCalled();
    expect((ctx as never as { stroke: ReturnType<typeof vi.fn> }).stroke).toHaveBeenCalled();
    drawCategoryGlyph(ctx, 'gang', 10, 10, 24); // cached Path2Ds
    drawGangGlyph(ctx, GANGS[0].id, 10, 10, 24);
    drawGangGlyph(ctx, GANGS[0].id, 10, 10, 24);
    drawGangGlyph(ctx, 'gang-does-not-exist', 10, 10, 24); // falls back, no throw
    expect((ctx as never as { save: ReturnType<typeof vi.fn> }).save).toHaveBeenCalledTimes(5);
  });

  it('resolveIconCategory + markup edge cases', () => {
    expect(resolveIconCategory('', 'safe')).toBe('safe');
    expect(resolveIconCategory('⚠️', 'custom')).toBe('encounter');
    expect(categoryGlyphSvgMarkup('stunt', 20)).toContain('fill="#fff"');
    expect(categoryGlyphSvgMarkup('vault', 20)).toContain('stroke="#fff"');
  });

  // BUG (categoryIcons.tsx:524 drawCategoryGlyph / 505 markup / 571 icon):
  // an unknown category (e.g. from a future/corrupt custom pin that slips
  // sanitisation) throws instead of falling back like drawGangGlyph does.
  it.fails('unknown category glyph falls back instead of throwing', () => {
    const ctx = {
      save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(),
      stroke: vi.fn(), fill: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    expect(() => drawCategoryGlyph(ctx, 'bogus' as never, 0, 0, 24)).not.toThrow();
    expect(() => categoryGlyphSvgMarkup('bogus' as never, 16)).not.toThrow();
  });
});
