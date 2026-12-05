import { useCallback, useMemo } from 'react'
import {
  compositionDuration, exportTimeline, type ComposerLayer, type ComposerSettings, type ExportTimeline,
} from '../../lib/gifComposer/model'
import type { GifComposerCopy } from './gifComposerCopy'
import {
  useCompositionPersistence, useCompositionStore, useGifOutput, useLayerEdits, useLayerImport,
} from './useGifCompositionParts'

export { DEFAULT_OPTIONS, type ComposedGif, type ComposerBusy, type RestoreStatus } from './useGifCompositionParts'

function useTimeline(layers: ComposerLayer[], settings: ComposerSettings) {
  const duration = compositionDuration(layers, settings)
  return useMemo((): { timeline: ExportTimeline | null; error: unknown } => {
    try {
      return { timeline: exportTimeline(duration, settings.fps), error: null }
    } catch (error) {
      return { timeline: null, error }
    }
  }, [duration, settings.fps])
}

/** State and actions of the GIF composer; layers are ordered top (index 0) to bottom. */
export function useGifComposition(copy: GifComposerCopy) {
  const store = useCompositionStore()
  const { layers, settings, frameState } = store
  const duration = compositionDuration(layers, settings)
  const { timeline, error: timelineError } = useTimeline(layers, settings)
  const frame = Math.min(frameState, Math.max(0, (timeline?.times.length ?? 1) - 1))
  const output = useGifOutput(store, copy)
  const { restore, canSave, save } = useCompositionPersistence(store, copy)
  const addFiles = useLayerImport(store, output)
  const edits = useLayerEdits(store, output)
  const { compose: composeLayers } = output
  const compose = useCallback(() => composeLayers(layers, settings), [composeLayers, layers, settings])
  return {
    layers, selectedId: store.selectedId, setSelectedId: store.setSelectedId, settings, options: store.options, setOptions: store.setOptions,
    frame, setFrame: store.setFrame, busy: store.busy, progress: output.progress, restore, canSave, result: output.result, error: output.error,
    duration, timeline, timelineError, addFiles, ...edits, compose, save, cancel: output.cancel,
  }
}

export type GifComposition = ReturnType<typeof useGifComposition>
