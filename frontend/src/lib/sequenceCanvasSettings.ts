import { preprocessActive, preprocessReference, defaultPreprocess, type PreprocessSettings } from './sequencePreprocess'
import { MAX_SOURCE_SCALE, type CanvasSize, type EndpointOptions } from './sequencePoseLayout'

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
}

export const SOLID_SIZE_LIMIT = 1024

export const defaultCanvasSettings: SequenceCanvasSettings = {
  background: 'auto', customColor: '#00ff00', scale: 1, solid: false, solidWidth: 64, solidHeight: 64,
  preprocess: defaultPreprocess, gifCanvas: false,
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
  }
}

/** Sentence for the agent prompt describing the processing applied to the endpoint canvases. */
export function canvasSettingsNote(settings: SequenceCanvasSettings): string {
  const notes: string[] = []
  if (settings.scale > 1) notes.push(`The endpoint art was enlarged ${settings.scale}× with nearest-neighbour sampling; keep that pixel scale.`)
  if (settings.preprocess.removeBackground) notes.push('The reference backdrop was removed locally; keep the subject edges crisp.')
  if (settings.preprocess.gridAlign) notes.push('The reference was snapped to its pixel grid; keep the same pixel block size.')
  return notes.join(' ')
}
