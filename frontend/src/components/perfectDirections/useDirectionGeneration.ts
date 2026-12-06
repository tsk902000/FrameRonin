import { useCallback } from 'react'
import { AgentImageImportError, useAgentImageGenerator, type AgentImageDraw } from '../../agentImage/context'
import type { Lang } from '../../i18n/locales'
import {
  buildBasicGrid, directionPrompt, MissingDirectionsError, planPasses, renderDirectionPoseGuide, type DirectionOptions, type DirectionPass,
} from '../../lib/perfectDirections'
import {
  assembleComplex, complexPrompt, complexReferenceSheet, type AlignedViews, type ComplexSettings,
} from '../../lib/perfectDirectionsComplex'
import type { DirectionResult } from '../../lib/perfectDirectionsHistory'
import { preparedSourceCanvas, preparedSourceFile, type DirectionSource } from '../../lib/perfectDirectionsSource'
import { canvasBlob, canvasFile, errorText, loadCanvas } from '../../lib/spriteCanvas'
import { fill, SLOT_NAMES, type PerfectCopy } from './copy'

interface GenerationInput {
  title: string
  lang: Lang
  copy: PerfectCopy
  onResult: (result: DirectionResult) => void
}

function describeFailure(cause: unknown, copy: PerfectCopy, lang: Lang): string {
  if (cause instanceof MissingDirectionsError) {
    return fill(copy.emptyCells, { cells: cause.slots.map(slot => SLOT_NAMES[lang][slot]).join(', ') })
  }
  return errorText(cause)
}

/**
 * The dialog text for a multi-request run. The local agent sends each part on its own, but a copied prompt goes to
 * the desktop app as one request, so every part has to be in it, in the order the images are imported.
 */
function combinedPassPrompt(prompts: readonly string[]): string {
  return [
    `Generate the following ${prompts.length} images in this order, one PNG file each.`,
    ...prompts.map((prompt, index) => `Image ${index + 1} of ${prompts.length}:\n${prompt}`),
  ].join('\n\n')
}

/** Opens the local agent dialog for a direction sheet and turns the returned image into a grid. */
export function useDirectionGeneration({ title, lang, copy, onResult }: GenerationInput) {
  const { openGenerator } = useAgentImageGenerator()
  const fail = useCallback((cause: unknown): never => {
    throw new AgentImageImportError(describeFailure(cause, copy, lang))
  }, [copy, lang])

  const finishBasic = useCallback(async (files: readonly File[], passes: readonly DirectionPass[], options: DirectionOptions, center: HTMLCanvasElement | null) => {
    try {
      const sheets = await Promise.all(files.map(file => loadCanvas(file)))
      const grid = buildBasicGrid(sheets, passes, options, center)
      onResult({
        id: crypto.randomUUID(), createdAt: Date.now(), kind: 'basic', grid, gridBlob: await canvasBlob(grid.canvas),
        complete: true, count: options.count, brief: options.finishedStyle ? options.characterPrompt.trim() || undefined : undefined,
      })
    } catch (cause) { fail(cause) }
  }, [fail, onResult])

  const generateBasic = useCallback(async (options: DirectionOptions, source: DirectionSource | null, weapon?: File | null) => {
    const passes = planPasses(options.count, !options.finishedStyle && !!source?.wide, options.finishedStyle)
    const reference = source ? await preparedSourceFile(source, options.nonPixel) : undefined
    const center = source && !options.finishedStyle ? preparedSourceCanvas(source, options.nonPixel) : null
    // The weapon image follows the character reference; an optional mannequin direction guide follows last.
    const weaponImage = options.attachWeapon && weapon ? weapon : undefined
    const baseRefs = [...(reference ? [reference] : []), ...(weaponImage ? [weaponImage] : [])]
    const weaponReference = weaponImage ? baseRefs.length : undefined
    const attachGuide = options.poseGuide !== false && passes.length === 1 && baseRefs.length < 3
    let guideFile: File | undefined
    if (attachGuide) {
      try { guideFile = await renderDirectionPoseGuide(passes[0]!) } catch { /* Continue without guide if canvas fails. */ }
    }
    const referenceList = guideFile ? [...baseRefs, guideFile] : baseRefs
    const guideReference = guideFile ? referenceList.length : undefined
    const prompts = passes.map((pass, passIndex) => directionPrompt({
      options, pass, hasReference: !!reference, passIndex, passCount: passes.length, weaponReference, guideReference,
    }))
    const referenceImages = referenceList.length ? referenceList : undefined
    if (passes.length === 1) {
      openGenerator({ title, initialPrompt: prompts[0], referenceImages, onUseImage: file => finishBasic([file], passes, options, center) })
      return
    }
    const collected: File[] = []
    openGenerator({
      title, initialPrompt: combinedPassPrompt(prompts), referenceImages,
      batch: {
        count: passes.length,
        promptForDraw: index => ({ prompt: prompts[index] ?? prompts[0] }),
        onImage: async (file: File, draw?: AgentImageDraw) => {
          collected[draw?.index ?? collected.length] = file
          if (passes.every((_, index) => collected[index])) await finishBasic(collected, passes, options, center)
        },
      },
    })
  }, [finishBasic, openGenerator, title])

  const generateComplex = useCallback(async (aligned: AlignedViews, settings: ComplexSettings, options: DirectionOptions) => {
    const reference = await canvasFile(complexReferenceSheet(aligned), 'existing-views.png')
    openGenerator({
      title, initialPrompt: complexPrompt(settings, options, aligned), referenceImages: [reference],
      onUseImage: async file => {
        try {
          const assembled = assembleComplex(await loadCanvas(file), aligned, settings, options)
          onResult({
            id: crypto.randomUUID(), createdAt: Date.now(), kind: 'complex', grid: assembled.full,
            gridBlob: await canvasBlob(assembled.full.canvas), diagonalBlob: await canvasBlob(assembled.diagonal),
            complete: assembled.complete, count: 8,
          })
        } catch (cause) { fail(cause) }
      },
    })
  }, [fail, onResult, openGenerator, title])

  return { generateBasic, generateComplex }
}
