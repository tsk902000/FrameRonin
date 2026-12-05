// World generator facade: generation, recipes, scaling and the Godot 4 export.
export { defaultWorld, readWorldOptions, readWorldRecipe, worldRecipeJson } from './worldTypes'
export type { GeneratedWorld, WorldHotspot, WorldOptions, WorldRiver, WorldRoad, WorldSite, SiteFootprint } from './worldTypes'
export { worldDataJson, worldProject, worldTerrainJson, writeGodotWorld } from './worldGodotExport'
export { generateWorld, reliefFor } from './worldGenerate'
export { hydrateWorld, scaleWorld } from './worldSample'
