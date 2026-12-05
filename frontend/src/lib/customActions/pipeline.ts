import { normalizeMaxSheet, validMaxSource } from '../../components/hd2dMax'
import { matteSheet } from '../localMatte'
import { maxMotionPrompt } from '../maxMotion'
import { keySequenceSheet } from '../sequenceColorKey'
import { normalizeJobImage, type GenerationSettings, type JobPlan } from './jobs'

export interface CleanupOptions { keyBackground: boolean; aiCutout: boolean; background: string }

const KEY_TOLERANCE = 56

async function cleanup(file: File, columns: number, rows: number, options: CleanupOptions, signal: AbortSignal): Promise<File> {
  let output = file
  if (options.keyBackground) {
    output = await keySequenceSheet(output, columns, rows, { color: options.background, tolerance: KEY_TOLERANCE, shrink: 0, hard: true }, signal)
  }
  if (options.aiCutout) output = await matteSheet(output, columns, rows, signal)
  return output
}

/** Normalizes a generated action sheet to the output cell size, then removes the background. */
export async function processActionSheet(raw: File, plan: JobPlan, cell: number, options: CleanupOptions, signal: AbortSignal): Promise<{ file: File; aspectWarning: boolean }> {
  const { file, aspectWarning } = await normalizeJobImage(raw, plan, cell)
  return { file: await cleanup(file, plan.columns, plan.rows.length, options, signal), aspectWarning }
}

/** Normalizes a generated or imported Max+1 sheet to 384×832 and removes the background. */
export async function processMaxSheet(raw: File, options: CleanupOptions, signal: AbortSignal): Promise<File> {
  const normalized = await validMaxSource(raw).catch(() => false) ? raw : await normalizeMaxSheet(raw, 6, 13, false)
  return cleanup(normalized, 6, 13, options, signal)
}

/** Original prompt for the optional One Image Max+1 basic sheet. */
export function maxPlusOnePrompt(settings: GenerationSettings, hasReference: boolean): string {
  const character = settings.description.trim() || (hasReference ? 'match the character in the appearance reference' : 'an original adventurer in simple travel clothes')
  return [
    'Create one HD-2D pixel-art One Image Max+1 character atlas with exactly 6 columns and 13 rows (384×832) of 64×64 square cells.',
    `Character: ${character}.`,
    hasReference ? 'Reference 1 shows the character’s appearance. Keep the face, hair, costume, colours and proportions identical in every frame.' : '',
    maxMotionPrompt(384, 832),
    settings.weaponMode ? 'No weapons or held props; keep the hands empty.' : 'Preserve any weapon or held prop from the description.',
    'Time runs left to right within each animation. Keep the same costume, scale and footing in every cell.',
    `Fill every empty area and unused cell with a flat, uniform ${settings.backgroundName} (${settings.background}) background. No labels, grid lines, shadows or scenery.`,
  ].filter(Boolean).join('\n')
}
