import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Flex, Input, InputNumber, Typography } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { AgentImageImportError, useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { packReskinSources, prepareReskinSource, unpackReskin, type ReskinSource } from '../lib/reskin'
import { rasterDimensions } from '../lib/rasterDimensions'
import { posePair } from '../lib/sequenceFrames'
import { SequenceFrameEditor } from './SequenceFrameEditor'

const labels = {
  en: {help: 'Set the grid before adding each sheet. GIFs use their logical canvas and timing. Still sheets start at 100 ms per frame. Each frame must be a whole number of pixels and at most 64 × 64 px. Choose an exact grid or supply original artwork within the limit.', front: 'Front', back: 'Back', side: 'Side', frames: 'frames', preview: 'Source preview', resize: 'Generated atlas resized with nearest-neighbor sampling'},
  zh: {help: '请先设置每张图集的行列再添加。GIF 自动读取逻辑画布和时长。静态图集默认每帧 100 毫秒。每帧宽高必须为整数且不超过 64 × 64 像素。请修改网格或提供符合尺寸要求的原图。', front: '正面', back: '背面', side: '侧面', frames: '帧', preview: '原图预览', resize: '已用最近邻采样还原生成图集尺寸'},
  ja: {help: '各シートを追加する前に列数と行数を設定してください。GIF は論理画面と表示時間を使用します。静止画の初期表示時間は各コマ 100 ms です。各コマの幅と高さは整数で最大 64 × 64 px です。正確なグリッド、または上限内の原画を指定してください。', front: '正面', back: '背面', side: '側面', frames: 'コマ', preview: '元画像プレビュー', resize: '生成シートを最近傍法で元のサイズに調整しました'},
}
type Role = 'front' | 'back' | 'side'
const roles: Role[] = ['front', 'back', 'side']
const types = 'image/png,image/jpeg,image/webp'

function Preview({ source }: {source: ReskinSource}) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(source.sheet)
    if (image.current) image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [source.sheet])
  return <img ref={image} alt={source.file.name} style={{maxWidth: '100%', maxHeight: 192, objectFit: 'contain', imageRendering: 'pixelated'}} />
}

export default function QuickReskin({ onBack }: {onBack: () => void}) {
  const {t, lang} = useLanguage()
  const copy = labels[lang]
  const { openGenerator } = useAgentImageGenerator()
  const [sources, setSources] = useState<ReskinSource[]>([])
  const [columns, setColumns] = useState(4)
  const [rows, setRows] = useState(2)
  const [refs, setRefs] = useState<Partial<Record<Role, File>>>({})
  const [appearance, setAppearance] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<Awaited<ReturnType<typeof unpackReskin>>['results']>([])
  const [resizeNotice, setResizeNotice] = useState('')
  const [version, setVersion] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  async function add(files: File[]) {
    if (!files.length) return
    setBusy(true)
    try {
      if ([...sources.map(source => source.file), ...files].reduce((sum, file) => sum + file.size, 0) > 20 * 1024 * 1024) throw new Error('20 MB')
      const prepared = []
      let remaining = 1000 - sources.reduce((sum, s) => sum + s.delays.length, 0)
      for (const file of files) {
        const source = await prepareReskinSource(file, columns, rows, remaining)
        prepared.push(source)
        remaining -= source.delays.length
      }
      setSources([...sources, ...prepared])
      setError('')
    } catch (e) { setError(String(e) + ' ' + copy.help) }
    finally { setBusy(false) }
  }

  async function generate() {
    setBusy(true)
    try {
      const packed = await packReskinSources(sources)
      const attachments = [{file: packed.file, role: 'original motion, grid and poses'}]
      if (refs.front && refs.back && refs.side) {
        attachments.push({file: await posePair(refs.front, refs.back), role: 'front appearance on the left and back appearance on the right'}, {file: refs.side, role: 'side appearance'})
      } else for (const role of roles) if (refs[role]) attachments.push({file: refs[role], role: role + ' appearance'})
      if (attachments.reduce((sum, ref) => sum + ref.file.size, 0) > 20 * 1024 * 1024) throw new Error(t('hd2dReferenceTotalLimit'))
      let y = 0
      const layout = sources.map(s => {
        const line = `At x=0, y=${y}, use exactly ${s.columns} columns and ${s.rows} rows of ${s.width} × ${s.height} px cells, containing ${s.delays.length} frames in reading order.`
        y += s.rows * s.height
        return line
      })
      setError('')
      openGenerator({ title: t('sequenceReskinTitle'), referenceImages: attachments.map(a => a.file),
        initialPrompt: ['Reskin the attached sprite sheet.', 'Replacement appearance: ' + appearance.trim(),
          ...attachments.map((a, i) => `Reference ${i + 1} is the ${a.role}.`), ...layout,
          'Preserve the exact source canvas proportions, frame order, occupied and empty cells, motion, direction and anchors. Preserve equipment intent. Return transparent PNG at exactly ' + packed.width + ' × ' + packed.height + ' pixels.'].join('\n'),
        onUseImage: async file => {
          try {
            const {results, generatedSize} = await unpackReskin(file, sources, packed.width, packed.height)
            setResults(results)
            setResizeNotice(generatedSize.width === packed.width ? '' :
              `${copy.resize}: ${generatedSize.width} × ${generatedSize.height} → ${packed.width} × ${packed.height} px`)
            setVersion(v => v + 1)
            return true
          } catch (cause) {
            throw new AgentImageImportError(cause instanceof Error ? cause.message : String(cause))
          }
        }})
    } catch (e) { setError(String(e)) }
    finally { setBusy(false) }
  }

  return <Card><Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>{t('backToHome')}</Button>
    <Typography.Title level={4}>{t('sequenceReskinTitle')}</Typography.Title>
    <Flex vertical gap={12} style={{maxWidth: 700}}>
      <label>{t('sequenceAppearance')}<Input.TextArea value={appearance} maxLength={1200} onChange={e => setAppearance(e.target.value)} /></label>
      <Typography.Text>{copy.help}</Typography.Text>
      <Flex gap={12}>{([{label: 'spriteColumns', value: columns, set: setColumns}, {label: 'spriteRows', value: rows, set: setRows}]).map(field =>
        <label key={field.label}>{t(field.label)} <InputNumber aria-label={t(field.label)} min={1} max={16} precision={0} value={field.value}
          onChange={n => n && field.set(Math.min(16, Math.max(1, n)))} /></label>)}</Flex>
      <div><Button disabled={busy} onClick={() => input.current?.click()}>{t('hd2dChooseReference')}</Button>
      <input ref={input} type="file" accept={types + ',image/gif'} multiple hidden onChange={e => {
        const files = Array.from(e.target.files || [])
        e.target.value = ''
        void add(files)
      }}/></div>
      {sources.map((s, i) => <div key={i}><strong>{s.file.name}</strong> · {s.columns} × {s.rows} · {s.width} × {s.height} px · {s.delays.length} {copy.frames}
        <Button type="text" disabled={busy} onClick={() => setSources(sources.filter((_, j) => i !== j))}>{t('hd2dRemoveReference')}</Button>
        <details><summary>{copy.preview}</summary><Preview source={s}/></details></div>)}
      {roles.map(role => <label key={role}>{t('sequenceStyleReference')} · {copy[role]} <input type="file" accept={types} disabled={busy} onChange={async e => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (!file) return
        setBusy(true)
        try {
          if (file.size > 20 * 1024 * 1024 || !types.split(',').includes(file.type)) throw new Error(t('agentImageImportInvalid'))
          const {width, height} = rasterDimensions(await file.arrayBuffer(), file.type)
          if (width > 16384 || height > 16384 || width * height > 32_000_000) throw new Error('16384 px / 32 MP')
          const bitmap = await createImageBitmap(file)
          bitmap.close()
          setRefs(current => ({...current, [role]: file}))
          setError('')
        } catch (cause) {setError(String(cause))}
        finally {setBusy(false)}
      }}/>{refs[role] && <>{refs[role].name}<Button disabled={busy} onClick={() => setRefs({...refs, [role]: undefined})}>{t('hd2dRemoveReference')}</Button></>}</label>)}
      {error && <Alert type="error" title={error}/>}
      <div><Button type="primary" disabled={busy || !sources.length || !appearance.trim()} onClick={generate}>{t('hd2dGenerateSheet')}</Button></div>
      {resizeNotice && <Alert type="info" title={resizeNotice}/>}
      {results.map((r, i) => <section key={version + '-' + i}><h3>{r.source.file.name}</h3>
        <SequenceFrameEditor name={r.file.name} frames={r.frames} initialColumns={r.source.columns}
          change={frames => setResults(current => current.map((entry, j) => j === i ? {...entry, frames} : entry))}/>
      </section>)}
    </Flex></Card>
}
