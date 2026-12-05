import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Segmented, Tabs } from 'antd'
import type * as THREE from 'three'
import type { PlacedTown } from '../../lib/wuxiaTown'
import WorldPreview3D, { type PreviewFocus } from '../WorldPreview3D'
import type { WuxiaCopy } from './wuxiaDreamCopy'
import type { ActorFrames } from './wuxiaHooks'
import { disposeTextures, paintWuxiaMap, townObjects, worldBase, type MapView } from './wuxiaPreviewScene'

const MAP_SIZE = 640
const BASE_SIZE = 1024

interface Props { placed: PlacedTown; frames: ActorFrames; copy: WuxiaCopy }

function TownMap({ placed, frames, copy: c }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [view, setView] = useState<MapView>('town')
  const base = useMemo(() => worldBase(placed.world, BASE_SIZE), [placed.world])
  useEffect(() => { if (canvas.current) paintWuxiaMap(canvas.current, base, placed, frames, view) }, [base, placed, frames, view])
  return <>
    <Segmented value={view} onChange={value => setView(value as MapView)}
      options={[{ value: 'town', label: c.townView }, { value: 'world', label: c.worldView }]} />
    <canvas ref={canvas} width={MAP_SIZE} height={MAP_SIZE} role="img" aria-label={c.mapLabel} data-view={view}
      data-buildings={placed.town.buildings.length} data-actors={placed.spots.length}
      style={{ width: '100%', display: 'block', borderRadius: 8, marginTop: 8 }} />
  </>
}

function TownPreview3D({ placed, frames, copy: c }: Props) {
  const made = useRef<THREE.Object3D[]>([])
  const decorate = useCallback(() => {
    disposeTextures(made.current)
    made.current = townObjects(placed, frames)
    return made.current
  }, [placed, frames])
  useEffect(() => () => disposeTextures(made.current), [])
  const b = placed.town.bounds
  const radius = Math.max(30, Math.max(b.maxX - b.minX, b.maxZ - b.minZ) * 0.75)
  const { x, y, z } = placed.frame
  const focus = useMemo<PreviewFocus>(() => ({ x, y, z, radius }), [x, y, z, radius])
  return <WorldPreview3D world={placed.world} label={c.preview3dLabel} unavailable={c.webgl} decorate={decorate} focus={focus} />
}

/** Map and 3D views of the placed town and its actors on the shared world. */
export default function WuxiaPreview(props: Props) {
  const [tab, setTab] = useState<'map' | '3d'>('map')
  return <Tabs activeKey={tab} onChange={key => setTab(key as 'map' | '3d')} destroyOnHidden items={[
    { key: 'map', label: props.copy.map2d, children: <TownMap {...props} /> },
    { key: '3d', label: props.copy.preview3d, children: <TownPreview3D {...props} /> },
  ]} />
}
