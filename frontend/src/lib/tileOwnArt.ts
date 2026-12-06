import { directionBits, ruleLayout } from './autotiles'
import { composeBlobTile } from './tileThemeAtlas'

/**
 * Auto-connecting terrain from the user's own art, without an image agent (Tile Adjustment Pro):
 * - 'blob47': a continuous 3 × 3 sample (corners, edges and centre of one terrain island) is composed by quarter
 *   tiles into the 47 Blob tiles, outer edges and inside corners included; the inside-corner notch width is set at a
 *   16 px reference and scaled to the tile size;
 * - 'role16': an existing 4 × 4 group in DRC order (one tile per terrain role) is rearranged into the standard role
 *   order, and expanded to the 47 Blob tiles by role so the map editor's terrain47 rule can paint with it.
 * Both write a 47-tile atlas in `ruleLayout('terrain47').masks` order (8 × 6, the last cell left empty).
 */
export type OwnArtMode = 'blob47' | 'role16'
export const OWN_ART_MODES: readonly OwnArtMode[] = ['blob47', 'role16']

export const OWN_ART_TILE_MIN = 8
export const OWN_ART_TILE_MAX = 128
export const OWN_ART_EDGE_MIN = 4
export const OWN_ART_EDGE_MAX = 12
export const OWN_ART_EDGE_DEFAULT = 4
/** Tile side at which the edge width is measured. */
export const OWN_ART_EDGE_REFERENCE = 16
export const BLOB_ATLAS_COLUMNS = 8
export const ROLE_ATLAS_COLUMNS = 4

export const TILE_ROLES = [
  'center', 'top', 'bottom', 'left', 'right', 'outerTL', 'outerTR', 'outerBL', 'outerBR',
  'innerTL', 'innerTR', 'innerBL', 'innerBR', 'diagTLBR', 'diagTRBL', 'isolated',
] as const
export type TileRole = typeof TILE_ROLES[number]

/** Source cell (row-major in the 4 × 4 group) of each role, in TILE_ROLES order, for a group laid out in DRC order. */
export const DRC_ROLE_CELLS: readonly number[] = [12, 9, 3, 11, 1, 7, 10, 2, 5, 15, 8, 0, 13, 4, 14, 6]

export type OwnArtErrorCode = 'mode' | 'tileSize' | 'origin' | 'edgeWidth' | 'region' | 'empty'

export class OwnArtError extends Error {
  readonly code: OwnArtErrorCode
  constructor(code: OwnArtErrorCode) {
    super(code)
    this.name = 'OwnArtError'
    this.code = code
  }
}

export interface OwnArtSettings {
  mode: OwnArtMode
  /** Square tile side in pixels: even, 8–128. */
  tileSize: number
  /** Top-left pixel of the sample region in the source image. */
  originX: number
  originY: number
  /** Inside-corner notch width at the 16 px reference (4–12); used by 'blob47'. */
  edgeWidth: number
}

export interface PixelSize {
  width: number
  height: number
}

/** A tile set ready to download (`atlas`) and to paint with the terrain47 rule (`paint`). */
export interface OwnArtResult {
  mode: OwnArtMode
  tileSize: number
  atlas: ImageData
  atlasColumns: number
  paint: ImageData
}

/** Cells per side of the sample region: 3 × 3 for the Blob sample, 4 × 4 for a role group. */
export function sampleCells(mode: OwnArtMode): number {
  return mode === 'blob47' ? 3 : 4
}

/** Pixel size of the sample region. */
export function sampleRegion(settings: Pick<OwnArtSettings, 'mode' | 'tileSize'>): PixelSize {
  const side = sampleCells(settings.mode) * settings.tileSize
  return { width: side, height: side }
}

/** The inside-corner notch radius in pixels at this tile size. */
export function notchRadius(edgeWidth: number, tileSize: number): number {
  return edgeWidth * tileSize / OWN_ART_EDGE_REFERENCE
}

function isCount(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max
}

/** Throws an OwnArtError for invalid settings or a sample region that leaves the source image. */
export function validateOwnArt(settings: OwnArtSettings, image: PixelSize): void {
  if (!OWN_ART_MODES.includes(settings.mode)) throw new OwnArtError('mode')
  const size = settings.tileSize
  if (!isCount(size, OWN_ART_TILE_MIN, OWN_ART_TILE_MAX) || size % 2) throw new OwnArtError('tileSize')
  if (!isCount(settings.originX, 0, Number.MAX_SAFE_INTEGER) || !isCount(settings.originY, 0, Number.MAX_SAFE_INTEGER)) {
    throw new OwnArtError('origin')
  }
  if (settings.mode === 'blob47' && !isCount(settings.edgeWidth, OWN_ART_EDGE_MIN, OWN_ART_EDGE_MAX)) throw new OwnArtError('edgeWidth')
  const region = sampleRegion(settings)
  if (settings.originX + region.width > image.width || settings.originY + region.height > image.height) throw new OwnArtError('region')
}

const { N, E, S, W, NE, SE, SW, NW } = directionBits

const INNER_CORNERS: Readonly<Record<number, TileRole>> = { [NW]: 'innerTL', [NE]: 'innerTR', [SW]: 'innerBL', [SE]: 'innerBR' }

function innerRole(mask: number): TileRole {
  const missing = [NW, NE, SW, SE].filter(bit => !(mask & bit))
  if (!missing.length) return 'center'
  if (missing.length === 1) return INNER_CORNERS[missing[0]]
  if (missing.length === 2 && !(mask & NE) && !(mask & SW)) return 'diagTLBR'
  if (missing.length === 2 && !(mask & NW) && !(mask & SE)) return 'diagTRBL'
  return 'center'
}

const SIDE_ROLES: Readonly<Record<number, TileRole>> = {
  0: 'isolated', [N]: 'bottom', [S]: 'top', [E]: 'left', [W]: 'right', [N | S]: 'left', [E | W]: 'top',
  [E | S]: 'outerTL', [S | W]: 'outerTR', [N | E]: 'outerBL', [N | W]: 'outerBR',
  [E | S | W]: 'top', [N | E | W]: 'bottom', [N | E | S]: 'left', [N | S | W]: 'right',
}

/**
 * The role standing in for a Blob 47 mask: sides pick the edge or outer corner, a full cross picks the centre, an
 * inside corner or a diagonal by its missing diagonals. Strips and dead ends use the nearest edge.
 */
export function blobRole(mask: number): TileRole {
  const sides = mask & (N | E | S | W)
  return sides === (N | E | S | W) ? innerRole(mask) : SIDE_ROLES[sides]
}

function readCell(region: ImageData, column: number, row: number, size: number): ImageData {
  const out = new ImageData(size, size)
  for (let y = 0; y < size; y++) {
    const from = ((row * size + y) * region.width + column * size) * 4
    out.data.set(region.data.subarray(from, from + size * 4), y * size * 4)
  }
  return out
}

/** The region's cells, row-major. */
export function regionCells(region: ImageData, cells: number, size: number): ImageData[] {
  if (region.width !== cells * size || region.height !== cells * size) throw new OwnArtError('region')
  return Array.from({ length: cells * cells }, (_, index) => readCell(region, index % cells, Math.floor(index / cells), size))
}

/** The 47 Blob tiles of a 3 × 3 sample, in terrain47 mask order. */
export function blobTilesFromSample(region: ImageData, tileSize: number, edgeWidth: number): ImageData[] {
  const nine = regionCells(region, 3, tileSize)
  const notch = notchRadius(edgeWidth, tileSize)
  return ruleLayout('terrain47').masks.map(mask => composeBlobTile(mask, nine, { size: tileSize, notch }))
}

/** The 16 role tiles of a 4 × 4 DRC-ordered group, in TILE_ROLES order. */
export function roleTilesFromDrc(region: ImageData, tileSize: number): ImageData[] {
  const cells = regionCells(region, 4, tileSize)
  return DRC_ROLE_CELLS.map(cell => cells[cell])
}

/** The 47 Blob tiles (terrain47 mask order) standing in for each mask with its role's tile. */
export function blobTilesFromRoles(roles: readonly ImageData[]): ImageData[] {
  return ruleLayout('terrain47').masks.map(mask => roles[TILE_ROLES.indexOf(blobRole(mask))])
}

/** Tiles packed row-major into an atlas `columns` wide; trailing cells stay transparent. */
export function packAtlas(tiles: readonly ImageData[], columns: number, tileSize: number): ImageData {
  const rows = Math.ceil(tiles.length / columns)
  const out = new ImageData(columns * tileSize, rows * tileSize)
  tiles.forEach((tile, index) => {
    const x0 = (index % columns) * tileSize, y0 = Math.floor(index / columns) * tileSize
    for (let y = 0; y < tileSize; y++) {
      out.data.set(tile.data.subarray(y * tileSize * 4, (y + 1) * tileSize * 4), ((y0 + y) * out.width + x0) * 4)
    }
  })
  return out
}

function blank(image: ImageData): boolean {
  for (let i = 3; i < image.data.length; i += 4) if (image.data[i]) return false
  return true
}

/** Build the terrain of a sample region that is exactly `sampleRegion(settings)` large. */
export function buildOwnArtTerrain(region: ImageData, settings: OwnArtSettings): OwnArtResult {
  validateOwnArt({ ...settings, originX: 0, originY: 0 }, region)
  if (blank(region)) throw new OwnArtError('empty')
  const size = settings.tileSize
  if (settings.mode === 'blob47') {
    const atlas = packAtlas(blobTilesFromSample(region, size, settings.edgeWidth), BLOB_ATLAS_COLUMNS, size)
    return { mode: settings.mode, tileSize: size, atlas, atlasColumns: BLOB_ATLAS_COLUMNS, paint: atlas }
  }
  const roles = roleTilesFromDrc(region, size)
  return {
    mode: settings.mode, tileSize: size, atlas: packAtlas(roles, ROLE_ATLAS_COLUMNS, size), atlasColumns: ROLE_ATLAS_COLUMNS,
    paint: packAtlas(blobTilesFromRoles(roles), BLOB_ATLAS_COLUMNS, size),
  }
}
