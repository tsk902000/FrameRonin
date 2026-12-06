import type { Dispatch, SetStateAction } from 'react'
import { message } from 'antd'
import type JSZip from 'jszip'
import type { ImageAgent } from '../../api'
import { MapArchiveReader } from '../../lib/mapRegionArchive'
import { openRegionMap, type RegionMap } from '../../lib/mapRegionLayers'
import { downloadBlob, getBaseName, isRecord, numberOr, safeFilename, type LoadedImage, type Tile } from '../../lib/mapStitchCore'
import type { StitchModel } from '../../lib/mapStitchExport'
import { GodotImagesMissingError, readGodotStitch } from '../../lib/mapStitchGodotImport'
import { parseSettingsJson, settingsJson, type MapStitchSettings } from '../../lib/mapStitchSettings'
import { appendSnapshot, loadStitchSnapshot, revokeSnapshotImages, type StitchSnapshot } from '../../lib/mapStitchState'
import type { MapAspect } from '../../lib/mapStylePresets'
import { isStitchLayer, type LayerPromptSettings, type StitchLayer } from '../../lib/mapTileLayers'
import { fill, type MapStitchCopy } from './copy'
import { readStateFile, saveStateArchive } from './stitchIo'
import type { StitchProject } from './useStitchProject'
import type { StitchQueue } from './useStitchQueue'
import type { TileLayerPipeline } from './useTileLayers'

const REGION_ARCHIVE_LIMIT = 128 * 1024 * 1024

/** Canvas and editor settings saved with a state and restored from it. */
export interface StitchUi {
  pan: { x: number; y: number }
  zoom: number
  hidePreviewBorders: boolean
  activeLayer: StitchLayer
  layerPrompts: LayerPromptSettings
  aspect: MapAspect
  setPan: (pan: { x: number; y: number }) => void
  setZoom: (zoom: number) => void
  setHidePreviewBorders: (hide: boolean) => void
  setActiveLayer: (layer: StitchLayer) => void
  setLayerPrompts: Dispatch<SetStateAction<LayerPromptSettings>>
  setAspect: (aspect: MapAspect) => void
  /** Clear transient editing state (processing tile, pending upload, region drawing) after the project is replaced. */
  resetEditing: () => void
}

interface StitchIoOptions {
  copy: MapStitchCopy
  model: StitchModel | null
  project: StitchProject
  pipeline: TileLayerPipeline
  queue: Pick<StitchQueue, 'controls' | 'setControls'>
  provider: ImageAgent
  setProvider: (provider: ImageAgent) => void
  ui: StitchUi
  layerCopy: RegionMap | null
  setLayerCopy: (map: RegionMap | null) => void
  /** Selected tile that an appended state is anchored at. */
  anchorTile: Tile | undefined
  fitZoom: (image: LoadedImage, tiles: readonly Tile[]) => number
  clampZoom: (zoom: number) => number
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Outcome of "Load Godot": loaded, failed (already reported) or waiting for images the manifest references. */
export type GodotLoadResult =
  | { status: 'loaded' }
  | { status: 'failed' }
  | { status: 'missing'; manifest: string; missing: readonly string[] }

/** Saving, loading and appending stitch states, restoring Godot packages and the settings JSON. */
export function useStitchIo(options: StitchIoOptions) {
  const { copy, model, project, pipeline, ui } = options

  /** Editor settings saved next to the tiles in a state ZIP or the local cache. */
  const stateExtras = (): Record<string, unknown> => ({
    selectedKey: project.selectedKey, horizontalOverlapPercent: project.horizontalOverlapPercent, verticalOverlapPercent: project.verticalOverlapPercent,
    expandSplit: project.expandSplit, pan: ui.pan, zoom: ui.zoom, hidePreviewBorders: ui.hidePreviewBorders, activeLayer: ui.activeLayer, layerPrompts: ui.layerPrompts,
  })

  const saveState = async () => {
    if (!model) return
    try {
      const blob = await saveStateArchive({ ...model, view: project.view }, stateExtras(), options.layerCopy)
      downloadBlob(blob, `${safeFilename(getBaseName(model.source.file))}_map_stitch_state.zip`)
      message.success('拼接状态已保存')
    } catch (error) {
      message.error(`保存拼接状态失败：${String(error)}`)
    }
  }

  const applyUiState = (state: Record<string, unknown>) => {
    const split = state.expandSplit
    project.setSelectedKey(typeof state.selectedKey === 'string' ? state.selectedKey : null)
    project.setHorizontalOverlapPercent(Math.max(0, Math.min(50, numberOr(state.horizontalOverlapPercent, 15))))
    project.setVerticalOverlapPercent(Math.max(0, Math.min(50, numberOr(state.verticalOverlapPercent, 15))))
    project.setExpandSplit(split === 8 || split === 12 ? split : 4)
    ui.setPan(isRecord(state.pan) ? { x: numberOr(state.pan.x, 0), y: numberOr(state.pan.y, 0) } : { x: 0, y: 0 })
    ui.setZoom(options.clampZoom(numberOr(state.zoom, 1)))
    ui.setHidePreviewBorders(state.hidePreviewBorders === true)
    ui.setActiveLayer(isStitchLayer(state.activeLayer) ? state.activeLayer : 'overall')
    if (!isRecord(state.layerPrompts)) return
    const prompts = state.layerPrompts
    const text = (value: unknown, fallback: string) => (typeof value === 'string' ? value : fallback)
    ui.setLayerPrompts(previous => ({
      include: text(prompts.include, previous.include), exclude: text(prompts.exclude, previous.exclude),
      blackExtra: text(prompts.blackExtra, previous.blackExtra), surfaceExtra: text(prompts.surfaceExtra, previous.surfaceExtra),
    }))
  }

  const applySnapshot = (snapshot: StitchSnapshot) => {
    project.applySnapshot(snapshot)
    pipeline.replaceAll(snapshot.layers)
    ui.resetEditing()
  }

  /**
   * Validate a saved state (with its archive), replace the project with it and return what was applied. Throws when
   * invalid. When `canApply` turns false while the files are read, nothing is applied and null is returned.
   */
  const applyLoadedState = async (state: unknown, zip?: JSZip, canApply: () => boolean = () => true): Promise<{ snapshot: StitchSnapshot; layerCopy: RegionMap | null } | null> => {
    const regionProject = zip?.file('region-project.zip')
    const nextLayerCopy = regionProject
      ? await openRegionMap(new File([await new MapArchiveReader(REGION_ARCHIVE_LIMIT).read(regionProject, REGION_ARCHIVE_LIMIT)], 'region-project.zip'))
      : null
    const snapshot = await loadStitchSnapshot(state, zip)
    if (!canApply()) {
      revokeSnapshotImages(snapshot)
      return null
    }
    applySnapshot(snapshot)
    options.setLayerCopy(nextLayerCopy)
    if (isRecord(state)) applyUiState(state)
    return { snapshot, layerCopy: nextLayerCopy }
  }

  const loadState = async (file: File | null) => {
    if (!file) return
    try {
      const { state, zip } = await readStateFile(file)
      await applyLoadedState(state, zip)
      message.success('拼接状态已加载')
    } catch (error) {
      message.error(`加载拼接状态失败：${String(error)}`)
    }
  }

  const appendState = async (file: File | null) => {
    const anchor = options.anchorTile
    if (!file || !model || !anchor) return
    let snapshot: StitchSnapshot | null = null
    try {
      const { state, zip } = await readStateFile(file)
      snapshot = await loadStitchSnapshot(state, zip)
      const merged = appendSnapshot(model, model.source, snapshot, anchor)
      project.applyContent(merged)
      pipeline.replaceAll(merged.layers)
      message.success(fill(copy.appended, { n: merged.added }))
    } catch (error) {
      if (snapshot) revokeSnapshotImages(snapshot)
      message.error(`加载拼接状态失败：${String(error)}`)
    }
  }

  /** Restore from a Godot ZIP or loose manifest + images; reports missing images so the picker can ask for them. */
  const loadGodot = async (files: readonly File[]): Promise<GodotLoadResult> => {
    if (!files.length) return { status: 'failed' }
    try {
      const restored = await readGodotStitch(files)
      applySnapshot(restored.snapshot)
      options.setLayerCopy(null)
      project.setSelectedKey(null)
      project.setHorizontalOverlapPercent(restored.overlap.horizontal)
      project.setVerticalOverlapPercent(restored.overlap.vertical)
      project.setExpandSplit(restored.expandSplit)
      ui.setPan({ x: 0, y: 0 })
      ui.setZoom(options.fitZoom(restored.snapshot.source, Object.values(restored.snapshot.tiles)))
      message.success(copy.godotRestored)
      return { status: 'loaded' }
    } catch (error) {
      if (error instanceof GodotImagesMissingError) return { status: 'missing', manifest: error.manifest, missing: error.missing }
      message.error(errorText(error))
      return { status: 'failed' }
    }
  }

  const currentSettings = (): MapStitchSettings => ({
    provider: options.provider, queuePrompt: options.queue.controls.prompt, styleId: options.queue.controls.styleId, view: project.view,
    aspect: ui.aspect, layerPrompts: ui.layerPrompts, concurrency: options.queue.controls.concurrency, expandSplit: project.expandSplit,
    horizontalOverlapPercent: project.horizontalOverlapPercent, verticalOverlapPercent: project.verticalOverlapPercent,
    memoryGuard: options.queue.controls.memoryGuard, memoryLimitMb: options.queue.controls.memoryLimitMb,
  })

  const exportSettings = () => {
    downloadBlob(new Blob([settingsJson(currentSettings())], { type: 'application/json' }), 'map_stitch_settings.json')
    message.success(copy.settingsExported)
  }

  /** Apply validated settings. The agent choice is remembered app-wide, so stored preferences may leave it alone. */
  const applySettings = (next: MapStitchSettings, withProvider = true) => {
    if (withProvider) options.setProvider(next.provider)
    options.queue.setControls(previous => ({
      ...previous, prompt: next.queuePrompt, styleId: next.styleId, concurrency: next.concurrency,
      memoryGuard: next.memoryGuard, memoryLimitMb: next.memoryLimitMb,
    }))
    project.setView(next.view)
    ui.setAspect(next.aspect)
    ui.setLayerPrompts(next.layerPrompts)
    project.setExpandSplit(next.expandSplit)
    project.setHorizontalOverlapPercent(next.horizontalOverlapPercent)
    project.setVerticalOverlapPercent(next.verticalOverlapPercent)
  }

  const importSettings = async (file: File | null) => {
    if (!file) return
    try {
      applySettings(parseSettingsJson(await file.text(), currentSettings()))
      message.success(copy.settingsImported)
    } catch (error) {
      message.error(errorText(error))
    }
  }

  return { saveState, loadState, appendState, loadGodot, exportSettings, importSettings, stateExtras, applyLoadedState, currentSettings, applySettings }
}
