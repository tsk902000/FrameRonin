import { useCallback, useEffect, useRef, useState } from 'react'
import { App } from 'antd'
import { MAX_ACTION_JSON_BYTES, parseCharacterActions, preferredAction } from '../../lib/layerComposer/actions'
import { clampInt, MAX_GRID, uniqueAssetId } from '../../lib/layerComposer/geometry'
import type { LoadedProject } from '../../lib/layerComposer/projectZip'
import { loadSheetImage, releaseSheetImage } from '../../lib/layerComposer/render'
import type { CharacterActions, LayerKind, SheetAsset, SheetImage } from '../../lib/layerComposer/types'
import { imageErrorText, type ComposerCopy } from './composerCopy'

/** Character sheet, action JSON and weapon/effect assets. Owns (and releases) every decoded image. */

export const MAX_ASSETS_PER_KIND = 16
const MAX_FPS = 60
const DEFAULT_FPS = 8

export interface ComposerSources {
  character: SheetImage | null
  cols: number
  rows: number
  actions: CharacterActions | null
  actionName: string
  fps: number
  weapons: SheetAsset[]
  effects: SheetAsset[]
  setCols: (value: number) => void
  setRows: (value: number) => void
  setFps: (value: number) => void
  selectAction: (name: string) => void
  loadCharacter: (file: File) => Promise<void>
  loadActions: (file: File) => Promise<boolean>
  addAssets: (kind: LayerKind, files: File[]) => Promise<void>
  replaceAsset: (kind: LayerKind, id: string, file: File) => Promise<void>
  removeAsset: (kind: LayerKind, id: string) => void
  patchAsset: (kind: LayerKind, id: string, patch: Partial<Pick<SheetAsset, 'cols' | 'rows' | 'frameMode'>>) => void
  adoptProject: (project: LoadedProject) => void
}

function assetName(file: File): string {
  return file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'asset'
}

/** Tracks decoded images: `adopt` takes ownership, `drop` releases one, unmount releases the rest. */
function useOwnedImages() {
  const owned = useRef(new Set<SheetImage>())
  useEffect(() => {
    const images = owned.current
    return () => {
      images.forEach(releaseSheetImage)
      images.clear()
    }
  }, [])
  const adopt = useCallback((image: SheetImage) => {
    owned.current.add(image)
    return image
  }, [])
  const drop = useCallback((image: SheetImage | null | undefined) => {
    if (image && owned.current.delete(image)) releaseSheetImage(image)
  }, [])
  return { adopt, drop }
}

type OwnedImages = ReturnType<typeof useOwnedImages>

function useCharacterState() {
  const [character, setCharacter] = useState<SheetImage | null>(null)
  const [cols, setColsState] = useState(4)
  const [rows, setRowsState] = useState(1)
  const [actions, setActions] = useState<CharacterActions | null>(null)
  const [actionName, setActionName] = useState('')
  const [fps, setFpsState] = useState(DEFAULT_FPS)
  const setCols = useCallback((value: number) => setColsState(clampInt(value, 1, MAX_GRID)), [])
  const setRows = useCallback((value: number) => setRowsState(clampInt(value, 1, MAX_GRID)), [])
  const setFps = useCallback((value: number) => setFpsState(clampInt(value, 1, MAX_FPS)), [])
  return { character, setCharacter, cols, setCols, rows, setRows, actions, setActions, actionName, setActionName, fps, setFps }
}

type CharacterState = ReturnType<typeof useCharacterState>

/** Character sheet and action JSON loading; the grid follows frame sizes declared in the JSON. */
function useCharacterLoaders(state: CharacterState, images: OwnedImages, copy: ComposerCopy) {
  const { message } = App.useApp()
  const { character, setCharacter, actions, setActions, setActionName, setCols, setRows, setFps } = state
  const { adopt, drop } = images

  const selectAction = useCallback((name: string) => {
    setActionName(name)
    const clip = actions?.clips.find(item => item.name === name)
    if (clip?.fps) setFps(clip.fps)
  }, [actions, setActionName, setFps])

  const loadCharacter = useCallback(async (file: File) => {
    try {
      const image = adopt(await loadSheetImage(file))
      drop(character)
      setCharacter(image)
      if (actions?.frameWidth && !actions.columns) setCols(Math.floor(image.width / actions.frameWidth))
      if (actions?.frameHeight && !actions.rows) setRows(Math.floor(image.height / actions.frameHeight))
    } catch (error) {
      message.error(imageErrorText(copy, error))
    }
  }, [actions, adopt, character, copy, drop, message, setCharacter, setCols, setRows])

  const loadActions = useCallback(async (file: File) => {
    try {
      if (file.size > MAX_ACTION_JSON_BYTES) throw new Error('JSON_TOO_LARGE')
      const parsed = parseCharacterActions(await file.text(), file.name)
      const name = preferredAction(parsed.clips)
      setActions(parsed)
      setActionName(name)
      const columns = parsed.columns ?? (parsed.frameWidth && character ? Math.floor(character.width / parsed.frameWidth) : undefined)
      const rowCount = parsed.rows ?? (parsed.frameHeight && character ? Math.floor(character.height / parsed.frameHeight) : undefined)
      if (columns) setCols(columns)
      if (rowCount) setRows(rowCount)
      setFps(parsed.clips.find(clip => clip.name === name)?.fps ?? parsed.fps ?? DEFAULT_FPS)
      message.success(copy.jsonLoaded(parsed.clips.length))
      return true
    } catch {
      message.error(copy.jsonFailed)
      return false
    }
  }, [character, copy, message, setActionName, setActions, setCols, setFps, setRows])
  return { selectAction, loadCharacter, loadActions }
}

/** Weapon and effect sheets: add (up to MAX_ASSETS_PER_KIND), replace, remove and grid/frame-mode edits. */
function useAssetSources(images: OwnedImages, copy: ComposerCopy) {
  const { message } = App.useApp()
  const { adopt, drop } = images
  const [weapons, setWeapons] = useState<SheetAsset[]>([])
  const [effects, setEffects] = useState<SheetAsset[]>([])
  const listOf = (kind: LayerKind) => (kind === 'weapon' ? weapons : effects)
  const setList = useCallback((kind: LayerKind, change: (list: SheetAsset[]) => SheetAsset[]) => {
    if (kind === 'weapon') setWeapons(change)
    else setEffects(change)
  }, [])

  const addAssets = async (kind: LayerKind, files: File[]) => {
    const current = listOf(kind)
    const added: SheetAsset[] = []
    for (const file of files.slice(0, Math.max(0, MAX_ASSETS_PER_KIND - current.length))) {
      try {
        const sheet = adopt(await loadSheetImage(file))
        const name = assetName(file)
        added.push({ id: uniqueAssetId(kind, name, [...current, ...added]), name, sheet, cols: 1, rows: 1, frameMode: 'loop' })
      } catch (error) {
        message.error(`${file.name}: ${imageErrorText(copy, error)}`)
      }
    }
    if (added.length) setList(kind, list => [...list, ...added])
  }

  const replaceAsset = async (kind: LayerKind, id: string, file: File) => {
    const target = listOf(kind).find(item => item.id === id)
    if (!target) return
    try {
      const sheet = adopt(await loadSheetImage(file))
      drop(target.sheet)
      setList(kind, list => list.map(item => (item.id === id ? { ...item, name: assetName(file), sheet } : item)))
      message.success(copy.imageReplaced)
    } catch (error) {
      message.error(imageErrorText(copy, error))
    }
  }

  const removeAsset = (kind: LayerKind, id: string) => {
    drop(listOf(kind).find(item => item.id === id)?.sheet)
    setList(kind, list => list.filter(item => item.id !== id))
  }

  const patchAsset = useCallback((kind: LayerKind, id: string, patch: Partial<Pick<SheetAsset, 'cols' | 'rows' | 'frameMode'>>) => {
    setList(kind, list => list.map(item => (item.id === id ? { ...item, ...patch } : item)))
  }, [setList])
  return { weapons, setWeapons, effects, setEffects, addAssets, replaceAsset, removeAsset, patchAsset }
}

export function useComposerSources(copy: ComposerCopy): ComposerSources {
  const images = useOwnedImages()
  const state = useCharacterState()
  const loaders = useCharacterLoaders(state, images, copy)
  const assets = useAssetSources(images, copy)
  const { adopt, drop } = images

  const adoptProject = (project: LoadedProject) => {
    drop(state.character)
    for (const item of [...assets.weapons, ...assets.effects]) drop(item.sheet)
    for (const image of [project.character, ...project.weapons.map(item => item.sheet), ...project.effects.map(item => item.sheet)]) adopt(image)
    state.setCharacter(project.character)
    state.setCols(project.cols)
    state.setRows(project.rows)
    state.setActions(project.actions)
    state.setActionName(project.actionName)
    state.setFps(project.fps)
    assets.setWeapons(project.weapons)
    assets.setEffects(project.effects)
  }

  const { character, cols, rows, actions, actionName, fps, setCols, setRows, setFps } = state
  const { weapons, effects, addAssets, replaceAsset, removeAsset, patchAsset } = assets
  return {
    character, cols, rows, actions, actionName, fps, weapons, effects,
    setCols, setRows, setFps, ...loaders, addAssets, replaceAsset, removeAsset, patchAsset, adoptProject,
  }
}
