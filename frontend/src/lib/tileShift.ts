/**
 * Tile15 ↔ Tile16 conversion for wall sheets, as in the hosted wall tile16 tool. A Tile15 (dual-grid)
 * sheet draws its pieces centred on grid corners; moving the pixels by half a tile on both axes lines them
 * up with cells (Tile16).
 *
 * Each step cuts a strip off one edge of a band and splices it onto the opposite edge:
 * - x (left cut): the top `band` rows lose their left `amount` columns, which go onto the right end;
 * - y (bottom cut): the left `band` columns lose their bottom `amount` rows, which go onto the top.
 * A band that covers the whole image is a cyclic shift at the same size: content moves left (x) or down (y)
 * and wraps. A partial band is cut and spliced: the canvas grows by `amount` on the side the strip lands on,
 * the cut area becomes transparent and everything else keeps its place. A negative amount is the exact
 * inverse: the opposite cyclic shift, or for a partial band the strip moved back and the canvas cropped.
 */
export const TILE_SHIFT_FORMAT = 'frameronin-tile-shift'
const MAX_STEPS = 8
const MAX_SIDE = 4096

export type ShiftAxis = 'x' | 'y'

export interface ShiftStep {
  axis: ShiftAxis
  amount: number
  band: number
}

export type ShiftMode = 'tile15-to-tile16' | 'tile16-to-tile15' | 'custom'

export interface ShiftRecipe {
  format: typeof TILE_SHIFT_FORMAT
  version: 1
  mode: ShiftMode
  /** Size of the image the recipe applies to. */
  width: number
  height: number
  tileWidth: number
  tileHeight: number
  steps: ShiftStep[]
}

export interface RgbaImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

interface ImageSize {
  width: number
  height: number
}

function rotated(length: number, amount: number) {
  return ((amount % length) + length) % length
}

function isInt(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum
}

/** Whether a step moves a whole axis (cyclic shift) or only a band (cut and splice). */
export function isCyclicStep(step: ShiftStep, image: ImageSize): boolean {
  return step.band >= (step.axis === 'x' ? image.height : image.width)
}

/** Size after one step, or `null` when the step does not fit the image. */
export function shiftedSize(size: ImageSize, step: ShiftStep): ImageSize | null {
  const span = step.axis === 'x' ? size.width : size.height
  const cross = step.axis === 'x' ? size.height : size.width
  if (!isInt(step.band, 1, Number.MAX_SAFE_INTEGER) || !Number.isInteger(step.amount)) return null
  if (step.band >= cross) return Math.abs(step.amount) <= span ? size : null
  // A cut is at most the whole span; undoing one leaves at least as many pixels as were cut.
  const grown = span + step.amount
  if (step.amount > span || -step.amount * 2 > span || grown > MAX_SIDE) return null
  return step.axis === 'x' ? { ...size, width: grown } : { ...size, height: grown }
}

/** Size after every step of a recipe; throws when a step does not fit. */
export function recipeOutputSize(recipe: Pick<ShiftRecipe, 'width' | 'height' | 'steps'>): ImageSize {
  return recipe.steps.reduce<ImageSize>((size, step) => shiftedSize(size, step) ?? invalidRecipe(), { width: recipe.width, height: recipe.height })
}

function invalidRecipe(): never {
  throw new Error('INVALID_SHIFT_RECIPE')
}

/** Build an image of `size` whose pixel (x, y) is pixel `source(x, y)` of `image` (row-major index); -1 is transparent. */
function remap(image: RgbaImage, size: ImageSize, source: (x: number, y: number) => number): RgbaImage {
  const out = new Uint8ClampedArray(size.width * size.height * 4)
  for (let y = 0, to = 0; y < size.height; y++) for (let x = 0; x < size.width; x++, to += 4) {
    const from = source(x, y) * 4
    if (from >= 0) for (let channel = 0; channel < 4; channel++) out[to + channel] = image.data[from + channel]
  }
  return { ...size, data: out }
}

/** Partial-band cut and splice: the canvas grows by the cut and the strip's old place turns transparent. */
function splice(image: RgbaImage, step: ShiftStep, size: ImageSize): RgbaImage {
  const { width, height } = image
  const at = (x: number, y: number) => y * width + x
  const cut = step.amount
  if (step.axis === 'x') {
    return remap(image, size, (x, y) => {
      if (y >= step.band) return x < width ? at(x, y) : -1
      if (x >= width) return at(x - width, y)
      return x < cut ? -1 : at(x, y)
    })
  }
  // Growth is on top: the bottom strip of the band lands there and the rest moves down by the cut.
  return remap(image, size, (x, y) => {
    if (x >= step.band) return y >= cut ? at(x, y - cut) : -1
    if (y < cut) return at(x, height - cut + y)
    return y < height ? at(x, y - cut) : -1
  })
}

/** Exact inverse of `splice` with the same band: the strip goes back and the grown canvas is cropped. */
function unsplice(image: RgbaImage, step: ShiftStep, size: ImageSize): RgbaImage {
  const at = (x: number, y: number) => y * image.width + x
  const cut = -step.amount
  if (step.axis === 'x') return remap(image, size, (x, y) => y < step.band && x < cut ? at(size.width + x, y) : at(x, y))
  return remap(image, size, (x, y) => {
    if (x >= step.band || y < size.height - cut) return at(x, y + cut)
    return at(x, y - (size.height - cut))
  })
}

/** Apply one step and return a new image; the input is not modified. */
export function shiftImage(image: RgbaImage, step: ShiftStep): RgbaImage {
  const size = shiftedSize(image, step) ?? invalidRecipe()
  const { width, height } = image
  if (isCyclicStep(step, image)) {
    if (step.axis === 'x') {
      const shift = rotated(width, step.amount)
      return remap(image, size, (x, y) => y * width + (x + shift) % width)
    }
    const shift = rotated(height, step.amount)
    return remap(image, size, (x, y) => ((y - shift + height) % height) * width + x)
  }
  if (step.amount === 0) return { width, height, data: new Uint8ClampedArray(image.data) }
  return step.amount > 0 ? splice(image, step, size) : unsplice(image, step, size)
}

export function applyShiftRecipe(image: RgbaImage, recipe: ShiftRecipe): RgbaImage {
  if (image.width !== recipe.width || image.height !== recipe.height) throw new Error('SHIFT_SIZE_MISMATCH')
  recipeOutputSize(recipe)
  return recipe.steps.reduce(shiftImage, image)
}

/** The recipe that undoes `recipe`: steps in reverse order with negated amounts, for the converted size. */
export function invertShiftRecipe(recipe: ShiftRecipe): ShiftRecipe {
  const mode: ShiftMode = recipe.mode === 'tile15-to-tile16' ? 'tile16-to-tile15' : recipe.mode === 'tile16-to-tile15' ? 'tile15-to-tile16' : 'custom'
  const size = recipeOutputSize(recipe)
  return { ...recipe, ...size, mode, steps: [...recipe.steps].reverse().map(step => ({ ...step, amount: -step.amount })) }
}

/** Half a tile on both axes over the whole image: Tile15 corner pieces become cell-aligned Tile16 tiles. */
export function tile15Recipe(width: number, height: number, tileWidth: number, tileHeight: number): ShiftRecipe {
  return {
    format: TILE_SHIFT_FORMAT, version: 1, mode: 'tile15-to-tile16', width, height, tileWidth, tileHeight,
    steps: [
      { axis: 'x', amount: Math.floor(tileWidth / 2), band: height },
      { axis: 'y', amount: Math.floor(tileHeight / 2), band: width },
    ],
  }
}

/** Validate a recipe read from JSON; throws on anything malformed or on steps that do not fit the image. */
export function parseShiftRecipe(value: unknown): ShiftRecipe {
  const recipe = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof ShiftRecipe, unknown>>
  const modes: ShiftMode[] = ['tile15-to-tile16', 'tile16-to-tile15', 'custom']
  if (recipe.format !== TILE_SHIFT_FORMAT || recipe.version !== 1 || !modes.includes(recipe.mode as ShiftMode)
    || !isInt(recipe.width, 1, MAX_SIDE) || !isInt(recipe.height, 1, MAX_SIDE) || !isInt(recipe.tileWidth, 1, MAX_SIDE)
    || !isInt(recipe.tileHeight, 1, MAX_SIDE) || !Array.isArray(recipe.steps) || recipe.steps.length > MAX_STEPS) invalidRecipe()
  const steps = recipe.steps.map((entry: unknown): ShiftStep => {
    const step = (entry && typeof entry === 'object' ? entry : {}) as Partial<Record<keyof ShiftStep, unknown>>
    if ((step.axis !== 'x' && step.axis !== 'y') || !isInt(step.amount, -MAX_SIDE, MAX_SIDE) || !isInt(step.band, 1, MAX_SIDE)) invalidRecipe()
    return { axis: step.axis, amount: step.amount, band: step.band }
  })
  const parsed: ShiftRecipe = {
    format: TILE_SHIFT_FORMAT, version: 1, mode: recipe.mode as ShiftMode, width: recipe.width, height: recipe.height,
    tileWidth: recipe.tileWidth, tileHeight: recipe.tileHeight, steps,
  }
  recipeOutputSize(parsed)
  return parsed
}

/** Whether a value is a recipe exported by the hosted tool: `{ version: '4.0', cutLeft, cutLeftHeight, cutBottom, cutBottomWidth }`. */
export function isHostedShiftRecipe(value: unknown): boolean {
  return !!value && typeof value === 'object' && (value as { version?: unknown }).version === '4.0'
}

/** Hosted steps for an input image: left cut first, then bottom cut; a missing band covers the whole side. */
function hostedSteps(value: Record<string, unknown>, size: ImageSize): ShiftStep[] {
  const cut = (field: unknown) => field === undefined ? 0 : isInt(field, 0, MAX_SIDE) ? field : invalidRecipe()
  const band = (field: unknown, side: number) => field === undefined ? side : isInt(field, 1, MAX_SIDE) ? Math.min(field, side) : invalidRecipe()
  const left = cut(value.cutLeft), bottom = cut(value.cutBottom)
  const steps: ShiftStep[] = []
  if (left) steps.push({ axis: 'x', amount: left, band: band(value.cutLeftHeight, size.height) })
  const afterLeft = steps.length ? shiftedSize(size, steps[0]) ?? invalidRecipe() : size
  if (bottom) steps.push({ axis: 'y', amount: bottom, band: band(value.cutBottomWidth, afterLeft.width) })
  return steps
}

/**
 * The forward recipe of a hosted v4.0 recipe whose output is an image of `converted` size. The hosted file
 * does not store the original size, so the size that converts to exactly `converted` is used (it is unique).
 */
export function hostedShiftRecipe(value: unknown, converted: ImageSize, tile: { tileWidth: number; tileHeight: number }): ShiftRecipe {
  if (!isHostedShiftRecipe(value)) invalidRecipe()
  const fields = value as Record<string, unknown>
  const cuts = [fields.cutLeft, fields.cutBottom].map(cut => isInt(cut, 0, MAX_SIDE) ? cut : 0)
  for (const grownX of [0, cuts[0]]) for (const grownY of [0, cuts[1]]) {
    const size = { width: converted.width - grownX, height: converted.height - grownY }
    if (size.width < 1 || size.height < 1) continue
    try {
      const recipe: ShiftRecipe = { format: TILE_SHIFT_FORMAT, version: 1, mode: 'custom', ...size, ...tile, steps: hostedSteps(fields, size) }
      const out = recipeOutputSize(recipe)
      if (out.width === converted.width && out.height === converted.height) return recipe
    } catch {
      // This original size does not fit the steps; try the next one.
    }
  }
  return invalidRecipe()
}
