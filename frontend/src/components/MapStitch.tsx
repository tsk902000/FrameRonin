import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from 'react'
import { ArrowLeftOutlined, DownloadOutlined, DragOutlined, EyeInvisibleOutlined, EyeOutlined, MoreOutlined, UploadOutlined } from '@ant-design/icons'
import { Button, Dropdown, Modal, message, Select, Slider, Space, Typography } from 'antd'
import MapStitchLayers from './MapStitchLayers'
import MapBeginnerWizard from './mapStitch/MapBeginnerWizard'
import MapGodotExportModal, { type GodotExportOptions, type GodotExportOutcome } from './mapStitch/MapGodotExportModal'
import MapLayerPanel from './mapStitch/MapLayerPanel'
import MapQueueModal from './mapStitch/MapQueueModal'
import MapRegionOverlay from './mapStitch/MapRegionOverlay'
import MapTileFrame from './mapStitch/MapTileFrame'
import { MapHelpModal, MapJpgModal, type JpgOutcome } from './mapStitch/MapStitchDialogs'
import { fill, mapStitchCopy } from './mapStitch/copy'
import { exportGodotPackage, exportUnityPackage, jpgReplacements, readStateFile, saveStateArchive, stitchedRegionMap } from './mapStitch/stitchIo'
import { useStitchProject } from './mapStitch/useStitchProject'
import { useStitchQueue } from './mapStitch/useStitchQueue'
import { useTileLayers } from './mapStitch/useTileLayers'
import './mapStitch/mapStitch.css'
import { mapViewLabels, mapViews, readMapView, type MapView } from '../lib/mapView'
import { MapArchiveReader } from '../lib/mapRegionArchive'
import { openRegionMap, type RegionMap } from '../lib/mapRegionLayers'
import { useAgentImageGenerator, useAgentImageSession } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { removeGeminiWatermarkFromBlob } from '../lib/geminiWatermark'
import { CENTER_KEY, CENTER_TILE, canvasToBlob, decodedImageBytes, downloadBlob, formatBytes, getBaseName, isRecord, loadImageFile, numberOr, safeFilename, tileKey, type ExpandSplit, type LoadedImage, type Tile, type TileKey } from '../lib/mapStitchCore'
import { createPsdLayers, createStitchedCanvas, createTileTemplate, featherFor, layerImageFor, orderedTiles, splitCutouts, type StitchModel } from '../lib/mapStitchExport'
import { readGodotStitch } from '../lib/mapStitchGodotImport'
import { expansionTilesFrom, isOutwardExpansionTile, labelForTile, tilesRecord, toneForTile } from '../lib/mapStitchLayout'
import { layeredPsdBlob } from '../lib/mapStitchPsd'
import { styleReferenceSheet } from '../lib/mapStitchQueue'
import type { StitchRegionKind, StitchRegionTool } from '../lib/mapStitchRegions'
import { parseSettingsJson, settingsJson, type MapStitchSettings } from '../lib/mapStitchSettings'
import { appendSnapshot, loadStitchSnapshot, revokeSnapshotImages, tilePixelBox, type StitchSnapshot } from '../lib/mapStitchState'
import { findMapStyle, styleSentence, type MapAspect } from '../lib/mapStylePresets'
import { defaultLayerPrompts, isStitchLayer, type StitchLayer } from '../lib/mapTileLayers'

const { Text, Title } = Typography

const MAX_IMAGE_MB = 30
const MIN_ZOOM = 0.05
const MAX_ZOOM = 8
const WHEEL_ZOOM_SENSITIVITY = 0.0015
const MAX_TEMPLATE_PIXELS = 32 * 1024 * 1024
const GENERATE_STITCH_URL = 'https://gemini.google.com/gem/1lJTnukifhxITzO7l084Icn3Q_ctIID9g?usp=sharing'
const ARCHIVE_LIMIT = 128 * 1024 * 1024

type Dialog = 'beginner' | 'godot' | 'jpg' | 'help' | null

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
}

export default function MapStitch({ onBack }: Props) {
  const { t, lang } = useLanguage()
  const copy = mapStitchCopy[lang]
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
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
  const [pendingUploadKey, setPendingUploadKey] = useState<TileKey | null>(null)
  const [activeLayer, setActiveLayer] = useState<StitchLayer>('overall')
  const [layerPrompts, setLayerPrompts] = useState(() => defaultLayerPrompts(lang))
  const [aspect, setAspect] = useState<MapAspect>('16:9')
  const [drawing, setDrawing] = useState(false)
  const [regionKind, setRegionKind] = useState<StitchRegionKind>('collision')
  const [regionTool, setRegionTool] = useState<StitchRegionTool>('rect')
  const [regionDelete, setRegionDelete] = useState(false)
  const [cardsHidden, setCardsHidden] = useState(false)
  const [panMode, setPanMode] = useState(false)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [godotFailure, setGodotFailure] = useState('')
  const [quickExporting, setQuickExporting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const tileFileInputRef = useRef<HTMLInputElement>(null)
  const godotFileInputRef = useRef<HTMLInputElement>(null)
  const settingsFileInputRef = useRef<HTMLInputElement>(null)
  const appendFileInputRef = useRef<HTMLInputElement>(null)
  const stateFileInputRef = useRef<HTMLInputElement>(null)
  const panDragRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(null)

  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const horizontalOverlapRatio = project.horizontalOverlapPercent / 100
  const verticalOverlapRatio = project.verticalOverlapPercent / 100
  const allTiles = useMemo(() => orderedTiles(tiles, project.order), [tiles, project.order])
  const initialTilesForSplit = useMemo(
    () => expansionTilesFrom(CENTER_TILE, project.expandSplit, horizontalOverlapRatio, verticalOverlapRatio),
    [project.expandSplit, horizontalOverlapRatio, verticalOverlapRatio],
  )
  const connected = Boolean(connection.agents?.[provider]) && Boolean(connection.token.trim())
  const pipeline = useTileLayers(
    { overallFor: project.overallFor, filledKeys: () => allTiles.map(tile => tileKey(tile.x, tile.y)).filter(key => project.overallFor(key)) },
    { provider, token: connection.token, view, prompts: layerPrompts, copy },
  )
  const model = useMemo<StitchModel | null>(() => (source ? {
    source, tiles, uploads, layers: pipeline.layers, feathers: project.feathers, regions: project.regions,
    order: project.order, hidden: project.hidden, replacePixel: project.replacePixel,
  } : null), [source, tiles, uploads, pipeline.layers, project.feathers, project.regions, project.order, project.hidden, project.replacePixel])
  const queue = useStitchQueue({
    getModel: () => model, tiles, uploads, view, provider, token: connection.token,
    overlap: { horizontal: horizontalOverlapRatio, vertical: verticalOverlapRatio }, onTile: project.addGeneratedTile,
  })
  const busy = queue.running || pipeline.running

  const stage = useMemo(() => {
    if (!source) return null
    const minX = Math.min(...allTiles.map((tile) => tile.x)), maxX = Math.max(...allTiles.map((tile) => tile.x + tile.w))
    const minY = Math.min(...allTiles.map((tile) => tile.y)), maxY = Math.max(...allTiles.map((tile) => tile.y + tile.h))
    return { stageW: (maxX - minX) * source.width, stageH: (maxY - minY) * source.height, scale: zoom, unitW: source.width, unitH: source.height, minX, minY }
  }, [source, allTiles, zoom])

  const memory = decodedImageBytes([source, ...Object.values(uploads), ...Object.values(pipeline.layers).flatMap(layers => Object.values(layers ?? {}))])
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
      if (queue.controls.autoStart && queue.controls.mode === 'grid' && queue.controls.prompt.trim() && connected) {
        setQueueOpen(true)
        void queue.run(emptyModel(loaded, tilesRecord(initialTilesForSplit)))
      }
      return true
    } catch (error) {
      message.error(String(error))
      return false
    }
  }

  const selectTileUpload = async (key: TileKey, file: File | null): Promise<boolean> => {
    if (!file || !validImageFile(file)) return false
    try {
      project.setTileUpload(key, await loadImageFile(file))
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
      const blob = await removeGeminiWatermarkFromBlob(upload.file)
      project.setTileUpload(key, await loadImageFile(new File([blob], `${getBaseName(upload.file)}_no_watermark.png`, { type: 'image/png' })))
      message.success('去水印完成')
    } catch (error) {
      message.error(`去水印失败：${String(error)}`)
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

  const downloadStitchedPng = async () => {
    if (!model) return
    try {
      const canvas = await createStitchedCanvas(model)
      if (!canvas) return
      downloadBlob(await canvasToBlob(canvas), `${getBaseName(model.source.file)}_stitched.png`)
      message.success('拼接 PNG 已下载')
    } catch (error) {
      message.error(String(error))
    }
  }

  const downloadStitchedPsd = async () => {
    if (!model) return
    try {
      const canvas = await createStitchedCanvas(model)
      const ctx = canvas?.getContext('2d')
      if (!canvas || !ctx) return
      const layers = createPsdLayers(model)
      if (!layers || layers.length === 0) throw new Error('没有可导出的图层')
      downloadBlob(layeredPsdBlob(canvas.width, canvas.height, ctx.getImageData(0, 0, canvas.width, canvas.height), layers), `${getBaseName(model.source.file)}_stitched.psd`)
      message.success('PSD 已下载')
    } catch (error) {
      message.error(String(error))
    }
  }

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

  const downloadEditStateJson = async () => {
    if (!model) return
    try {
      const extras = {
        selectedKey, horizontalOverlapPercent: project.horizontalOverlapPercent, verticalOverlapPercent: project.verticalOverlapPercent,
        expandSplit: project.expandSplit, pan, zoom, hidePreviewBorders, activeLayer, layerPrompts,
      }
      const blob = await saveStateArchive({ ...model, view }, extras, layerCopy)
      downloadBlob(blob, `${safeFilename(getBaseName(model.source.file))}_map_stitch_state.zip`)
      message.success('拼接状态已保存')
    } catch (error) {
      message.error(`保存拼接状态失败：${String(error)}`)
    }
  }

  const applyUiState = (state: Record<string, unknown>) => {
    const split = state.expandSplit
    setSelectedKey(typeof state.selectedKey === 'string' ? state.selectedKey : null)
    project.setHorizontalOverlapPercent(Math.max(0, Math.min(50, numberOr(state.horizontalOverlapPercent, 15))))
    project.setVerticalOverlapPercent(Math.max(0, Math.min(50, numberOr(state.verticalOverlapPercent, 15))))
    project.setExpandSplit(split === 8 || split === 12 ? split : 4)
    setPan(isRecord(state.pan) ? { x: numberOr(state.pan.x, 0), y: numberOr(state.pan.y, 0) } : { x: 0, y: 0 })
    setZoom(clampZoom(numberOr(state.zoom, 1)))
    setHidePreviewBorders(state.hidePreviewBorders === true)
    setActiveLayer(isStitchLayer(state.activeLayer) ? state.activeLayer : 'overall')
    if (isRecord(state.layerPrompts)) {
      const prompts = state.layerPrompts
      const text = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback)
      setLayerPrompts(previous => ({
        include: text(prompts.include, previous.include), exclude: text(prompts.exclude, previous.exclude),
        blackExtra: text(prompts.blackExtra, previous.blackExtra), surfaceExtra: text(prompts.surfaceExtra, previous.surfaceExtra),
      }))
    }
  }

  const applySnapshot = (snapshot: StitchSnapshot) => {
    project.applySnapshot(snapshot)
    pipeline.replaceAll(snapshot.layers)
    setProcessingKey(null)
    setPendingUploadKey(null)
    setDrawing(false)
  }

  const loadEditStateJson = async (file: File | null) => {
    if (!file) return
    try {
      const { state, zip } = await readStateFile(file)
      const regionProject = zip?.file('region-project.zip')
      const nextLayerCopy = regionProject ? await openRegionMap(new File([await new MapArchiveReader(ARCHIVE_LIMIT).read(regionProject, ARCHIVE_LIMIT)], 'region-project.zip')) : null
      const snapshot = await loadStitchSnapshot(state, zip)
      applySnapshot(snapshot)
      setLayerCopy(nextLayerCopy)
      if (isRecord(state)) applyUiState(state)
      message.success('拼接状态已加载')
    } catch (error) {
      message.error(`加载拼接状态失败：${String(error)}`)
    }
  }

  const appendEditState = async (file: File | null) => {
    if (!file || !model || !selectedTile) return
    let snapshot: StitchSnapshot | null = null
    try {
      const { state, zip } = await readStateFile(file)
      snapshot = await loadStitchSnapshot(state, zip)
      const merged = appendSnapshot(model, model.source, snapshot, selectedTile)
      project.applyContent(merged)
      pipeline.replaceAll(merged.layers)
      message.success(fill(copy.appended, { n: merged.added }))
    } catch (error) {
      if (snapshot) revokeSnapshotImages(snapshot)
      message.error(`加载拼接状态失败：${String(error)}`)
    }
  }

  const loadGodotPackage = async (file: File | null) => {
    if (!file) return
    try {
      const restored = await readGodotStitch(file)
      applySnapshot(restored.snapshot)
      setLayerCopy(null)
      setSelectedKey(null)
      project.setHorizontalOverlapPercent(restored.overlap.horizontal)
      project.setVerticalOverlapPercent(restored.overlap.vertical)
      project.setExpandSplit(restored.expandSplit)
      setPan({ x: 0, y: 0 })
      setZoom(fitZoom(restored.snapshot.source, Object.values(restored.snapshot.tiles)))
      message.success(copy.godotRestored)
    } catch (error) {
      message.error(errorText(error))
    }
  }

  const currentSettings = (): MapStitchSettings => ({
    provider, queuePrompt: queue.controls.prompt, styleId: queue.controls.styleId, view, aspect, layerPrompts,
    concurrency: queue.controls.concurrency, expandSplit: project.expandSplit,
    horizontalOverlapPercent: project.horizontalOverlapPercent, verticalOverlapPercent: project.verticalOverlapPercent,
  })

  const exportSettings = () => {
    downloadBlob(new Blob([settingsJson(currentSettings())], { type: 'application/json' }), 'map_stitch_settings.json')
    message.success(copy.settingsExported)
  }

  const importSettings = async (file: File | null) => {
    if (!file) return
    try {
      const next = parseSettingsJson(await file.text(), currentSettings())
      setProvider(next.provider)
      queue.setControls(previous => ({ ...previous, prompt: next.queuePrompt, styleId: next.styleId, concurrency: next.concurrency }))
      setView(next.view)
      setAspect(next.aspect)
      setLayerPrompts(next.layerPrompts)
      project.setExpandSplit(next.expandSplit)
      project.setHorizontalOverlapPercent(next.horizontalOverlapPercent)
      project.setVerticalOverlapPercent(next.verticalOverlapPercent)
      message.success(copy.settingsImported)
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
    if (event.button !== 2 && !(panMode && event.button === 0)) return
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
    if (generationTile && model) {
      try {
        const template = await createTileTemplate(model, generationTile, MAX_TEMPLATE_PIXELS)
        if (template && template.size <= 20 * 1024 * 1024) {
          references.push(template)
          hasTemplate = true
        }
        const styleImages = queue.controls.styleRefs.flatMap(key => { const image = project.overallFor(key); return image ? [image] : [] })
        const sheet = await styleReferenceSheet(styleImages)
        if (sheet) references.push(sheet)
      } catch (error) {
        if (request === generationRequest.current) message.warning(String(error))
      }
    }
    if (request !== generationRequest.current) return
    const style = findMapStyle(queue.controls.styleId)
    const basePrompt = t(generationTile ? 'agentImageMapTilePrompt' : 'agentImageMapSourcePrompt', { view: mapViewLabels[lang][view] })
      + (hasTemplate ? ` ${t('agentImageMapOverlapPrompt')}` : '')
    const extras = generationTile ? [style ? styleSentence(style) : '', queue.controls.extra.trim()].filter(Boolean) : []
    openGenerator({
      title: mapGenerationTitle,
      initialPrompt: [basePrompt, ...extras].join('\n'),
      geminiUrl: GENERATE_STITCH_URL,
      referenceImage: references.length === 1 ? references[0] : undefined,
      referenceImages: references.length > 1 ? references : undefined,
      onUseImage: generationTile ? (file) => selectTileUpload(generationTile, file) : source ? undefined : (file) => selectSource(file),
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

  const regionOverlay = (key: TileKey, tile: Tile): ReactNode => {
    if (!drawing || !source) return null
    const editable = key === selectedKey && Boolean(project.overallFor(key)) && activeLayer !== 'mask'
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
    return (
      <MapTileFrame
        key={key} tileId={key} isCenter={key === CENTER_KEY} tone={toneForTile(tile)} label={labelForTile(tile)} copy={copy}
        left={(tile.x - stage.minX) * stage.unitW} top={(tile.y - stage.minY) * stage.unitH}
        width={tile.w * stage.unitW} height={tile.h * stage.unitH} stageScale={stage.scale} zIndex={index + 1}
        overall={overall} display={model ? layerImageFor(model, key, activeLayer) : null} feather={featherFor(project, key)}
        order={project.order[key] ?? 0} maskImage={previewMask(tile)} isSelected={selectedKey === key}
        isImageHidden={Boolean(project.hidden[key])} hideBorders={hidePreviewBorders} cardsHidden={cardsHidden}
        processing={processingKey === key} overlay={regionOverlay(key, tile)}
        actions={{
          select: () => setSelectedKey(key),
          upload: () => { setPendingUploadKey(key); tileFileInputRef.current?.click() },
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
    { key: 'loadGodot', label: copy.loadGodot, title: copy.loadGodotHint, disabled: busy, onClick: () => godotFileInputRef.current?.click() },
    { key: 'unity', label: copy.unity, disabled: !source || busy, onClick: () => void exportUnity() },
    { key: 'settingsExport', label: copy.settingsExport, onClick: exportSettings },
    { key: 'settingsImport', label: copy.settingsImport, disabled: busy, onClick: () => settingsFileInputRef.current?.click() },
    { key: 'jpg', label: copy.batchJpg, disabled: !source || busy, onClick: () => setDialog('jpg') },
    { key: 'help', label: copy.help, onClick: () => setDialog('help') },
  ]
  const appendMode = Boolean(selectedTile && source)

  if (layersOpen && layerCopy) return <MapStitchLayers initialMap={layerCopy} onBack={onBack} onReturn={map => { setLayerCopy(map); setLayersOpen(false) }} />
  return (
    <div className="map-stitch-fullscreen">
      <div className="map-stitch-float-actions">
        <label>{l('Map view', '地图视角', 'マップ視点')}{' '}
          <select disabled={busy || copying} value={view} onChange={event => setView(readMapView(event.target.value))}>
            {mapViews.map(value => <option key={value} value={value}>{mapViewLabels[lang][value]}</option>)}
          </select>
        </label>
        {layerCopy && <Button onClick={() => setLayersOpen(true)}>{l('Resume layer copy', '继续编辑图层副本', 'レイヤーのコピーを再開')}</Button>}
        <Button disabled={!source || busy} loading={copying} onClick={() => {
          if (layerCopy) Modal.confirm({ zIndex: 2100, title: l('Replace layer copy with current artwork?', '用当前地图替换图层副本？', '現在のマップでレイヤーのコピーを置き換えますか？'), onOk: openLayerCopy })
          else void openLayerCopy()
        }}>{l('Copy to layer editor', '复制到图层编辑器', 'レイヤー編集にコピー')}</Button>
        <Button className="map-stitch-generate-float" disabled={busy} onClick={() => setDialog('beginner')}>{copy.beginner}</Button>
        <Button className="map-stitch-generate-float" type="primary" onClick={() => void openMapGenerator()}>{mapGenerationTitle}</Button>
        <Button className="map-stitch-generate-float" type="primary" icon={<UploadOutlined />} disabled={busy} title={appendMode ? copy.appendHint : undefined}
          onClick={() => (appendMode ? appendFileInputRef : stateFileInputRef).current?.click()}>
          {appendMode ? copy.appendLoad : '加载拼接状态'}
        </Button>
        <Button className="map-stitch-generate-float" type="primary" disabled={!source} icon={<DownloadOutlined />} onClick={() => void downloadEditStateJson()}>保存拼接状态</Button>
        <Button className="map-stitch-generate-float" type="primary" disabled={!source || busy} loading={quickExporting} icon={<DownloadOutlined />} title={copy.godotHelp}
          onClick={() => void quickGodotExport()}>godot打包下载</Button>
        <Dropdown trigger={['click']} menu={{ items: moreItems }} getPopupContainer={trigger => trigger.parentElement ?? document.body}>
          <Button className="map-stitch-generate-float" icon={<MoreOutlined />}>{copy.more}</Button>
        </Dropdown>
      </div>
      <MapQueueModal
        open={queueOpen} lang={lang} copy={copy} controls={queue.controls} onControls={queue.setControls}
        running={queue.running} stopping={queue.stopping} status={queue.status} provider={provider} onProvider={setProvider}
        agentAvailable={Boolean(connection.agents?.[provider])} tokenReady={Boolean(connection.token.trim())}
        plannedCount={queue.targets.length} pendingCount={queue.pendingCount}
        tileOptions={Object.entries(tiles).map(([key, tile]) => ({ value: key, label: `${labelForTile(tile)} (${key})` }))}
        styleRefOptions={allTiles.flatMap(tile => {
          const key = tileKey(tile.x, tile.y)
          const image = project.overallFor(key)
          return image ? [{ key, url: image.url, label: key === CENTER_KEY ? '原图' : `${labelForTile(tile)} (${key})` }] : []
        })}
        promptPreview={queue.promptPreview}
        onConnect={() => { setQueueOpen(false); openGenerator() }}
        onClose={() => setQueueOpen(false)} onRun={() => void queue.run()} onStop={queue.stop}
      />
      <header className="map-stitch-toolbar">
        <Button type="text" icon={<ArrowLeftOutlined />} disabled={busy} onClick={onBack}>返回首页</Button>
        <div className="map-stitch-title">
          <Title level={4}>地图拼接</Title>
          <Text type="secondary" className="map-stitch-title-hint">{panMode ? copy.panOn : '右键拖动画布，滚轮缩放视图'}</Text>
        </div>
        <Space wrap>
          <Button disabled={!source || !!processingKey || pipeline.running} onClick={() => setQueueOpen(true)}>自动扩图</Button>
          <div className="map-stitch-split-control">
            <Text type="secondary">扩图细分数</Text>
            <Select<ExpandSplit> value={project.expandSplit} onChange={project.setExpandSplit} popupClassName="map-stitch-split-popup"
              getPopupContainer={(trigger) => trigger.parentElement ?? document.body}
              options={[{ value: 4, label: '4分扩图' }, { value: 8, label: '8分扩图' }, { value: 12, label: '12分扩图' }]} />
          </div>
          <div className="map-stitch-overlap-control">
            <Text type="secondary">左右重叠 {project.horizontalOverlapPercent}%</Text>
            <Slider min={0} max={50} step={1} value={project.horizontalOverlapPercent} onChange={project.setHorizontalOverlapPercent} tooltip={{ formatter: (value) => `${value}%` }} />
          </div>
          <div className="map-stitch-overlap-control">
            <Text type="secondary">上下重叠 {project.verticalOverlapPercent}%</Text>
            <Slider min={0} max={50} step={1} value={project.verticalOverlapPercent} onChange={project.setVerticalOverlapPercent} tooltip={{ formatter: (value) => `${value}%` }} />
          </div>
          <Button icon={<UploadOutlined />} disabled={busy} onClick={() => fileInputRef.current?.click()}>{source ? '重新导入图片' : '导入图片'}</Button>
          <Button icon={<DownloadOutlined />} disabled={!source} onClick={() => void downloadStitchedPng()}>下载全部PNG</Button>
          <Button icon={<DownloadOutlined />} disabled={!source} onClick={() => void downloadStitchedPsd()}>下载PSD</Button>
          {source && <span className="map-stitch-memory" title={copy.memoryTitle}>{fill(copy.memory, { count: memory.count, bytes: formatBytes(memory.bytes) })}</span>}
          <Button icon={cardsHidden ? <EyeOutlined /> : <EyeInvisibleOutlined />} disabled={!source} aria-pressed={cardsHidden} onClick={() => setCardsHidden(value => !value)}>
            {cardsHidden ? copy.showCards : copy.hideCards}
          </Button>
          <Button icon={<DragOutlined />} disabled={!source} type={panMode ? 'primary' : 'default'} aria-pressed={panMode} onClick={() => setPanMode(value => !value)}>{copy.panMode}</Button>
        </Space>
      </header>

      <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
        onChange={(event) => { void selectSource(event.target.files?.[0] ?? null); event.currentTarget.value = '' }} />
      <input ref={tileFileInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
        onChange={(event) => {
          if (pendingUploadKey) void selectTileUpload(pendingUploadKey, event.target.files?.[0] ?? null)
          event.currentTarget.value = ''
          setPendingUploadKey(null)
        }} />
      {/* Extension-only accept lists keep the state input the single "application/zip" input on the page. */}
      <input ref={godotFileInputRef} type="file" accept=".zip,.json" hidden aria-label={copy.loadGodot}
        onChange={(event) => { void loadGodotPackage(event.target.files?.[0] ?? null); event.currentTarget.value = '' }} />
      <input ref={settingsFileInputRef} type="file" accept="application/json,.json" hidden aria-label={copy.settingsImport}
        onChange={(event) => { void importSettings(event.target.files?.[0] ?? null); event.currentTarget.value = '' }} />
      <input ref={appendFileInputRef} type="file" accept=".zip,.json" hidden aria-label={copy.appendLoad}
        onChange={(event) => { void appendEditState(event.target.files?.[0] ?? null); event.currentTarget.value = '' }} />
      <input ref={stateFileInputRef} type="file" accept="application/zip,application/x-zip-compressed,application/json,.zip,.json" hidden aria-label={copy.loadState}
        onChange={(event) => { void loadEditStateJson(event.target.files?.[0] ?? null); event.currentTarget.value = '' }} />

      <div className="map-stitch-body">
      {!source || !stage ? (
        <main className="map-stitch-empty" onClick={() => fileInputRef.current?.click()} onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); void selectSource(event.dataTransfer.files?.[0] ?? null) }}>
          <UploadOutlined />
          <Title level={3}>导入地图图片</Title>
          <Button type="primary" size="large" icon={<UploadOutlined />}>点击上传图片</Button>
          <Button size="large" onClick={(event) => { event.stopPropagation(); setDialog('beginner') }}>{copy.beginner}</Button>
          <Text type="secondary">也可以把 PNG / JPG / WebP 拖到这里上传。</Text>
        </main>
      ) : (
        <main className={`map-stitch-workspace ${panMode ? 'map-stitch-pan-mode' : ''}`} onContextMenu={(event) => event.preventDefault()}
          onMouseDown={handlePanMouseDown} onMouseMove={handlePanMouseMove} onMouseUp={stopPan} onMouseLeave={stopPan} onWheel={handleWorkspaceWheel}>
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
      {dialog === 'beginner' && (
        <MapBeginnerWizard open lang={lang} copy={copy} provider={provider} onProvider={setProvider} connection={connection}
          onConnect={() => openGenerator()} initialView={view} onClose={() => setDialog(null)}
          onUse={async (file, nextView, nextAspect) => { setAspect(nextAspect); return selectSource(file, nextView) }} />
      )}
      {dialog === 'godot' && <MapGodotExportModal open copy={copy} initialFailure={godotFailure} onClose={() => setDialog(null)} onExport={exportGodot} />}
      {dialog === 'jpg' && <MapJpgModal open copy={copy} onClose={() => setDialog(null)} onConvert={convertJpg} />}
      <MapHelpModal open={dialog === 'help'} copy={copy} onClose={() => setDialog(null)} />
    </div>
  )
}
