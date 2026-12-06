import { aspectSentence, cameraSentence, type MapAspect } from './mapStylePresets'
import type { MapView } from './mapView'

/** Longest map description accepted by the custom generator. */
export const CUSTOM_DESCRIPTION_LIMIT = 6000
/** Largest layout sketch sent with a custom map request. */
export const LAYOUT_IMAGE_LIMIT = 20 * 1024 * 1024

/** A first map described entirely by the user, with an optional layout sketch as the reference image. */
export interface CustomMapRequest {
  description: string
  view: MapView
  aspect: MapAspect
  hasLayout: boolean
}

export function customRequestProblem(request: CustomMapRequest): 'missingDescription' | null {
  return request.description.trim() ? null : 'missingDescription'
}

/** Why a layout file cannot be used, or null when it can. */
export function layoutImageProblem(file: File): 'notImage' | 'tooLarge' | null {
  if (!file.type.startsWith('image/')) return 'notImage'
  return file.size > LAYOUT_IMAGE_LIMIT ? 'tooLarge' : null
}

const LAYOUT_GUIDE = [
  'The attached image is a rough layout plan for this map, seen from above.',
  'Keep its arrangement: where the areas, roads, rivers and landmarks sit, how they connect and how much space each one takes.',
  'Treat it only as a plan. Paint finished environment art over it, and leave none of its lines, flat colour blocks, labels or legend in the result.',
].join(' ')

export function customMapPrompt(request: CustomMapRequest): string {
  const description = request.description.trim().slice(0, CUSTOM_DESCRIPTION_LIMIT)
  if (!description) throw new Error('Describe the map first.')
  return [
    `Create one complete, playable game map. Brief from the user: ${description}`,
    cameraSentence(request.view),
    aspectSentence(request.aspect),
    request.hasLayout ? LAYOUT_GUIDE : '',
    'The environment covers the whole frame up to every edge: no blank margins, no island floating in empty space, no sky band and no vignette.',
    'Show the place only: leave out characters, creatures, text, interface elements, frames and watermarks. Keep details crisp with clean outlines.',
  ].filter(Boolean).join('\n')
}
