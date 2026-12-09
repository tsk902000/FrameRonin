import { useEffect, useRef, useState, type RefObject } from 'react'
import { App, Button, Checkbox, Flex, Input, InputNumber, Segmented, Select, Typography } from 'antd'
import { useAgentImageGenerator } from '../../agentImage/context'
import {
  buildBorderAtlas, BORDER_EDGE_MAX, BORDER_EDGE_MIN, type BorderEdgeStyle, type BorderKind, type BuiltBorderSet,
} from '../../lib/tileBorders'
import { projectAtlasFile, unprojectIsoTile, type TileMapShape } from '../../lib/tileIsometric'
import { TILE_MAP_MAX_ATLAS_BYTES, TILE_MAP_MAX_IMAGE_PIXELS } from '../../lib/tileMapLimits'
import type { TileMapGrid } from '../../lib/tileMapProject'
import { makeSeamless, seamReport, texturePixels } from '../../lib/textureSeams'
import { useTileText, type TileTextKey } from './tileMapText'
import { useTileModelText } from './tileModelText'

const CHECKERBOARD = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 12px 12px'
const DEFAULT_EDGE = 25
const NAME_LIMIT = 40

interface TerrainSource {
  bitmap: ImageBitmap
  url: string
  /** Whether the texture shows a seam when it repeats, as every tile of a border set repeats it. */
  seam: boolean
}

/** A terrain texture from its pixels, with its seam checked. */
async function sourceFrom(texture: ImageData): Promise<TerrainSource> {
  const canvas = new OffscreenCanvas(texture.width, texture.height)
  canvas.getContext('2d')!.putImageData(texture, 0, 0)
  const bitmap = await createImageBitmap(texture)
  return { bitmap, url: URL.createObjectURL(await canvas.convertToBlob({ type: 'image/png' })), seam: seamReport(texture).visible }
}

/** The pixels of a terrain texture already loaded. */
function sourcePixels(source: TerrainSource): ImageData {
  const canvas = new OffscreenCanvas(source.bitmap.width, source.bitmap.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(source.bitmap, 0, 0)
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

type Slot = 'base' | 'border'

interface TileBorderBuilderProps {
  grid: TileMapGrid
  shape: TileMapShape
  atlas?: { bitmap: ImageBitmap; columns: number }
  selectedTile: number
  disabled: boolean
  onBuilt: (set: BuiltBorderSet) => Promise<boolean>
}

function useTerrainSource() {
  const [source, setSource] = useState<TerrainSource>()
  useEffect(() => () => {
    if (!source) return
    source.bitmap.close()
    URL.revokeObjectURL(source.url)
  }, [source])
  return [source, setSource] as const
}

/**
 * A palette tile as a terrain texture. On an isometric map the diamond is un-projected into a square texture
 * (its side is the tile height), so borders can be built from tiles already in an iso tile set at any ratio.
 */
async function tileSource(atlas: { bitmap: ImageBitmap; columns: number }, index: number, grid: TileMapGrid, iso: boolean): Promise<TerrainSource> {
  const { tileWidth: w, tileHeight: h } = grid
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
  ctx.drawImage(atlas.bitmap, (index % atlas.columns) * w, Math.floor(index / atlas.columns) * h, w, h, 0, 0, w, h)
  return sourceFrom(iso ? unprojectIsoTile(ctx.getImageData(0, 0, w, h), h) : ctx.getImageData(0, 0, w, h))
}

function terrainPrompt(name: string) {
  return `Create one seamless, top-down pixel-art ${name} ground texture that tiles on all four sides. `
    + 'Fill the whole square edge to edge with no border, grid, objects, shadows or text.'
}

export default function TileBorderBuilder({ grid, shape, atlas, selectedTile, disabled, onBuilt }: TileBorderBuilderProps) {
  const text = useTileText()
  const modelText = useTileModelText()
  const { message } = App.useApp()
  const { openGenerator } = useAgentImageGenerator()
  const [kind, setKind] = useState<BorderKind>('blob')
  const [base, setBase] = useTerrainSource()
  const [border, setBorder] = useTerrainSource()
  const [names, setNames] = useState({ base: text('baseDefault'), border: text('borderDefault') })
  const [edge, setEdge] = useState(DEFAULT_EDGE)
  const [style, setStyle] = useState<BorderEdgeStyle>('rounded')
  const [outline, setOutline] = useState(true)
  const [variants, setVariants] = useState(false)
  const [busy, setBusy] = useState(false)
  const baseInput = useRef<HTMLInputElement>(null)
  const borderInput = useRef<HTMLInputElement>(null)
  const iso = shape === 'isometric'

  async function loadFile(slot: Slot, file: File) {
    try {
      const source = await sourceFrom(await texturePixels(file, TILE_MAP_MAX_ATLAS_BYTES, TILE_MAP_MAX_IMAGE_PIXELS))
      if (slot === 'base') setBase(source)
      else setBorder(source)
      return true
    } catch {
      void message.error(text('needBothTiles'))
      return false
    }
  }

  async function takeSelected(slot: Slot) {
    if (!atlas) return
    try {
      const source = await tileSource(atlas, selectedTile, grid, iso)
      if (slot === 'base') setBase(source)
      else setBorder(source)
    } catch {
      void message.error(text('needBothTiles'))
    }
  }

  /** Replaces a slot's texture with one whose edges are blended, so the set repeats without seams. */
  async function blendSlot(slot: Slot) {
    const source = slot === 'base' ? base : border
    if (!source) return
    const blended = await sourceFrom(makeSeamless(sourcePixels(source)))
    if (slot === 'base') setBase(blended)
    else setBorder(blended)
  }

  async function build() {
    if (!base || !border) {
      void message.warning(text('needBothTiles'))
      return
    }
    setBusy(true)
    try {
      // Isometric sets are built from square textures (side = tile height) and projected to the map's diamonds (2:1, 3:1, 4:1 …).
      const size = iso ? { tileWidth: grid.tileHeight, tileHeight: grid.tileHeight } : grid
      const terrainNames = { base: names.base.trim() || text('baseDefault'), border: names.border.trim() || text('borderDefault') }
      const set = await buildBorderAtlas(base.bitmap, border.bitmap,
        { kind, tileWidth: size.tileWidth, tileHeight: size.tileHeight, edge, style, outline, variants }, terrainNames)
      await onBuilt(iso ? { ...set, file: await projectAtlasFile(set.file, grid.tileHeight, grid) } : set)
    } catch {
      void message.error(text('needBothTiles'))
    } finally {
      setBusy(false)
    }
  }

  const slot = (key: Slot, label: TileTextKey, source: TerrainSource | undefined, input: RefObject<HTMLInputElement | null>) => (
    <Flex vertical gap={4} style={{ flex: '1 1 140px' }} data-terrain-slot={key}>
      <Typography.Text>{text(label)}</Typography.Text>
      <div style={{ width: 48, height: 48, background: CHECKERBOARD, border: '1px solid rgba(0,0,0,.2)' }}>
        {source && <img src={source.url} alt={text(label)} style={{ width: '100%', height: '100%', imageRendering: 'pixelated' }} />}
      </div>
      {source?.seam && <Flex gap={4} align="center" wrap="wrap">
        <Typography.Text type="warning" style={{ fontSize: 12 }}>{modelText('seamWarning')}</Typography.Text>
        <Button size="small" disabled={disabled || busy} aria-label={`${modelText('seamFix')}: ${text(label)}`}
          onClick={() => void blendSlot(key)}>{modelText('seamFix')}</Button>
      </Flex>}
      <input ref={input} type="file" hidden aria-label={`${text('uploadImage')}: ${text(label)}`} accept="image/png,image/jpeg,image/webp"
        onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void loadFile(key, file); event.currentTarget.value = '' }} />
      <Flex wrap="wrap" gap={4}>
        <Button size="small" disabled={disabled || busy} onClick={() => input.current?.click()}>{text('uploadImage')}</Button>
        <Button size="small" disabled={disabled || busy || !atlas} onClick={() => void takeSelected(key)}>{text('useSelected')}</Button>
        <Button size="small" disabled={disabled || busy} onClick={() => openGenerator({
          title: text(label), initialPrompt: terrainPrompt(names[key]), onUseImage: file => loadFile(key, file),
        })}>{text('generate')}</Button>
      </Flex>
      <Input size="small" aria-label={text(key === 'base' ? 'baseName' : 'borderName')} value={names[key]} maxLength={NAME_LIMIT}
        onChange={event => { const value = event.target.value; setNames(current => ({ ...current, [key]: value })) }} />
    </Flex>
  )

  return (
    <details>
      <summary>{text('borders')}</summary>
      <Flex vertical gap={8} style={{ paddingTop: 8 }}>
        <Segmented<BorderKind> value={kind} onChange={setKind} disabled={busy}
          options={[{ value: 'blob', label: 'Blob 47' }, { value: 'wang', label: text('wang16') }]} />
        <Flex wrap="wrap" gap={12}>{slot('base', 'baseTile', base, baseInput)}{slot('border', 'borderTile', border, borderInput)}</Flex>
        <Flex wrap="wrap" gap={10} align="center">
          {kind === 'blob' && <label>{text('edgeWidth')}{' '}
            <InputNumber size="small" aria-label={text('edgeWidth')} min={BORDER_EDGE_MIN} max={BORDER_EDGE_MAX} precision={0} value={edge}
              onChange={value => { if (value !== null) setEdge(value) }} />
          </label>}
          <label>{text('edgeStyle')}{' '}
            <Select<BorderEdgeStyle> size="small" aria-label={text('edgeStyle')} value={style} onChange={setStyle} style={{ width: 130 }}
              options={(['straight', 'rounded', 'jagged'] as const).map(value => ({ value, label: text(value) }))} />
          </label>
          <Checkbox checked={outline} onChange={event => setOutline(event.target.checked)}>{text('outline')}</Checkbox>
          <Checkbox checked={variants} onChange={event => setVariants(event.target.checked)}>{text('variantsRow')}</Checkbox>
        </Flex>
        <Button type="primary" loading={busy} disabled={disabled} onClick={() => void build()}>
          {text(kind === 'blob' ? 'buildBlob' : 'buildWang')}
        </Button>
        <Typography.Text type="secondary">{text('bordersHint')}</Typography.Text>
      </Flex>
    </details>
  )
}
