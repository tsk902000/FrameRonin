import { useState } from 'react'
import { Segmented, Space } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import StashableImage from '../StashableImage'

const ZOOMS = [1, 2, 4, 8] as const
const CHECKER = 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px'
const zoomLabel: Record<Lang, string> = { zh: '预览缩放', en: 'Preview zoom', ja: 'プレビュー倍率' }

export interface ZoomablePixelPreviewProps {
  url: string
  alt: string
}

/** Result preview at natural size × 100/200/400/800% with nearest-neighbour rendering inside a scroll box. */
export default function ZoomablePixelPreview({ url, alt }: ZoomablePixelPreviewProps) {
  const { lang } = useLanguage()
  const [zoom, setZoom] = useState<number>(1)
  const [size, setSize] = useState<{ url: string; w: number; h: number } | null>(null)
  const natural = size?.url === url ? size : null
  return (
    <Space orientation="vertical" size="small" style={{ width: '100%' }}>
      <Segmented aria-label={zoomLabel[lang]} value={zoom} onChange={(v) => setZoom(Number(v))}
        options={ZOOMS.map((z) => ({ value: z, label: `${z * 100}%` }))} />
      <div style={{ padding: 16, background: CHECKER, borderRadius: 8, border: '1px solid #9a8b78', maxWidth: '100%', maxHeight: 640, overflow: 'auto', display: 'inline-block', boxSizing: 'border-box' }}>
        <StashableImage src={url} alt={alt}
          onLoad={(e) => setSize({ url, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          style={{
            display: 'block', imageRendering: 'pixelated',
            width: natural ? natural.w * zoom : undefined,
            height: natural ? natural.h * zoom : undefined,
            maxWidth: natural ? 'none' : '100%',
          }} />
      </div>
    </Space>
  )
}
