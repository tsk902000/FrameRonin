/**
 * Free Sequence prompt optimiser: builds the instruction for a local text model (through the Model Chat
 * relay) and checks its reply before it may replace the user's prompt.
 */
import { MOTION_PROMPT_LIMIT, parseModular, promptTokens, serializeModular } from './sequenceModularPrompt'

export type OptimizeMode = 'free' | 'modular'

export interface OptimizeContext {
  mode: OptimizeMode
  pixel: boolean
  frames: number
  character: string
}

export type OptimizeFailure = 'empty' | 'tooLong' | 'tokens' | 'format'

export type OptimizeResult =
  | { ok: true; text: string }
  | { ok: false; reason: OptimizeFailure; missing: string[] }

const MODULAR_LAYOUT = [
  'Reply in exactly this layout and nothing else (marker lines stay as written):',
  '##FR4', '##A0', '<appearance: what the subject looks like and what must stay identical in every frame>', '',
  '##A1', '<basic action: the motion in one or two sentences>', '',
  '##A2', '<specific action: the key poses in order, with timing>', '',
  '##A3', '<notes: facing, looping, effects and anything to avoid>',
].join('\n')

/** The single user message sent to the text model. The user's prompt is fenced so it reads as data. */
export function optimizerInstruction(prompt: string, context: OptimizeContext): string {
  const style = context.pixel
    ? 'The output is pixel art: favour clear silhouettes and readable poses over tiny details.'
    : 'The output keeps the rendering style of the reference images; never ask for pixel art.'
  const rules = [
    `You edit motion prompts for a sprite-sheet animation generator. The sheet has ${context.frames} frames.`,
    'Rewrite the prompt between <<< and >>> so every phase of the motion can be drawn:',
    '- give the starting pose, the key poses in order, the timing (fast parts and holds) and the ending, and say whether it loops;',
    '- keep the subject, facing, camera and scale fixed unless the prompt asks for a change;',
    '- copy every line that starts with ## exactly, and keep "Label · value" lines with their values;',
    '- add no props, effects, colours or characters the prompt does not mention, and remove contradictions;',
    '- ' + style,
    `- write in the language of the prompt and stay under ${MOTION_PROMPT_LIMIT} characters.`,
    context.character.trim() ? 'Target character (context only, do not rewrite it): ' + context.character.trim().slice(0, 400) : '',
    context.mode === 'modular' ? MODULAR_LAYOUT : 'Reply with the rewritten prompt only: no preface, notes, Markdown or code fences.',
    '<<<', prompt, '>>>',
  ]
  return rules.filter(Boolean).join('\n')
}

/** Removes code fences, wrapping quotes and echoed fence markers that chat models tend to add. */
export function cleanReply(reply: string): string {
  let text = reply.replace(/\r\n?/g, '\n').trim()
  const fenced = /^```[\w-]*\n([\s\S]*?)\n?```$/.exec(text)
  if (fenced) text = fenced[1].trim()
  text = text.replace(/^<<<\s*\n?/, '').replace(/\n?\s*>>>$/, '').trim()
  if (/^(["“「]).*(["”」])$/su.test(text)) text = text.slice(1, -1).trim()
  return text
}

/** Accepts the reply only when it is non-empty, short enough, in the requested layout and keeps every ##token. */
export function readOptimizedReply(reply: string, original: string, mode: OptimizeMode): OptimizeResult {
  let text = cleanReply(reply)
  if (mode === 'modular') {
    const start = text.indexOf('##FR4')
    const fields = start >= 0 ? parseModular(text.slice(start)) : null
    if (!fields || fields.every(field => !field)) return { ok: false, reason: text ? 'format' : 'empty', missing: [] }
    text = serializeModular(fields)
  }
  if (!text) return { ok: false, reason: 'empty', missing: [] }
  if (text.length > MOTION_PROMPT_LIMIT) return { ok: false, reason: 'tooLong', missing: [] }
  const missing = promptTokens(original).filter(token => !text.includes(token))
  if (missing.length) return { ok: false, reason: 'tokens', missing }
  return { ok: true, text }
}
