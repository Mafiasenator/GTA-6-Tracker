/*
 * ============================================================================
 * FILE: src/utils/mapPipeline.ts — Shared Tile Bounds & URLs
 * ============================================================================
 * Used by MapView for gtadb tile rendering.
 * ============================================================================
 */

export const MAP_TILE_BOUNDS: Record<
  number,
  { minX: number; maxX: number; minY: number; maxY: number }
> = {
  0: { minX: 0, maxX: 2, minY: 0, maxY: 3 },
  1: { minX: 1, maxX: 5, minY: 1, maxY: 6 },
  2: { minX: 2, maxX: 10, minY: 2, maxY: 12 },
  3: { minX: 4, maxX: 20, minY: 4, maxY: 25 },
  4: { minX: 8, maxX: 41, minY: 8, maxY: 51 },
  5: { minX: 17, maxX: 83, minY: 17, maxY: 103 },
};

// WebP-ready extension switch: defaults to 'jpg' matching git-tracked gtadb.org tiles.
export const MAP_TILE_EXT: 'jpg' | 'webp' = 'jpg';

export function buildGtadbTileUrl(
  baseUrl: string,
  z: number,
  fileRow: number,
  fileCol: number,
  ext: 'jpg' | 'webp' = MAP_TILE_EXT
): string {
  return `${baseUrl}map/gtadb/${z}/${z},${fileRow},${fileCol}.${ext}`;
}
