import { lazy, Suspense, useEffect, useState } from 'react'
import { Alert, Modal, Spin, Typography, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { CUSTOM_COPY, fill } from '../lib/customActions/copy'
import { canvasFile } from '../lib/customActions/layers'
import { decodeBoundedRaster } from '../lib/rasterDimensions'

const ImageFineEditor = lazy(() => import('./ImageResizeStroke/ImageFineEditor'))

interface Props {
  /** The image being edited (the current composite, or the Max+1 sheet of a Max+1-only result); null when closed. */
  source: HTMLCanvasElement | null
  /** True for a Max+1-only result, whose sheet is replaced instead of the composite. */
  maxOnly: boolean
  onClose: () => void
  /** Receives the edited PNG, already checked to keep the canvas size. */
  onSave: (file: File) => void
}

/** Object URL of the canvas while the editor is open. */
function useSourceUrl(source: HTMLCanvasElement | null): string {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!source) return
    let alive = true
    let created = ''
    canvasFile(source, 'custom-actions.png').then(file => {
      created = URL.createObjectURL(file)
      if (alive) setUrl(created)
      else URL.revokeObjectURL(created)
    }, () => { if (alive) setUrl('') })
    return () => {
      alive = false
      if (created) URL.revokeObjectURL(created)
      setUrl('')
    }
  }, [source])
  return url
}

/** "Edit image": the local fine editor in a modal; saving keeps the canvas size locked to the result. */
export default function CustomActionsEditModal({ source, maxOnly, onClose, onSave }: Props) {
  const { lang } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const url = useSourceUrl(source)
  const [error, setError] = useState('')

  async function save(blob: Blob) {
    if (!source) return
    const file = new File([blob], maxOnly ? 'max-plus-one.png' : 'custom-actions-edited.png', { type: 'image/png' })
    const bitmap = await decodeBoundedRaster(file, 64 * 1024 * 1024, 64_000_000).catch(() => null)
    const same = bitmap?.width === source.width && bitmap?.height === source.height
    bitmap?.close()
    if (!same) { setError(fill(copy.editSize, { w: source.width, h: source.height })); return }
    setError('')
    onSave(file)
    void message.success(copy.editSaved)
    onClose()
  }

  return <Modal open={!!source} title={copy.editTitle} onCancel={onClose} footer={null} width="min(1100px, calc(100vw - 32px))" destroyOnHidden zIndex={1200}>
    <Typography.Paragraph type="secondary">{maxOnly ? copy.editMaxNote : copy.editNote}</Typography.Paragraph>
    {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 8 }} />}
    {url ? <Suspense fallback={<Spin />}>
      <ImageFineEditor imageUrl={url} applyLabel={copy.editApply} onApply={blob => void save(blob)} />
    </Suspense> : <Spin />}
  </Modal>
}
