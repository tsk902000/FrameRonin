import { lazy, Suspense, useEffect, useState } from 'react'
import { Alert, Button, Modal, Spin, Typography } from 'antd'
import { fillCopy, type MaxViewerCopy } from './maxViewerCopy'

const ImageFineEditor = lazy(() => import('../ImageResizeStroke/ImageFineEditor'))

export interface MaxFineEditProps {
  /** The sheet on screen; the edit must keep its size so the action layout still applies. */
  file: File
  width: number
  height: number
  disabled?: boolean
  copy: MaxViewerCopy
  /** Stores the edited PNG as a new result; the shown one stays available. */
  onSave: (file: File) => void | Promise<void>
}

async function pngSize(blob: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(blob)
  try { return { width: bitmap.width, height: bitmap.height } } finally { bitmap.close() }
}

/** 'Fine processing': opens the layered fine editor on the shown sheet and saves the edit as a new result. */
export function MaxFineEdit({ file, width, height, disabled, copy, onSave }: MaxFineEditProps) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const close = () => { setUrl(''); setError('') }
  async function save(blob: Blob) {
    setError('')
    try {
      const size = await pngSize(blob)
      if (size.width !== width || size.height !== height) throw new Error(`${width} × ${height} px`)
      const base = file.name.replace(/\.[^.]+$/, '').replace(/-fine$/, '')
      await onSave(new File([blob], `${base}-fine.png`, { type: 'image/png' }))
      setStatus(copy.fineSaved)
      close()
    } catch (cause) { setError(`${copy.fineFailed}: ${cause instanceof Error ? cause.message : String(cause)}`) }
  }
  return <>
    <Button style={{ alignSelf: 'start' }} disabled={disabled} onClick={() => { setStatus(''); setUrl(URL.createObjectURL(file)) }}>{copy.fine}</Button>
    {status && <Typography.Text role="status">{status}</Typography.Text>}
    <Modal open={!!url} title={fillCopy(copy.fineTitle, { name: file.name })} footer={null} width="min(1100px, 96vw)" onCancel={close} destroyOnHidden>
      {error && <Alert type="error" role="alert" title={error} style={{ marginBottom: 8 }} />}
      {url && <Suspense fallback={<Spin />}><ImageFineEditor imageUrl={url} onApply={save} applyLabel={copy.fineSave} /></Suspense>}
    </Modal>
  </>
}
