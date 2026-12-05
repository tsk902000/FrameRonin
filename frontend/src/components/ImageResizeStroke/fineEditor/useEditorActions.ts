import { useState } from 'react'
import {
  activeLayer, addLayer, insertLayer, mergeAll, moveActiveLayer, removeActiveLayer, setActive, setActivePixels, setVisible,
  type EditorDoc,
} from '../../../lib/fineEditor/document'
import {
  alphaBinary, darken, fillLayer, flipH, flipV, grayscale, invert, lighten, paletteOf, quantizeLayer, replaceColor, rotate180, strokeLayer,
} from '../../../lib/fineEditor/layerOps'
import { cleanEdges, hexToRgba } from '../../../lib/fineEditor/raster'
import { clampOffset, clearSelected, extractSelected, moveSelected, selectionFromAlpha, type Selection } from '../../../lib/fineEditor/selection'
import { fill } from '../../pixelTools/fillCopy'
import type { LayerOp } from './FineEditorActions'
import type { LayerActions } from './FineEditorLayersPanel'
import type { SelectionActions } from './FineEditorToolbar'
import type { FineEditorCopy } from './fineEditorCopy'
import type { Tool, ToolSettings } from './types'

export interface EditorActionDeps {
  doc: EditorDoc | null
  apply: (change: (doc: EditorDoc) => EditorDoc | null) => void
  settings: ToolSettings
  selection: Selection | null
  setSelection: (selection: Selection | null) => void
  setTool: (tool: Tool) => void
  c: FineEditorCopy
}

export interface EditorActionsApi {
  layerOp: (op: LayerOp) => void
  quantize: (colors: number) => void
  stroke: (kind: 'outer' | 'inner', width: number, hex: string) => void
  paletteOpen: boolean
  openPalette: () => void
  closePalette: () => void
  paletteOf: (image: ImageData, limit: number) => number[]
  replaceColor: (from: number, hex: string) => void
  copy: () => boolean
  paste: () => boolean
  removeSelection: () => boolean
  nudge: (dx: number, dy: number) => boolean
  selectionActions: SelectionActions
  layerActions: LayerActions
}

const LAYER_OPS: Record<Exclude<LayerOp, 'fillLayer'>, (image: ImageData) => ImageData> = {
  flipH, flipV, rotate180, grayscale, invert, edgeCleanup: cleanEdges,
  alphaBinary: (image) => alphaBinary(image), lighten: (image) => lighten(image), darken: (image) => darken(image),
}

/** Active-layer operations, clipboard / selection commands and layer stacking actions; all go through undoable `apply`. */
export function useEditorActions({ doc, apply, settings, selection, setSelection, setTool, c }: EditorActionDeps): EditorActionsApi {
  const [clipboard, setClipboard] = useState<ImageData | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const namer = (n: number) => fill(c.layerName, { n })
  const onActive = (fn: (pixels: ImageData) => ImageData | null) => apply((d) => {
    const layer = activeLayer(d)
    if (!layer.visible) return null
    const next = fn(layer.pixels)
    return next && next !== layer.pixels ? setActivePixels(d, next) : null
  })
  /** Edits are blocked on a hidden active layer so pixels never change where the user cannot see them. */
  const editable = !!doc && activeLayer(doc).visible

  const layerOp = (op: LayerOp) => onActive((pixels) => (op === 'fillLayer' ? fillLayer(pixels, hexToRgba(settings.color)) : LAYER_OPS[op](pixels)))

  const copy = () => {
    if (!doc || !selection) return false
    setClipboard(extractSelected(activeLayer(doc).pixels, selection))
    return true
  }
  const paste = () => {
    if (!doc || !clipboard || clipboard.width !== doc.width || clipboard.height !== doc.height) return false
    apply((d) => insertLayer(d, clipboard, namer))
    setSelection(selectionFromAlpha(clipboard))
    setTool('selectMove')
    return true
  }
  const removeSelection = () => {
    if (!selection) return false
    onActive((pixels) => clearSelected(pixels, selection))
    return true
  }
  const toLayer = () => {
    if (!doc || !selection || !editable) return
    const pixels = activeLayer(doc).pixels
    apply((d) => insertLayer(setActivePixels(d, clearSelected(pixels, selection)), extractSelected(pixels, selection), namer))
  }
  const nudge = (dx: number, dy: number) => {
    if (!doc || !selection) return false
    if (!editable) return true
    const step = clampOffset(selection, dx, dy)
    if (!step.dx && !step.dy) return true
    const moved = moveSelected(activeLayer(doc).pixels, selection, step.dx, step.dy)
    apply((d) => setActivePixels(d, moved.image))
    setSelection(moved.selection)
    return true
  }

  const layerActions: LayerActions = {
    select: (id) => apply((d) => setActive(d, id)),
    toggle: (id) => apply((d) => setVisible(d, id, !d.layers.find((l) => l.id === id)?.visible)),
    add: () => apply((d) => addLayer(d, false, namer)),
    duplicate: () => apply((d) => addLayer(d, true, namer)),
    up: () => apply((d) => moveActiveLayer(d, 1)),
    down: () => apply((d) => moveActiveLayer(d, -1)),
    remove: () => apply((d) => removeActiveLayer(d)),
    mergeAll: () => apply((d) => mergeAll(d, c.baseLayer)),
  }

  return {
    layerOp,
    quantize: (colors) => onActive((pixels) => quantizeLayer(pixels, colors)),
    stroke: (kind, width, hex) => onActive((pixels) => strokeLayer(pixels, kind, width, hexToRgba(hex))),
    paletteOpen,
    openPalette: () => setPaletteOpen(true),
    closePalette: () => setPaletteOpen(false),
    paletteOf,
    replaceColor: (from, hex) => onActive((pixels) => replaceColor(pixels, from, hexToRgba(hex))),
    copy, paste, removeSelection, nudge,
    selectionActions: { ready: !!selection, editable, canPaste: !!clipboard, copy, paste, remove: removeSelection, clear: () => setSelection(null), toLayer },
    layerActions,
  }
}
