import { useMemo, useRef, useState } from 'react'
import { fileFingerprint, readEraseHistory, saveEraseHistory } from '../../lib/maxEraseHistory'

/** What the editable image needs to keep its undo steps across reloads. */
export interface EraseHistoryStore {
  /** The saved undo steps (oldest first) when they were made on exactly this image file, otherwise none. */
  restore: (file: Blob, image: ImageData) => Promise<ImageData[]>
  /** Saves the steps behind the saved image `file` (latest call wins); failures are reported through `failed`. */
  persist: (file: Blob, image: ImageData, undo: readonly ImageData[]) => void
}

export interface EraseHistory {
  store: EraseHistoryStore | undefined
  /** Reading or saving the history in browser storage failed (the in-memory history still works). */
  failed: boolean
}

async function encodePng(image: ImageData): Promise<Blob> {
  const canvas = new OffscreenCanvas(image.width, image.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('CANVAS_UNAVAILABLE')
  context.putImageData(image, 0, 0)
  return canvas.convertToBlob({ type: 'image/png' })
}

async function decodePng(blob: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('CANVAS_UNAVAILABLE')
    context.drawImage(bitmap, 0, 0)
    return context.getImageData(0, 0, bitmap.width, bitmap.height)
  } finally { bitmap.close() }
}

/** Reads the saved steps for the image in `file`; a history made on another file, or with a step of another size, is ignored. */
async function restoreSteps(file: Blob, image: ImageData): Promise<ImageData[]> {
  const record = await readEraseHistory()
  if (!record || record.width !== image.width || record.height !== image.height || record.head !== await fileFingerprint(file)) return []
  const steps = await Promise.all(record.steps.map(decodePng))
  return steps.every(step => step.width === image.width && step.height === image.height) ? steps : []
}

/**
 * Keeps the One Image Max erase history in IndexedDB (bounded to the viewer's 20 steps and a byte budget) when
 * `enabled`. Steps are encoded once each and saves run one after another, so the newest history is what stays.
 */
export function useEraseHistory(enabled: boolean): EraseHistory {
  const [failed, setFailed] = useState(false)
  const encoded = useRef(new WeakMap<ImageData, Promise<Blob>>())
  const queue = useRef<Promise<void>>(Promise.resolve())
  const store = useMemo<EraseHistoryStore | undefined>(() => {
    if (!enabled) return undefined
    const encode = (step: ImageData) => {
      const known = encoded.current.get(step)
      if (known) return known
      const pending = encodePng(step)
      encoded.current.set(step, pending)
      // A failed encode is not kept, so the next save tries that step again.
      pending.catch(() => encoded.current.delete(step))
      return pending
    }
    return {
      restore: (file, image) => restoreSteps(file, image).catch(() => { setFailed(true); return [] }),
      persist: (file, image, undo) => {
        const steps = [...undo]
        queue.current = queue.current
          .then(async () => {
            const head = { fingerprint: await fileFingerprint(file), width: image.width, height: image.height }
            await saveEraseHistory(head, await Promise.all(steps.map(encode)))
          })
          .then(() => setFailed(false), () => setFailed(true))
      },
    }
  }, [enabled])
  return { store, failed }
}
