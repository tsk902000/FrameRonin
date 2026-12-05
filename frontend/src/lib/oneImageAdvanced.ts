import { removeDetectedGeminiWatermark } from './geminiWatermarkDetect'
import { PIXEL_ENGINE_DEFAULTS, runPixelEngine } from './pixelEngine'
import { cropImageBlob } from '../components/ParamsStep/utils'

/** Contiguous top-left matte tolerance used by the advanced one-click pipeline. */
export const ADVANCED_MATTE_TOLERANCE = 150
/** Pixels trimmed from the right and bottom edges of the 1-pixel-per-cell result. */
export const ADVANCED_EDGE_TRIM = 4

/**
 * One image, all actions (advanced): Gemini watermark removal without prior scaling →
 * contiguous matte from the top-left (tolerance 150) → Pixel Engine default pipeline →
 * one pixel per detected cell → trim 4 px from the right and bottom.
 */
export async function oneImageAllActionsAdvanced(source: Blob): Promise<Blob> {
  const cleaned = await removeDetectedGeminiWatermark(source)
  const engine = await runPixelEngine(cleaned, { ...PIXEL_ENGINE_DEFAULTS, matte: true, matteTolerance: ADVANCED_MATTE_TOLERANCE })
  return cropImageBlob(engine.cells, { left: 0, top: 0, right: ADVANCED_EDGE_TRIM, bottom: ADVANCED_EDGE_TRIM })
}
