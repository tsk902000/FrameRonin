import { normalizeMaxSheet, validMaxSource } from '../../components/hd2dMax'
import { matteSheet } from '../localMatte'
import { maxMotionPrompt } from '../maxMotion'
import { keySequenceSheet } from '../sequenceColorKey'
import type { MaxCleanReport } from '../maxSheetClean'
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

/**
 * Turns a generated action sheet into one row per action at the output cell size. With background removal on, the
 * sprite clean-up removes the background, joins wrapped lines and aligns every frame; the chosen colour is keyed out
 * only when it found no background on the border. With it off, the grid is sliced and the background kept.
 */
export async function processActionSheet(raw: File, plan: JobPlan, cell: number, options: CleanupOptions, signal: AbortSignal): Promise<{ file: File; aspectWarning: boolean; report?: MaxCleanReport }> {
  const { file, aspectWarning, report } = await normalizeJobImage(raw, plan, cell, options.keyBackground)
  const keyed = await cleanup(file, plan.columns, plan.rows.length, { ...options, keyBackground: options.keyBackground && report?.background === null }, signal)
  return { file: keyed, aspectWarning, report }
}

/** Normalizes a generated or imported Max+1 sheet to 384×832 and removes the background. */
export async function processMaxSheet(raw: File, options: CleanupOptions, signal: AbortSignal): Promise<File> {
  const normalized = await validMaxSource(raw).catch(() => false) ? raw : await normalizeMaxSheet(raw, 6, 13, false)
  return cleanup(normalized, 6, 13, options, signal)
}

/** Original prompt for the optional One Image Max+1 basic sheet (Reference 1 is the Max+1 mannequin pose guide). */
export function maxPlusOnePrompt(settings: GenerationSettings, hasReference: boolean): string {
  const character = settings.description.trim() || (hasReference ? 'match the character in the appearance reference' : 'an original adventurer in simple travel clothes')
  return [
    'Create one HD-2D pixel-art One Image Max+1 character atlas with exactly 6 columns and 13 rows (384×832) of 64×64 square cells.',
    `Character: ${character}.`,
    'Reference 1 (max-plus-1-guide.png) is the exact 6×13 (384×832) mannequin pose guide. Repaint EVERY occupied mannequin cell in-place as the target character, matching each cell’s exact row, column, facing direction, limb motion, uniform character height, and foot baseline. Keep every empty cell completely empty and do NOT draw the yellow mannequin.',
    hasReference ? 'Reference 2 shows the character’s appearance. Keep the face, hair, costume, colours and proportions identical in every frame.' : '',
    maxMotionPrompt(384, 832, settings.weaponMode),
    settings.weaponMode
      ? 'No weapons or held props; keep the hands empty while matching every stance in the pose guide.'
      : 'Preserve any weapon or held prop from the description.',
    'Use authentic 16-bit/32-bit HD-2D JRPG pixel art: deliberate pixel clusters, crisp 1px dark selective outline, limited harmonious palette, hard pixel edges, zero anti-aliasing, zero blur, zero mixels.',
    'Time runs left to right within each animation. Keep the same costume, scale and footing in every cell.',
    `Fill every empty area and unused cell with a flat, uniform ${settings.backgroundName} (${settings.background}) background. No labels, grid lines, shadows or scenery.`,
  ].filter(Boolean).join('\n')
}
