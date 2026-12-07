import { useEffect, useRef, useState } from 'react'
import { Button, Empty, Flex, Modal, Typography, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { CUSTOM_COPY, fill } from '../lib/customActions/copy'
import { listRecent } from '../lib/customActions/recent'
import { REFERENCE_TYPES, spriteReference } from '../lib/customActions/reference'
import type { CustomResult } from '../lib/customActions/result'
import { findSpriteBoxes } from '../lib/maxSheetClean'
import { decodeBoundedRaster } from '../lib/rasterDimensions'

/** Sprites shown at most, so a huge sheet stays quick to browse. */
const MAX_SPRITES = 60
const THUMB = 72
const RECENT_SHOWN = 6

type Box = { x0: number; y0: number; x1: number; y1: number }
interface Sheet { image: ImageData; boxes: Box[]; thumbs: string[] }

async function readSheet(file: File): Promise<Sheet> {
  const bitmap = await decodeBoundedRaster(file, 40 * 1024 * 1024, 40_000_000)
  const canvas = document.createElement('canvas')
  try {
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d', { willReadFrequently: true })!.drawImage(bitmap, 0, 0)
  } finally { bitmap.close() }
  const image = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  const boxes = findSpriteBoxes(image).slice(0, MAX_SPRITES)
  const thumbs = boxes.map(box => {
    const thumb = document.createElement('canvas')
    thumb.width = box.x1 - box.x0
    thumb.height = box.y1 - box.y0
    thumb.getContext('2d')!.drawImage(canvas, box.x0, box.y0, thumb.width, thumb.height, 0, 0, thumb.width, thumb.height)
    return thumb.toDataURL('image/png')
  })
  return { image, boxes, thumbs }
}

const tileStyle = {
  padding: 2, border: '1px solid #9a8b78', borderRadius: 4, cursor: 'pointer', lineHeight: 0,
  background: 'repeating-conic-gradient(#d9d9d9 0 25%, #ffffff 0 50%) 0 0 / 12px 12px',
}

/** Picks one sprite from any sheet (or a recent result) as the appearance reference. */
export default function CustomActionsReferencePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (file: File) => void }) {
  const copy = CUSTOM_COPY[useLanguage().lang]
  const input = useRef<HTMLInputElement>(null)
  const [recent, setRecent] = useState<CustomResult[]>([])
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    let current = true
    listRecent().then(items => { if (current) setRecent(items.slice(0, RECENT_SHOWN)) }).catch(() => { if (current) setRecent([]) })
    return () => { current = false }
  }, [open])

  function close() {
    setSheet(null)
    onClose()
  }

  async function load(file: File) {
    setBusy(true)
    try { setSheet(await readSheet(file)) } catch { void message.error(copy.referenceDecode) } finally { setBusy(false) }
  }

  async function pick(index: number) {
    if (!sheet) return
    onPick(await spriteReference(sheet.image, sheet.boxes[index]!))
    close()
  }

  return <Modal open={open} title={copy.pickTitle} onCancel={close} footer={null} width={720}>
    <Flex gap={8} wrap align="center">
      <Button loading={busy} onClick={() => input.current?.click()}>{copy.pickSheet}</Button>
      <input ref={input} hidden type="file" accept={REFERENCE_TYPES.join(',')} aria-label={copy.pickSheet} onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void load(file)
      }} />
      {recent.length > 0 && <Typography.Text type="secondary">{copy.pickRecent}</Typography.Text>}
      {recent.map(item => <Button key={item.id} size="small" disabled={busy} onClick={() => void load(item.atlas)}>{item.name}</Button>)}
    </Flex>
    {sheet && (sheet.boxes.length ? <>
      <Typography.Paragraph type="secondary" style={{ marginTop: 12 }}>{copy.pickHint}</Typography.Paragraph>
      <Flex gap={6} wrap>
        {sheet.thumbs.map((src, index) => <button key={index} type="button" style={tileStyle} aria-label={fill(copy.pickSprite, { n: index + 1 })} onClick={() => void pick(index)}>
          <img src={src} alt="" width={THUMB} height={THUMB} style={{ imageRendering: 'pixelated', objectFit: 'contain' }} />
        </button>)}
      </Flex>
    </> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={copy.pickEmpty} />)}
  </Modal>
}
