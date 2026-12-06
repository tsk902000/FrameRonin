import { useCallback, useEffect, useRef, useState } from 'react'
import { App, Button, ColorPicker, Space, Typography } from 'antd'
import { CheckOutlined, DeleteOutlined, DownloadOutlined, InboxOutlined, RedoOutlined, UndoOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import { useImageStash } from '../../stash/context'
import { downloadBlob, encodePng } from '../../lib/imageFileInput'
import { activeLayer, expandCanvas, flatten, setActivePixels } from '../../lib/fineEditor/document'
import { fitsImage, type Selection } from '../../lib/fineEditor/selection'
import { superErase } from '../../lib/superEraser'
import { fill } from '../pixelTools/fillCopy'
import { drawDoc, type LiveLayer } from './fineEditor/renderDoc'
import FineEditorToolbar from './fineEditor/FineEditorToolbar'
import FineEditorActions from './fineEditor/FineEditorActions'
import FineEditorLayersPanel from './fineEditor/FineEditorLayersPanel'
import FineEditorOverlay from './fineEditor/FineEditorOverlay'
import PaletteIndexModal from './fineEditor/PaletteIndexModal'
import StylePaletteModal from './fineEditor/StylePaletteModal'
import { fineEditorCopy } from './fineEditor/fineEditorCopy'
import { useEditorDocument } from './fineEditor/useEditorDocument'
import { useViewport } from './fineEditor/useViewport'
import { usePointerTools } from './fineEditor/usePointerTools'
import { useEditorShortcuts } from './fineEditor/useEditorShortcuts'
import { useEditorActions } from './fineEditor/useEditorActions'
import type { Tool, ToolSettings } from './fineEditor/types'

const { Text } = Typography
const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'
const PALETTE_LIMIT = 256
const DEFAULT_SETTINGS: ToolSettings = {
  color: '#000000', brushSize: 4, eraserSize: 8, tolerance: 30, wholeImage: false, fillTolerance: 0, filledShape: false, selectionShape: 'rectangle',
}

interface ImageFineEditorProps {
  imageUrl: string
  onExport?: (blob: Blob) => void
  /** Shows a primary button that hands the edited PNG back to the host instead of downloading it. */
  onApply?: (blob: Blob) => void | Promise<void>
  applyLabel?: string
}

function cursorFor(tool: Tool, panning: boolean, size: number): string {
  if (panning) return 'grabbing'
  if (tool === 'pan') return 'grab'
  if (tool !== 'brush' && tool !== 'eraser') return 'crosshair'
  const d = Math.min(128, Math.max(4, Math.ceil(size)))
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${d}" height="${d}"><circle cx="${d / 2}" cy="${d / 2}" r="${d / 2 - 1}" fill="none" stroke="#333" stroke-width="1.5"/></svg>`
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}") ${d / 2} ${d / 2}, crosshair`
}

/** Layered pixel editor: drawing tools, selections, layer actions, view controls and undo / redo. */
export default function ImageFineEditor({ imageUrl, onExport, onApply, applyLabel }: ImageFineEditorProps) {
  const { t, lang } = useLanguage()
  const c = fineEditorCopy[lang]
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  const editor = useEditorDocument(imageUrl, c.baseLayer)
  const { doc } = editor
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const spaceHeld = useRef(false)
  const { containerRef: stageRef, view, fit, zoomBy, panBy, toImage, centre } = useViewport(doc?.width ?? 0, doc?.height ?? 0)
  const [tool, setToolState] = useState<Tool>('eraser')
  const [settings, setSettings] = useState<ToolSettings>(DEFAULT_SETTINGS)
  const [storedSelection, setSelection] = useState<Selection | null>(null)
  // Selections are not part of the undo history; one made for another canvas size (e.g. before an undone expand) is dropped.
  const selection = storedSelection && doc && fitsImage(storedSelection, doc) ? storedSelection : null
  const [grid, setGrid] = useState(false)
  const [bg, setBg] = useState<{ on: boolean; color: string }>({ on: false, color: '#22c55e' })
  const [styleOpen, setStyleOpen] = useState(false)
  const patchSettings = useCallback((patch: Partial<ToolSettings>) => setSettings((s) => ({ ...s, ...patch })), [])

  const redraw = useCallback((live: LiveLayer | null) => {
    if (canvasRef.current && doc) drawDoc(canvasRef.current, doc, live)
  }, [doc])
  useEffect(() => redraw(null), [redraw])

  const pointer = usePointerTools({
    doc, apply: editor.apply, tool, settings, toImage, panBy, selection, setSelection, redraw, spaceHeld,
    onPickColor: (hex) => {
      patchSettings({ color: hex })
      setToolState('brush')
    },
  })

  const setTool = (next: Tool) => {
    if (next !== 'selectMove') {
      setSelection(null)
      pointer.cancelPolygon()
    }
    setToolState(next)
  }

  const actions = useEditorActions({ doc, apply: editor.apply, settings, selection, setSelection, setTool, c })
  // Undo / redo / reset restore pixels but not selections, so a selection outline would no longer match the layer.
  const undo = () => {
    setSelection(null)
    editor.undo()
  }
  const redo = () => {
    setSelection(null)
    editor.redo()
  }

  useEditorShortcuts(!!doc, {
    setTool,
    resize: (delta) => patchSettings(tool === 'eraser'
      ? { eraserSize: Math.min(64, Math.max(1, settings.eraserSize + delta)) }
      : { brushSize: Math.min(32, Math.max(1, settings.brushSize + delta)) }),
    undo,
    redo,
    copy: actions.copy,
    paste: actions.paste,
    removeSelection: actions.removeSelection,
    escape: () => {
      if (pointer.polygon.length) pointer.cancelPolygon()
      else if (selection) setSelection(null)
      else return false
      return true
    },
    enter: () => {
      if (!pointer.polygon.length) return false
      pointer.closePolygon()
      return true
    },
    nudge: (dx, dy) => (tool === 'selectMove' ? actions.nudge(dx, dy) : false),
    pan: panBy,
  }, spaceHeld, stageRef)

  const crosshairCutout = () => {
    if (!doc) return
    const p = centre()
    const layer = activeLayer(doc)
    const result = superErase(layer.pixels, p.x, p.y, { tolerance: settings.tolerance, wholeImage: settings.wholeImage })
    if (result) editor.apply((d) => (d.activeId === layer.id ? setActivePixels(d, result.image) : null))
  }
  // The style palette matched a specific layer; apply only while that layer is still active, visible and the same size.
  const applyStylePalette = (image: ImageData, layerId: string) => editor.apply((d) => {
    const layer = activeLayer(d)
    const fits = layer.id === layerId && layer.visible && layer.pixels.width === image.width && layer.pixels.height === image.height
    return fits ? setActivePixels(d, image) : null
  })

  const exportBlob = async (): Promise<Blob | null> => (doc ? encodePng(flatten(doc)) : null)
  const palette = actions.paletteOpen && doc ? actions.paletteOf(activeLayer(doc).pixels, PALETTE_LIMIT) : []

  if (editor.failed) return <div style={{ padding: 48, textAlign: 'center', color: '#c41e3a' }}>{t('imgFineEditorLoadError')}</div>

  const editable = !!doc && activeLayer(doc).visible
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }} data-testid="fine-editor">
      <FineEditorToolbar tool={tool} onTool={setTool} settings={settings} onSettings={patchSettings} c={c} selection={actions.selectionActions} />
      <FineEditorActions editable={editable} grid={grid} onOp={actions.layerOp} onQuantize={actions.quantize} onPalette={actions.openPalette}
        onStylePalette={() => setStyleOpen(true)} onStroke={actions.stroke} onZoom={(f) => zoomBy(f)} onFit={fit} onGrid={() => setGrid((g) => !g)}
        onExpand={() => { setSelection(null); editor.apply((d) => expandCanvas(d)) }} onCrosshair={crosshairCutout} c={c} />
      <Space wrap>
        <Button size="small" icon={<UndoOutlined />} disabled={!editor.canUndo} onClick={undo}>{c.undo}</Button>
        <Button size="small" icon={<RedoOutlined />} disabled={!editor.canRedo} onClick={redo}>{c.redo}</Button>
        <Button size="small" icon={<DeleteOutlined />} onClick={() => { setSelection(null); editor.reset() }}>{t('imgFineEditorReset')}</Button>
        <Button size="small" type={bg.on ? 'primary' : 'default'} onClick={() => setBg((b) => ({ ...b, on: !b.on }))}>{bg.on ? t('imgFineEditorBgOn') : t('imgFineEditorBgOff')}</Button>
        {bg.on && <ColorPicker size="small" value={bg.color} onChange={(_: unknown, hex: string) => setBg((b) => ({ ...b, color: hex || '#ffffff' }))} showText />}
        {onApply && <Button type="primary" icon={<CheckOutlined />} disabled={!doc} onClick={async () => {
          const blob = await exportBlob()
          if (blob) await onApply(blob)
        }}>{applyLabel}</Button>}
        <Button type={onApply ? 'default' : 'primary'} icon={<DownloadOutlined />} disabled={!doc} onClick={async () => {
          const blob = await exportBlob()
          if (!blob) return
          onExport?.(blob)
          downloadBlob(blob, 'fine-edited.png')
        }}>{t('imgDownload')}</Button>
        <Button icon={<InboxOutlined />} disabled={!doc} onClick={async () => {
          const blob = await exportBlob()
          if (!blob) return
          addImage(URL.createObjectURL(blob), 'fine-edited.png')
          message.success(t('imgFineEditorSendToStashSuccess'))
        }}>{t('imgFineEditorSendToStash')}</Button>
      </Space>
      {doc?.bounds && <Text type="secondary" data-testid="fine-editor-bounds-hint">{fill(c.boundsHint, { w: doc.bounds.width, h: doc.bounds.height })} · {doc.width}×{doc.height}</Text>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div ref={stageRef} data-testid="fine-editor-stage" {...pointer.handlers} onContextMenu={(e) => e.preventDefault()} tabIndex={0}
          style={{
            flex: '1 1 480px', minWidth: 0, height: 480, position: 'relative', overflow: 'hidden', borderRadius: 8, border: '1px solid #9a8b78',
            background: CHECKER, touchAction: 'none', cursor: cursorFor(tool, pointer.panning, (tool === 'eraser' ? settings.eraserSize : settings.brushSize) * view.scale),
          }}>
          {!doc && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#888' }}>{t('imgFineEditorLoading')}</div>}
          {doc && bg.on && <div style={{ position: 'absolute', left: view.x, top: view.y, width: doc.width * view.scale, height: doc.height * view.scale, background: bg.color, pointerEvents: 'none' }} />}
          <canvas ref={canvasRef} data-testid="fine-editor-canvas" style={{
            position: 'absolute', left: view.x, top: view.y, imageRendering: 'pixelated', pointerEvents: 'none',
            width: doc ? doc.width * view.scale : 0, height: doc ? doc.height * view.scale : 0,
          }} />
          {doc && <FineEditorOverlay width={doc.width} height={doc.height} view={view} grid={grid} bounds={doc.bounds}
            selection={selection} preview={pointer.preview} crosshair={tool === 'superEraser'} />}
        </div>
        {doc && <FineEditorLayersPanel doc={doc} actions={actions.layerActions} c={c} />}
      </div>
      <Text type="secondary" style={{ fontSize: 12, lineHeight: 1.5 }}>{c.shortcuts}</Text>
      <PaletteIndexModal open={actions.paletteOpen} palette={palette.slice(0, PALETTE_LIMIT)} overflow={palette.length > PALETTE_LIMIT}
        onReplace={actions.replaceColor} onClose={actions.closePalette} c={c} />
      <StylePaletteModal open={styleOpen && editable} layer={doc ? activeLayer(doc) : null} lang={lang}
        onApply={applyStylePalette} onClose={() => setStyleOpen(false)} />
    </div>
  )
}
