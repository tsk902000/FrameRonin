import type { AppMode } from '../components/ModeSelector'
import { apiImageURL, isApiImageURL } from './apiImageRoute'
import { isTileURL, tileURL, tileURLRule } from './tileRoute'

/**
 * Page URLs for every tool, so refresh, bookmarks and the browser Back button work.
 * api-image and tile keep their own route modules; other tools use a named path or /tool/<mode>.
 * When the app is served from a sub-path (BASE_URL is not '/'), routes become ?tool=<mode>.
 */
export type RoutedMode = Exclude<AppMode, null>
export interface AppRoute {
  mode: RoutedMode
  feature?: string
}

const ROUTED_MODES = [
  'video', 'image', 'gif', 'gifLayers', 'spritesheet', 'characterLibrary', 'replaceCharacter', 'skelForm', 'resourceLibrary',
  'buildingGenerator', 'worldGenerator', 'npcPlugin', 'npcPluginIntro', 'wuxiaDream', 'spriteadjust', 'pixelate', 'expandshrink',
  'matte', 'geminiwatermark', 'nanobananaFullChar', 'seedanceWatermark', 'assetsAndSource', 'controlTest', 'controlTestArcade',
  'roninPro', 'mapStitch', 'infiniteMap', 'aiPixelAnimals', 'gemPixelPotpourri', 'hd2d', 'apiImage', 'freeImage', 'uiIcons',
  'starterCharacter', 'turnaround', 'actionPack', 'customActions', 'skeletalAnimator', 'terrainEditor', 'scenePlayground',
  'sceneDraw', 'cameraView', 'photoEditor', 'wawaji', 'modelChat', 'wanVideo', 'mapLayers', 'tileAdjust', 'videoTimeline',
  'freeSequence', 'reskin', 'spriteEquipment', 'effects', 'layerComposer', 'tileMap', 'modelOptimizer', 'skill', 'pixelLab', 'rpgMaker',
  'fanAIWorld', 'mapStitch2', 'weaponStudio', 'objectStudio', 'effectStudio', 'backgroundStudio', 'sampleLibrary',
] as const satisfies readonly RoutedMode[]

/** Named paths follow the hosted site where a local equivalent exists. The first path of a mode is its canonical URL. */
const NAMED_PATHS: readonly (readonly [path: string, mode: RoutedMode])[] = [
  ['/skill', 'skill'], ['/codex-skill', 'skill'], ['/starter-character', 'starterCharacter'], ['/pixel-creation', 'freeSequence'],
  ['/building-generator', 'buildingGenerator'], ['/npc-plugin-intro', 'npcPluginIntro'], ['/world-generator', 'worldGenerator'],
  ['/terrain-plugin', 'terrainEditor'], ['/sprite', 'npcPlugin'], ['/recharge-resources', 'resourceLibrary'],
  ['/pixel-lab', 'pixelLab'], ['/rpg-maker', 'rpgMaker'], ['/ronin-pro', 'roninPro'],
  ['/weapon-studio', 'weaponStudio'], ['/object-studio', 'objectStudio'], ['/effect-studio', 'effectStudio'],
  ['/background-studio', 'backgroundStudio'], ['/sample-library', 'sampleLibrary'],
]
const FEATURE = /^[A-Za-z0-9_-]{1,48}$/

function isRoutedMode(value: string | null): value is RoutedMode {
  return value !== null && (ROUTED_MODES as readonly string[]).includes(value)
}

function cleanFeature(value: string | null | undefined): string | undefined {
  return value && FEATURE.test(value) ? value : undefined
}

function trimSlash(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, '') : path
}

/** URL for a tool, relative to the site origin. */
export function routeURL(route: AppRoute): string {
  const feature = cleanFeature(route.feature)
  if (route.mode === 'apiImage') return apiImageURL()
  if (route.mode === 'tileMap') return tileURL(feature === 'wall16' ? 'wall16' : undefined)
  const base = import.meta.env.BASE_URL
  const query = feature ? 'feature=' + encodeURIComponent(feature) : ''
  if (base !== '/') return base + '?tool=' + route.mode + (query ? '&' + query : '')
  const named = NAMED_PATHS.find(([, mode]) => mode === route.mode)?.[0]
  return (named ?? '/tool/' + route.mode) + (query ? '?' + query : '')
}

/** The tool named by the current URL, or undefined for the home page. */
export function readRoute(): AppRoute | undefined {
  if (isApiImageURL()) return { mode: 'apiImage' }
  if (isTileURL()) return { mode: 'tileMap', feature: tileURLRule() }
  const params = new URLSearchParams(location.search)
  const feature = cleanFeature(params.get('feature'))
  const tool = params.get('tool')
  if (isRoutedMode(tool)) return { mode: tool, feature }
  if (import.meta.env.BASE_URL !== '/') return undefined
  const path = trimSlash(location.pathname)
  const named = NAMED_PATHS.find(([candidate]) => candidate === path)
  if (named) return { mode: named[1], feature }
  const generic = /^\/tool\/([A-Za-z][A-Za-z0-9]*)$/.exec(path)?.[1] ?? null
  return isRoutedMode(generic) ? { mode: generic, feature } : undefined
}

function sameRoute(a: AppRoute | undefined, b: AppRoute | undefined): boolean {
  return a?.mode === b?.mode && cleanFeature(a?.feature) === cleanFeature(b?.feature)
}

/**
 * Bring the address bar in line with the open tool. Pages that manage their own sub-routes
 * (api-image presets) are left alone while they stay inside their tool.
 */
export function syncRoute(route: AppRoute | undefined, replace: boolean): void {
  const current = readRoute()
  if (sameRoute(current, route)) return
  if (route?.mode === 'apiImage' && current?.mode === 'apiImage') return
  const url = route ? routeURL(route) : import.meta.env.BASE_URL
  if (replace) window.history.replaceState(null, '', url)
  else window.history.pushState(null, '', url)
}
