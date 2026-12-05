import { useEffect, useState } from 'react'
import { Button, Upload, message } from 'antd'
import { InboxOutlined } from '@ant-design/icons'
import type { UploadFile } from 'antd'
import { useLanguage } from '../../i18n/context'
import { IMAGE_UPLOAD_ACCEPT, IMAGE_UPLOAD_MAX_MB } from '../../config/imageUpload'
import StashDropZone from '../StashDropZone'
import ImageFineEditor from './ImageFineEditor'
import { fineEditorCopy } from './fineEditor/fineEditorCopy'

const { Dragger } = Upload

const IMAGE_ALLOWED = IMAGE_UPLOAD_ACCEPT
const IMAGE_MAX_MB = IMAGE_UPLOAD_MAX_MB

export interface ImageFineProcessProps {
  /** 从常规处理等板块传入时自动载入（载入后应通过 onHandoffConsumed 清除，避免重复） */
  handoffFile?: File | null
  onHandoffConsumed?: () => void
}

export default function ImageFineProcess({ handoffFile = null, onHandoffConsumed }: ImageFineProcessProps = {}) {
  const { t, lang } = useLanguage()
  const [file, setFile] = useState<File | null>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)

  const handleFile = async (f: File | null): Promise<void> => {
    setFile(f)
    setImageUrl(null)
    if (f) {
      const ext = '.' + (f.name.split('.').pop() || '').toLowerCase()
      if (!IMAGE_ALLOWED.includes(ext)) {
        message.error(t('imageFormatError'))
        return
      }
      if (f.size > IMAGE_MAX_MB * 1024 * 1024) {
        message.error(t('imageSizeError'))
        return
      }
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader()
          r.onload = () => resolve(r.result as string)
          r.onerror = reject
          r.readAsDataURL(f)
        })
        setImageUrl(dataUrl)
      } catch {
        message.error(t('imgFineEditorLoadError'))
      }
    }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅响应外部 handoff
  useEffect(() => {
    if (!handoffFile) return
    void handleFile(handoffFile).finally(() => onHandoffConsumed?.())
  }, [handoffFile])

  if (imageUrl && file) {
    return (
      <div style={{ width: '100%' }}>
        <StashDropZone onStashDrop={(f) => handleFile(f)} maxSizeMB={IMAGE_MAX_MB} onSizeError={() => message.error(t('imageSizeError'))} allowGenerate={false}>
          <div data-testid="fine-replace-strip" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '6px 10px', border: '1px dashed #9a8b78', borderRadius: 8 }}>
            <InboxOutlined style={{ color: '#b55233' }} />
            <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '60%' }}>{file.name}</span>
            <Upload accept={IMAGE_ALLOWED.join(',')} showUploadList={false} beforeUpload={(f) => { void handleFile(f); return false }}>
              <Button size="small">{fineEditorCopy[lang].replace}</Button>
            </Upload>
          </div>
        </StashDropZone>
        <div style={{ marginTop: 12 }}>
          <ImageFineEditor imageUrl={imageUrl} />
        </div>
      </div>
    )
  }

  return (
    <div style={{ width: '100%' }}>
      <StashDropZone
        onStashDrop={(f) => handleFile(f)}
        maxSizeMB={IMAGE_MAX_MB}
        onSizeError={() => message.error(t('imageSizeError'))}
      >
        <Dragger
          name="file"
          multiple={false}
          accept={IMAGE_ALLOWED.join(',')}
          maxCount={1}
          fileList={file ? [{ uid: '1', name: file.name, size: file.size } as UploadFile] : []}
          beforeUpload={(f) => {
            handleFile(f)
            return false
          }}
          onRemove={() => handleFile(null)}
          style={{ padding: 48 }}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined style={{ fontSize: 64, color: '#b55233' }} />
          </p>
          <p className="ant-upload-text">{t('imageUploadHint')}</p>
          <p className="ant-upload-hint">{t('imageFormats')}</p>
        </Dragger>
      </StashDropZone>

      {imageUrl && (
        <div style={{ marginTop: 24 }}>
          <ImageFineEditor imageUrl={imageUrl} />
        </div>
      )}
    </div>
  )
}
