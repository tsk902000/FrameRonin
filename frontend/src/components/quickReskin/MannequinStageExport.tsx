import { useEffect, useState } from 'react'
import { Alert, Button, Card, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { downloadBlob } from '../../lib/imageFileInput'
import type { ReskinResult } from '../../lib/reskin'
import type { ReskinDraw } from '../../lib/reskinRun'
import { hasStage } from '../../lib/reskinPresets/presets'
import { presetResult, type PresetResult } from '../../lib/reskinPresets/source'
import { stageLayers, stageZip, type StageLayers } from '../../lib/reskinPresets/stage'
import { presetCopy } from './presetCopy'

export interface MannequinStageExportProps {
  draws: readonly ReskinDraw[]
  active: number
}

interface StageItem extends PresetResult { result: ReskinResult; key: string }

const CHECKER = 'repeating-conic-gradient(#d9d9d9 0% 25%, #ffffff 0% 50%) 0 0 / 16px 16px'

function stageItems(draw: ReskinDraw | undefined): StageItem[] {
  if (!draw) return []
  return draw.results.flatMap((result, index) => {
    const info = presetResult(result)
    return info && hasStage(info.preset) ? [{ ...info, result, key: `${draw.id}-${index}` }] : []
  })
}

function compose(item: StageItem): StageLayers {
  return stageLayers(item.preset, item.result.frames.map(frame => frame.canvas), item.factor, item.margin)
}

/** Object URL preview of one composite stage sheet; revoked when replaced or unmounted. */
function useObjectUrl(): [string | null, (blob: Blob | null) => void] {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  return [url, blob => setUrl(blob ? URL.createObjectURL(blob) : null)]
}

/** For preset results whose hosted layout uses larger cells: rebuild the stage sheet with the separate effect layer. */
export default function MannequinStageExport({ draws, active }: MannequinStageExportProps) {
  const { lang } = useLanguage()
  const copy = presetCopy[lang]
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useObjectUrl()
  const items = stageItems(draws[Math.max(0, Math.min(active, draws.length - 1))])
  if (!items.length) return null
  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try { await task() } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(false) }
  }
  const download = (item: StageItem) => run(async () => downloadBlob(await stageZip(item.preset, compose(item)), `${item.preset.id}-reskin-stage.zip`))
  const show = (item: StageItem) => run(async () => {
    const layers = compose(item)
    setPreview(await new Promise<Blob | null>(resolve => layers.composite.toBlob(resolve, 'image/png')))
  })
  return <Card size="small" title={copy.stageTitle}>
    <Flex vertical gap={8}>
      {items.map(item => <Flex key={item.key} vertical gap={4}>
        <Typography.Text strong>{copy.stageFor(item.preset.names[lang], item.factor)}</Typography.Text>
        <Typography.Text type="secondary">{copy.stageHelp(item.preset.stage.width, item.preset.stage.height)}</Typography.Text>
        <Flex gap={8} wrap>
          <Button disabled={busy} onClick={() => void download(item)}>{copy.stageDownload}</Button>
          <Button disabled={busy} onClick={() => void show(item)}>{copy.stagePreview}</Button>
        </Flex>
      </Flex>)}
      {error && <Alert type="error" title={error} />}
      {preview && <img src={preview} alt={copy.stagePreview} style={{ imageRendering: 'pixelated', maxWidth: '100%', background: CHECKER }} />}
    </Flex>
  </Card>
}
