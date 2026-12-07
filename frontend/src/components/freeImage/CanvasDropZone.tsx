import type { DragEvent } from 'react'
import { Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { canvasText } from '../../i18n/freeImageCanvas'
import { imageTypes } from '../../lib/freeImageCanvas'
import type { StashItem } from '../../stash/context'
import { useCardText } from './useCardText'

const STASH_URL = 'application/x-spritebook-stash-url'
const STASH_NAME = 'application/x-spritebook-stash-name'

interface CanvasDropZoneProps {
  busy: boolean
  stashItems: readonly StashItem[]
  folderItems: readonly StashItem[]
  onStash: (item: StashItem) => void
  onFiles: (files: File[]) => void
  onUrl: (url: string) => void
  onError: (message: string) => void
}

function accepts(event: DragEvent): boolean {
  const types = event.dataTransfer.types
  return types.includes(STASH_URL) || types.includes('Files') || types.includes('text/uri-list')
}

/** Accepts stashed images, dropped image files and direct image links. */
export default function CanvasDropZone({ busy, stashItems, folderItems, onStash, onFiles, onUrl, onError }: CanvasDropZoneProps) {
  const { lang } = useLanguage()
  const tr = (key: Parameters<typeof canvasText>[1]) => canvasText(lang, key)
  const ct = useCardText()
  function drop(event: DragEvent) {
    const stashUrl = event.dataTransfer.getData(STASH_URL)
    if (stashUrl) {
      const name = event.dataTransfer.getData(STASH_NAME)
      const matching = [...stashItems, ...folderItems].filter(item => item.url === stashUrl)
      const item = matching.find(entry => entry.name === name) ?? matching[0]
      if (item) onStash(item)
      else onError(tr('stashReadError'))
      return
    }
    const dropped = Array.from(event.dataTransfer.files)
    const files = dropped.filter(file => imageTypes.includes(file.type))
    if (files.length) { onFiles(files); return }
    const link = event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain')
    if (link) onUrl(link)
    else if (dropped.length) onError(ct('unsupportedDrop'))
  }
  return <div role="region" aria-label={tr('stashDrop')} style={{ border: '1px dashed currentColor', borderRadius: 6, padding: 10 }}
    onDragOver={event => {
      if (!accepts(event)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = busy ? 'none' : 'copy'
    }}
    onDrop={event => {
      if (!accepts(event)) return
      // Always cancel an accepted drop, even one we ignore; otherwise the browser opens the file and the canvas is lost.
      event.preventDefault()
      if (!busy) drop(event)
    }}>
    <Flex align="center" gap={8} wrap>
      {tr('stashDrop')}
      {stashItems.length > 0 && <select aria-label={tr('stashPick')} disabled={busy} value="" onChange={event => {
        const item = stashItems.find(entry => entry.id === event.target.value)
        if (item) onStash(item)
      }}>
        <option value="">{tr('stashPick')}</option>
        {stashItems.map((item, index) => <option key={item.id} value={item.id}>{item.name || tr('card') + ' ' + (index + 1)}</option>)}
      </select>}
    </Flex>
    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{ct('urlDrop')}</Typography.Text>
  </div>
}
