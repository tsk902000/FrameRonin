import { preprocessActive, preprocessReference, defaultPreprocess, type PreprocessSettings } from './sequencePreprocess'
import { MAX_SOURCE_SCALE, type CanvasSize, type EndpointOptions, type Offset } from './sequencePoseLayout'

/** Free Sequence reference-canvas settings shared by the preview, the padding advisor and generation. */
export interface SequenceCanvasSettings {
  /** 'auto', 'transparent', 'custom' or a named backdrop as #rrggbb. */
  background: string
  customColor: string
  scale: number
  solid: boolean
  solidWidth: number
  solidHeight: number
  preprocess: PreprocessSettings
  /** GIF reference mode: size the endpoint canvas from the motion GIF instead of the image. */
  gifCanvas: boolean
  /** Keep the padded size exactly (can be non-square; negative padding crops) instead of a 64 px-rounded square. */
  exactCanvas: boolean
  /** Last-frame subject position relative to the first frame. */
  endOffset: Offset
  /** Draw the sheet as pixel art; off keeps the references' own style. Saves without the flag stay pixel art. */
  pixelStyle: boolean
}

export const SOLID_SIZE_LIMIT = 1024

export const defaultCanvasSettings: SequenceCanvasSettings = {
  background: 'auto', customColor: '#00ff00', scale: 1, solid: false, solidWidth: 64, solidHeight: 64,
  preprocess: defaultPreprocess, gifCanvas: false, exactCanvas: false, endOffset: { x: 0, y: 0 }, pixelStyle: true,
}

/** Switching pixel art on also sets strong edge protection; switching it off undoes only that. */
export function withPixelStyle(settings: SequenceCanvasSettings, pixelStyle: boolean): SequenceCanvasSettings {
  const current = settings.preprocess.edgeProtection
  const edgeProtection = pixelStyle ? 'strong' : current === 'strong' ? defaultPreprocess.edgeProtection : current
  return { ...settings, pixelStyle, preprocess: { ...settings.preprocess, edgeProtection } }
}

export function resolvedBackground(settings: SequenceCanvasSettings): string {
  return settings.background === 'custom' ? settings.customColor : settings.background
}

export function clampScale(value: number): number {
  return Math.max(1, Math.min(MAX_SOURCE_SCALE, Math.round(value)))
}

export function endpointOptions(settings: SequenceCanvasSettings, motionSize?: CanvasSize): EndpointOptions {
  const preprocess = settings.preprocess
  return {
    scale: clampScale(settings.scale),
    canvas: settings.gifCanvas && motionSize ? motionSize : undefined,
    solid: settings.solid ? { width: settings.solidWidth, height: settings.solidHeight } : undefined,
    transform: preprocessActive(preprocess) ? (image) => preprocessReference(image, preprocess) : undefined,
    exact: settings.exactCanvas,
    endOffset: settings.endOffset,
  }
}

/** Sentence for the agent prompt describing the processing applied to the endpoint canvases. */
export function canvasSettingsNote(settings: SequenceCanvasSettings): string {
  const notes: string[] = []
  if (settings.scale > 1) notes.push(`The endpoint art was enlarged ${settings.scale}× with nearest-neighbour sampling; keep that pixel scale.`)
  if (settings.preprocess.removeBackground) notes.push('The reference backdrop was removed locally; keep the subject edges crisp.')
  if (settings.preprocess.gridAlign) notes.push('The reference was snapped to its pixel grid; keep the same pixel block size.')
  const { x, y } = settings.endOffset
  if (x || y) notes.push(`The last-frame subject sits ${x} px horizontally and ${y} px vertically from the first-frame position; travel that distance over the sequence.`)
  return notes.join(' ')
}

type Fields = Record<string, unknown>
const isRecord = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value)
const whole = (value: unknown, low: number, high: number): value is number => Number.isInteger(value) && (value as number) >= low && (value as number) <= high
const flag = (value: unknown): value is boolean => typeof value === 'boolean'
const hex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

function readPreprocess(value: unknown): PreprocessSettings {
  if (!isRecord(value)) return defaultPreprocess
  const base = defaultPreprocess
  return {
    ...base,
    removeBackground: flag(value.removeBackground) ? value.removeBackground : base.removeBackground,
    tolerance: whole(value.tolerance, 0, 255) ? value.tolerance : base.tolerance,
    minInterior: whole(value.minInterior, 0, 100000) ? value.minInterior : base.minInterior,
    edgeProtection: value.edgeProtection === 'off' || value.edgeProtection === 'light' || value.edgeProtection === 'strong' ? value.edgeProtection : base.edgeProtection,
    gridAlign: flag(value.gridAlign) ? value.gridAlign : base.gridAlign,
  }
}

/** Canvas settings read back from an archive entry; missing or invalid fields fall back to the defaults. */
export function readCanvasSettings(value: unknown): SequenceCanvasSettings {
  const d = defaultCanvasSettings
  if (!isRecord(value)) return d
  const offset = value.endOffset
  return {
    background: value.background === 'auto' || value.background === 'transparent' || value.background === 'custom' || hex(value.background) ? value.background : d.background,
    customColor: hex(value.customColor) ? value.customColor : d.customColor,
    scale: whole(value.scale, 1, MAX_SOURCE_SCALE) ? value.scale : d.scale,
    solid: flag(value.solid) ? value.solid : d.solid,
    solidWidth: whole(value.solidWidth, 8, SOLID_SIZE_LIMIT) ? value.solidWidth : d.solidWidth,
    solidHeight: whole(value.solidHeight, 8, SOLID_SIZE_LIMIT) ? value.solidHeight : d.solidHeight,
    preprocess: readPreprocess(value.preprocess),
    gifCanvas: flag(value.gifCanvas) ? value.gifCanvas : d.gifCanvas,
    exactCanvas: flag(value.exactCanvas) ? value.exactCanvas : d.exactCanvas,
    endOffset: isRecord(offset) && whole(offset.x, -4096, 4096) && whole(offset.y, -4096, 4096) ? { x: offset.x, y: offset.y } : d.endOffset,
    pixelStyle: flag(value.pixelStyle) ? value.pixelStyle : d.pixelStyle,
  }
}
