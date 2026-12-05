// Continuous lookups over a height grid and uniform rescaling of a generated world.
import { BIOMES, type GeneratedWorld, type WorldData, type WorldField, type WorldPoint } from './worldTypes'

/** Bilinear height in metres at world coordinates (origin at the world centre). */
export function sampleHeight(field: WorldField, x: number, z: number): number {
  const { side, span, heights, relief } = field
  const gx = Math.min(side - 1, Math.max(0, (x / span + 0.5) * (side - 1)))
  const gz = Math.min(side - 1, Math.max(0, (z / span + 0.5) * (side - 1)))
  const ix = Math.min(side - 2, Math.floor(gx)), iz = Math.min(side - 2, Math.floor(gz))
  const fx = gx - ix, fz = gz - iz, i = iz * side + ix
  const top = heights[i] * (1 - fx) + heights[i + 1] * fx
  const bottom = heights[i + side] * (1 - fx) + heights[i + side + 1] * fx
  return (top * (1 - fz) + bottom * fz) * relief
}

/** Unit normal from central differences of the bilinear height. */
export function sampleNormal(field: WorldField, x: number, z: number): [number, number, number] {
  const e = field.step
  const dx = (sampleHeight(field, x + e, z) - sampleHeight(field, x - e, z)) / (2 * e)
  const dz = (sampleHeight(field, x, z + e) - sampleHeight(field, x, z - e)) / (2 * e)
  const length = Math.hypot(dx, 1, dz)
  return [-dx / length, 1 / length, -dz / length]
}

/** Grid cell index nearest to world coordinates. */
export function cellAt(field: WorldField, x: number, z: number): number {
  const { side, span } = field
  const gx = Math.min(side - 1, Math.max(0, Math.round((x / span + 0.5) * (side - 1))))
  const gz = Math.min(side - 1, Math.max(0, Math.round((z / span + 0.5) * (side - 1))))
  return gz * side + gx
}

/** Read-only view of a world's terrain as a working field. */
export function worldField(world: WorldData): WorldField {
  const { terrain } = world
  return { side: terrain.side, span: terrain.span, relief: terrain.relief, step: world.step, sea: world.seaLevel / terrain.relief, heights: terrain.heights }
}

/** Adds the heightAt, normalAt and biomeAt lookups to plain world data (for example after a Web Worker transfer). */
export function hydrateWorld(data: WorldData): GeneratedWorld {
  const field = worldField(data)
  return {
    ...data,
    heightAt: (x, z) => sampleHeight(field, x, z),
    normalAt: (x, z) => sampleNormal(field, x, z),
    biomeAt: (x, z) => BIOMES[data.biomes[cellAt(field, x, z)]],
  }
}

/** The world without its lookup functions, ready for postMessage. */
export function worldData(world: GeneratedWorld): WorldData {
  return Object.fromEntries(Object.entries(world).filter(([, value]) => typeof value !== 'function')) as unknown as WorldData
}

const scalePoint = <T extends WorldPoint>(p: T, k: number): T => ({ ...p, x: p.x * k, y: p.y * k, z: p.z * k })

/**
 * Returns a copy of the world with every metric quantity multiplied by k
 * (terrain width and relief, sea, sites and footprints, hotspots, roads, rivers, lakes, vegetation).
 */
export function scaleWorld(world: GeneratedWorld, k: number): GeneratedWorld {
  if (k === 1) return world
  const terrain = { ...world.terrain, span: world.terrain.span * k, relief: world.terrain.relief * k }
  const field: WorldField = { side: terrain.side, span: terrain.span, relief: terrain.relief, step: world.step * k, sea: world.seaLevel / world.terrain.relief, heights: terrain.heights }
  return {
    ...world,
    terrain,
    seaLevel: world.seaLevel * k,
    step: world.step * k,
    sites: world.sites.map(site => ({
      ...scalePoint(site, k), radius: site.radius * k,
      footprint: { ...site.footprint, radius: site.footprint.radius * k, width: site.footprint.width * k, depth: site.footprint.depth * k, skirt: site.footprint.skirt * k },
      entrances: site.entrances.map(e => scalePoint(e, k)),
    })),
    hotspots: world.hotspots.map(h => scalePoint(h, k)),
    roads: world.roads.map(r => ({ ...r, width: r.width * k, length: r.length * k, points: r.points.map(p => scalePoint(p, k)) })),
    rivers: world.rivers.map(r => ({ ...r, points: r.points.map(p => ({ ...scalePoint(p, k), width: p.width * k })) })),
    lakes: world.lakes.map(l => ({ ...scalePoint(l, k), level: l.level * k, area: l.area * k * k })),
    vegetation: world.vegetation.map(v => ({ ...scalePoint(v, k), scale: v.scale * k })),
    heightAt: (x, z) => sampleHeight(field, x, z),
    normalAt: (x, z) => sampleNormal(field, x, z),
    biomeAt: (x, z) => world.biomeAt(x / k, z / k),
  }
}
