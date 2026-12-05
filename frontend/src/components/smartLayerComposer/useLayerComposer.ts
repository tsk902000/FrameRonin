import { useCallback, useMemo, useState } from 'react'
import { App } from 'antd'
import {
  clampInt, computeViewport, defaultPlacement, fitPlacements, frameRefSize, frameRefValid, makeId, MAX_FRAMES, pickAsset,
  pivotAt, resolveAsset, resolveTransform, round3, sheetGrid, toWorldPoint,
} from '../../lib/layerComposer/geometry'
import { applyPatch, readWeaponTransforms } from '../../lib/layerComposer/project'
import { loadProjectZip } from '../../lib/layerComposer/projectZip'
import type {
  ComposeInput, FrameRef, Grid, LayerKind, Placement, Point, ResolvedAsset, Viewport,
} from '../../lib/layerComposer/types'
import type { ComposerCopy } from './composerCopy'
import { useComposerSources, type ComposerSources } from './useComposerSources'
import { copyOcclusion, usePlacementHistory } from './usePlacementHistory'

export interface ComposerDerived {
  grid: Grid | null
  frames: FrameRef[]
  frameW: number
  frameH: number
  weapons: ResolvedAsset[]
  effects: ResolvedAsset[]
  placements: Placement[]
  effectPlacements: Placement[]
  viewport: Viewport | null
  input: ComposeInput | null
}

function useDerived(sources: ComposerSources, lists: { placements: Placement[]; effectPlacements: Placement[] }): ComposerDerived {
  const { character, cols, rows, actions, actionName } = sources
  const grid = useMemo(() => (character ? sheetGrid(character.width, character.height, cols, rows) : null), [character, cols, rows])
  const frames = useMemo<FrameRef[]>(() => {
    if (!character) return []
    const all: FrameRef[] = grid ? Array.from({ length: grid.frameCount }, (_, index) => ({ kind: 'grid', index })) : []
    const clip = actions?.clips.find(item => item.name === actionName)
    const valid = clip ? clip.frames.filter(ref => frameRefValid(ref, grid, character.width, character.height)) : []
    return (valid.length ? valid : all).slice(0, MAX_FRAMES)
  }, [actionName, actions, character, grid])
  const weapons = useMemo(() => sources.weapons.flatMap(asset => resolveAsset(asset) ?? []), [sources.weapons])
  const effects = useMemo(() => sources.effects.flatMap(asset => resolveAsset(asset) ?? []), [sources.effects])
  const placements = useMemo(() => fitPlacements(lists.placements, frames.length), [frames.length, lists.placements])
  const effectPlacements = useMemo(() => fitPlacements(lists.effectPlacements, frames.length), [frames.length, lists.effectPlacements])
  return useMemo(() => {
    const sizes = frames.flatMap(ref => frameRefSize(ref, grid) ?? [])
    const frameW = Math.max(0, ...sizes.map(size => size.w))
    const frameH = Math.max(0, ...sizes.map(size => size.h))
    const viewport = frames.length && frameW && frameH
      ? computeViewport({ frameW, frameH, frameCount: frames.length, weapons, effects, placements, effectPlacements })
      : null
    const input = character && viewport
      ? { character, characterGrid: grid, frames, frameW, frameH, weapons, effects, placements, effectPlacements, viewport }
      : null
    return { grid, frames, frameW, frameH, weapons, effects, placements, effectPlacements, viewport, input }
  }, [character, effectPlacements, effects, frames, grid, placements, weapons])
}

function transformFrom(source: Placement, item: ResolvedAsset | null, kind: LayerKind) {
  const t = item ? resolveTransform(source, item.grid.frameW, item.grid.frameH) : null
  return (target: Placement): Placement => ({
    ...target,
    visible: source.visible,
    assetId: source.assetId,
    x: t?.x ?? target.x,
    y: t?.y ?? target.y,
    pivotX: t?.pivotX ?? target.pivotX,
    pivotY: t?.pivotY ?? target.pivotY,
    rotation: t?.rotationDeg ?? target.rotation,
    scale: t?.scale ?? target.scale,
    opacity: kind === 'effect' ? source.opacity : target.opacity,
  })
}

export function useLayerComposer(copy: ComposerCopy) {
  const { message } = App.useApp()
  const sources = useComposerSources(copy)
  const history = usePlacementHistory()
  const derived = useDerived(sources, history.lists)
  const [frameState, setFrameState] = useState(0)
  const [target, setTarget] = useState<LayerKind>('weapon')
  const [outputCols, setOutputCols] = useState(4)
  const [busy, setBusy] = useState<string | null>(null)
  const frameCount = derived.frames.length
  const frame = Math.min(frameState, Math.max(0, frameCount - 1))
  const kind: LayerKind = target === 'effect' && derived.effects.length ? 'effect' : 'weapon'
  const lists = kind === 'effect' ? derived.effectPlacements : derived.placements
  const current = lists[frame] ?? defaultPlacement()
  const currentAsset = pickAsset(current, kind === 'effect' ? derived.effects : derived.weapons)
  const weaponPlacement = derived.placements[frame] ?? defaultPlacement()

  const setFrame = useCallback((value: number) => setFrameState(clampInt(value, 0, Math.max(0, frameCount - 1))), [frameCount])

  const { edit, reset } = history
  const editLayer = useCallback((layer: LayerKind, change: (p: Placement, i: number) => Placement | null, record = true) => {
    edit(layer, frameCount, list => list.map((p, i) => change(p, i) ?? p), record)
  }, [edit, frameCount])

  const update = useCallback((change: (p: Placement) => Placement, record = true) => {
    editLayer(kind, (p, i) => (i === frame ? change(p) : null), record)
  }, [editLayer, frame, kind])

  const updateOcclusion = useCallback((change: (p: Placement) => Placement, record = true) => {
    editLayer('weapon', (p, i) => (i === frame ? change(p) : null), record)
  }, [editLayer, frame])

  const applyTransform = useCallback((remainingOnly: boolean) => {
    const apply = transformFrom(current, currentAsset, kind)
    editLayer(kind, (p, i) => (remainingOnly && i < frame ? null : apply(p)))
    message.success(remainingOnly ? copy.appliedRemaining : copy.applied)
  }, [copy, current, currentAsset, editLayer, frame, kind, message])

  const applyOcclusion = useCallback((remainingOnly: boolean) => {
    editLayer('weapon', (p, i) => (i === frame || (remainingOnly && i < frame) ? null : copyOcclusion(weaponPlacement, p)))
    message.success(remainingOnly ? copy.appliedRemaining : copy.applied)
  }, [copy, editLayer, frame, message, weaponPlacement])

  const centerPivot = useCallback(() => {
    if (!currentAsset) return
    const { frameW: w, frameH: h } = currentAsset.grid
    update(p => {
      const center = toWorldPoint(w / 2, h / 2, p, w, h)
      return pivotAt(p, center.x, center.y, w, h)
    })
  }, [currentAsset, update])

  const setPivotAt = useCallback((point: Point) => {
    if (!currentAsset) return
    update(p => pivotAt(p, point.x, point.y, currentAsset.grid.frameW, currentAsset.grid.frameH))
  }, [currentAsset, update])

  const resetFrame = useCallback(() => {
    update(p => ({ ...p, x: 0, y: 0, pivotX: undefined, pivotY: undefined, rotation: 0, scale: 1, opacity: kind === 'effect' ? 1 : p.opacity }))
  }, [kind, update])

  const nudge = useCallback((dx: number, dy: number) => update(p => ({ ...p, x: p.x + dx, y: p.y + dy })), [update])
  const rotateBy = useCallback((deg: number) => update(p => ({ ...p, rotation: round3(p.rotation + deg) })), [update])

  const beginStroke = useCallback((point: Point, size: number): string => {
    const id = makeId('stroke')
    updateOcclusion(p => ({ ...p, strokes: [...p.strokes, { id, size, points: [point] }] }))
    return id
  }, [updateOcclusion])

  const extendStroke = useCallback((id: string, point: Point) => {
    updateOcclusion(p => ({
      ...p,
      strokes: p.strokes.map(stroke => {
        const last = stroke.points[stroke.points.length - 1]
        if (stroke.id !== id || (last && Math.hypot(last.x - point.x, last.y - point.y) < 0.75)) return stroke
        return { ...stroke, points: [...stroke.points, point] }
      }),
    }), false)
  }, [updateOcclusion])

  const removeAsset = useCallback((layer: LayerKind, id: string) => {
    sources.removeAsset(layer, id)
    editLayer(layer, p => (p.assetId === id ? { ...p, assetId: undefined, visible: false } : null), false)
  }, [editLayer, sources])

  const loadProject = useCallback(async (file: File) => {
    setBusy('project')
    try {
      const project = await loadProjectZip(file)
      sources.adoptProject(project)
      reset({ placements: project.placements, effectPlacements: project.effectPlacements })
      setOutputCols(project.outputCols)
      setFrameState(0)
      message.success(copy.projectLoaded)
    } catch (error) {
      message.error(`${copy.projectFailed} ${error instanceof Error ? error.message : ''}`.trim())
    } finally {
      setBusy(null)
    }
  }, [copy, message, reset, sources])

  const loadWeaponJson = useCallback(async (file: File) => {
    try {
      const patches = readWeaponTransforms(await file.text())
      editLayer('weapon', (p, i) => (patches[i] ? applyPatch(p, patches[i]) : null))
      message.success(copy.weaponJsonLoaded(Math.min(frameCount, patches.filter(Boolean).length)))
    } catch {
      message.error(copy.weaponJsonFailed)
    }
  }, [copy, editLayer, frameCount, message])

  return {
    sources, derived, history, frame, frameCount, setFrame,
    target: kind, setTarget, current, currentAsset, weaponPlacement, outputCols, setOutputCols, busy, setBusy,
    update, updateOcclusion, applyTransform, applyOcclusion, centerPivot, setPivotAt, resetFrame, nudge, rotateBy,
    beginStroke, extendStroke, removeAsset, loadProject, loadWeaponJson,
  }
}

export type LayerComposerController = ReturnType<typeof useLayerComposer>
