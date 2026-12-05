import { Alert, Checkbox, InputNumber, Space, Typography } from 'antd'
import type { SeamLayout } from '../../lib/perfectPixel/lattice'
import { fill } from './fillCopy'
import type { LatticeCopy } from './latticeCopy'

const { Text } = Typography
const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'

export interface LatticeSeamReviewProps {
  imageUrl: string
  width: number
  height: number
  layout: SeamLayout
  onCuts: (xs: number[], ys: number[]) => void
  consent: boolean
  onConsent: (value: boolean) => void
  disabled: boolean
  c: LatticeCopy
}

function replaceAt(values: number[], index: number, value: number): number[] {
  return values.map((v, i) => (i === index ? value : v))
}

/** Red cut preview over the source; cuts through artwork are thick and must be confirmed before reconstruction. */
export default function LatticeSeamReview({ imageUrl, width, height, layout, onCuts, consent, onConsent, disabled, c }: LatticeSeamReviewProps) {
  const crossing = layout.crossingX.length + layout.crossingY.length > 0
  const line = (vertical: boolean, at: number, hot: boolean) => ({
    position: 'absolute' as const,
    background: '#e11d48',
    opacity: hot ? 1 : 0.7,
    ...(vertical
      ? { left: `${(at / width) * 100}%`, top: 0, bottom: 0, width: hot ? 3 : 1, transform: 'translateX(-50%)' }
      : { top: `${(at / height) * 100}%`, left: 0, right: 0, height: hot ? 3 : 1, transform: 'translateY(-50%)' }),
  })
  return (
    <Space orientation="vertical" size="small" style={{ width: '100%' }}>
      <Text strong>{c.seamTitle}</Text>
      {crossing ? <Alert type="warning" showIcon title={c.seamHint} /> : <Text type="secondary" style={{ fontSize: 12 }}>{c.seamsAdjusted}</Text>}
      <div data-testid="lattice-seam-preview" style={{ position: 'relative', display: 'inline-block', maxWidth: '100%', lineHeight: 0, background: CHECKER }}>
        <img src={imageUrl} alt="" style={{ display: 'block', maxWidth: '100%', maxHeight: 420, imageRendering: 'pixelated' }} />
        {layout.xs.slice(1, -1).map((x, i) => <span key={`x${i}`} data-crossing={layout.crossingX.includes(i + 1)} style={line(true, x, layout.crossingX.includes(i + 1))} />)}
        {layout.ys.slice(1, -1).map((y, i) => <span key={`y${i}`} data-crossing={layout.crossingY.includes(i + 1)} style={line(false, y, layout.crossingY.includes(i + 1))} />)}
      </div>
      <Space wrap>
        {layout.xs.slice(1, -1).map((x, i) => (
          <label key={`vx${i}`}>
            {fill(c.verticalLine, { n: i + 1 })}{' '}
            <InputNumber size="small" aria-label={fill(c.verticalLine, { n: i + 1 })} precision={0} min={1} max={width - 1} value={x} disabled={disabled}
              onChange={(v) => typeof v === 'number' && onCuts(replaceAt(layout.xs, i + 1, v), layout.ys)} style={{ width: 80 }} />
          </label>
        ))}
        {layout.ys.slice(1, -1).map((y, i) => (
          <label key={`hy${i}`}>
            {fill(c.horizontalLine, { n: i + 1 })}{' '}
            <InputNumber size="small" aria-label={fill(c.horizontalLine, { n: i + 1 })} precision={0} min={1} max={height - 1} value={y} disabled={disabled}
              onChange={(v) => typeof v === 'number' && onCuts(layout.xs, replaceAt(layout.ys, i + 1, v))} style={{ width: 80 }} />
          </label>
        ))}
      </Space>
      {crossing && (
        <Checkbox checked={consent} disabled={disabled} onChange={(e) => onConsent(e.target.checked)}>{c.seamConsent}</Checkbox>
      )}
    </Space>
  )
}
