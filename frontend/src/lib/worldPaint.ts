// Paint layers for a generated world: the world's splat look as Terrain Editor paint (each sample's strongest
// control.png channel as its material, the biome surface colour as a half-strength tint, the vegetation as plants).
// The Terrain Editor opens a world with them, and world exports use them for the run-time paint and hole API and
// for the terrain that the FrameRonin Terrain add-on sculpts in the Godot editor.
import type { Terrain } from './terrain'
import { MAX_TILE_METRES, type MaterialSlot, type TerrainPaint } from './terrainPaint'
import { MAX_PLANT_SCALE, MIN_PLANT_SCALE, plantsFromVegetation } from './terrainPlants'
import { noiseTextureUrl } from './terrainTexture'
import { surfaceColors } from './worldClimate'
import { controlMap } from './worldRasters'
import { worldField } from './worldSample'
import type { GeneratedWorld } from './worldTypes'

/** The four control.png slots (R grass, G rock, B snow, A sand) of the world material library. */
export const WORLD_SLOTS: readonly { name: string; color: readonly [number, number, number] }[] = [
  { name: 'Grass', color: [108, 140, 76] }, { name: 'Rock', color: [128, 122, 112] },
  { name: 'Snow', color: [236, 240, 246] }, { name: 'Sand', color: [214, 198, 150] },
]
/** Share of the biome vertex colour mixed into the splat albedo so forests, plateaus and volcanoes stay distinct. */
export const WORLD_BIOME_MIX = 0.5
/** Metres covered by one repeat of a world slot texture at export scale 1. */
export const WORLD_TILE_METRES = 8

/** Material slots of the world splat material with the same tileable noise textures; tiling follows `tileScale`. */
export function worldSlots(tileScale = 1): MaterialSlot[] {
  const tile = Math.min(MAX_TILE_METRES, WORLD_TILE_METRES * tileScale)
  return WORLD_SLOTS.map(slot => ({ name: slot.name, color: [slot.color[0], slot.color[1], slot.color[2]], tile,
    texture: noiseTextureUrl([slot.color[0], slot.color[1], slot.color[2]], slot.name) }))
}

/**
 * Paint layers that reproduce a world's look in the editor and in a painted export: the strongest splat channel per
 * sample as its material, the biome surface colour as a half-strength tint, and the vegetation as plants.
 */
export function seedWorldPaint(world: GeneratedWorld, tileScale = 1): TerrainPaint {
  const { side, span } = world.terrain, cells = side * side
  const control = controlMap(world), colors = surfaceColors(worldField(world), world.biomes)
  const material = new Uint8Array(cells), tint = new Uint8Array(cells * 4)
  for (let i = 0; i < cells; i++) {
    const weights = Array.from(control.subarray(i * 4, i * 4 + 4))
    material[i] = weights.indexOf(Math.max(...weights))
    tint.set([Math.round(colors[i * 3]), Math.round(colors[i * 3 + 1]), Math.round(colors[i * 3 + 2]), Math.round(WORLD_BIOME_MIX * 255)], i * 4)
  }
  return {
    slots: worldSlots(tileScale), material, tint, wetness: new Uint8Array(cells), holes: new Uint8Array(cells), regions: [],
    plants: plantsFromVegetation(world.vegetation, span),
  }
}

/**
 * The terrain of an exported (already scaled) world with paint layers: the paint it was refined with, or paint seeded
 * from its biomes with the slot tiling of `exportScale`. Plant sizes are kept inside the project file's limits.
 */
export function paintedWorldTerrain(world: GeneratedWorld, exportScale: number): Terrain & { paint: TerrainPaint } {
  const paint = world.terrain.paint ?? seedWorldPaint(world, exportScale)
  const plants = paint.plants.map(p => ({ ...p, scale: Math.min(MAX_PLANT_SCALE, Math.max(MIN_PLANT_SCALE, p.scale)) }))
  return { ...world.terrain, paint: { ...paint, plants } }
}
