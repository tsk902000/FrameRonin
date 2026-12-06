import { useCallback, useEffect, useRef, useState } from 'react'
import { processStarterImage, repairCutout, type StarterPiece } from '../../lib/starterImage'
import { listSharedStarterRecords, removeSharedRecord } from '../../lib/sceneCharacterRecords'
import { starterRecords, type StarterRecord } from '../../lib/starterRecords'
import { starterTemplate, type StarterTemplateId } from '../../lib/starterTemplates'
import { canvasBlob, loadCanvas } from '../../lib/spriteCanvas'

export interface StarterOutput {
  blob: Blob
  url: string
  /** File name without the draw number or extension. */
  stem: string
  width: number
  height: number
  label?: 'adaptive' | 'tall'
}

/** Settings a draw was generated with; repair and restore reprocess with the same values. */
export interface DrawContext {
  templateId: StarterTemplateId
  height: number
  sampleHeight?: number
  description: string
}

export interface StarterDraw extends DrawContext {
  id: string
  createdAt: number
  raw: Blob
  rawName: string
  rawUrl: string
  outputs: StarterOutput[]
}

function stemFor(context: DrawContext, piece: StarterPiece, index: number, count: number): string {
  const { templateId, height, sampleHeight } = context
  if (piece.label) return `starter-character-high-pixel-${piece.label === 'tall' ? '384' : 'adaptive'}`
  if (count > 1) return `starter-character-${templateId}-${String(index + 1).padStart(2, '0')}-${piece.canvas.width}x${piece.canvas.height}`
  if (templateId === 'classic') return 'starter-character-classic'
  if (templateId === 'single-128') return `starter-character-single-128-${piece.canvas.width}x${piece.canvas.height}`
  if (templateId === 'custom-height') return `starter-character-sample-${sampleHeight ?? height}px`
  return `starter-character-${height}px`
}

export function outputFilename(output: StarterOutput, drawIndex: number, drawCount: number): string {
  return `${output.stem}${drawCount > 1 ? `-${drawIndex + 1}` : ''}.png`
}

async function piecesToOutputs(pieces: StarterPiece[], context: DrawContext, own: (url: string) => string): Promise<StarterOutput[]> {
  return Promise.all(pieces.map(async (piece, index) => {
    const blob = await canvasBlob(piece.canvas)
    return {
      blob, url: own(URL.createObjectURL(blob)), stem: stemFor(context, piece, index, pieces.length),
      width: piece.canvas.width, height: piece.canvas.height, label: piece.label,
    }
  }))
}

function toRecord(draw: StarterDraw): StarterRecord {
  return {
    id: draw.id, createdAt: draw.createdAt, templateId: draw.templateId, description: draw.description, height: draw.height,
    sampleHeight: draw.sampleHeight, raw: draw.raw, rawName: draw.rawName,
    outputs: draw.outputs.map(({ blob, stem, width, height, label }) => ({ blob, name: stem, width, height, label })),
  }
}

export interface StarterDrawsState {
  draws: StarterDraw[]
  selection: { draw: number; output: number }
  select: (draw: number, output: number) => void
  addDraw: (raw: File, context: DrawContext) => Promise<void>
  repair: (draw: StarterDraw) => Promise<void>
  restore: (record: StarterRecord) => void
  /** Keeps an outside record (e.g. a recovered hosted character) in the local records and shows it. */
  adopt: (record: StarterRecord) => Promise<void>
  clear: () => void
  records: StarterRecord[]
  removeRecord: (record: StarterRecord) => Promise<void>
}

/** Keeps the current draws, their object URLs and the IndexedDB records in step. */
export function useStarterDraws(onStorageError: (kind: 'read' | 'save') => void): StarterDrawsState {
  const [draws, setDraws] = useState<StarterDraw[]>([])
  const drawsRef = useRef<StarterDraw[]>([])
  const commit = useCallback((next: StarterDraw[]) => { drawsRef.current = next; setDraws(next) }, [])
  const [selection, setSelection] = useState({ draw: 0, output: 0 })
  const [records, setRecords] = useState<StarterRecord[]>([])
  const urls = useRef<string[]>([])
  const report = useRef(onStorageError)
  useEffect(() => { report.current = onStorageError }, [onStorageError])
  const own = useCallback((url: string) => { urls.current.push(url); return url }, [])
  useEffect(() => {
    let active = true
    // Scene Character Draw's characters are listed too; they stay in their own store, outside Starter's budget.
    listSharedStarterRecords().then(({ records: rows, failed }) => {
      if (!active) return
      setRecords(rows)
      if (failed) report.current('read')
    }).catch(() => report.current('read'))
    const owned = urls.current
    return () => { active = false; owned.forEach(url => URL.revokeObjectURL(url)) }
  }, [])

  const persist = useCallback(async (draw: StarterDraw) => {
    try {
      await starterRecords.put(toRecord(draw))
      setRecords((await listSharedStarterRecords()).records)
    } catch { report.current('save') }
  }, [])

  const addDraw = useCallback(async (raw: File, context: DrawContext) => {
    const canvas = await loadCanvas(raw, 64 * 1024 * 1024, 40_000_000)
    const pieces = processStarterImage(canvas, starterTemplate(context.templateId), context.height, context.sampleHeight)
    const outputs = await piecesToOutputs(pieces, context, own)
    const draw: StarterDraw = { ...context, id: crypto.randomUUID(), createdAt: Date.now(), raw, rawName: raw.name, rawUrl: own(URL.createObjectURL(raw)), outputs }
    const next = [...drawsRef.current, draw]
    commit(next)
    setSelection({ draw: next.length - 1, output: 0 })
    void persist(draw)
  }, [commit, own, persist])

  const repair = useCallback(async (target: StarterDraw) => {
    const repaired = repairCutout(await loadCanvas(target.raw, 64 * 1024 * 1024, 40_000_000))
    const pieces = processStarterImage(repaired, starterTemplate(target.templateId), target.height, target.sampleHeight)
    const next = { ...target, outputs: await piecesToOutputs(pieces, target, own) }
    commit(drawsRef.current.map(draw => draw.id === target.id ? next : draw))
    setSelection(current => ({ ...current, output: Math.min(current.output, next.outputs.length - 1) }))
    void persist(next)
  }, [commit, own, persist])

  const restore = useCallback((record: StarterRecord) => {
    const outputs = record.outputs.map(output => ({ blob: output.blob, url: own(URL.createObjectURL(output.blob)), stem: output.name, width: output.width, height: output.height, label: output.label }))
    const draw: StarterDraw = { ...record, rawUrl: own(URL.createObjectURL(record.raw)), outputs }
    const next = [...drawsRef.current.filter(entry => entry.id !== record.id), draw]
    commit(next)
    setSelection({ draw: next.length - 1, output: 0 })
  }, [commit, own])

  const adopt = useCallback(async (record: StarterRecord) => {
    restore(record)
    try {
      await starterRecords.put(record)
      setRecords((await listSharedStarterRecords()).records)
    } catch { report.current('save') }
  }, [restore])

  const clear = useCallback(() => {
    urls.current.splice(0).forEach(url => URL.revokeObjectURL(url))
    commit([])
    setSelection({ draw: 0, output: 0 })
  }, [commit])

  const removeRecord = useCallback(async (record: StarterRecord) => {
    try {
      await removeSharedRecord(record.id)
      setRecords(previous => previous.filter(entry => entry.id !== record.id))
    } catch { report.current('save') }
  }, [])

  const select = useCallback((draw: number, output: number) => setSelection({ draw, output }), [])
  return { draws, selection, select, addDraw, repair, restore, adopt, clear, records, removeRecord }
}
