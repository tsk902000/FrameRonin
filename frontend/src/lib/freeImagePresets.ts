import { backgroundColors, characterStyles, itemPresets, itemRenders, itemThemes, uiAssets, uiDirections, uiRenders, uiThemes, type ItemGridSize, type PresetOption } from './freeImagePresetData'
import { cameraSentence, findMapStyle, styleSentence, type MapStylePreset } from './mapStylePresets'

/** Prompt composers for the Free Image presets. All wording is locally written. */

export type FreeMapView = 'topdown' | 'angled45'

export interface MapComposerState {
  presetId: string
  medium: string
  style: string
  atmosphere: string
  setting: string
  view: FreeMapView
  content: string
}

/** Presets whose subject is wrapped in a fixed template; `{{content}}` is replaced by the user's subject. */
export const mapContentTemplates: Readonly<Record<string, string>> = {
  'dark-fantasy': 'a grim {{content}} in a dark fantasy realm, rendered as realistic isometric action-RPG level art with torch light and deep shadows',
}

const buildingOrientation: Record<FreeMapView, string> = {
  topdown: 'Every building and structure faces the camera squarely; none is turned 45 degrees to the viewer.',
  angled45: 'Every building and structure is turned 45 degrees to the camera; none faces the viewer squarely.',
}

export function mapStateFromPreset(preset: MapStylePreset, current: Pick<MapComposerState, 'view' | 'content'>): MapComposerState {
  return {
    presetId: preset.id, medium: preset.medium, style: preset.style, atmosphere: preset.atmosphere, setting: preset.setting,
    view: preset.forcedView === 'angled45' ? 'angled45' : current.view, content: current.content,
  }
}

/** The view a map preset allows; presets with a forced view ignore the user's choice. */
export function effectiveMapView(state: MapComposerState): FreeMapView {
  return findMapStyle(state.presetId)?.forcedView === 'angled45' ? 'angled45' : state.view
}

export function composeMapPrompt(state: MapComposerState): string {
  const template = mapContentTemplates[state.presetId]
  const content = state.content.trim()
  const subject = template ? template.replaceAll('{{content}}', content) : content
  const view = effectiveMapView(state)
  const look: MapStylePreset = {
    id: 'composed', label: { zh: '', en: '', ja: '' }, summary: { zh: '', en: '', ja: '' },
    medium: state.medium.trim(), style: state.style.trim(), atmosphere: state.atmosphere.trim(), setting: state.setting.trim(),
  }
  return [
    `Create a game map scene showing ${subject}.`,
    styleSentence(look),
    buildingOrientation[view],
    cameraSentence(view),
    'No people, no smoke, no distant scenery and no sky, so the frame stays evenly lit without haze, colour shift or blur. No vignette.',
  ].join('\n')
}

/** Finds an option by id, or by its label in any language, so typed custom text passes through unchanged. */
export function optionWording(options: readonly PresetOption[], value: string): string {
  const text = value.trim()
  const match = options.find(option => option.id === text || option.label.includes(text))
  return match ? match.prompt : text
}

function backgroundSentence(hex: string | null): string {
  if (hex && backgroundColors.some(color => color.hex === hex)) return `Place everything on a flat, solid ${hex} background with no gradient or texture.`
  return 'Use a transparent background (PNG alpha channel) around every element.'
}

export interface UiComposerState {
  assets: readonly string[]
  custom: string
  manual: boolean
  manualText: string
  direction: string
  render: string
  theme: string
  solid: boolean
  background: string
  noShadow: boolean
}

export function uiAssetLines(state: UiComposerState): string[] {
  if (state.manual) return state.manualText.trim() ? [state.manualText.trim()] : []
  const chosen = uiAssets.filter(asset => state.assets.includes(asset.id)).map(asset => asset.prompt)
  const custom = state.custom.split('\n').map(line => line.trim()).filter(Boolean)
  return [...chosen, ...custom]
}

export function composeUiPrompt(state: UiComposerState): string {
  const lines = uiAssetLines(state)
  const list = state.manual ? lines.join('\n') : lines.map((line, index) => `${index + 1}. ${line}`).join('\n')
  return [
    `Create one game UI asset sheet for a ${optionWording(uiThemes, state.theme)}.`,
    `Assets to include, each drawn once and clearly separated by generous empty space:\n${list}`,
    `Art direction: ${optionWording(uiDirections, state.direction)}. Render style: ${optionWording(uiRenders, state.render)}.`,
    'Keep materials, border thickness, palette and detail density consistent across every asset. Draw 9-slice panels in a straight front view with even borders, distinct corners and a plain stretchable centre.',
    backgroundSentence(state.solid ? state.background : null),
    state.noShadow ? 'No drop shadows and no outer glow.' : '',
    'No text, letters or numbers anywhere.',
  ].filter(Boolean).join('\n')
}

export interface ItemComposerState {
  size: ItemGridSize
  cells: readonly string[]
  manual: boolean
  manualText: string
  render: string
  theme: string
  background: string
}

export function defaultItemCells(size: ItemGridSize, langIndex: 0 | 1 | 2): string[] {
  return itemPresets.slice(0, size * size).map(item => item.label[langIndex])
}

export function filledItemCount(state: ItemComposerState): number {
  return state.cells.slice(0, state.size * state.size).filter(cell => cell.trim()).length
}

export function composeItemPrompt(state: ItemComposerState): string {
  const count = state.size * state.size
  const cells = Array.from({ length: count }, (_, index) => state.cells[index]?.trim() || 'leave this cell empty')
  const items = state.manual ? `Items to draw, filling the cells in reading order:\n${state.manualText.trim()}`
    : `Items in reading order (left to right, top to bottom):\n${cells.map((cell, index) => `${index + 1}. ${cell}`).join('\n')}`
  return [
    `Create one ${optionWording(itemThemes, state.theme)} item sprite sheet laid out as an exact ${state.size} × ${state.size} grid of ${count} equal square cells.`,
    'Put exactly one item in each cell, centred at a consistent scale with even padding; nothing crosses a cell edge. No grid lines, frames, labels, numbers or text.',
    `Render style: ${optionWording(itemRenders, state.render)}.`,
    backgroundSentence(state.background || null),
    items,
  ].join('\n')
}

export type CharacterOutput = 'single' | 'threeView'

export interface CharacterComposerState {
  style: string
  description: string
  output: CharacterOutput
}

/** Character styles drawn as cel-shaded illustrations rather than pixel art. */
const CEL_CHARACTER_STYLES: ReadonlySet<string> = new Set(['cel-2000', 'cel-portrait'])

/** True when the chosen character style is pixel art, so the art direction may ask for a pixel grid. */
export function isPixelCharacterStyle(style: string): boolean {
  return !CEL_CHARACTER_STYLES.has(style)
}

export function composeCharacterPrompt(state: CharacterComposerState): string {
  const style = optionWording(characterStyles, state.style)
  const who = state.description.trim()
  const pixel = isPixelCharacterStyle(state.style)
  const craft = pixel
    ? 'Crisp deliberate pixel clusters, clean dark selective outline, limited harmonious palette, hard pixel edges, zero anti-aliasing, zero blur, zero mixels.'
    : 'Clean line art, even studio lighting, crisp silhouette, accurate proportions.'
  if (state.output === 'single') {
    return [
      `Draw one game character: ${who}. Style: ${style}.`,
      'Show a single front-facing full-body figure in a natural, neutral standing pose, centred on a plain white background with clean margins on all sides.',
      craft,
      'No perspective distortion, no ground shadow, no text, no labels, no watermark.',
    ].join('\n')
  }
  return [
    `character turnaround sheet, full-body character design: ${who}. Style: ${style}.`,
    'Three-view orthographic layout arranged left to right: front view, right side view and back view, all full body at the same height, scale and foot baseline.',
    'Keep the outfit, colours, proportions and accessories identical in all three views. Clean plain white background, even studio lighting, crisp silhouette, even spacing.',
    craft,
    'No perspective distortion, no foreshortening, no extra views, no duplicate limbs, no text, no labels, no watermark.',
  ].join('\n')
}
