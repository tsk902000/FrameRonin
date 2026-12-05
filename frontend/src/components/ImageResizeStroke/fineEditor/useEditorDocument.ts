import { useCallback, useEffect, useRef, useState } from 'react'
import { createDoc, type EditorDoc } from '../../../lib/fineEditor/document'
import { emptyHistory, record, redo as redoStep, undo as undoStep, type History } from '../../../lib/fineEditor/history'

interface DocState {
  url: string
  doc: EditorDoc | null
  original: ImageData | null
  history: History<EditorDoc>
  failed: boolean
}

export interface EditorDocumentApi {
  doc: EditorDoc | null
  failed: boolean
  canUndo: boolean
  canRedo: boolean
  /** Applies a pure change; returning null or the same document records nothing. */
  apply: (change: (doc: EditorDoc) => EditorDoc | null) => void
  undo: () => void
  redo: () => void
  reset: () => void
}

function loadPixels(url: string): Promise<ImageData> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth || img.width
      canvas.height = img.naturalHeight || img.height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx || !canvas.width || !canvas.height) {
        reject(new Error('decode'))
        return
      }
      ctx.drawImage(img, 0, 0)
      resolve(ctx.getImageData(0, 0, canvas.width, canvas.height))
    }
    img.onerror = () => reject(new Error('load'))
    img.src = url
  })
}

/** Loads the image into a layer document and keeps an undo / redo history of document snapshots. */
export function useEditorDocument(imageUrl: string, baseName: string): EditorDocumentApi {
  const [state, setState] = useState<DocState>({ url: '', doc: null, original: null, history: emptyHistory(), failed: false })
  const nameRef = useRef(baseName)
  useEffect(() => { nameRef.current = baseName })

  useEffect(() => {
    let cancelled = false
    loadPixels(imageUrl).then(
      (pixels) => { if (!cancelled) setState({ url: imageUrl, doc: createDoc(pixels, nameRef.current), original: pixels, history: emptyHistory(), failed: false }) },
      () => { if (!cancelled) setState({ url: imageUrl, doc: null, original: null, history: emptyHistory(), failed: true }) },
    )
    return () => { cancelled = true }
  }, [imageUrl])

  const apply = useCallback((change: (doc: EditorDoc) => EditorDoc | null) => {
    setState((s) => {
      if (!s.doc) return s
      const next = change(s.doc)
      return !next || next === s.doc ? s : { ...s, doc: next, history: record(s.history, s.doc) }
    })
  }, [])

  const undo = useCallback(() => setState((s) => {
    const step = s.doc ? undoStep(s.history, s.doc) : null
    return step ? { ...s, doc: step.value, history: step.history } : s
  }), [])

  const redo = useCallback(() => setState((s) => {
    const step = s.doc ? redoStep(s.history, s.doc) : null
    return step ? { ...s, doc: step.value, history: step.history } : s
  }), [])

  const reset = useCallback(() => {
    const name = nameRef.current
    setState((s) => (s.doc && s.original ? { ...s, doc: createDoc(s.original, name), history: record(s.history, s.doc) } : s))
  }, [])

  const current = state.url === imageUrl
  return {
    doc: current ? state.doc : null,
    failed: current && state.failed,
    canUndo: current && state.history.past.length > 0,
    canRedo: current && state.history.future.length > 0,
    apply, undo, redo, reset,
  }
}
