import { useRef } from 'react'
import { PictureOutlined } from '@ant-design/icons'
import { Alert, Button, Flex, Typography } from 'antd'
import { reducedSize, type DirectionSource } from '../../lib/perfectDirectionsSource'
import { IMAGE_TYPES } from '../../lib/spriteCanvas'
import BlobImage from '../BlobImage'
import { fill, type PerfectCopy } from './copy'

const PREVIEW_STYLE = {
  maxWidth: 160, maxHeight: 160, imageRendering: 'pixelated', objectFit: 'contain',
  background: 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 12px 12px',
} as const

interface SourcePanelProps {
  copy: PerfectCopy
  source: DirectionSource | null
  finishedStyle: boolean
  disabled: boolean
  onSelect: (file: File) => void
  onRemove: () => void
}

/** The simple-mode character: picker, preview of the uploaded file and the background, size and width notices. */
export default function SourcePanel({ copy, source, finishedStyle, disabled, onSelect, onRemove }: SourcePanelProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const reduced = source?.oversized ? reducedSize(source.canvas.width, source.canvas.height) : null
  return <Flex vertical gap={8} align="start">
    <Button icon={<PictureOutlined />} disabled={disabled} onClick={() => fileInput.current?.click()}>{copy.choose}</Button>
    <input ref={fileInput} type="file" hidden aria-label={copy.choose} accept={IMAGE_TYPES.join(',')} onChange={event => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) onSelect(file)
    }} />
    {!finishedStyle && <Typography.Text type="danger">{copy.uploadHint}</Typography.Text>}
    {source && <>
      <BlobImage blob={source.file} alt={copy.upload} style={PREVIEW_STYLE} />
      <Typography.Text style={{ overflowWrap: 'anywhere' }}>{source.name}</Typography.Text>
      {source.opaque && <Alert type="warning" showIcon title={copy.cutoutWarning} />}
      {reduced && <Alert type="info" showIcon title={fill(copy.scaledNotice, reduced)} />}
      {source.wide && !finishedStyle && <Alert type="info" showIcon title={copy.wideNotice} />}
      <Button size="small" disabled={disabled} onClick={onRemove}>{copy.remove}</Button>
    </>}
  </Flex>
}
