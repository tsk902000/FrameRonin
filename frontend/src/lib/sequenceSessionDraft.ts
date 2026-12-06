import { readCanvasSettings, type SequenceCanvasSettings } from './sequenceCanvasSettings'
import type { SequenceColorKey } from './sequenceColorKey'
import type { defaultSequenceOutput, SequenceGrid } from './sequenceOutput'
import type { PoseLayout } from './sequencePoseLayout'

/** Free Sequence form values kept in the session draft. */
export interface SequenceDraftFields {
  description: string
  character: string
  frameCount: number
  preferredColumns: number
  resultCount: number
  canvasSettings: SequenceCanvasSettings
  poseLayout: PoseLayout
  outputSettings: typeof defaultSequenceOutput
  colorKey: SequenceColorKey
  aiMatte: boolean
  traditional: boolean
}

export type SequenceDraftSetters = { [K in keyof SequenceDraftFields]: (value: SequenceDraftFields[K]) => void }

const TEXT_LIMIT = 1200
type Fields = Record<string, unknown>
const isRecord = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value)
const isInt = (value: unknown, min: number, max: number): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max
const text = (value: unknown) => typeof value === 'string' && value.length <= TEXT_LIMIT ? value : undefined
const flag = (value: unknown) => typeof value === 'boolean' ? value : undefined
const whole = (min: number, max: number) => (value: unknown) => isInt(value, min, max) ? value : undefined

function poseLayout(value: unknown): PoseLayout | undefined {
  if (!isRecord(value)) return undefined
  const keys = ['left', 'right', 'top', 'bottom', 'x', 'y'] as const
  if (!keys.every(key => isInt(value[key], -4096, 4096))) return undefined
  return { left: value.left as number, right: value.right as number, top: value.top as number, bottom: value.bottom as number, x: value.x as number, y: value.y as number }
}

function outputSettings(value: unknown): typeof defaultSequenceOutput | undefined {
  if (!isRecord(value) || !['off', 'auto', 'manual'].includes(value.grid as string) || !isInt(value.cell, 1, 64) || typeof value.aa !== 'boolean') return undefined
  return { grid: value.grid as SequenceGrid, cell: value.cell, aa: value.aa }
}

function colorKey(value: unknown): SequenceColorKey | undefined {
  if (!isRecord(value) || typeof value.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(value.color)) return undefined
  if (!isInt(value.tolerance, 0, 255) || !isInt(value.shrink, 0, 4) || typeof value.hard !== 'boolean') return undefined
  return { color: value.color, tolerance: value.tolerance, shrink: value.shrink, hard: value.hard }
}

const READERS: { [K in keyof SequenceDraftFields]: (value: unknown) => SequenceDraftFields[K] | undefined } = {
  description: text,
  character: text,
  frameCount: whole(2, 256),
  preferredColumns: whole(1, 256),
  resultCount: whole(1, 20),
  canvasSettings: value => isRecord(value) ? readCanvasSettings(value) : undefined,
  poseLayout,
  outputSettings,
  colorKey,
  aiMatte: flag,
  traditional: flag,
}

/** Applies every valid saved field through its setter; missing or invalid fields keep the current value. */
export function applyDraftFields(saved: Fields, setters: SequenceDraftSetters): void {
  // The AI matte and the colour key exclude each other.
  const fields = saved.aiMatte === true && saved.traditional === true ? { ...saved, traditional: false } : saved
  for (const key of Object.keys(READERS) as (keyof SequenceDraftFields)[]) {
    const value = READERS[key](fields[key])
    if (value !== undefined) (setters[key] as (next: typeof value) => void)(value)
  }
}
