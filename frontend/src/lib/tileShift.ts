/**
 * Tile15 ↔ Tile16 conversion for wall sheets. A Tile15 (dual-grid) sheet draws its pieces centred on
 * grid corners; shifting the pixels by half a tile on both axes lines them up with cells (Tile16).
 *
 * Each step rotates the pixels of a band: on the x axis the top `band` rows move left by `amount`
 * (the cut-off left strip is spliced onto the right end); on the y axis the left `band` columns move up
 * (the top strip is spliced onto the bottom). A band covering the whole image is a cyclic shift.
 * Negative amounts move the other way, so every recipe has an exact inverse.
 */
export const TILE_SHIFT_FORMAT = 'frameronin-tile-shift'
const MAX_STEPS = 8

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

function rotated(length: number, amount: number) {
  return ((amount % length) + length) % length
}

/** Apply one step and return a new image; the input is not modified. */
export function shiftImage(image: RgbaImage, step: ShiftStep): RgbaImage {
  const { width, height, data } = image
  const out = new Uint8ClampedArray(data)
  if (step.axis === 'x') {
    const shift = rotated(width, step.amount)
    for (let y = 0; y < Math.min(step.band, height); y++) for (let x = 0; x < width; x++) {
      const from = (y * width + (x + shift) % width) * 4
      out.set(data.subarray(from, from + 4), (y * width + x) * 4)
    }
  } else {
    const shift = rotated(height, step.amount)
    for (let x = 0; x < Math.min(step.band, width); x++) for (let y = 0; y < height; y++) {
      const from = (((y + shift) % height) * width + x) * 4
      out.set(data.subarray(from, from + 4), (y * width + x) * 4)
    }
  }
  return { width, height, data: out }
}

/** Whether a step moves a whole axis (cyclic shift) or only a band (cut and splice). */
export function isCyclicStep(step: ShiftStep, image: { width: number; height: number }): boolean {
  return step.band >= (step.axis === 'x' ? image.height : image.width)
}

export function applyShiftRecipe(image: RgbaImage, recipe: ShiftRecipe): RgbaImage {
  if (image.width !== recipe.width || image.height !== recipe.height) throw new Error('SHIFT_SIZE_MISMATCH')
  return recipe.steps.reduce(shiftImage, image)
}

/** The recipe that undoes `recipe`: steps in reverse order with negated amounts. */
export function invertShiftRecipe(recipe: ShiftRecipe): ShiftRecipe {
  const mode: ShiftMode = recipe.mode === 'tile15-to-tile16' ? 'tile16-to-tile15' : recipe.mode === 'tile16-to-tile15' ? 'tile15-to-tile16' : 'custom'
  return { ...recipe, mode, steps: [...recipe.steps].reverse().map(step => ({ ...step, amount: -step.amount })) }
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

function isInt(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= minimum && value <= maximum
}

/** Validate a recipe read from JSON; throws on anything malformed. */
export function parseShiftRecipe(value: unknown): ShiftRecipe {
  const recipe = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof ShiftRecipe, unknown>>
  const modes: ShiftMode[] = ['tile15-to-tile16', 'tile16-to-tile15', 'custom']
  if (recipe.format !== TILE_SHIFT_FORMAT || recipe.version !== 1 || !modes.includes(recipe.mode as ShiftMode)
    || !isInt(recipe.width, 1, 4096) || !isInt(recipe.height, 1, 4096) || !isInt(recipe.tileWidth, 1, 4096)
    || !isInt(recipe.tileHeight, 1, 4096) || !Array.isArray(recipe.steps) || recipe.steps.length > MAX_STEPS) throw new Error('INVALID_SHIFT_RECIPE')
  const { width, height } = recipe
  const steps = recipe.steps.map((entry: unknown): ShiftStep => {
    const step = (entry && typeof entry === 'object' ? entry : {}) as Partial<Record<keyof ShiftStep, unknown>>
    const span = step.axis === 'x' ? width : height
    if ((step.axis !== 'x' && step.axis !== 'y') || !isInt(step.amount, -span, span)
      || !isInt(step.band, 1, step.axis === 'x' ? height : width)) throw new Error('INVALID_SHIFT_RECIPE')
    return { axis: step.axis, amount: step.amount, band: step.band }
  })
  return { format: TILE_SHIFT_FORMAT, version: 1, mode: recipe.mode as ShiftMode, width, height, tileWidth: recipe.tileWidth, tileHeight: recipe.tileHeight, steps }
}
