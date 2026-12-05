import { Alert, Button, InputNumber, Space, Typography } from 'antd'
import { boxesValid, mergeSelected, removeSelected, splitBox, updateBox, type FrameBox } from '../../lib/perfectPixel/latticeRegions'
import { fill } from './fillCopy'
import type { LatticeCopy } from './latticeCopy'

const { Text } = Typography
const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'

export interface LatticeBoxEditorProps {
  imageUrl: string
  width: number
  height: number
  mask: Uint8Array
  boxes: FrameBox[]
  selected: number[]
  onChange: (boxes: FrameBox[], selected: number[]) => void
  disabled: boolean
  c: LatticeCopy
}

function pct(value: number, total: number): string {
  return `${(value / total) * 100}%`
}

/** Numbered, clickable region boxes over the source plus merge / split / remove / x-y-w-h editing. */
export default function LatticeBoxEditor({ imageUrl, width, height, mask, boxes, selected, onChange, disabled, c }: LatticeBoxEditorProps) {
  const toggle = (i: number) => onChange(boxes, selected.includes(i) ? selected.filter((s) => s !== i) : [...selected, i])
  const single = selected.length === 1 ? selected[0]! : null
  const box = single === null ? null : boxes[single]
  const valid = boxesValid(boxes, width, height)
  const labels = { x: c.boxX, y: c.boxY, w: c.boxW, h: c.boxH }
  const edit = (key: keyof FrameBox, value: number | null) => {
    if (single === null || value === null) return
    onChange(updateBox(boxes, single, { [key]: Math.round(value) }), selected)
  }
  return (
    <Space orientation="vertical" size="small" style={{ width: '100%' }}>
      <Text strong>{c.regionsTitle}</Text>
      <Text type="secondary" style={{ fontSize: 12 }}>{c.editHint}</Text>
      <Text type="secondary" data-testid="lattice-region-count">{fill(c.regionCount, { count: boxes.length })}</Text>
      <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%', lineHeight: 0, background: CHECKER }}>
        <img src={imageUrl} alt="" style={{ display: 'block', maxWidth: '100%', maxHeight: 420, imageRendering: 'pixelated' }} />
        {boxes.map((b, i) => (
          <button key={`${b.x}-${b.y}-${b.w}-${b.h}-${i}`} type="button" aria-pressed={selected.includes(i)} aria-label={`#${i + 1}`} disabled={disabled}
            onClick={() => toggle(i)}
            style={{
              position: 'absolute', left: pct(b.x, width), top: pct(b.y, height), width: pct(b.w, width), height: pct(b.h, height),
              border: `2px solid ${selected.includes(i) ? '#1677ff' : '#c2410c'}`, background: selected.includes(i) ? 'rgba(22,119,255,.15)' : 'rgba(194,65,12,.08)',
              boxSizing: 'border-box', padding: 0, cursor: 'pointer', lineHeight: 1,
            }}>
            <span style={{ position: 'absolute', left: 0, top: 0, background: '#c2410c', color: '#fff', fontSize: 11, padding: '0 3px' }}>{i + 1}</span>
          </button>
        ))}
      </div>
      <Space wrap>
        <Button size="small" disabled={disabled || selected.length < 2} onClick={() => onChange(mergeSelected(boxes, selected), [])}>{c.merge}</Button>
        <Button size="small" disabled={disabled || single === null} onClick={() => single !== null && onChange(splitBox(boxes, single, 'x', mask, width), [])}>{c.splitX}</Button>
        <Button size="small" disabled={disabled || single === null} onClick={() => single !== null && onChange(splitBox(boxes, single, 'y', mask, width), [])}>{c.splitY}</Button>
        <Button size="small" danger disabled={disabled || !selected.length} onClick={() => onChange(removeSelected(boxes, selected), [])}>{c.remove}</Button>
      </Space>
      {box && (
        <Space wrap>
          {(['x', 'y', 'w', 'h'] as const).map((key) => (
            <label key={key}>
              {labels[key]}{' '}
              <InputNumber size="small" aria-label={labels[key]} precision={0}
                min={key === 'w' || key === 'h' ? 1 : 0} max={key === 'x' || key === 'w' ? width : height}
                value={box[key]} disabled={disabled} onChange={(v) => edit(key, v)} style={{ width: 80 }} />
            </label>
          ))}
        </Space>
      )}
      {!valid && <Alert type="warning" showIcon title={c.overlap} />}
    </Space>
  )
}
