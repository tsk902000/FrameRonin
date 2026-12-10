import { clearSheetBackdrop } from './maxSheetClean'
import { context2d, cutoutBackdrop, newCanvas, splitGrid } from './spriteCanvas'

/** Loose specks up to this many pixels go with the backdrop, as they do when one image is cut out. */
const SPECK_AREA = 4

/**
 * Splits a generated grid into its cells with the backdrop removed. The whole sheet is cleaned at once, so one
 * backdrop colour is read from its border and the rim every figure keeps where its outline blends into the backdrop
 * is peeled. On a coloured screen the gaps a figure encloses (between the legs, behind a strap) are cleared too; on
 * white, grey or black a small enclosed patch stays, since there it is as likely an eye or a highlight.
 *
 * The cleaner is made for outlined pixel art. Artwork that is not (`pixelArt` false) is cleaned only on a coloured
 * screen, where its light shading cannot pass for backdrop. Such artwork on white, grey or black, a sheet that came
 * back transparent, and one whose border shows no one colour are cut cell by cell with the plain cut-out.
 */
export function cutoutCells(sheet: HTMLCanvasElement, columns: number, rows: number, pixelArt: boolean): HTMLCanvasElement[] {
  const clean = cleanedSheet(sheet, columns, rows, !pixelArt)
  return clean ? splitGrid(clean, columns, rows) : splitGrid(sheet, columns, rows).map(cell => cutoutBackdrop(cell))
}

function cleanedSheet(sheet: HTMLCanvasElement, columns: number, rows: number, screenOnly: boolean): HTMLCanvasElement | null {
  const pixels = context2d(sheet).getImageData(0, 0, sheet.width, sheet.height)
  const cell = { width: sheet.width / columns, height: sheet.height / rows }
  const cleared = clearSheetBackdrop(pixels, cell, { speckArea: SPECK_AREA, screenOnly })
  if (!cleared) return null
  const clean = newCanvas(sheet.width, sheet.height)
  context2d(clean).putImageData(cleared, 0, 0)
  return clean
}
