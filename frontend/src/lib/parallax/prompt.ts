import { cleanName } from '../customActions/result'
import { MAX_PROMPT, type LayerSpec } from './types'

/** What a generation asks for besides its layers. */
export interface ParallaxSettings {
  /** Time of day, palette and mood applied to every layer. */
  theme: string
  /** Colour behind standing and floating layers, removed afterwards. */
  background: string
  backgroundName: string
  /** Send the layout guide as Reference 1. */
  guide: boolean
}

/** A screen colour as the studio holds it: the text of its colour field, the colour that is cut out and the name the prompt uses. */
export interface ScreenColour {
  readonly input: string
  readonly hex: string
  readonly name: string
}

/** The screen colour the studio starts with. Magenta is rare in skies, hills and trees, unlike green or blue. */
export const DEFAULT_BACKGROUND: ScreenColour = { input: '#FF00FF', hex: '#ff00ff', name: 'magenta' }
/** The screen for scenes painted in purples, pinks and reds, which a magenta screen would blend into. */
export const GREEN_BACKGROUND: ScreenColour = { input: '#00FF00', hex: '#00ff00', name: 'green' }

const MAX_THEME = 300
/** Width of one strip against its height that the sheet aims for: wide enough to scroll for a while before repeating. */
const STRIP_ASPECT = 4
/** Image proportions the image models offer. */
const ASPECTS: readonly (readonly [number, number])[] = [[21, 9], [16, 9], [3, 2], [4, 3], [5, 4], [1, 1], [4, 5], [3, 4], [2, 3], [9, 16]]

const ROLE = 'You are a senior pixel artist making a production-ready parallax background for a 2D side-scrolling game. '
  + 'Draw one image: a sheet that holds the background’s layers as horizontal strips, one above the other.'
/**
 * A model that takes the guide's shapes for masks draws its hills inside them and paints sky into the room left over,
 * or cuts its trees off flat along their edge. The shapes are therefore named as heights, not as areas.
 */
const GUIDE = 'Reference 1 is a layout guide. It shows the strips and, in grey, how much of each strip its layer covers. '
/** A backdrop's strip is grey all over in the guide, and that one is filled: said when a sheet holds both kinds. */
const GUIDE_BACKDROP = 'A strip that is grey all over is a backdrop, which fills it. In the other strips the'
const GUIDE_SHAPES = ' grey shapes mark heights only: they are not outlines to trace and not areas to fill. '
  + 'Each layer’s outline follows its own subject, and where the subject is lower than its grey shape the room left over stays empty. '
const GUIDE_END = 'Draw the layer listed for each strip where its grey is, and do not draw the grey itself.'
const CRAFT = 'Art style: hand-pixelled 16-bit/32-bit JRPG background art in the HD-2D tradition (classic SNES-PS1 console RPG quality): '
  + 'a limited palette, flat stepped colour bands with hue-shifted shading, deliberate pixel clusters and hard pixel edges. '
  + 'No anti-aliasing, no blur, no smooth airbrushed gradients, no photographic textures and no 3D render look. '
  + 'Generate at the highest available resolution so every pixel cluster reads sharply.'
const DEPTH = 'All strips share one palette, one pixel size and one light direction, as if one artist painted the whole scene. '
  + 'Use atmospheric perspective: the farther a layer is, the paler, hazier and less detailed it looks; the nearer, the darker, more saturated and more detailed. '
  + 'Show that distance in the layer’s own colours, never as mist, glow or sky painted around it.'
const REPEAT = 'Every strip repeats sideways without a seam: whatever leaves its right edge continues at its left edge, with the same heights, shapes and colours at both ends. '
  + 'Spread the features evenly along the strip and keep one-of-a-kind landmarks away from its two ends.'
const NEVER = 'Never draw text, numbers, labels, lines between strips, borders, frames, characters, animals or user-interface elements.'

/** The offered image proportions closest to `count` strips of the aimed-for shape, as width and height. */
export function sheetAspect(count: number): readonly [number, number] {
  const target = STRIP_ASPECT / Math.max(1, count)
  return ASPECTS.reduce((best, aspect) =>
    Math.abs(Math.log(aspect[0] / aspect[1] / target)) < Math.abs(Math.log(best[0] / best[1] / target)) ? aspect : best)
}

/**
 * How high a standing layer may climb. Asked only how tall to be, a model draws past it and hides the layer behind,
 * so the part of the strip that stays empty is named as well.
 */
function ceiling(rise: number, backgroundName: string): string {
  // A height that cannot be read sets no ceiling.
  const reach = Number.isFinite(rise) ? Math.max(1, Math.round(rise * 100)) : 100
  if (reach >= 100) return 'It may reach the strip’s top edge.'
  return `Nothing in it rises above ${reach}% of the strip’s height: the upper ${100 - reach}% of the strip is nothing but the flat ${backgroundName}.`
}

/** What the layout guide shows, for the kinds of layer the sheet holds. */
function guideText(layers: readonly LayerSpec[]): string {
  const backdrop = layers.some(layer => layer.kind === 'fill')
  if (!layers.some(layer => layer.kind !== 'fill')) return GUIDE + GUIDE_END
  return GUIDE + (backdrop ? GUIDE_BACKDROP : 'The') + GUIDE_SHAPES + GUIDE_END
}

function stripText(layer: LayerSpec, index: number, backgroundName: string): string {
  const what = cleanName(layer.prompt, MAX_PROMPT).replace(/[.\s]+$/, '')
  const head = `Strip ${index + 1}`
  if (layer.kind === 'fill') return `${head} — backdrop: ${what}. It fills the whole strip, from edge to edge and from top to bottom.`
  if (layer.kind === 'float') {
    return `${head} — floating layer: ${what}. Its shapes hang free around the middle of the strip, with the flat ${backgroundName} above, below and between them; nothing touches the strip’s top or bottom edge.`
  }
  return `${head} — standing layer: ${what}. It stands on the strip’s bottom edge and is solid from its top outline down to that edge, all the way across. `
    + `${ceiling(layer.rise, backgroundName)} `
    + `Draw only the shapes named here, with no sky, haze or air drawn above or behind them: above the outline, and in every gap through it, is the flat ${backgroundName}.`
}

/** Prompt for the sheet of a background. `styleReference` says whether a style reference image is sent after the guide. */
export function parallaxPrompt(layers: readonly LayerSpec[], settings: ParallaxSettings, styleReference: boolean): string {
  const theme = cleanName(settings.theme, MAX_THEME)
  const [width, height] = sheetAspect(layers.length)
  const strips = layers.length === 1 ? 'one horizontal strip that fills it' : `exactly ${layers.length} horizontal strips of equal height`
  const cutOut = layers.some(layer => layer.kind !== 'fill')
  return [
    ROLE,
    `Layout: the image (aspect ratio ${width}:${height}) is divided into ${strips}, each as wide as the image, stacked edge to edge with no gap, margin, line, border or label between them. `
      + 'The strips are separate layers of one scene, listed from the top (the farthest) to the bottom (the nearest). Draw each layer only inside its own strip.',
    settings.guide ? guideText(layers) : '',
    CRAFT,
    DEPTH,
    REPEAT,
    theme ? `Theme for the whole scene: ${theme}.` : '',
    styleReference ? `Reference ${settings.guide ? 2 : 1} shows the art style, palette and level of detail to match. Do not copy its subject.` : '',
    'Strips, from the top:',
    ...layers.map((layer, index) => stripText(layer, index, settings.backgroundName)),
    cutOut ? `Background: wherever a standing or floating layer leaves its strip empty, fill it with one flat, uniform ${settings.backgroundName} (${settings.background}), `
      + 'with no gradient, texture or shadow on it. Every drawing meets it with a hard pixel edge: no blending, glow or soft halo between them. '
      + 'Do not use that colour inside the drawings.' : '',
    NEVER,
  ].filter(Boolean).join('\n')
}
