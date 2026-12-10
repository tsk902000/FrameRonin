/** Tools opened from the shared workflow tiles; each also has its own route in config/appRoute.ts. */
export const WORKFLOW_MODES = [
  'apiImage', 'freeImage', 'uiIcons', 'starterCharacter', 'turnaround', 'actionPack', 'customActions', 'skeletalAnimator',
  'terrainEditor', 'scenePlayground', 'fanAIWorld', 'sceneDraw', 'cameraView', 'photoEditor', 'wawaji', 'modelChat',
  'wanVideo', 'mapStitch2', 'mapLayers', 'gifLayers', 'tileAdjust', 'videoTimeline', 'freeSequence', 'reskin',
  'spriteEquipment', 'effects', 'layerComposer', 'tileMap', 'modelOptimizer', 'weaponStudio', 'objectStudio', 'effectStudio',
  'backgroundStudio', 'sampleLibrary',
] as const

export type WorkflowMode = typeof WORKFLOW_MODES[number]

export type AppMode =
  | 'video'
  | 'image'
  | 'gif'
  | 'spritesheet'
  | 'characterLibrary'
  | 'replaceCharacter'
  | 'skelForm'
  | 'resourceLibrary'
  | 'buildingGenerator'
  | 'worldGenerator'
  | 'npcPlugin'
  | 'npcPluginIntro'
  | 'wuxiaDream'
  | 'spriteadjust'
  | 'pixelate'
  | 'expandshrink'
  | 'matte'
  | 'geminiwatermark'
  | 'nanobananaFullChar'
  | 'seedanceWatermark'
  | 'assetsAndSource'
  | 'controlTest'
  | 'controlTestArcade'
  | 'roninPro'
  | 'mapStitch'
  | 'infiniteMap'
  | 'aiPixelAnimals'
  | 'gemPixelPotpourri'
  | 'hd2d'
  | 'skill'
  | 'pixelLab'
  | 'rpgMaker'
  | WorkflowMode
  | null

/** Opens a tool from the home page; HD-2D can open straight on its Max layouts. */
export type HomeSelect = (mode: AppMode, layout?: 'max1') => void
