import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Button, Flex, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { rasterDimensions } from '../lib/rasterDimensions'

import { repaintLabels, type RepaintArea } from './areaRepaint'

export default function AreaRepaintEditor({ preview, area, onChange, disabled }: {
  preview?: Blob; area: RepaintArea | null; onChange: (value: RepaintArea | null) => void; disabled: boolean
}) {
  const { lang, t } = useLanguage()
  const labels = repaintLabels[lang]
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const version = useRef(0)
  const upload = useRef<HTMLInputElement>(null)
  const start = useRef<{ x: number; y: number; id: number } | null>(null)
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  useEffect(() => () => { ++version.current }, [])
  async function select(blob?: Blob) {
    if (!blob) return
    const attempt = ++version.current
    onChange(null)
    start.current = null
    setError('')
    setUrl('')
    if (blob.size > 20 * 1024 * 1024) {
      setError(t('agentImageFileTooLarge', { size: 20 }))
      return
    }
    try {
      const { width, height } = rasterDimensions(await blob.arrayBuffer(), blob.type)
      if (!width || !height || width * height > 16_000_000 || Math.max(width, height) > 16384) {
        throw new Error('Invalid source dimensions')
      }
      if (attempt === version.current) setUrl(URL.createObjectURL(blob))
    } catch {
      if (attempt === version.current) setError(t('agentImageImportInvalid'))
    }
  }
  function drag(event: PointerEvent<HTMLImageElement>, first = false) {
    if (disabled || !event.isPrimary || (!first && start.current?.id !== event.pointerId)) return
    const image = event.currentTarget
    const bounds = image.getBoundingClientRect()
    if (!image.naturalWidth || !bounds.width || !bounds.height) return
    const x = Math.max(0, Math.min(image.naturalWidth - 1, Math.floor((event.clientX - bounds.left) * image.naturalWidth / bounds.width)))
    const y = Math.max(0, Math.min(image.naturalHeight - 1, Math.floor((event.clientY - bounds.top) * image.naturalHeight / bounds.height)))
    if (first) {
      if (event.button !== 0) return
      image.setPointerCapture(event.pointerId)
      start.current = { x, y, id: event.pointerId }
    }
    const anchor = start.current!
    onChange({ image, rect: { x: Math.min(anchor.x, x), y: Math.min(anchor.y, y), width: Math.abs(anchor.x - x) + 1, height: Math.abs(anchor.y - y) + 1 } })
  }
  const rect = area?.rect
  return <Flex vertical gap={8} align="start">
    <Typography.Text>{labels.hint}</Typography.Text>
    <Flex gap={8} wrap>
      <Button disabled={disabled} onClick={() => upload.current?.click()}>{labels.source}</Button>
      {preview && <Button disabled={disabled} onClick={() => select(preview)}>{labels.current}</Button>}
      <input aria-label={labels.source} hidden ref={upload} type="file" accept="image/png,image/jpeg,image/webp" onChange={event => { select(event.target.files?.[0]); event.target.value = '' }} />
    </Flex>
    {error && <Typography.Text type="danger" role="alert">{error}</Typography.Text>}
    {url && !error && <div style={{ position: 'relative', maxWidth: '100%', lineHeight: 0 }}>
      <img key={url} src={url} alt={labels.image} draggable={false}
        style={{ display: 'block', maxWidth: '100%', maxHeight: 380, cursor: 'crosshair', touchAction: 'none', imageRendering: 'pixelated' }}
        onError={() => { setError(t('agentImageImportInvalid')); onChange(null) }}
        onPointerDown={event => drag(event, true)} onPointerMove={event => drag(event)}
        onPointerUp={event => { drag(event); start.current = null }} onLostPointerCapture={() => { start.current = null }} />
      {area && rect && <div aria-hidden style={{ position: 'absolute', pointerEvents: 'none', outline: '2px dashed #1677ff', background: '#1677ff33',
        left: rect.x / area.image.naturalWidth * 100 + '%', top: rect.y / area.image.naturalHeight * 100 + '%',
        width: rect.width / area.image.naturalWidth * 100 + '%', height: rect.height / area.image.naturalHeight * 100 + '%' }} />}
    </div>}
    {rect && <Typography.Text>({rect.x}, {rect.y}) · {rect.width} × {rect.height} px</Typography.Text>}
  </Flex>
}
