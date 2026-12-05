import { useEffect, useState } from 'react'
import { Alert, Button, InputNumber, message, Space, Typography } from 'antd'
import { DownloadOutlined, InboxOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import { cropImageBlob } from '../ParamsStep/utils'
import { FULL_IMAGE_EDGES, SIMPLE_CROP_MAX_SIDE, validateCropEdges, type CropEdges } from '../../lib/simpleCrop'
import { useImageStash } from '../../stash/context'
import StashableImage from '../StashableImage'
import { fillSheetCopy, sheetProCopy } from './sheetProCopy'

const { Text } = Typography
const SIDES = ['top', 'right', 'bottom', 'left'] as const

interface RecombinedOutputProps {
  url: string
  downloadLabel: string
  downloadName: (width: number, height: number) => string
}

interface Adjusted { url: string; blob: Blob; width: number; height: number }

async function measure(blob: Blob) {
  const bitmap = await createImageBitmap(blob)
  const size = { width: bitmap.width, height: bitmap.height }
  bitmap.close()
  return size
}

/** Combined-sheet edge crop/expand with live preview; download and stash use the adjusted PNG. */
export default function SheetProRecombinedOutput({ url, downloadLabel, downloadName }: RecombinedOutputProps) {
  const { lang } = useLanguage()
  const copy = sheetProCopy[lang]
  const { addImage } = useImageStash()
  const [edges, setEdges] = useState<CropEdges>(FULL_IMAGE_EDGES)
  const [adjusted, setAdjusted] = useState<Adjusted | null>(null)
  const [invalid, setInvalid] = useState(false)

  useEffect(() => () => { if (adjusted) URL.revokeObjectURL(adjusted.url) }, [adjusted])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const source = await (await fetch(url)).blob()
        const size = await measure(source)
        if (validateCropEdges(size.width, size.height, edges) !== 'ok') {
          if (!cancelled) { setInvalid(true); setAdjusted(null) }
          return
        }
        const blob = await cropImageBlob(source, edges)
        const out = await measure(blob)
        if (cancelled) return
        setInvalid(false)
        setAdjusted({ url: URL.createObjectURL(blob), blob, ...out })
      } catch {
        if (!cancelled) message.error(copy.edgesFailed)
      }
    })()
    return () => { cancelled = true }
  }, [url, edges, copy.edgesFailed])

  const download = () => {
    if (!adjusted || invalid) return
    const a = document.createElement('a')
    a.href = adjusted.url
    a.download = downloadName(adjusted.width, adjusted.height)
    a.click()
  }

  const stash = () => {
    if (!adjusted || invalid) return
    addImage(URL.createObjectURL(adjusted.blob), downloadName(adjusted.width, adjusted.height))
    message.success(copy.addedToStash)
  }

  return (
    <Space direction="vertical" size={10} style={{ width: '100%', marginTop: 12 }}>
      <Text strong>{copy.edgesTitle}</Text>
      <Text type="secondary" style={{ fontSize: 12 }}>{copy.edgesHint}</Text>
      <Space wrap>
        {SIDES.map(side => (
          <label key={side}>{copy[side]}{' '}
            <InputNumber aria-label={copy.edgesTitle + ' ' + copy[side]} precision={0} min={-SIMPLE_CROP_MAX_SIDE} max={SIMPLE_CROP_MAX_SIDE}
              value={edges[side]} style={{ width: 84 }}
              onChange={(v) => setEdges(prev => ({ ...prev, [side]: Math.round(v ?? 0) }))} />
          </label>
        ))}
      </Space>
      {invalid && <Alert type="error" showIcon message={copy.edgesInvalid} />}
      <Space wrap>
        <Button icon={<DownloadOutlined />} disabled={!adjusted || invalid} onClick={download}>{downloadLabel}</Button>
        <Button icon={<InboxOutlined />} disabled={!adjusted || invalid} onClick={stash}>{copy.addToStash}</Button>
        {adjusted && !invalid && <Text type="secondary" data-testid="sheet-pro-recombined-size">{fillSheetCopy(copy.resultSize, { w: adjusted.width, h: adjusted.height })}</Text>}
      </Space>
      {adjusted && (
        <div style={{ maxWidth: 480, background: 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px', borderRadius: 6, border: '1px solid #9a8b78' }}>
          <StashableImage src={adjusted.url} alt="" style={{ maxWidth: '100%', display: 'block', imageRendering: 'pixelated' }} />
        </div>
      )}
    </Space>
  )
}
