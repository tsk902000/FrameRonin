import { useState } from 'react'
import JSZip from 'jszip'
import { Alert, Button, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { applyHd2dCutout, initialCutoutSettings, type CutoutSettings } from '../../lib/hd2dCutout'
import { downloadBlob } from '../../lib/imageFileInput'
import type { BatchJob } from '../../lib/hd2dMaxBatch'
import Hd2dCutoutSettings from '../Hd2dCutoutSettings'
import { hd2dCutoutCopy } from '../hd2dCutoutCopy'
import MaxResultViewer from './MaxResultViewer'
import { maxResultHandoff, type LocalResultHandoff } from '../../lib/reskinLocalSources'
import { fillCopy } from './maxViewerCopy'

async function cutoutPng(file: File, settings: CutoutSettings): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(bitmap, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    applyHd2dCutout(pixels, settings)
    context.putImageData(pixels, 0, 0)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('PNG')), 'image/png'))
  } finally { bitmap.close() }
}

export interface MaxBatchResultsProps {
  jobs: readonly BatchJob[]
  busy: boolean
  background?: string
  /** Stores an edited sheet for the job at `jobIndex` (plan order). */
  onReplace: (jobIndex: number, file: File) => Promise<void>
  /** Keeps a fine-processed copy of the job at `jobIndex` as a new batch entry. */
  onAddResult?: (jobIndex: number, file: File) => Promise<void>
  /** Hands the shown sheet to Quick Reskin. */
  onReskin?: (handoff: LocalResultHandoff) => void
}

/** Viewer across finished batch sheets plus colour-key post-processing of all of them into a ZIP. */
export default function MaxBatchResults({ jobs, busy, background, onReplace, onAddResult, onReskin }: MaxBatchResultsProps) {
  const { lang } = useLanguage()
  const c = hd2dCutoutCopy[lang]
  const [settings, setSettings] = useState<CutoutSettings>(() => ({ ...initialCutoutSettings(background ?? '#ffffff'), autoColor: true }))
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const finished = jobs.flatMap((job, jobIndex) => job.file ? [{ jobIndex, version: job.version, name: job.file.name, file: job.file }] : [])
  if (!finished.length) return null
  async function run() {
    setError('')
    try {
      const zip = new JSZip()
      for (const [done, item] of finished.entries()) {
        setProgress(fillCopy(c.batchProgress, { done, total: finished.length }))
        zip.file(item.name.replace(/\.png$/i, '') + '-cutout.png', await cutoutPng(item.file, settings))
      }
      downloadBlob(await zip.generateAsync({ type: 'blob' }), 'max-batch-cutout.zip')
    } catch (cause) { setError(String(cause)) } finally { setProgress('') }
  }
  return <Flex vertical gap={12} style={{ width: '100%' }}>
    {/* Items carry their plan position, so edits land on the job they were made from even if the list shifts. */}
    <MaxResultViewer items={finished} disabled={busy} onReplace={(item, file) => onReplace(item.jobIndex, file)}
      onFineEdit={onAddResult && ((item, file) => onAddResult(item.jobIndex, file))}
      onReskin={onReskin && (item => onReskin(maxResultHandoff(item.file, item.version === 1 ? 'max1' : 'max2')))} />
    <details>
      <summary>{c.batch}</summary>
      <Flex vertical gap={8} align="start" style={{ marginTop: 8 }}>
        <Typography.Text type="secondary">{c.batchHint}</Typography.Text>
        <Hd2dCutoutSettings value={settings} onChange={setSettings} disabled={!!progress} />
        <Button loading={!!progress} disabled={busy} onClick={() => void run()}>{c.batchRun}</Button>
        {progress && <Typography.Text role="status">{progress}</Typography.Text>}
        {error && <Alert type="error" title={error} />}
      </Flex>
    </details>
  </Flex>
}
