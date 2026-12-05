import { App, Button, Flex, Typography } from 'antd'
import { PlusOutlined } from '@ant-design/icons'
import type { LayerSourceKind } from '../../lib/gifComposer/model'
import { useImageStash } from '../../stash/context'
import type { GifComposerCopy } from './gifComposerCopy'

const MAX_STASH_BYTES = 30 * 1024 * 1024

interface GifStashStripProps {
  copy: GifComposerCopy
  disabled: boolean
  onFiles: (files: File[], kind: LayerSourceKind) => void
}

/** Stash items as quick layer sources: GIFs become GIF layers, stills single-frame layers. */
export default function GifStashStrip({ copy, disabled, onFiles }: GifStashStripProps) {
  const { message } = App.useApp()
  const { items } = useImageStash()
  const add = async (url: string, name: string) => {
    try {
      const blob = await (await fetch(url)).blob()
      if (blob.size > MAX_STASH_BYTES) throw new Error('FILE_TOO_LARGE')
      const gif = blob.type === 'image/gif'
      const extension = gif ? 'gif' : blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png'
      onFiles([new File([blob], `${name.replace(/\.[^.]+$/, '') || 'stash'}.${extension}`, { type: blob.type })], gif ? 'gif' : 'sequence')
    } catch {
      message.error(copy.errors.unknown)
    }
  }
  if (!items.length) return <Typography.Text type="secondary">{copy.stashEmpty}</Typography.Text>
  return (
    <Flex gap={8} wrap="wrap">
      {items.map((item, i) => {
        const name = item.name || `stash ${i + 1}`
        return (
          <Flex key={item.id} vertical align="center" gap={4} style={{ width: 84 }}>
            <img src={item.url} alt="" style={{ width: 64, height: 64, objectFit: 'contain', imageRendering: 'pixelated', background: '#eee', borderRadius: 4 }} />
            <Button size="small" icon={<PlusOutlined />} disabled={disabled} aria-label={copy.addFromStash(name)} onClick={() => void add(item.url, name)} />
          </Flex>
        )
      })}
    </Flex>
  )
}
