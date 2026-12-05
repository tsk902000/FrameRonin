import { useState } from 'react'
import { Button, Flex, InputNumber, Select, Typography } from 'antd'
import { FACE_MAX_HEIGHT, FACE_MIN_HEIGHT, FACE_PIECE_SIDE } from '../../lib/tileFaces'
import type { TileLayer } from '../../lib/tileLayers'
import { TileThumb, type PaletteAtlas } from './TilePalette'
import { useTileModelText } from './tileModelText'

const DEFAULT_HEIGHT = 2
const PREVIEW = 16

interface TileFacesPanelProps {
  layers: readonly TileLayer[]
  activeId: string
  /** The 3 × 3 palette selection, row-major, when the current selection has that shape. */
  piece?: readonly number[]
  palette?: PaletteAtlas
  disabled: boolean
  onGenerate: (layerId: string, height: number) => void
}

/** Cliff and wall height levels: faces of a chosen height laid out under every southern edge of a raised layer. */
export default function TileFacesPanel({ layers, activeId, piece, palette, disabled, onGenerate }: TileFacesPanelProps) {
  const text = useTileModelText()
  const [layerId, setLayerId] = useState<string>()
  const [height, setHeight] = useState(DEFAULT_HEIGHT)
  const source = layers.find(layer => layer.id === layerId) ?? layers.find(layer => layer.id === activeId) ?? layers[0]
  return (
    <Flex vertical gap={6} role="region" aria-label={text('faces')}>
      <Typography.Text type="secondary">{text('facesHint')}</Typography.Text>
      {piece && palette
        ? <span aria-hidden style={{ display: 'grid', gridTemplateColumns: `repeat(${FACE_PIECE_SIDE}, max-content)`, gap: 1 }}>
          {piece.map((tile, index) => tile >= 0
            ? <TileThumb key={index} atlas={palette} index={tile} size={PREVIEW} />
            : <span key={index} style={{ width: PREVIEW, height: PREVIEW }} />)}
        </span>
        : <Typography.Text type="warning">{text('facePiece')}</Typography.Text>}
      <Flex gap={8} wrap="wrap" align="end">
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12, minWidth: 140 }}>
          {text('faceSource')}
          <Select size="small" aria-label={text('faceSource')} value={source?.id} disabled={disabled}
            options={layers.map(layer => ({ value: layer.id, label: layer.name }))} onChange={setLayerId} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          {text('faceHeight')}
          <InputNumber size="small" aria-label={text('faceHeight')} min={FACE_MIN_HEIGHT} max={FACE_MAX_HEIGHT} value={height} disabled={disabled}
            onChange={value => typeof value === 'number' && setHeight(Math.round(value))} />
        </label>
        <Button size="small" disabled={disabled || !piece || !source} onClick={() => source && onGenerate(source.id, height)}>
          {text('generateFaces')}
        </Button>
      </Flex>
    </Flex>
  )
}
