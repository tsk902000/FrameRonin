import { App, Upload } from 'antd'
import type { UploadFile } from 'antd'
import StashDropZone from '../StashDropZone'
import { isAcceptedImage, WIDE_IMAGE_EXTENSIONS } from '../../lib/imageFileInput'

const { Dragger } = Upload

export interface ImagePickZoneProps {
  file: File | null
  onFile: (file: File | null) => void
  title: string
  hint: string
  maxMB: number
  typeError: string
  sizeError: string
  compact?: boolean
}

/** Dragger + stash drop target that validates type and size before handing the file over. */
export default function ImagePickZone({ file, onFile, title, hint, maxMB, typeError, sizeError, compact }: ImagePickZoneProps) {
  const { message } = App.useApp()
  const accept = (candidate: File): boolean => {
    if (!isAcceptedImage(candidate)) {
      message.error(typeError)
      return false
    }
    if (candidate.size > maxMB * 1024 * 1024) {
      message.error(sizeError)
      return false
    }
    onFile(candidate)
    return true
  }
  return (
    <StashDropZone onStashDrop={(f) => accept(f)} maxSizeMB={maxMB} onSizeError={() => message.error(sizeError)} allowGenerate={false}>
      <Dragger
        accept={WIDE_IMAGE_EXTENSIONS.join(',')}
        maxCount={1}
        fileList={file ? [{ uid: file.name, name: file.name } as UploadFile] : []}
        beforeUpload={(f) => {
          accept(f)
          return false
        }}
        onRemove={() => onFile(null)}
        style={compact ? { padding: 4 } : undefined}
      >
        <p className="ant-upload-text">{title}</p>
        <p className="ant-upload-hint">{hint}</p>
      </Dragger>
    </StashDropZone>
  )
}
