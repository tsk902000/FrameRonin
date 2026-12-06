import { useEffect, useRef, useState } from 'react'
import { CENTER_KEY, CENTER_TILE, DEFAULT_FEATHER, FEATHER_STEP, MAX_FEATHER, type ExpandSplit, type Feather, type LoadedImage, type Side, type Tile, type TileKey } from '../../lib/mapStitchCore'
import { expansionTilesFrom, tilesRecord } from '../../lib/mapStitchLayout'
import type { StitchRegion, TileRegions } from '../../lib/mapStitchRegions'
import type { StitchContent, StitchSnapshot } from '../../lib/mapStitchState'
import type { MapView } from '../../lib/mapView'

function without<T>(record: Partial<Record<TileKey, T>>, key: TileKey): Partial<Record<TileKey, T>> {
  if (!(key in record)) return record
  const next = { ...record }
  delete next[key]
  return next
}

/** Core tile state of a Map Stitch project, with immutable update helpers. */
export function useStitchProject() {
  const [view, setView] = useState<MapView>('topdown')
  const [source, setSource] = useState<LoadedImage | null>(null)
  const [tiles, setTiles] = useState<Record<TileKey, Tile>>(() => tilesRecord(expansionTilesFrom({ x: 0, y: 0, w: 1, h: 1 }, 4, 0.15, 0.15)))
  const [uploads, setUploads] = useState<Partial<Record<TileKey, LoadedImage>>>({})
  const [feathers, setFeathers] = useState<Partial<Record<TileKey, Feather>>>({})
  const [replacePixel, setReplacePixel] = useState<Partial<Record<TileKey, boolean>>>({})
  const [hidden, setHidden] = useState<Partial<Record<TileKey, boolean>>>({})
  const [order, setOrder] = useState<Partial<Record<TileKey, number>>>({})
  const [regions, setRegions] = useState<TileRegions>({})
  const [selectedKey, setSelectedKey] = useState<TileKey | null>(null)
  const [horizontalOverlapPercent, setHorizontalOverlapPercent] = useState(15)
  const [verticalOverlapPercent, setVerticalOverlapPercent] = useState(15)
  const [expandSplit, setExpandSplit] = useState<ExpandSplit>(4)
  const latest = useRef({ source, uploads })
  useEffect(() => { latest.current = { source, uploads } })
  useEffect(() => () => {
    const current = latest.current
    if (current.source) URL.revokeObjectURL(current.source.url)
    Object.values(current.uploads).forEach(item => item && URL.revokeObjectURL(item.url))
  }, [])

  function revokeImages(keep: ReadonlySet<string>) {
    const { source: oldSource, uploads: oldUploads } = latest.current
    if (oldSource && !keep.has(oldSource.url)) URL.revokeObjectURL(oldSource.url)
    Object.values(oldUploads).forEach(item => item && !keep.has(item.url) && URL.revokeObjectURL(item.url))
  }

  function startWithSource(loaded: LoadedImage, initialTiles: readonly Tile[]) {
    revokeImages(new Set([loaded.url]))
    setSource(loaded)
    setSelectedKey(null)
    setTiles(tilesRecord(initialTiles))
    setUploads({})
    setReplacePixel({})
    setFeathers({})
    setHidden({})
    setOrder({})
    setRegions({})
  }

  function setTileUpload(key: TileKey, image: LoadedImage) {
    const previous = latest.current.uploads[key]
    if (previous && previous.url !== image.url) URL.revokeObjectURL(previous.url)
    setReplacePixel(prev => ({ ...prev, [key]: false }))
    setUploads(prev => ({ ...prev, [key]: image }))
  }

  /** Replace the main image in place: tiles, regions, feathering and order stay. */
  function replaceSource(image: LoadedImage) {
    const previous = latest.current.source
    if (previous && previous.url !== image.url) URL.revokeObjectURL(previous.url)
    setSource(image)
  }

  function addGeneratedTile(key: TileKey, tile: Tile, image: LoadedImage) {
    setReplacePixel(prev => ({ ...prev, [key]: false }))
    setTiles(prev => ({ ...prev, [key]: tile }))
    setUploads(prev => ({ ...prev, [key]: image }))
  }

  function unloadTile(key: TileKey) {
    const current = latest.current.uploads[key]
    if (current) URL.revokeObjectURL(current.url)
    setUploads(prev => without(prev, key))
    setFeathers(prev => without(prev, key))
    setHidden(prev => without(prev, key))
    setRegions(prev => without(prev, key))
    setOrder(prev => without(prev, key))
  }

  function changeFeather(key: TileKey, side: Side, delta: 1 | -1) {
    setFeathers(prev => {
      const current = prev[key] ?? DEFAULT_FEATHER
      return { ...prev, [key]: { ...current, [side]: Math.max(0, Math.min(MAX_FEATHER, current[side] + delta * FEATHER_STEP)) } }
    })
  }

  function changeOrder(key: TileKey, delta: 1 | -1) {
    setOrder(prev => ({ ...prev, [key]: Math.max(-999, Math.min(999, (prev[key] ?? 0) + delta)) }))
  }

  function setTileRegions(key: TileKey, next: StitchRegion[]) {
    setRegions(prev => (next.length ? { ...prev, [key]: next } : without(prev, key)))
  }

  function applyContent(content: Omit<StitchContent, 'layers'>) {
    setTiles(content.tiles)
    setUploads(content.uploads)
    setFeathers(content.feathers)
    setRegions(content.regions)
    setOrder(content.order)
    setHidden(content.hidden)
    setReplacePixel(content.replacePixel)
  }

  function applySnapshot(snapshot: StitchSnapshot) {
    const keep = new Set([snapshot.source.url, ...Object.values(snapshot.uploads).flatMap(item => (item ? [item.url] : []))])
    revokeImages(keep)
    setSource(snapshot.source)
    setView(snapshot.view)
    applyContent(snapshot)
  }

  function replaceImages(nextSource: LoadedImage | undefined, nextUploads: Partial<Record<TileKey, LoadedImage>>) {
    if (nextSource && latest.current.source) URL.revokeObjectURL(latest.current.source.url)
    Object.keys(nextUploads).forEach(key => {
      const old = latest.current.uploads[key]
      if (old) URL.revokeObjectURL(old.url)
    })
    if (nextSource) setSource(nextSource)
    setUploads(prev => ({ ...prev, ...nextUploads }))
  }

  /** Empty the workspace: every image is released and the tile layout returns to its starting frames. */
  function clearAll() {
    revokeImages(new Set())
    setSource(null)
    setSelectedKey(null)
    applyContent({ tiles: {}, uploads: {}, feathers: {}, regions: {}, order: {}, hidden: {}, replacePixel: {} })
    setTiles(tilesRecord(expansionTilesFrom(CENTER_TILE, expandSplit, horizontalOverlapPercent / 100, verticalOverlapPercent / 100)))
  }

  const overallFor = (key: TileKey): LoadedImage | null => (key === CENTER_KEY ? source : uploads[key] ?? null)

  return {
    view, setView, source, tiles, setTiles, uploads, feathers, replacePixel, hidden, setHidden, order, regions,
    selectedKey, setSelectedKey, horizontalOverlapPercent, setHorizontalOverlapPercent, verticalOverlapPercent, setVerticalOverlapPercent,
    expandSplit, setExpandSplit, startWithSource, replaceSource, setTileUpload, addGeneratedTile, unloadTile, changeFeather, changeOrder,
    setTileRegions, applyContent, applySnapshot, replaceImages, overallFor, clearAll,
  }
}

export type StitchProject = ReturnType<typeof useStitchProject>
