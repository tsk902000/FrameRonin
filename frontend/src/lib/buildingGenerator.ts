/**
 * Public entry point of the local building and town generator.
 *
 * buildTown(recipe, overrides?) returns { buildings, props, streets, plaza, bounds, night }. Each building has
 * x, z (metres), rotY (degrees, Godot yaw), footprint { w, d }, classId, floors and parts in local space.
 * renderTownScene(town, { origin, heightAt }) writes a Godot 4 .tscn that can be placed anywhere on terrain.
 */
import { buildTown } from './townLayout'
import { renderTownScene } from './buildingScene'
import type { BuildingRecipe } from './buildingRecipe'
import type { BuildingOverrides } from './buildingTypes'

export * from './buildingTypes'
export {
  defaultBuildingRecipe, isPatchKey, layoutDocument, migrateV1Recipe, PARAMS, paramGroups, PATCH_KEYS, readBuildingLayout, readBuildingRecipe,
  readOverrides, readParamPatch, recipeForClass, resolveParams, roofFor, withCurrentCatalogue, LAYOUT_FORMAT, LAYOUT_VERSION,
  type BuildingLayout, type BuildingRecipe, type ParamDef, type ParamGroup, type ParamKey, type PatchKey,
} from './buildingRecipe'
export {
  applyPreset, BUILDING_CLASSES, BUILDING_PRESETS, CATALOGUE_WAVE, CATEGORY_LABELS, classesForStyle, classWave, getClass,
  LEGACY_CATALOGUE_WAVE, ROOF_LABELS, searchPresets,
  STYLE_LABELS, VARIANT_LABELS, type BuildingPreset, type PresetFilter,
} from './buildingCatalog'
export { LOOK_LABELS, PRESET_THEMES, type PresetLook, type PresetTheme } from './buildingPresetThemes'
export { applyOverrides, buildTown, generateTown, localExtents, nearestStreetYaw, placedInTown, rectPointDistance } from './townLayout'
export { facing, renderTownScene, transform3D, type SceneOptions } from './buildingScene'

/** Static Godot scene for a recipe (and optional per-building overrides). */
export function renderBuildingScene(recipe: BuildingRecipe, useWallTexture = false, overrides: BuildingOverrides = {}): string {
  return renderTownScene(buildTown(recipe, overrides), { useWallTexture })
}
