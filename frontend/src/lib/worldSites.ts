// Town sites: footprint-aware scoring, oriented flat pads with blended skirts.
import { cellDistance } from './worldClimate'
import { makeRng, smoothstep } from './worldNoise'
import { BIOMES, WATER_LAKE, WATER_RIVER, type SiteFootprint, type WorldField, type WorldOptions, type WorldSite } from './worldTypes'
import { riverBankFloor } from './worldWater'

const PREFIXES = ['Jade', 'Willow', 'Stone', 'Pine', 'Mist', 'Red', 'Cloud', 'Iron', 'Lotus', 'Crane', 'Amber', 'Plum', 'Tiger', 'Silk', 'Bamboo', 'Moon']
const SUFFIXES = ['ford', 'haven', 'gate', 'field', 'hollow', 'market', 'bridge', 'crest', 'wells', 'reach', 'brook', 'stead']

/** Deterministic readable place name. */
export function placeName(random: () => number): string {
  return PREFIXES[Math.floor(random() * PREFIXES.length)] + SUFFIXES[Math.floor(random() * SUFFIXES.length)]
}

export function makeFootprint(options: WorldOptions, step: number, rotation: number): SiteFootprint {
  const r = options.padRadius
  const rect = options.padShape === 'rect'
  const depth = rect ? 2 * r * options.padAspect : 2 * r
  return { shape: options.padShape, radius: depth / 2, width: 2 * r, depth, rotation: rect ? rotation : 0, skirt: Math.max(2 * step, 0.6 * r) }
}

/** Signed distance in metres from a point (relative to the site centre) to the footprint edge; negative inside. */
export function footprintDistance(footprint: SiteFootprint, dx: number, dz: number): number {
  if (footprint.shape === 'circle') return Math.hypot(dx, dz) - footprint.width / 2
  const c = Math.cos(footprint.rotation), s = Math.sin(footprint.rotation)
  const u = c * dx - s * dz, v = s * dx + c * dz
  const qx = Math.abs(u) - footprint.width / 2, qz = Math.abs(v) - footprint.depth / 2
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0)
}

function boundRadius(footprint: SiteFootprint): number {
  return Math.hypot(footprint.width, footprint.depth) / 2 + footprint.skirt
}

/** Rotation (Godot Y convention) whose long axis follows the contour line through a cell. */
function contourRotation(field: WorldField, x: number, z: number, reach: number): number {
  const { side, heights } = field
  const at = (gx: number, gz: number) => heights[Math.min(side - 1, Math.max(0, gz)) * side + Math.min(side - 1, Math.max(0, gx))]
  const gx = at(x + reach, z) - at(x - reach, z), gz = at(x, z + reach) - at(x, z - reach)
  if (Math.hypot(gx, gz) < 1e-6) return 0
  return Math.atan2(-gx, -gz)
}

interface Candidate { x: number; z: number; score: number; height: number; footprint: SiteFootprint }

function forFootprint(field: WorldField, cx: number, cz: number, footprint: SiteFootprint, visit: (i: number, d: number) => void): void {
  const { side, step } = field
  const extent = Math.ceil(boundRadius(footprint) / step)
  for (let z = Math.max(0, cz - extent); z <= Math.min(side - 1, cz + extent); z++) {
    for (let x = Math.max(0, cx - extent); x <= Math.min(side - 1, cx + extent); x++) {
      const d = footprintDistance(footprint, (x - cx) * step, (z - cz) * step)
      if (d <= footprint.skirt) visit(z * side + x, d)
    }
  }
}

function scoreCandidate(field: WorldField, water: Uint8Array, biomes: Uint8Array, freshDistance: Float32Array, cx: number, cz: number, footprint: SiteFootprint): Candidate | null {
  const volcano = BIOMES.indexOf('volcano')
  let blocked = false, sum = 0, count = 0, low = Infinity, high = -Infinity
  forFootprint(field, cx, cz, footprint, (i, d) => {
    if (water[i] || biomes[i] === volcano) blocked = true
    if (d > 0) return
    const h = field.heights[i]
    sum += h; count++; low = Math.min(low, h); high = Math.max(high, h)
  })
  if (blocked || !count) return null
  const mean = sum / count, elevation = mean - field.sea
  if (elevation < 0.015) return null
  const unevenness = (high - low) * field.relief / Math.max(1, footprint.radius)
  const altitude = Math.abs(elevation - 0.12) * 2
  const nearWater = Number.isFinite(freshDistance[cz * field.side + cx]) ? 0.25 * Math.exp(-freshDistance[cz * field.side + cx] * field.step / (footprint.width * 2)) : 0
  return { x: cx, z: cz, height: Math.max(mean, field.sea + 1.2 / field.relief), footprint, score: unevenness + altitude - nearWater }
}

export interface PadInput {
  water: Uint8Array
  /** River water surface in metres (NaN off-river); skirts never lower a river bank below it. */
  surface: Float32Array
}

/**
 * Flattens each site's pad into field.heights (mutates field.heights) with a blended skirt, in site order.
 * Returns the pad mask: 1 inside a pad, 2 on a skirt.
 */
export function flattenPads(field: WorldField, sites: readonly WorldSite[], input: PadInput): Uint8Array {
  const padMask = new Uint8Array(field.side * field.side)
  for (const site of sites) {
    const { footprint } = site, height = site.y / field.relief
    forFootprint(field, site.gridX, site.gridZ, footprint, (i, d) => {
      if (d <= 0) { field.heights[i] = height; padMask[i] = 1; return }
      const blend = smoothstep(0, 1, 1 - d / footprint.skirt)
      const blended = field.heights[i] + (height - field.heights[i]) * blend
      field.heights[i] = Math.max(blended, riverBankFloor(field, input.water, input.surface, i))
      if (!padMask[i]) padMask[i] = 2
    })
  }
  return padMask
}

/** Chooses up to siteCount well-spaced town sites on the current terrain. Reads only; see flattenPads. */
export function chooseSites(field: WorldField, options: WorldOptions, water: Uint8Array, biomes: Uint8Array): WorldSite[] {
  const { side, step, span, relief } = field
  const freshDistance = cellDistance(side, i => water[i] === WATER_RIVER || water[i] === WATER_LAKE)
  const probe = makeFootprint(options, step, 0)
  const margin = Math.ceil(boundRadius(probe) / step) + 1
  const stride = Math.max(1, Math.floor(side / 40))
  const candidates: Candidate[] = []
  for (let z = margin; z < side - margin; z += stride) {
    for (let x = margin; x < side - margin; x += stride) {
      const footprint = makeFootprint(options, step, contourRotation(field, x, z, Math.max(1, Math.round(probe.radius / step))))
      const candidate = scoreCandidate(field, water, biomes, freshDistance, x, z, footprint)
      if (candidate) candidates.push(candidate)
    }
  }
  candidates.sort((a, b) => a.score - b.score)
  const spacing = 2 * boundRadius(probe) + step
  const random = makeRng(options.seed + ':towns')
  const sites: WorldSite[] = []
  for (const candidate of candidates) {
    if (sites.length === options.siteCount) break
    if (sites.some(site => Math.hypot(site.gridX - candidate.x, site.gridZ - candidate.z) * step < spacing)) continue
    sites.push({
      id: 'Site' + (sites.length + 1), name: placeName(random),
      x: candidate.x * step - span / 2, y: candidate.height * relief, z: candidate.z * step - span / 2,
      gridX: candidate.x, gridZ: candidate.z, radius: candidate.footprint.radius, footprint: candidate.footprint,
      score: 1 / (1 + Math.max(0, candidate.score)), entrances: [],
    })
  }
  return sites
}
