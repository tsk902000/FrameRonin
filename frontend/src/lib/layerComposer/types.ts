/** Shared model of the Smart Layer Composer (character sheet + weapon/effect layers). */

export type FrameMode = 'loop' | 'clamp'
export type LayerKind = 'weapon' | 'effect'

export interface PixelRect {
  x: number
  y: number
  w: number
  h: number
}

export interface Point {
  x: number
  y: number
}

/** A decoded image together with the file it came from (kept for project exports). */
export interface SheetImage {
  file: File
  url: string
  bitmap: ImageBitmap
  width: number
  height: number
}

export interface SheetAsset {
  id: string
  name: string
  sheet: SheetImage
  cols: number
  rows: number
  frameMode: FrameMode
}

export interface Grid {
  cols: number
  rows: number
  frameW: number
  frameH: number
  frameCount: number
}

export interface ResolvedAsset {
  asset: SheetAsset
  grid: Grid
}

export type FrameRef = { kind: 'grid'; index: number } | { kind: 'rect'; rect: PixelRect }

export interface ActionClip {
  name: string
  frames: FrameRef[]
  fps?: number
  loop?: boolean
}

export interface CharacterActions {
  fileName: string
  text: string
  columns?: number
  rows?: number
  frameWidth?: number
  frameHeight?: number
  fps?: number
  clips: ActionClip[]
}

export interface BrushStroke {
  id: string
  size: number
  points: Point[]
}

export interface OcclusionRect extends PixelRect {
  id: string
}

/**
 * Per-frame placement of a weapon or effect layer. `assetId` undefined means
 * "the first asset of that kind"; `visible: false` hides the layer on this frame.
 * Occlusion data is only used on weapon placements.
 */
export interface Placement {
  x: number
  y: number
  pivotX?: number
  pivotY?: number
  rotation: number
  scale: number
  opacity: number
  visible: boolean
  assetId?: string
  rects: OcclusionRect[]
  strokes: BrushStroke[]
  behind: boolean
}

export interface Viewport {
  originX: number
  originY: number
  width: number
  height: number
  padding: number
}

export interface ResolvedTransform {
  x: number
  y: number
  pivotX: number
  pivotY: number
  rotationDeg: number
  rotationRad: number
  scale: number
}

/** Everything needed to render the composite for any frame. */
export interface ComposeInput {
  character: SheetImage
  characterGrid: Grid | null
  frames: FrameRef[]
  frameW: number
  frameH: number
  weapons: ResolvedAsset[]
  effects: ResolvedAsset[]
  placements: Placement[]
  effectPlacements: Placement[]
  viewport: Viewport
}
