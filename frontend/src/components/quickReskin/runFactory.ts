/** Assembles Quick Reskin requests and run records from the page's current inputs. */
import { chooseReskinColor, reskinColors, type ReskinBackground, type ReskinColor, type ReskinCutoutRequest, type ReskinSource } from '../../lib/reskin'
import { historySource } from '../../lib/reskinHistory'
import { cellLimit, effectiveNoHeldItems, type ReskinCutout, type ReskinSettings } from '../../lib/reskinOptions'
import { rgbOf } from '../../lib/reskinPost'
import type { PreparedReskin, ReskinAttachment, ReskinRequest } from '../../lib/reskinRun'
import { posePair } from '../../lib/sequenceFrames'
import type { ReskinRun } from './useReskinRuns'

export type AppearanceRole = 'front' | 'back' | 'side'
export const APPEARANCE_ROLES: readonly AppearanceRole[] = ['front', 'back', 'side']

export interface ReskinInputs {
  sources: ReskinSource[]
  settings: ReskinSettings
  appearance: string
  refs: Partial<Record<AppearanceRole, File>>
  background: ReskinBackground
  effect?: File
  cutout: ReskinCutout
  aiMatte: boolean
}

export function inputsKey(inputs: ReskinInputs): readonly unknown[] {
  return [inputs.sources, inputs.settings, inputs.appearance, inputs.refs, inputs.background, inputs.effect, inputs.cutout, inputs.aiMatte]
}

export function cutoutRequest(color: 'transparent' | ReskinColor, cutout: ReskinCutout, aiMatte: boolean): ReskinCutoutRequest | undefined {
  if (aiMatte) return { kind: 'ai' }
  if (color === 'transparent' || cutout === 'keep') return undefined
  return { kind: cutout, color }
}

async function appearanceReferences(refs: ReskinInputs['refs']): Promise<ReskinAttachment[]> {
  if (refs.front && refs.back && refs.side) {
    return [{ file: await posePair(refs.front, refs.back), role: 'front appearance on the left and back appearance on the right' },
      { file: refs.side, role: 'side appearance' }]
  }
  return APPEARANCE_ROLES.flatMap(role => refs[role] ? [{ file: refs[role], role: role + ' appearance' }] : [])
}

/** Validate frame sizes for the chosen mode, attach appearance references and resolve the backdrop colour. */
export async function buildRequest(inputs: ReskinInputs, limitMessage: (limit: number) => string): Promise<ReskinRequest> {
  const limit = cellLimit(inputs.settings)
  if (inputs.sources.some(source => source.width > limit || source.height > limit)) throw new Error(limitMessage(limit))
  const references = await appearanceReferences(inputs.refs)
  const color = inputs.background === 'auto'
    ? await chooseReskinColor([...inputs.sources.map(source => source.sheet), ...references.map(ref => ref.file)])
    : inputs.background
  return {
    sources: inputs.sources, appearance: inputs.appearance, references, color, effect: inputs.effect,
    settings: { ...inputs.settings, noHeldItems: effectiveNoHeldItems(inputs.settings) },
  }
}

export function createRun(request: ReskinRequest, prepared: PreparedReskin, planned: number, inputs: ReskinInputs, id: string = crypto.randomUUID()): ReskinRun {
  return {
    id, prepared, planned, inputs: inputsKey(inputs),
    attachments: request.references.map(ref => ref.file),
    post: { effect: request.effect, cutout: cutoutRequest(request.color, inputs.cutout, inputs.aiMatte) },
    backdrop: request.color === 'transparent' ? undefined : rgbOf(reskinColors[request.color]),
    entry: {
      id, createdAt: Date.now(), appearance: request.appearance, settings: request.settings, cutout: inputs.cutout,
      aiMatte: inputs.aiMatte, color: request.color, effect: request.effect, sources: request.sources.map(historySource), draws: [],
    },
  }
}
