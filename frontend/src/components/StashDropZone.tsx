import { useCallback } from 'react'
import { App, Button } from 'antd'
import { PictureOutlined } from '@ant-design/icons'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { IMAGE_UPLOAD_MAX_MB, normalizeImageFile, stashDropName } from '../config/imageUpload'

const STASH_DRAG_TYPE = 'application/x-spritebook-stash-url'
const STASH_NAME_TYPE = 'application/x-spritebook-stash-name'

interface StashDropZoneProps {
  children: React.ReactNode
  onStashDrop: (file: File) => void | boolean | Promise<void | boolean>
  maxSizeMB?: number
  onSizeError?: () => void
  allowGenerate?: boolean
}

/** 包装上传区域，使暂存中的图片拖入时能转换为 File 并触发 onStashDrop */
export default function StashDropZone({
  children,
  onStashDrop,
  maxSizeMB = IMAGE_UPLOAD_MAX_MB,
  onSizeError,
  allowGenerate = true,
}: StashDropZoneProps) {
  const { t } = useLanguage()
  const { message } = App.useApp()
  const { openGenerator } = useAgentImageGenerator()

  /**
   * 必须在捕获阶段处理：若用冒泡 onDrop，内层 antd Dragger 会先 beforeUpload 加一份文件，
   * 再冒泡到本层又 onStashDrop，导致同一张图出现两次。
   */
  const handleDropCapture = useCallback(
    async (e: React.DragEvent) => {
      const url = e.dataTransfer.getData(STASH_DRAG_TYPE)
      const draggedName = e.dataTransfer.getData(STASH_NAME_TYPE)
      if (url) {
        e.preventDefault()
        e.stopPropagation()
        try {
          const res = await fetch(url)
          const blob = await res.blob()
          if (maxSizeMB > 0 && blob.size > maxSizeMB * 1024 * 1024) {
            onSizeError?.()
            return
          }
          const file = new File([blob], stashDropName(draggedName, blob.type), { type: blob.type })
          await onStashDrop(file)
        } catch {
          /* ignore */
        }
        return
      }
      const files = e.dataTransfer.files
      if (files?.length) {
        e.preventDefault()
        e.stopPropagation()
        for (let i = 0; i < files.length; i++) {
          const f = files[i] ? normalizeImageFile(files[i]) : undefined
          if (!f || !f.type.startsWith('image/')) continue
          if (maxSizeMB > 0 && f.size > maxSizeMB * 1024 * 1024) {
            onSizeError?.()
            continue
          }
          await onStashDrop(f)
        }
      }
    },
    [onStashDrop, maxSizeMB, onSizeError]
  )

  const handleDragOver = useCallback((e: React.DragEvent) => {
    const hasStash = e.dataTransfer.types.includes(STASH_DRAG_TYPE)
    const hasFiles = e.dataTransfer.types.includes('Files')
    if (hasStash || hasFiles) {
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'copy'
    }
  }, [])

  return (
    <div
      onDropCapture={handleDropCapture}
      onDragOver={handleDragOver}
      style={{ display: 'inline-block', width: '100%' }}
    >
      {children}
      {allowGenerate && (
        <Button
          size="small"
          icon={<PictureOutlined aria-hidden="true" />}
          style={{ marginTop: 8 }}
          onClick={() => openGenerator({
            onUseImage: async (file) => {
              if (maxSizeMB > 0 && file.size > maxSizeMB * 1024 * 1024) {
                if (onSizeError) onSizeError()
                else void message.error(t('agentImageFileTooLarge', { size: maxSizeMB }))
                return false
              }
              return await onStashDrop(file)
            },
          })}
        >
          {t('agentImageGenerate')}
        </Button>
      )}
    </div>
  )
}
