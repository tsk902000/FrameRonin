import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from 'react'
import { UploadOutlined } from '@ant-design/icons'
import { Button, Modal, message, Typography } from 'antd'
import MapStitchLayers from './MapStitchLayers'
import MapBeginnerWizard from './mapStitch/MapBeginnerWizard'
import MapGodotExportModal, { type GodotExportOptions, type GodotExportOutcome } from './mapStitch/MapGodotExportModal'
import MapLayerPanel from './mapStitch/MapLayerPanel'
import MapQueueModal from './mapStitch/MapQueueModal'
import MapRegionOverlay from './mapStitch/MapRegionOverlay'
import MapStitchFileInputs from './mapStitch/MapStitchFileInputs'
import MapStitch2Tools, { type MapStitchVersion } from './mapStitch/MapStitch2Tools'
import MapStitchFloatActions from './mapStitch/MapStitchFloatActions'
import MapStitchToolbar from './mapStitch/MapStitchToolbar'
import MapTileFrame from './mapStitch/MapTileFrame'
import { MapHelpModal, MapJpgModal, type JpgOutcome } from './mapStitch/MapStitchDialogs'
import { fill, mapStitchCopy } from './mapStitch/copy'
import { keyBelongsElsewhere } from './mapStitch/keyTargets'
import { exportGodotPackage, exportUnityPackage, jpgReplacements, stitchedRegionMap } from './mapStitch/stitchIo'
import { useStitchAutosave } from './mapStitch/useStitchAutosave'
import { useStitchDownloads } from './mapStitch/useStitchDownloads'
import { useStitchIo } from './mapStitch/useStitchIo'
import { useStitchPrefs } from './mapStitch/useStitchPrefs'
import { useStitchProject } from './mapStitch/useStitchProject'
import { RING_TILE_LIMIT, useStitchQueue } from './mapStitch/useStitchQueue'
import { LayoutGuidePreview } from './mapStitch/LayoutCanvas'
import MapExpansionPlanner from './mapStitch/MapExpansionPlanner'
import { planningCopy } from './mapStitch/planningCopy'
import { singleTileReferences, useExpansionGuides } from './mapStitch/useExpansionGuides'
import { useTileLayers } from './mapStitch/useTileLayers'
import './mapStitch/mapStitch.css'
import { mapViewLabels, type MapView } from '../lib/mapView'
import type { RegionMap } from '../lib/mapRegionLayers'
import { useAgentImageGenerator, useAgentImageSession } from '../agentImage/context'
import { useBridgeConcurrency } from '../agentImage/bridgeConcurrency'
import { useLanguage } from '../i18n/context'
import { detectAndRemoveGeminiWatermark } from '../lib/geminiWatermarkDetect'
import { CENTER_KEY, CENTER_TILE, decodedImageBytes, downloadBlob, formatBytes, getBaseName, loadImageFile, safeFilename, tileKey, type LoadedImage, type Tile, type TileKey } from '../lib/mapStitchCore'
import { createTileTemplate, featherFor, layerImageFor, orderedTiles, splitCutouts, tileName, type StitchModel } from '../lib/mapStitchExport'
import { expansionTilesFrom, isOutwardExpansionTile, labelForTile, tilesRecord, toneForTile } from '../lib/mapStitchLayout'
import { styleDescriptionLine, styleReferenceSheet } from '../lib/mapStitchQueue'
import type { StitchRegionKind, StitchRegionTool } from '../lib/mapStitchRegions'
import { tilePixelBox } from '../lib/mapStitchState'
import { findMapStyle, styleSentence, type MapAspect } from '../lib/mapStylePresets'
import { defaultLayerPrompts, fitImageFile, type StitchLayer } from '../lib/mapTileLayers'

const { Text, Title } = Typography

const MAX_IMAGE_MB = 30
const MIN_ZOOM = 0.05
const MAX_ZOOM = 8
const WHEEL_ZOOM_SENSITIVITY = 0.0015
const GENERATE_STITCH_URL = 'https://gemini.google.com/gem/1lJTnukifhxITzO7l084Icn3Q_ctIID9g?usp=sharing'

type Dialog = 'beginner' | 'custom' | 'godot' | 'jpg' | 'help' | null

function clampZoom(value: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value))
}

function emptyModel(source: LoadedImage, tiles: Record<TileKey, Tile>): StitchModel {
  return { source, tiles, uploads: {}, layers: {}, feathers: {}, regions: {}, order: {}, hidden: {}, replacePixel: {} }
}

function validImageFile(file: File): boolean {
  if (!file.type.startsWith('image/')) {
    message.error('请选择图片文件')
    return false
  }
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
    message.error(`图片不能超过 ${MAX_IMAGE_MB}MB`)
    return false
  }
  return true
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

interface Props {
  onBack: () => void
  /** 2 opens Map Stitch 2.0: local cache, remembered settings, custom generation, region display and canvas tools. */
  version?: MapStitchVersion
  /** Switch between 1.0 and 2.0 in place; the open map stays. */
  onSwitchVersion?: (version: MapStitchVersion) => void
}

export default function MapStitch({ onBack, version = 1, onSwitchVersion }: Props) {
  const { t, lang } = useLanguage()
  const copy = mapStitchCopy[lang]
  const project = useStitchProject()
  const { view, setView, source, tiles, uploads, selectedKey, setSelectedKey } = project
  const [layerCopy, setLayerCopy] = useState<RegionMap | null>(null)
  const [layersOpen, setLayersOpen] = useState(false)
  const [copying, setCopying] = useState(false)
  const { openGenerator } = useAgentImageGenerator()
  const { connection, provider, setProvider } = useAgentImageSession()
  const [queueOpen, setQueueOpen] = useState(false)
  const generationRequest = useRef(0)
  const [processingKey, setProcessingKey] = useState<TileKey | null>(null)
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight })
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [hidePreviewBorders, setHidePreviewBorders] = useState(false)
  const [pendingUpload, setPendingUpload] = useState<{ key: TileKey; layer: StitchLayer } | null>(null)
  const [activeLayer, setActiveLayer] = useState<StitchLayer>('overall')
  const [layerPrompts, setLayerPrompts] = useState(() => defaultLayerPrompts(lang))
  const [aspect, setAspect] = useState<MapAspect>('16:9')
  const [drawing, setDrawing] = useState(false)
  const [regionKind, setRegionKind] = useState<StitchRegionKind>('collision')
  const [regionTool, setRegionTool] = useState<StitchRegionTool>('rect')
  const [regionDelete, setRegionDelete] = useState(false)
  const [cardsHidden, setCardsHidden] = useState(false)
  const [showRegions, setShowRegions] = useState(true)
  const v2 = version === 2
  const [panMode, setPanMode] = useState(false)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [godotFailure, setGodotFailure] = useState('')
  const [quickExporting, setQuickExporting] = useState(false)
  const sourceInputRef = useRef<HTMLInputElement>(null)
  const tileInputRef = useRef<HTMLInputElement>(null)
  const godotInputRef = useRef<HTMLInputElement>(null)
  const settingsInputRef = useRef<HTMLInputElement>(null)
  const appendInputRef = useRef<HTMLInputElement>(null)
  const stateInputRef = useRef<HTMLInputElement>(null)
  const panDragRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null)

  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Esc deselects the tile (and so leaves append mode) unless a field, modal or region drawing owns the key.
  const modalOpen = dialog !== null || queueOpen
  useEffect(() => {
    if (!selectedKey || drawing || modalOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !keyBelongsElsewhere(event)) setSelectedKey(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedKey, drawing, modalOpen, setSelectedKey])

  const horizontalOverlapRatio = project.horizontalOverlapPercent / 100
  const verticalOverlapRatio = project.verticalOverlapPercent / 100
  const allTiles = useMemo(() => orderedTiles(tiles, project.order), [tiles, project.order])
  const initialTilesForSplit = useMemo(
    () => expansionTilesFrom(CENTER_TILE, project.expandSplit, horizontalOverlapRatio, verticalOverlapRatio),
    [project.expandSplit, horizontalOverlapRatio, verticalOverlapRatio],
  )
  const connected = Boolean(connection.agents?.[provider]) && Boolean(connection.token.trim())
  const bridgeLimit = useBridgeConcurrency(connection.token, connected)
  const pipeline = useTileLayers(
    { overallFor: project.overallFor, filledKeys: () => allTiles.map(tile => tileKey(tile.x, tile.y)).filter(key => project.overallFor(key)) },
    { provider, token: connection.token, view, prompts: layerPrompts, copy },
  )
  const model = useMemo<StitchModel | null>(() => (source ? {
    source, tiles, uploads, layers: pipeline.layers, feathers: project.feathers, regions: project.regions,
    order: project.order, hidden: project.hidden, replacePixel: project.replacePixel,
  } : null), [source, tiles, uploads, pipeline.layers, project.feathers, project.regions, project.order, project.hidden, project.replacePixel])
  const memoryImages = [source, ...Object.values(uploads), ...Object.values(pipeline.layers).flatMap(layers => Object.values(layers ?? {}))]
  const memory = decodedImageBytes(memoryImages)
  const planning = planningCopy[lang]
  const guides = useExpansionGuides(model, planning)
  const queue = useStitchQueue({
    getModel: () => model, tiles, uploads, view, provider, token: connection.token,
    overlap: { horizontal: horizontalOverlapRatio, vertical: verticalOverlapRatio }, onTile: project.addGeneratedTile,
    memoryBytes: finished => decodedImageBytes([...memoryImages, ...finished]).bytes, messages: copy,
    guideFor: guides.guideFor, onFrames: frames => project.setTiles(prev => ({ ...tilesRecord(frames), ...prev })), planning,
  })
  const busy = queue.running || pipeline.running

  const stage = useMemo(() => {
    if (!source) return null
    const minX = Math.min(...allTiles.map((tile) => tile.x)), maxX = Math.max(...allTiles.map((tile) => tile.x + tile.w))
    const minY = Math.min(...allTiles.map((tile) => tile.y)), maxY = Math.max(...allTiles.map((tile) => tile.y + tile.h))
    return { stageW: (maxX - minX) * source.width, stageH: (maxY - minY) * source.height, scale: zoom, unitW: source.width, unitH: source.height, minX, minY }
  }, [source, allTiles, zoom])

  const selectedTile = selectedKey === CENTER_KEY ? CENTER_TILE : selectedKey ? tiles[selectedKey] : undefined
  const selectedHasOverall = Boolean(selectedKey && project.overallFor(selectedKey))

  const previewMask = (tile: Tile) => {
    if (!model) return undefined
    const holes = splitCutouts(model, tile, true)
    if (!holes.length) return undefined
    const width = Math.round(tile.w * model.source.width), height = Math.round(tile.h * model.source.height)
    const cutouts = holes.map(r => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`).join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><defs><mask id="m"><rect width="100%" height="100%" fill="white"/>${cutouts}</mask></defs><rect width="100%" height="100%" mask="url(#m)"/></svg>`
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
  }

  const fitZoom = (image: LoadedImage, layoutTiles: readonly Tile[]) => {
    const all = [CENTER_TILE, ...layoutTiles]
    const stageW = (Math.max(...all.map(tile => tile.x + tile.w)) - Math.min(...all.map(tile => tile.x))) * image.width
    const stageH = (Math.max(...all.map(tile => tile.y + tile.h)) - Math.min(...all.map(tile => tile.y))) * image.height
    return Math.min(1, Math.max(320, viewport.width - 48) / stageW, Math.max(320, viewport.height - 160) / stageH)
  }

  const io = useStitchIo({
    copy, model, project, pipeline, queue, provider, setProvider, layerCopy, setLayerCopy, anchorTile: selectedTile, fitZoom, clampZoom,
    ui: {
      pan, zoom, hidePreviewBorders, activeLayer, layerPrompts, aspect, setPan, setZoom, setHidePreviewBorders, setActiveLayer, setLayerPrompts, setAspect,
      resetEditing: () => { setProcessingKey(null); setPendingUpload(null); setDrawing(false) },
    },
  })
  useStitchPrefs(v2, io.currentSettings(), next => io.applySettings(next, false))
  const autosave = useStitchAutosave({ active: v2, model, view, extras: io.stateExtras(), layerCopy, restore: io.applyLoadedState, copy })

  const fitMap = () => {
    if (!source) return
    setPan({ x: 0, y: 0 })
    setZoom(fitZoom(source, Object.values(tiles)))
  }

  /** "Clear all images" (confirmed in the toolbar): an empty workspace, which the 2.0 cache then forgets too. */
  const clearWorkspace = () => {
    project.clearAll()
    pipeline.replaceAll({})
    setLayerCopy(null)
    setProcessingKey(null); setPendingUpload(null); setDrawing(false)
    setPan({ x: 0, y: 0 })
    setZoom(1)
    void autosave.forget()
    message.success(copy.clearedAll)
  }

  const selectSource = async (file: File | null, nextView?: MapView): Promise<boolean> => {
    if (!file || !validImageFile(file)) return false
    try {
      const loaded = await loadImageFile(file)
      setLayerCopy(null)
      project.startWithSource(loaded, initialTilesForSplit)
      pipeline.replaceAll({})
      if (nextView) setView(nextView)
      setPan({ x: 0, y: 0 })
      setZoom(fitZoom(loaded, initialTilesForSplit))
      setHidePreviewBorders(false)
      setDrawing(false)
      if (queue.controls.autoStart && queue.controls.mode !== 'positions' && queue.controls.prompt.trim() && connected) {
        setQueueOpen(true)
        // The view state updates on the next render, so the new camera is handed to the run directly.
        void queue.run(emptyModel(loaded, tilesRecord(initialTilesForSplit)), nextView)
      }
      return true
    } catch (error) {
      message.error(String(error))
      return false
    }
  }

  /** "Use this map" in the beginner wizard: replacing a loaded project needs the user's consent first. */
  const applyBeginnerMap = async (file: File, nextView: MapView, nextAspect: MapAspect): Promise<boolean> => {
    if (source) {
      const replace = await new Promise<boolean>(resolve => Modal.confirm({
        zIndex: 2200, title: copy.replaceMapTitle, content: copy.replaceMapText, okText: copy.replaceMapOk, cancelText: copy.keepMap,
        okButtonProps: { danger: true }, onOk: () => resolve(true), onCancel: () => resolve(false),
      }))
      if (!replace) return false
    }
    setAspect(nextAspect)
    return selectSource(file, nextView)
  }

  /** Replace a tile's overall image. Its derived layers were built from the old image, so they are dropped. */
  const replaceTileImage = (key: TileKey, image: LoadedImage) => {
    project.setTileUpload(key, image)
    pipeline.setTileLayers(key, undefined)
  }

  /** Replace the main image in place, fitted to the current size so every tile keeps its place. Not while a run is using it. */
  const replaceSourceImage = async (file: File) => {
    if (!source || busy) return
    const fitted = await fitImageFile(file, source.width, source.height, file.name.replace(/\.[^.]+$/, '') + '.png')
    const loaded = await loadImageFile(fitted)
    project.replaceSource(loaded)
    pipeline.setTileLayers(CENTER_KEY, undefined)
    message.success(fitted === file ? copy.sourceReplaced : `${copy.sourceReplaced} ${fill(copy.sourceResized, { w: source.width, h: source.height })}`)
  }

  /** Upload a file as one layer of a tile: the overall image (the main image on the centre) or a hand-made derived layer. */
  const selectTileUpload = async (target: { key: TileKey; layer: StitchLayer }, file: File | null): Promise<boolean> => {
    if (!file || !validImageFile(file)) return false
    // A running queue or layer pipeline keeps building from the images it started with; replacing one now would mix the two.
    if (busy) {
      message.warning(copy.waitForRun)
      return false
    }
    const { key, layer } = target
    try {
      if (layer === 'mask') return false
      if (layer !== 'overall') {
        await pipeline.uploadLayer(key, layer, file)
        message.success(fill(copy.layerUploaded, { layer: copy.layer[layer], key }))
      } else if (key === CENTER_KEY) await replaceSourceImage(file)
      else replaceTileImage(key, await loadImageFile(file))
      setSelectedKey(key)
      return true
    } catch (error) {
      message.error(String(error))
      return false
    }
  }

  const downloadTileTemplate = async (key: TileKey) => {
    if (!model) return
    try {
      const template = await createTileTemplate(model, key)
      if (!template) {
        message.warning('周边没有可用于生成重叠像素的已完成图片')
        return
      }
      downloadBlob(template, template.name)
      message.success('模板已下载')
    } catch (error) {
      message.error(String(error))
    }
  }

  const removeWatermarkForTile = async (key: TileKey) => {
    const upload = uploads[key]
    if (!upload) return
    setProcessingKey(key)
    try {
      // Only a detected Gemini mark is removed; a clean tile is never erased at a guessed corner.
      const { blob, match } = await detectAndRemoveGeminiWatermark(upload.file)
      if (!match) {
        message.info(copy.watermarkNone)
        return
      }
      replaceTileImage(key, await loadImageFile(new File([blob], `${getBaseName(upload.file)}_no_watermark.png`, { type: 'image/png' })))
      message.success(fill(copy.watermarkRemoved, { size: match.size }))
    } catch (error) {
      message.error(fill(copy.watermarkFailed, { error: errorText(error) }))
    } finally {
      setProcessingKey(null)
    }
  }

  const unloadTileUpload = (key: TileKey) => {
    project.unloadTile(key)
    pipeline.setTileLayers(key, undefined)
    message.success('图片已卸载')
  }

  const expandFromTile = (key: TileKey) => {
    const origin = key === CENTER_KEY ? CENTER_TILE : tiles[key]
    if (!origin || !project.overallFor(key)) return
    const split = key === CENTER_KEY ? project.expandSplit : 4
    const additions = expansionTilesFrom(origin, split, horizontalOverlapRatio, verticalOverlapRatio)
      .filter(target => isOutwardExpansionTile(origin, target))
      .filter(target => { const targetKey = tileKey(target.x, target.y); return !project.overallFor(targetKey) && !tiles[targetKey] })
    if (!additions.length) {
      message.info('周边已有空框或已完成图片，无需扩展')
      return
    }
    project.setTiles(prev => ({ ...prev, ...tilesRecord(additions) }))
    message.success(`已扩展 ${additions.length} 个空框`)
  }

  const downloads = useStitchDownloads({ model, activeLayer, lang, copy })

  const exportGodot = async (options: GodotExportOptions): Promise<GodotExportOutcome> => {
    if (!model) throw new Error('没有可导出的图层')
    const result = await exportGodotPackage(model, {
      ...options, view, expandSplit: project.expandSplit,
      overlap: { horizontal: project.horizontalOverlapPercent, vertical: project.verticalOverlapPercent },
    })
    downloadBlob(result.blob, result.filename)
    return { spawnFound: Boolean(result.spawn), bytes: result.blob.size }
  }

  /** One-click export with default options; a failure opens the options dialog with its recovery actions. */
  const quickGodotExport = async () => {
    setQuickExporting(true)
    try {
      const outcome = await exportGodot({ scale: 1, pixelCrisp: true, characters: 'all' })
      message.success(fill(copy.godotDone, { size: formatBytes(outcome.bytes) }))
      if (!outcome.spawnFound) message.warning(copy.noSpawn)
    } catch (error) {
      setGodotFailure(errorText(error))
      setDialog('godot')
    } finally {
      setQuickExporting(false)
    }
  }

  const exportUnity = async () => {
    if (!model) return
    try {
      downloadBlob(await exportUnityPackage(model, view), `${safeFilename(getBaseName(model.source.file))}.unitypackage`)
      message.success(copy.unityDone)
    } catch (error) {
      message.error(errorText(error))
    }
  }

  const convertJpg = async (layers: StitchLayer[], quality: number): Promise<JpgOutcome> => {
    if (!model) return { count: 0, saved: 0 }
    const result = await jpgReplacements(model, layers, quality)
    project.replaceImages(result.source, result.uploads)
    for (const [key, next] of Object.entries(result.layers)) pipeline.setTileLayers(key, { ...pipeline.layers[key], ...next })
    return { count: result.count, saved: result.saved }
  }

  const handlePanMouseDown = (event: ReactMouseEvent<HTMLElement>) => {
    // Right or middle button drags the canvas; in pan mode the left button does too.
    if (event.button !== 2 && event.button !== 1 && !(panMode && event.button === 0)) return
    event.preventDefault()
    panDragRef.current = { startX: event.clientX, startY: event.clientY, panX: pan.x, panY: pan.y }
  }

  const handlePanMouseMove = (event: ReactMouseEvent<HTMLElement>) => {
    const drag = panDragRef.current
    if (!drag) return
    event.preventDefault()
    setPan({ x: drag.panX + event.clientX - drag.startX, y: drag.panY + event.clientY - drag.startY })
  }

  const stopPan = () => {
    panDragRef.current = null
  }

  /** A click on empty canvas deselects the tile, except in pan mode (a drag ends in a click) or while drawing regions. */
  const handleWorkspaceClick = (event: ReactMouseEvent<HTMLElement>) => {
    if (panMode || drawing || (event.target instanceof Element && event.target.closest('[data-tile-key]'))) return
    setSelectedKey(null)
  }

  const handleWorkspaceWheel = (event: ReactWheelEvent<HTMLElement>) => {
    if (!stage) return
    event.preventDefault()
    const rect = event.currentTarget.getBoundingClientRect()
    const oldZoom = zoom
    const deltaPx = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * rect.height : event.deltaY
    const nextZoom = clampZoom(oldZoom * Math.exp(-deltaPx * WHEEL_ZOOM_SENSITIVITY))
    if (Math.abs(nextZoom - oldZoom) < 0.0001) return
    const baseLeft = rect.left + (rect.width - stage.stageW * oldZoom) / 2
    const baseTop = rect.top + (rect.height - stage.stageH * oldZoom) / 2
    const worldX = (event.clientX - baseLeft - pan.x) / oldZoom
    const worldY = (event.clientY - baseTop - pan.y) / oldZoom
    const nextBaseLeft = rect.left + (rect.width - stage.stageW * nextZoom) / 2
    const nextBaseTop = rect.top + (rect.height - stage.stageH * nextZoom) / 2
    setZoom(nextZoom)
    setPan({ x: event.clientX - nextBaseLeft - worldX * nextZoom, y: event.clientY - nextBaseTop - worldY * nextZoom })
  }

  const generationTile = selectedKey && selectedKey !== CENTER_KEY && tiles[selectedKey] ? selectedKey : null
  const mapGenerationTitle = t(generationTile ? 'agentImageMapTile' : 'agentImageMapSource')
  useEffect(() => () => {
    generationRequest.current++
  }, [selectedKey, source, tiles, uploads, view])

  const openMapGenerator = async () => {
    const request = ++generationRequest.current
    const references: File[] = []
    let hasTemplate = false
    let guideLine = ''
    if (generationTile && model) {
      try {
        const sheet = await styleReferenceSheet(queue.styleImagesFor(model).images)
        const built = await singleTileReferences(model, generationTile, guides.guideFor(generationTile), sheet)
        references.push(...built.references)
        hasTemplate = built.hasTemplate
        guideLine = built.guide
      } catch (error) {
        if (request === generationRequest.current) message.warning(String(error))
      }
    }
    if (request !== generationRequest.current) return
    const style = findMapStyle(queue.controls.styleId)
    const basePrompt = t(generationTile ? 'agentImageMapTilePrompt' : 'agentImageMapSourcePrompt', { view: mapViewLabels[lang][view] })
      + (hasTemplate ? ` ${t('agentImageMapOverlapPrompt')}` : '')
    const extras = generationTile
      ? [style ? styleSentence(style) : '', styleDescriptionLine(queue.controls.styleText), guideLine, queue.controls.extra.trim()].filter(Boolean)
      : []
    openGenerator({
      title: mapGenerationTitle,
      initialPrompt: [basePrompt, ...extras].join('\n'),
      geminiUrl: GENERATE_STITCH_URL,
      referenceImage: references.length === 1 ? references[0] : undefined,
      referenceImages: references.length > 1 ? references : undefined,
      onUseImage: generationTile ? (file) => selectTileUpload({ key: generationTile, layer: 'overall' }, file) : source ? undefined : (file) => selectSource(file),
    })
  }

  const openLayerCopy = async () => {
    if (!model) return
    setCopying(true)
    try {
      setLayerCopy(await stitchedRegionMap(model, view))
      setLayersOpen(true)
    } catch (error) {
      message.error(String(error))
    } finally {
      setCopying(false)
    }
  }

  /** Regions are edited while drawing; in 2.0 they also stay visible (read-only) unless hidden from the toolbar. */
  const regionOverlay = (key: TileKey, tile: Tile): ReactNode => {
    if (!source || (!drawing && !(v2 && showRegions))) return null
    const editable = drawing && key === selectedKey && Boolean(project.overallFor(key)) && activeLayer !== 'mask'
    const regions = project.regions[key] ?? []
    if (!editable && !regions.length) return null
    const box = tilePixelBox(tile, source)
    return (
      <MapRegionOverlay width={box.width} height={box.height} regions={regions} editable={editable} kind={regionKind} tool={regionTool}
        deleteMode={regionDelete} label={`${copy.regions} ${key}`} onChange={next => project.setTileRegions(key, next)}
        onError={text => message.error(fill(copy.regionInvalid, { error: text }))} onExitDelete={() => setRegionDelete(false)} />
    )
  }

  const renderTile = (tile: Tile, index: number) => {
    if (!stage) return null
    const key = tileKey(tile.x, tile.y)
    const overall = project.overallFor(key)
    const guide = guides.guideFor(key)
    const frameAspect = (tile.w * stage.unitW) / Math.max(1, tile.h * stage.unitH)
    const guideButton = key !== CENTER_KEY && !overall && activeLayer === 'overall'
      ? <Button className="map-stitch-action-btn" disabled={busy} title={planning.tileGuideHint} onClick={() => void guides.open(key)}>{planning.tileGuide}</Button>
      : null
    return (
      <MapTileFrame
        key={key} tileId={key} isCenter={key === CENTER_KEY} tone={toneForTile(tile)} label={labelForTile(tile)} copy={copy}
        left={(tile.x - stage.minX) * stage.unitW} top={(tile.y - stage.minY) * stage.unitH}
        width={tile.w * stage.unitW} height={tile.h * stage.unitH} stageScale={stage.scale} zIndex={index + 1}
        overall={overall} display={model ? layerImageFor(model, key, activeLayer) : null} feather={featherFor(project, key)}
        order={project.order[key] ?? 0} maskImage={previewMask(tile)} isSelected={selectedKey === key}
        isImageHidden={Boolean(project.hidden[key])} hideBorders={hidePreviewBorders} cardsHidden={cardsHidden}
        processing={processingKey === key} busy={busy} overlay={regionOverlay(key, tile)} overlayPassive={!drawing}
        activeLayer={activeLayer} hasActiveLayer={activeLayer !== 'overall' && Boolean(pipeline.layers[key]?.[activeLayer])}
        guidePreview={guide ? <LayoutGuidePreview guide={guide} aspect={frameAspect} label={fill(planning.expansionTitle, { key })} /> : null}
        extraActions={guideButton}
        actions={{
          select: () => setSelectedKey(key),
          upload: () => { setPendingUpload({ key, layer: activeLayer }); tileInputRef.current?.click() },
          unloadLayer: () => {
            if (activeLayer === 'overall' || busy) return
            pipeline.unloadLayer(key, activeLayer)
            message.success(fill(copy.layerUnloaded, { layer: copy.layer[activeLayer], key }))
          },
          downloadOverall: () => { if (overall) downloadBlob(overall.file, overall.file.name) },
          downloadLayer: () => {
            const image = model ? layerImageFor(model, key, activeLayer) : null
            if (image) downloadBlob(image.file, `${tileName(key)}_${activeLayer}${image.file.type === 'image/jpeg' ? '.jpg' : '.png'}`)
          },
          downloadTemplate: () => void downloadTileTemplate(key),
          removeWatermark: () => void removeWatermarkForTile(key),
          expand: () => expandFromTile(key),
          unload: () => unloadTileUpload(key),
          feather: (side, delta) => project.changeFeather(key, side, delta),
          toggleImage: () => project.setHidden(prev => ({ ...prev, [key]: !prev[key] })),
          toggleBorders: () => setHidePreviewBorders(prev => !prev),
          order: (delta) => project.changeOrder(key, delta),
        }}
      />
    )
  }

  const moreItems = [
    { key: 'godotOptions', label: copy.godotOptions, disabled: !source || busy, onClick: () => { setGodotFailure(''); setDialog('godot') } },
    { key: 'loadGodot', label: copy.loadGodot, title: copy.loadGodotHint, disabled: busy, onClick: () => godotInputRef.current?.click() },
    { key: 'unity', label: copy.unity, disabled: !source || busy, onClick: () => void exportUnity() },
    { key: 'settingsExport', label: copy.settingsExport, onClick: io.exportSettings },
    { key: 'settingsImport', label: copy.settingsImport, disabled: busy, onClick: () => settingsInputRef.current?.click() },
    { key: 'jpg', label: copy.batchJpg, disabled: !source || busy, onClick: () => setDialog('jpg') },
    ...(v2 ? [{ key: 'custom', label: copy.customGenerate, disabled: busy, onClick: () => setDialog('custom') }] : []),
    { key: 'help', label: copy.help, onClick: () => setDialog('help') },
  ]

  if (layersOpen && layerCopy) return <MapStitchLayers initialMap={layerCopy} onBack={onBack} onReturn={map => { setLayerCopy(map); setLayersOpen(false) }} />
  return (
    <div className="map-stitch-fullscreen">
      <MapStitchFloatActions
        copy={copy} lang={lang} view={view} onView={setView} busy={busy} copying={copying} hasSource={Boolean(source)}
        hasLayerCopy={Boolean(layerCopy)} onResumeLayerCopy={() => setLayersOpen(true)} onCopyToLayers={openLayerCopy}
        onBeginner={() => setDialog('beginner')} generateTitle={mapGenerationTitle} onGenerate={() => void openMapGenerator()}
        canAppend={Boolean(selectedTile && source)} onLoadState={() => stateInputRef.current?.click()} onAppendState={() => appendInputRef.current?.click()}
        onSaveState={() => void io.saveState()} quickExporting={quickExporting} onQuickGodot={() => void quickGodotExport()} moreItems={moreItems}
      />
      <MapQueueModal
        open={queueOpen} lang={lang} copy={copy} controls={queue.controls} onControls={queue.setControls}
        running={queue.running} stopping={queue.stopping} status={queue.status} provider={provider} onProvider={setProvider}
        agentAvailable={Boolean(connection.agents?.[provider])} tokenReady={Boolean(connection.token.trim())} bridgeLimit={bridgeLimit}
        plannedCount={queue.targets.length} pendingCount={queue.pendingCount}
        tileOptions={Object.entries(tiles).map(([key, tile]) => ({ value: key, label: `${labelForTile(tile)} (${key})` }))}
        styleRefOptions={allTiles.flatMap(tile => {
          const key = tileKey(tile.x, tile.y)
          const image = project.overallFor(key)
          return image ? [{ key, url: image.url, file: image.file, label: key === CENTER_KEY ? '原图' : `${labelForTile(tile)} (${key})` }] : []
        })}
        promptPreview={queue.promptPreview} ringLimit={RING_TILE_LIMIT}
        style={{ token: connection.token, outside: queue.styleUploads.outside, onAddOutside: files => void queue.styleUploads.add(files), onRemoveOutside: queue.styleUploads.remove }}
        onConnect={() => { setQueueOpen(false); openGenerator() }}
        onClose={() => setQueueOpen(false)} onRun={() => void queue.run()} onStop={queue.stop}
      />
      <MapStitchToolbar
        copy={copy} busy={busy} hasSource={Boolean(source)} queueDisabled={Boolean(processingKey) || pipeline.running} panMode={panMode} cardsHidden={cardsHidden}
        memory={memory} memoryLimit={queue.controls.memoryGuard ? queue.controls.memoryLimitMb * 1024 * 1024 : null} expandSplit={project.expandSplit} horizontalOverlap={project.horizontalOverlapPercent} verticalOverlap={project.verticalOverlapPercent}
        onBack={onBack} onQueue={() => setQueueOpen(true)} onExpandSplit={project.setExpandSplit}
        onHorizontalOverlap={project.setHorizontalOverlapPercent} onVerticalOverlap={project.setVerticalOverlapPercent}
        onImport={() => sourceInputRef.current?.click()} downloadLabels={downloads.labels} downloading={downloads.downloading}
        onDownloadPng={() => void downloads.downloadLayerPng()} onDownloadLayers={() => void downloads.downloadAllLayers()} onDownloadPsd={() => void downloads.downloadPsd()}
        onToggleCards={() => setCardsHidden(value => !value)} onTogglePan={() => setPanMode(value => !value)}
        title={v2 ? copy.titleV2 : undefined}
        extra={<MapStitch2Tools copy={copy} version={version} hasSource={Boolean(source)} busy={busy} showRegions={showRegions}
          onToggleRegions={() => setShowRegions(value => !value)} onFit={fitMap} onClearAll={clearWorkspace} autosave={autosave} onSwitchVersion={onSwitchVersion} />}
      />
      <MapStitchFileInputs
        copy={copy} sourceRef={sourceInputRef} tileRef={tileInputRef} godotRef={godotInputRef} settingsRef={settingsInputRef}
        appendRef={appendInputRef} stateRef={stateInputRef}
        onSource={file => void selectSource(file)}
        onTile={file => { if (pendingUpload) void selectTileUpload(pendingUpload, file); setPendingUpload(null) }}
        onGodot={files => io.loadGodot(files)} onSettings={file => void io.importSettings(file)}
        onAppend={file => void io.appendState(file)} onState={file => void io.loadState(file)}
      />

      <div className="map-stitch-body">
      {!source || !stage ? (
        <main className="map-stitch-empty" onClick={() => sourceInputRef.current?.click()} onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); void selectSource(event.dataTransfer.files?.[0] ?? null) }}>
          <UploadOutlined />
          <Title level={3}>导入地图图片</Title>
          <Button type="primary" size="large" icon={<UploadOutlined />}>点击上传图片</Button>
          <Button size="large" onClick={(event) => { event.stopPropagation(); setDialog('beginner') }}>{copy.beginner}</Button>
          {v2 && <Button size="large" onClick={(event) => { event.stopPropagation(); setDialog('custom') }}>{copy.customGenerate}</Button>}
          <Text type="secondary">也可以把 PNG / JPG / WebP 拖到这里上传。</Text>
        </main>
      ) : (
        <main className={`map-stitch-workspace ${panMode ? 'map-stitch-pan-mode' : ''}`} onContextMenu={(event) => event.preventDefault()}
          onMouseDown={handlePanMouseDown} onMouseMove={handlePanMouseMove} onMouseUp={stopPan} onMouseLeave={stopPan} onWheel={handleWorkspaceWheel}
          onClick={handleWorkspaceClick}>
          <div className="map-stitch-stage-shell" style={{ width: stage.stageW * stage.scale, height: stage.stageH * stage.scale, transform: `translate(${pan.x}px, ${pan.y}px)` }}>
            <div className={`map-stitch-stage ${hidePreviewBorders ? 'map-stitch-stage-hide-borders' : ''} ${cardsHidden ? 'map-stitch-cards-hidden' : ''}`}
              style={{ width: stage.stageW, height: stage.stageH, transform: `scale(${stage.scale})` }}>
              {allTiles.map(renderTile)}
            </div>
          </div>
        </main>
      )}
      {source && (
        <MapLayerPanel
          copy={copy} activeLayer={activeLayer} onLayer={setActiveLayer} pipeline={pipeline} selectedKey={selectedKey}
          selectedHasOverall={selectedHasOverall} prompts={layerPrompts} onPrompts={setLayerPrompts} provider={provider} onProvider={setProvider}
          connected={connected} onConnect={() => openGenerator()} disabled={queue.running}
          regions={{
            drawing, onDrawing: on => { setDrawing(on); setRegionDelete(false) }, kind: regionKind, onKind: setRegionKind, tool: regionTool, onTool: setRegionTool,
            deleteMode: regionDelete, onDeleteMode: setRegionDelete, count: selectedKey ? project.regions[selectedKey]?.length ?? 0 : 0,
          }}
        />
      )}
      </div>
      {(dialog === 'beginner' || dialog === 'custom') && (
        <MapBeginnerWizard key={dialog} open lang={lang} copy={copy} provider={provider} onProvider={setProvider} connection={connection} custom={dialog === 'custom'}
          onConnect={() => openGenerator()} initialView={view} initialAspect={aspect} onClose={() => setDialog(null)} onUse={applyBeginnerMap} />
      )}
      {dialog === 'godot' && <MapGodotExportModal open copy={copy} initialFailure={godotFailure} onClose={() => setDialog(null)} onExport={exportGodot} />}
      {dialog === 'jpg' && <MapJpgModal open copy={copy} onClose={() => setDialog(null)} onConvert={convertJpg} />}
      <MapHelpModal open={dialog === 'help'} copy={copy} onClose={() => setDialog(null)} />
      {guides.editing && <MapExpansionPlanner lang={lang} editing={guides.editing} initial={guides.guideFor(guides.editing.key)}
        onCancel={guides.cancel} onDone={guide => guides.editing && guides.save(guides.editing.key, guide)} />}
    </div>
  )
}
