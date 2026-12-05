import { useEffect, useRef } from 'react'
import { Button, Flex, Modal, Typography, message } from 'antd'
import { DeleteOutlined, DownloadOutlined, InboxOutlined } from '@ant-design/icons'
import type { Lang } from '../../i18n/locales'
import type { SceneCharacter } from '../../lib/sceneCharacterRecords'
import { useImageStash } from '../../stash/context'

const COPY: Record<Lang, { title: string; download: string; stash: string; stashed: string; remove: string }> = {
  zh: { title: '放大查看角色', download: '下载 PNG', stash: '暂存角色', stashed: '已加入暂存区。', remove: '移出场景' },
  en: { title: 'Character close-up', download: 'Download PNG', stash: 'Stash character', stashed: 'Added to the stash.', remove: 'Remove from scene' },
  ja: { title: 'キャラクターを拡大', download: 'PNG を保存', stash: 'キャラクターを一時保存', stashed: '一時保存に追加しました。', remove: 'シーンから外す' },
}

/** File name used for downloads and the stash. */
function fileName(character: SceneCharacter): string {
  return `scene-character-${character.id.slice(0, 8)}.png`
}

function downloadImage(character: SceneCharacter): void {
  const url = URL.createObjectURL(character.image)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName(character)
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** The enlarged image; its object URL lives exactly as long as the element. */
function PreviewImage({ character }: { character: SceneCharacter }) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(character.image)
    if (ref.current) ref.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [character.image])
  return <img ref={ref} alt={character.description} data-testid="scene-character-preview"
    style={{ maxWidth: '100%', maxHeight: '60vh', minHeight: 160, objectFit: 'contain', imageRendering: 'pixelated', background: '#2b3a2f', borderRadius: 8 }} />
}

interface SceneCharacterPreviewProps {
  lang: Lang
  character: SceneCharacter | null
  onClose: () => void
  onRemove: (id: string) => void
}

/** Enlarged view of a character on stage, with download, stash and remove. */
export default function SceneCharacterPreview({ lang, character, onClose, onRemove }: SceneCharacterPreviewProps) {
  const copy = COPY[lang]
  const { addImage } = useImageStash()
  if (!character) return null
  return (
    <Modal open title={copy.title} onCancel={onClose} footer={null} width={560} destroyOnHidden>
      <Flex vertical gap={12} align="center">
        <PreviewImage character={character} />
        {character.description && <Typography.Paragraph type="secondary" style={{ margin: 0 }}>{character.description}</Typography.Paragraph>}
        <Flex gap={8} wrap="wrap" justify="center">
          <Button icon={<DownloadOutlined />} onClick={() => downloadImage(character)}>{copy.download}</Button>
          <Button icon={<InboxOutlined />} onClick={() => {
            addImage(URL.createObjectURL(character.image), fileName(character))
            void message.success(copy.stashed)
          }}>{copy.stash}</Button>
          <Button danger icon={<DeleteOutlined />} onClick={() => { onRemove(character.id); onClose() }}>{copy.remove}</Button>
        </Flex>
      </Flex>
    </Modal>
  )
}
