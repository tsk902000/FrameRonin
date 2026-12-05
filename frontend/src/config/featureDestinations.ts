import type { AppMode } from '../components/ModeSelector'

export type HomeAction = 'generate' | 'stash' | 'shortcuts' | 'history' | 'pixelLab' | 'presets' | 'scenePreset' | 'rpgPreset' | 'follow'
export type Destination = { mode: Exclude<AppMode, null>; feature?: string } | { action: HomeAction } | { hosted: string }

// Numbers follow the hosted Periodic Table. Several products have more than one entry.
export const destinations: Partial<Record<number, Destination>> = {
  1: { mode: 'freeImage' }, 2: { action: 'stash' }, 3: { mode: 'apiImage' }, 4: { mode: 'freeSequence' },
  5: { mode: 'turnaround' }, 7: { mode: 'starterCharacter' }, 8: { action: 'presets' },
  9: { mode: 'resourceLibrary' }, 10: { mode: 'characterLibrary' },
  11: { mode: 'wuxiaDream' }, 12: { mode: 'buildingGenerator' }, 13: { action: 'scenePreset' },
  14: { mode: 'hd2d', feature: 'actions' }, 15: { mode: 'nanobananaFullChar' }, 16: { mode: 'reskin' },
  17: { mode: 'worldGenerator' }, 18: { mode: 'npcPlugin' }, 19: { mode: 'modelChat' }, 20: { mode: 'wanVideo' },
  21: { mode: 'mapStitch' }, 22: { action: 'pixelLab' },
  23: { mode: 'video' }, 24: { mode: 'gif' }, 25: { mode: 'spritesheet' }, 26: { mode: 'spriteadjust' },
  27: { mode: 'layerComposer' }, 28: { mode: 'matte' }, 29: { mode: 'image' }, 30: { mode: 'pixelate' },
  31: { mode: 'tileMap' }, 32: { action: 'rpgPreset' }, 33: { mode: 'effects' }, 34: { mode: 'uiIcons' }, 35: { mode: 'npcPluginIntro' },
  36: { hosted: '/training' }, 37: { mode: 'fanAIWorld' }, 38: { mode: 'hd2d', feature: 'max1' },
  40: { mode: 'modelOptimizer' }, 41: { mode: 'spriteEquipment' }, 42: { mode: 'photoEditor' },
  43: { mode: 'roninPro' }, 44: { mode: 'aiPixelAnimals' }, 45: { mode: 'gemPixelPotpourri' },
  46: { mode: 'assetsAndSource' }, 47: { action: 'follow' }, 48: { action: 'shortcuts' }, 49: { action: 'history' },
  50: { mode: 'cameraView' }, 51: { mode: 'wawaji' }, 52: { mode: 'videoTimeline' },
  53: { mode: 'skelForm' }, 54: { mode: 'skeletalAnimator' }, 55: { mode: 'tileMap' }, 56: { mode: 'tileMap', feature: 'wall16' },
  57: { mode: 'terrainEditor' }, 58: { mode: 'mapLayers' }, 59: { mode: 'tileAdjust' }, 60: { mode: 'controlTest' },
  61: { mode: 'sceneDraw' }, 62: { mode: 'roninPro', feature: 'gifComposer' }, 63: { mode: 'roninPro', feature: 'sheetPro' },
  64: { mode: 'roninPro', feature: 'duplicateFrames' }, 65: { mode: 'roninPro', feature: 'audioCompress' },
  66: { mode: 'roninPro', feature: 'customWorkflow' }, 67: { mode: 'roninPro', feature: 'rseprite' },
  68: { mode: 'roninPro', feature: 'scatterSlice' }, 69: { mode: 'roninPro', feature: 'customSlice' },
  70: { mode: 'roninPro', feature: 'largeMapSplit' }, 71: { mode: 'roninPro', feature: 'simpleCrop' },
  72: { mode: 'roninPro', feature: 'customScale' }, 73: { mode: 'expandshrink' }, 74: { mode: 'roninPro', feature: 'unifySize' },
  75: { mode: 'roninPro', feature: 'isometric' }, 76: { mode: 'geminiwatermark' }, 77: { mode: 'roninPro', feature: 'advancedPixel' },
  78: { mode: 'roninPro', feature: 'pixelEngine' }, 79: { mode: 'roninPro', feature: 'nftClaim' },
}

export const homeKeys: Record<string, Destination> = {
  KeyM: { mode: 'mapStitch' }, KeyZ: { mode: 'freeImage' }, KeyX: { mode: 'freeSequence' },
  KeyP: { mode: 'photoEditor' }, KeyH: { mode: 'reskin' }, KeyW: { mode: 'roninPro', feature: 'pixelAlignment' },
  KeyK: { mode: 'matte' }, KeyN: { mode: 'roninPro', feature: 'sheetPro' }, KeyT: { mode: 'roninPro', feature: 'customWorkflow' },
  KeyC: { mode: 'gif' }, KeyS: { mode: 'spriteadjust' }, KeyR: { mode: 'roninPro', feature: 'customScale' },
  KeyG: { mode: 'roninPro', feature: 'gifComposer' }, KeyF: { mode: 'roninPro', feature: 'simpleCrop' }, KeyV: { mode: 'image' },
}
