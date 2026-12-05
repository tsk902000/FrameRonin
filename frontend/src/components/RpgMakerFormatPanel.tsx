import { useRef, useState } from 'react'
import { Alert, Button, Flex, Input, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useBlobUrl } from '../hooks/useObjectUrl'
import { useLanguage } from '../i18n/context'
import { processRpgSheet, type ProcessedSheet } from '../lib/rpgMakerProcess'
import { formatSize, rpgPrompt, type RpgSheetFormat } from '../lib/rpgMakerTemplates'

const REFERENCE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const REFERENCE_MAX_BYTES = 8 * 1024 * 1024

export const PANEL_COPY = {
  en: { describe: 'Describe the character', reference: 'Character reference (optional)', generate: 'Generate sheet', import: 'Import a sheet',
    tolerance: 'Background tolerance', result: 'Processed sheet', download: 'Download PNG', original: 'Original image', empty: 'Empty cells (row, column)',
    badReference: 'Use a PNG, JPEG or WebP reference up to 8 MiB.', scale: 'Frame scale', hint: 'Generated or imported sheets are cleaned automatically: edge background removed, frames snapped to the grid, centred and standing on the cell bottom.' },
  zh: { describe: '描述角色', reference: '角色参考图（可选）', generate: '生成图集', import: '导入图集',
    tolerance: '背景容差', result: '处理后的图集', download: '下载 PNG', original: '原始图像', empty: '空白格（行，列）',
    badReference: '请选择不超过 8 MiB 的 PNG、JPEG 或 WebP 参考图。', scale: '帧缩放', hint: '生成或导入的图集会自动处理：去除边缘相连背景、按网格对齐像素、居中并贴齐格子底边。' },
  ja: { describe: 'キャラクターの説明', reference: '参考画像（任意）', generate: 'シートを生成', import: 'シートを読み込む',
    tolerance: '背景の許容値', result: '処理済みシート', download: 'PNG を保存', original: '元の画像', empty: '空のセル（行, 列）',
    badReference: '8 MiB 以下の PNG、JPEG、WebP を選んでください。', scale: 'コマの倍率', hint: '生成・読み込んだシートは自動処理されます：端につながる背景を除去し、格子に合わせ、中央かつセル下端にそろえます。' },
} as const

export default function RpgMakerFormatPanel({ format }: { format: RpgSheetFormat }) {
  const { lang } = useLanguage()
  const copy = PANEL_COPY[lang]
  const { openGenerator } = useAgentImageGenerator()
  const [description, setDescription] = useState('')
  const [reference, setReference] = useState<File>()
  const [tolerance, setTolerance] = useState(24)
  const [source, setSource] = useState<File>()
  const [result, setResult] = useState<ProcessedSheet>()
  const [error, setError] = useState('')
  const ticket = useRef(0)
  const [resultEntry, setResultBlob] = useBlobUrl()
  const [sourceEntry, setSourceBlob] = useBlobUrl()
  const resultUrl = resultEntry?.url
  const sourceUrl = sourceEntry?.url

  async function accept(file: File): Promise<boolean> {
    const current = ++ticket.current
    setError('')
    setSource(file)
    setSourceBlob(file)
    try {
      const sheet = await processRpgSheet(file, format, tolerance)
      if (current === ticket.current) { setResult(sheet); setResultBlob(sheet.png) }
      return true
    } catch (cause) {
      if (current === ticket.current) { setResult(undefined); setResultBlob(null); setError(cause instanceof Error ? cause.message : String(cause)) }
      return false
    }
  }

  const empty = result?.emptyCells.map(i => `${Math.floor(i / format.cols) + 1},${i % format.cols + 1}`) ?? []
  return <Flex vertical gap={10} data-rpg-format={format.id}>
    <Typography.Text strong>{format.title[lang]} · {formatSize(format)} px</Typography.Text>
    <Typography.Text type="secondary">{copy.hint}</Typography.Text>
    <Input.TextArea aria-label={copy.describe} placeholder={format.subject} value={description} maxLength={600} onChange={e => setDescription(e.target.value)} />
    <label>{copy.reference} <input type="file" accept={REFERENCE_TYPES.join(',')} onChange={e => {
      const file = e.target.files?.[0]
      if (file && (!REFERENCE_TYPES.includes(file.type) || file.size > REFERENCE_MAX_BYTES)) { e.target.value = ''; setReference(undefined); setError(copy.badReference) }
      else { setReference(file); setError('') }
    }} /></label>
    <Flex gap={10} wrap="wrap" align="center">
      <Button type="primary" onClick={() => openGenerator({
        title: 'RPG Maker · ' + format.title[lang], initialPrompt: rpgPrompt(format, description, !!reference), referenceImage: reference, onUseImage: accept,
      })}>{copy.generate}</Button>
      <label>{copy.import} <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) void accept(file)
      }} /></label>
      <label>{copy.tolerance} <input type="number" min={0} max={128} value={tolerance} style={{ width: 70 }}
        onChange={e => setTolerance(Math.max(0, Math.min(128, Math.round(Number(e.target.value) || 0))))} /></label>
    </Flex>
    {error && <Alert type="error" showIcon title={error} />}
    {result && resultUrl && <Flex vertical gap={8}>
      <Typography.Text>{copy.result}: {result.width} × {result.height} · {copy.scale} {result.scale.toFixed(3)}</Typography.Text>
      {empty.length > 0 && <Alert type="warning" showIcon title={copy.empty + ': ' + empty.join(' / ')} />}
      <div style={{ position: 'relative', width: 'fit-content', maxWidth: '100%', background: 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 16px 16px' }}>
        <img src={resultUrl} alt={copy.result} style={{ display: 'block', width: result.width * Math.max(1, Math.floor(384 / result.width)), maxWidth: '100%', imageRendering: 'pixelated' }} />
        <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', backgroundSize: `calc(100% / ${format.cols}) calc(100% / ${format.rows})`,
          backgroundImage: 'linear-gradient(to right,#7778 1px,transparent 1px),linear-gradient(to bottom,#7778 1px,transparent 1px)' }} />
      </div>
      <Flex gap={8} wrap="wrap">
        <Button type="primary" href={resultUrl} download={format.fileName + '.png'}>{copy.download}</Button>
        {source && sourceUrl && <Button href={sourceUrl} download={source.name}>{copy.original}</Button>}
      </Flex>
    </Flex>}
  </Flex>
}
