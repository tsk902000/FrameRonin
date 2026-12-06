import { useState } from 'react'
import { Button, Flex, InputNumber, Select, Typography } from 'antd'
import { companionNotches, FACE_MAX_HEIGHT, FACE_MIN_HEIGHT, FACE_PIECE_SIDE, MAX_FACE_NOTCHES, notchProps } from '../../lib/tileFaces'
import type { TileLayer } from '../../lib/tileLayers'
import type { TileProp } from '../../lib/tileProps'
import { TileThumb, type PaletteAtlas } from './TilePalette'
import { useTileModelText } from './tileModelText'

const DEFAULT_HEIGHT = 2
const PREVIEW = 16

interface TileFacesPanelProps {
  layers: readonly TileLayer[]
  activeId: string
  /** The 3 × 3 palette selection, row-major, when the current selection has that shape. */
  piece?: readonly number[]
  /** The project's props: its 1 × 3 props can be set into the faces as notches. */
  props: readonly TileProp[]
  palette?: PaletteAtlas
  disabled: boolean
  /** `notches` are the chosen notch columns (top, middle, bottom tile each), in the order they are placed. */
  onGenerate: (layerId: string, height: number, notches: readonly (readonly number[])[]) => void
}

/**
 * The notch props chosen for the current piece: the user's own choice while that piece stays selected, otherwise
 * the notches that came with it (a themed cliff face's cave and uphill notches).
 */
function useNotchChoice(piece: readonly number[] | undefined, props: readonly TileProp[]) {
  const key = piece?.join(',') ?? ''
  const [choice, setChoice] = useState<{ key: string; ids: string[] }>()
  const candidates = notchProps(props)
  const ids = choice?.key === key ? choice.ids : companionNotches(piece, props).map(prop => prop.id)
  const chosen = ids.flatMap(id => candidates.filter(prop => prop.id === id))
  const selected = chosen.map(prop => prop.id)
  const columns = chosen.map(prop => prop.tiles)
  return { candidates, selected, columns, choose: (next: string[]) => setChoice({ key, ids: next.slice(0, MAX_FACE_NOTCHES) }) }
}

/** Cliff and wall height levels: faces of a chosen height laid out under every southern edge of a raised layer. */
export default function TileFacesPanel({ layers, activeId, piece, props, palette, disabled, onGenerate }: TileFacesPanelProps) {
  const text = useTileModelText()
  const [layerId, setLayerId] = useState<string>()
  const [height, setHeight] = useState(DEFAULT_HEIGHT)
  const notches = useNotchChoice(piece, props)
  const source = layers.find(layer => layer.id === layerId) ?? layers.find(layer => layer.id === activeId) ?? layers[0]
  const hasNotches = notches.candidates.length > 0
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
        {hasNotches && <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12, minWidth: 180 }}>
          {text('faceNotches')}
          <Select size="small" mode="multiple" aria-label={text('faceNotches')} value={notches.selected} disabled={disabled}
            placeholder={text('faceNoNotches')} maxCount={MAX_FACE_NOTCHES} allowClear onChange={notches.choose}
            options={notches.candidates.map(prop => ({ value: prop.id, label: prop.name }))} />
        </label>}
        <Button size="small" disabled={disabled || !piece || !source} onClick={() => source && onGenerate(source.id, height, notches.columns)}>
          {text('generateFaces')}
        </Button>
      </Flex>
      {hasNotches && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{text('faceNotchesHint')}</Typography.Text>}
    </Flex>
  )
}
