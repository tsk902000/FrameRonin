import { useEffect, useRef, useState } from 'react'
import { superErase, type SuperEraseOptions } from '../../lib/superEraser'
import { MAX_ERASE_UNDO } from './maxViewerUtils'
import type { EraseHistoryStore } from './useEraseHistory'

export interface MaxResultItem {
  name: string
  file: File
}

/** Receives the edited PNG for `item`; the parent is expected to pass it back as that item's new file. */
export type ReplaceItem<T extends MaxResultItem> = (item: T, file: File) => void | Promise<void>

/**
 * Pixels bound to exactly one item file, with that file's erase history. `pendingFrom` keeps the
 * previous file valid only while the viewer's own save of `file` is in flight.
 */
interface Loaded {
  file: File
  pendingFrom?: File
  image: ImageData
  undo: readonly ImageData[]
  erased?: number
}

interface Problem {
  file: File | undefined
  text: string
}

export interface EditableImage {
  /** Pixels of the current item's file, or null while that file is still decoding (or failed to). */
  image: ImageData | null
  undoCount: number
  /** Pixel count of the last erase on this file, if any. */
  erased: number | null
  saving: boolean
  error: string
  erase: (x: number, y: number, options: SuperEraseOptions) => void
  /** Save a whole new image of the same size (e.g. with eyes added) as one undoable edit. */
  apply: (next: ImageData) => void
  undo: () => void
}

async function decode(file: File): Promise<ImageData> {
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(bitmap, 0, 0)
    return context.getImageData(0, 0, canvas.width, canvas.height)
  } finally { bitmap.close() }
}

async function encode(image: ImageData, name: string): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('PNG')), 'image/png'))
  return new File([blob], name, { type: 'image/png' })
}

/**
 * Decodes `file` whenever it is set and the pixels on hand are not valid for it; a newer file cancels an older decode.
 * With a history store, undo steps saved for exactly these pixels (before a reload) come back with them.
 */
function useDecode(file: File | undefined, valid: boolean, setLoaded: (loaded: Loaded) => void, setProblem: (problem: Problem | null) => void,
  history: EraseHistoryStore | undefined) {
  useEffect(() => {
    if (!file || valid) return
    let cancelled = false
    decode(file).then(async image => {
      const undo = history ? await history.restore(file, image) : []
      if (!cancelled) { setLoaded({ file, image, undo }); setProblem(null) }
    }, cause => { if (!cancelled) setProblem({ file, text: String(cause) }) })
    return () => { cancelled = true }
  }, [file, valid, setLoaded, setProblem, history])
}

/**
 * Decoded pixels and erase / undo for the item on screen. Edits are only accepted for the file they
 * were decoded from, and any outside change of that file (another item, a new cutout, a restore)
 * drops the erase history instead of letting an undo write older pixels over it. With `history`, every saved
 * edit also keeps its undo steps in browser storage, and they come back when the same pixels are shown again.
 */
export function useEditableImage<T extends MaxResultItem>(item: T | undefined, onReplace: ReplaceItem<T> | undefined, failed: string,
  history?: EraseHistoryStore): EditableImage {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const file = item?.file
  const valid = !!loaded && !!file && (loaded.file === file || loaded.pendingFrom === file)
  const latestFile = useRef(file)
  useEffect(() => { latestFile.current = file }, [file])
  useDecode(file, valid, setLoaded, setProblem, history)
  async function save(target: T, before: Loaded, next: Loaded) {
    setLoaded(next)
    setSaving(true)
    setProblem(null)
    try {
      const written = await encode(next.image, target.name)
      // The item was replaced from outside (another item, a new cutout, a restore) while encoding: that change wins.
      if (latestFile.current !== target.file) {
        setLoaded(current => current === next ? before : current)
        return
      }
      const pending: Loaded = { ...next, file: written, pendingFrom: target.file }
      setLoaded(current => current === next ? pending : current)
      await onReplace?.(target, written)
      setLoaded(current => current === pending ? { ...pending, pendingFrom: undefined } : current)
      // Only the item still on screen keeps its history; another item shown meanwhile has its own.
      if (latestFile.current === target.file || latestFile.current === written) history?.persist(written, next.image, next.undo)
    } catch (cause) {
      setLoaded(current => current?.image === next.image ? before : current)
      setProblem({ file: target.file, text: failed + ': ' + String(cause) })
    } finally { setSaving(false) }
  }
  function erase(x: number, y: number, options: SuperEraseOptions) {
    if (!valid || saving || !item) return
    const result = superErase(loaded.image, x, y, options)
    if (!result?.erased) return
    void save(item, loaded, { file: item.file, image: result.image, undo: [...loaded.undo.slice(1 - MAX_ERASE_UNDO), loaded.image], erased: result.erased })
  }
  function apply(next: ImageData) {
    if (!valid || saving || !item || next.width !== loaded.image.width || next.height !== loaded.image.height) return
    void save(item, loaded, { file: item.file, image: next, undo: [...loaded.undo.slice(1 - MAX_ERASE_UNDO), loaded.image] })
  }
  function undo() {
    if (!valid || saving || !item || !loaded.undo.length) return
    void save(item, loaded, { file: item.file, image: loaded.undo[loaded.undo.length - 1]!, undo: loaded.undo.slice(0, -1) })
  }
  return {
    image: valid ? loaded.image : null,
    undoCount: valid ? loaded.undo.length : 0,
    erased: valid ? loaded.erased ?? null : null,
    saving,
    error: problem && problem.file === file ? problem.text : '',
    erase,
    apply,
    undo,
  }
}
