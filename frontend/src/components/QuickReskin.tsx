import SequenceMatteOption from './SequenceMatteOption'
import { HostedJobRecovery } from './HostedJobRecovery'
import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Flex, Input, InputNumber, Typography } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { AgentImageImportError, useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { chooseReskinColor, reskinColors, type ReskinBackground, packReskinSources, prepareReskinSource, unpackReskin, validateReskinOverlay, type ReskinSource } from '../lib/reskin'
import { rasterDimensions } from '../lib/rasterDimensions'
import { posePair, readSequenceSheet, sequenceAtlas } from '../lib/sequenceFrames'
import { SequenceFrameEditor } from './SequenceFrameEditor'

const labels = {
  en: {help: 'Set the grid before adding each sheet. GIFs use their logical canvas and timing. Still sheets start at 100 ms per frame. Each frame must be a whole number of pixels and at most 64 × 64 px. Choose an exact grid or supply original artwork within the limit.', front: 'Front', back: 'Back', side: 'Side', frames: 'frames', preview: 'Source preview', resize: 'Generated atlas resized with nearest-neighbor sampling'},
  zh: {help: '请先设置每张图集的行列再添加。GIF 自动读取逻辑画布和时长。静态图集默认每帧 100 毫秒。每帧宽高必须为整数且不超过 64 × 64 像素。请修改网格或提供符合尺寸要求的原图。', front: '正面', back: '背面', side: '侧面', frames: '帧', preview: '原图预览', resize: '已用最近邻采样还原生成图集尺寸'},
  ja: {help: '各シートを追加する前に列数と行数を設定してください。GIF は論理画面と表示時間を使用します。静止画の初期表示時間は各コマ 100 ms です。各コマの幅と高さは整数で最大 64 × 64 px です。正確なグリッド、または上限内の原画を指定してください。', front: '正面', back: '背面', side: '側面', frames: 'コマ', preview: '元画像プレビュー', resize: '生成シートを最近傍法で元のサイズに調整しました'},
}
const workflowLabels = {
  en: ['Split at transparent gutters','Minimum gutter (px)','Local motion preset','Add preset','Jump','Attack','Bird','Raw generated atlas','Download original result','First preset frame','Last preset frame'],
  zh: ['按透明间隔自动切分','最小间隔（像素）','本地固定动作预设','添加预设','跳跃','攻击','鸟类','原始生成图集','下载原始结果','预设首帧','预设末帧'],
  ja: ['透明な間隔で自動分割','最小間隔（px）','ローカル動作プリセット','追加','ジャンプ','攻撃','鳥','生成元のアトラス','元の結果を保存','プリセット開始コマ','プリセット終了コマ'],
}
const presetPaths = ['jump.gif','attack.gif','animals/bird1.gif'] as const
const effectLabels = {
  en: { file: 'Effect overlay (PNG)', size: 'Packed atlas', hands: 'Empty hands in every frame' },
  zh: { file: '叠加特效图（PNG）', size: '合并图集', hands: '所有帧均无手持物' },
  ja: { file: '重ねるエフェクト（PNG）', size: '結合後のアトラス', hands: 'すべてのコマで手に何も持たせない' },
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

export default function QuickReskin({ onBack, backLabel }: {onBack: () => void; backLabel?: string}) {
  const {t, lang} = useLanguage()
  const copy = labels[lang]
  const { openGenerator } = useAgentImageGenerator()
  const [sources, setSources] = useState<ReskinSource[]>([])
  const words = workflowLabels[lang]
  const [autoSplit, setAutoSplit] = useState(false)
  const [gap, setGap] = useState(1)
  const [preset, setPreset] = useState(0)
  const [presetStart, setPresetStart] = useState(1)
  const [presetEnd, setPresetEnd] = useState(8)
  const presetCounts = [8, 8, 8]
  const [raw, setRaw] = useState<File | null>(null)
  const [columns, setColumns] = useState(4)
  const [rows, setRows] = useState(2)
  const [refs, setRefs] = useState<Partial<Record<Role, File>>>({})
  const [appearance, setAppearance] = useState('')
  const [effect, setEffect] = useState<File>()
  const [background, setBackground] = useState<ReskinBackground>('transparent')
  const [aiMatte, setAiMatte] = useState(false)
  const activeMatte = useRef<AbortController | null>(null)
  useEffect(() => () => activeMatte.current?.abort(), [])
  const [removeBackground, setRemoveBackground] = useState(true)
  const [noHeldItems, setNoHeldItems] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<Awaited<ReturnType<typeof unpackReskin>>['results']>([])
  const [resizeNotice, setResizeNotice] = useState('')
  const [version, setVersion] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  async function add(files: File[], range?: { start: number; end: number }) {
    if (!files.length) return
    setBusy(true)
    try {
      if ([...sources.map(source => source.file), ...files].reduce((sum, file) => sum + file.size, 0) > 20 * 1024 * 1024) throw new Error('20 MB')
      const prepared = []
      let remaining = 1000 - sources.reduce((sum, s) => sum + s.delays.length, 0)
      for (const file of files) {
        let source = await prepareReskinSource(file, columns, rows, range ? 1000 : remaining, autoSplit ? gap : undefined)
        if (range) {
          if (range.start < 1 || range.end > source.delays.length || range.start > range.end) throw new Error('Invalid preset frame range')
          const frames = (await readSequenceSheet(source.sheet, source.columns, source.rows)).slice(range.start - 1, range.end)
          if (frames.length > remaining) throw new Error('Frame limit: ' + remaining)
          const cols = Math.ceil(Math.sqrt(frames.length))
          const sheet = new File([await sequenceAtlas(frames, cols)], file.name + '-preset.png', { type: 'image/png' })
          source = { ...source, columns: cols, rows: Math.ceil(frames.length / cols), sheet, delays: source.delays.slice(range.start - 1, range.end) }
        }
        prepared.push(source)
        remaining -= source.delays.length
      }
      setSources([...sources, ...prepared])
      setError('')
    } catch (e) { setError(String(e) + ' ' + copy.help) }
    finally { setBusy(false) }
  }

  async function applyAtlas(file: File, packed: { width: number; height: number }, color: Exclude<ReskinBackground, 'auto'>) {
    activeMatte.current?.abort()
    const controller = new AbortController()
    activeMatte.current = controller
    const { results, generatedSize } = await unpackReskin(file, sources, packed.width, packed.height, effect,
      aiMatte ? 'ai' : color !== 'transparent' && removeBackground ? color : undefined, controller.signal)
    controller.signal.throwIfAborted()
    setResults(results)
    setResizeNotice(generatedSize.width === packed.width ? '' :
      `${copy.resize}: ${generatedSize.width} × ${generatedSize.height} → ${packed.width} × ${packed.height} px`)
    setVersion(v => v + 1)
  }

  async function generate() {
    setBusy(true)
    try {
      const packed = await packReskinSources(sources)
      if (effect) await validateReskinOverlay(effect, packed.width, packed.height)
      const attachments = [{file: packed.file, role: 'original motion, grid and poses'}]
      if (refs.front && refs.back && refs.side) {
        attachments.push({file: await posePair(refs.front, refs.back), role: 'front appearance on the left and back appearance on the right'}, {file: refs.side, role: 'side appearance'})
      } else for (const role of roles) if (refs[role]) attachments.push({file: refs[role], role: role + ' appearance'})
      if (attachments.reduce((sum, ref) => sum + ref.file.size, 0) > 20 * 1024 * 1024) throw new Error(t('hd2dReferenceTotalLimit'))
      const color = background === 'auto' ? await chooseReskinColor(attachments.map(a => a.file)) : background
      const backdrop = color === 'transparent' ? 'transparent PNG' :
        `PNG with a uniform opaque ${color} (#${reskinColors[color].toString(16).padStart(6, '0')}) backdrop in every cell`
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
          'Preserve the exact source canvas proportions, frame order, occupied and empty cells, motion, direction and anchors.',
          noHeldItems ? 'Draw the character with empty hands in every frame.' : 'Preserve equipment intent.',
          'Return ' + backdrop + ' at exactly ' + packed.width + ' × ' + packed.height + ' pixels.'].join('\n'),
        onUseImage: async file => {
          setRaw(file)
          try {
            await applyAtlas(file, packed, color)
            return true
          } catch (cause) {
            throw new AgentImageImportError(cause instanceof Error ? cause.message : String(cause))
          }
        }})
    } catch (e) { setError(String(e)) }
    finally { setBusy(false) }
  }

  return <Card><Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>{backLabel ?? t('backToHome')}</Button>
    <Typography.Title level={4}>{t('sequenceReskinTitle')}</Typography.Title>
    {!sources.length && <Typography.Paragraph>{{
      en: 'To edit a recovered atlas, add the original motion sources in the same order and with the same grids used for the hosted job. You can download the recovered files at any time.',
      zh: '要编辑领取的图集，请按云端任务中的顺序添加原始动作素材，并使用相同的网格。领取的文件可随时下载。',
      ja: '取得したアトラスを編集するには、クラウドジョブと同じ順序とグリッドで元のモーション素材を追加してください。取得したファイルはいつでもダウンロードできます。',
    }[lang]}</Typography.Paragraph>}
    <HostedJobRecovery kind="reskin" canOpen={() => sources.length > 0 && !busy} onOpenImage={async file => {
      setBusy(true)
      try {
        const packed = await packReskinSources(sources)
        if (effect) await validateReskinOverlay(effect, packed.width, packed.height)
        const color = background === 'auto' ? await chooseReskinColor([packed.file, ...Object.values(refs).filter((ref): ref is File => !!ref)]) : background
        await applyAtlas(file, packed, color)
        setRaw(file)
        setError('')
      } finally { setBusy(false) }
    }} />
    <Flex vertical gap={12} style={{maxWidth: 700}}>
      <label>{t('sequenceAppearance')}<Input.TextArea value={appearance} maxLength={1200} onChange={e => setAppearance(e.target.value)} /></label>
      <Flex gap={12} align="center" wrap>
        <label>{{ en: 'Backdrop', zh: '背景色', ja: '背景色' }[lang]} <select value={background}
          onChange={e => setBackground(e.target.value as ReskinBackground)}>
          {(['transparent', 'auto', ...Object.keys(reskinColors)]).map((color, i) => <option key={color} value={color}>
            {{ en: ['Transparent','Automatic','White','Green','Blue','Purple','Red','Yellow','Cyan','Magenta'],
               zh: ['透明','自动','白','绿','蓝','紫','红','黄','青','品红'],
               ja: ['透明','自動','白','緑','青','紫','赤','黄','シアン','マゼンタ'] }[lang][i]}
          </option>)}
        </select></label>
        {!aiMatte && background !== 'transparent' && <label><input type="checkbox" checked={removeBackground}
          onChange={e => setRemoveBackground(e.target.checked)} />{{ en: 'Remove exact backdrop color', zh: '移除与背景完全相同的颜色', ja: '背景と完全一致する色を除去' }[lang]}</label>}
      </Flex>
      <SequenceMatteOption enabled={aiMatte} change={setAiMatte}/>
      <Typography.Text>{copy.help}</Typography.Text>
      <Flex gap={12} align="center" wrap>
        <label>{words[2]} <select value={preset} onChange={e => {
          const index = Number(e.target.value)
          setPreset(index); setPresetStart(1); setPresetEnd(presetCounts[index])
        }}>
          {presetPaths.map((path, i) => <option key={path} value={i}>{words[4+i]}</option>)}</select></label>
        <label>{words[9]} <InputNumber min={1} max={presetEnd} precision={0} value={presetStart} onChange={v => setPresetStart(v ?? 1)} /></label>
        <label>{words[10]} <InputNumber min={presetStart} max={presetCounts[preset]} precision={0} value={presetEnd} onChange={v => setPresetEnd(v ?? presetCounts[preset])} /></label>
        <Button disabled={busy} onClick={async () => {
          setBusy(true)
          try {
            const path = presetPaths[preset]
            const response = await fetch(import.meta.env.BASE_URL + path)
            if (!response.ok) throw new Error(response.statusText)
            await add([new File([await response.blob()], path.split('/').pop()!, { type: 'image/gif' })], { start: presetStart, end: presetEnd })
          } catch(cause) { setError(String(cause)) } finally { setBusy(false) }
        }}>{words[3]}</Button>
      </Flex>
      <label><input type="checkbox" checked={autoSplit} onChange={e => setAutoSplit(e.target.checked)} /> {words[0]}</label>
      {autoSplit && <label>{words[1]} <InputNumber min={1} max={64} precision={0} value={gap} onChange={v => setGap(v ?? 1)} /></label>}
      <Flex gap={12}>{([{label: 'spriteColumns', value: columns, set: setColumns}, {label: 'spriteRows', value: rows, set: setRows}]).map(field =>
        <label key={field.label}>{t(field.label)} <InputNumber disabled={autoSplit} aria-label={t(field.label)} min={1} max={16} precision={0} value={field.value}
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
      <label><input type="checkbox" checked={noHeldItems} onChange={e => setNoHeldItems(e.target.checked)} /> {effectLabels[lang].hands}</label>
      <label>{effectLabels[lang].file} <input type="file" accept="image/png" disabled={busy}
        onChange={e => { setEffect(e.target.files?.[0]); e.target.value = '' }} /></label>
      {sources.length > 0 && <span>{effectLabels[lang].size} · {Math.max(...sources.map(s => s.width * s.columns))} × {sources.reduce((sum, s) => sum + s.height * s.rows, 0)} px</span>}
      {effect && <Flex align="center" gap={8}>{effect.name}<Button disabled={busy} onClick={() => setEffect(undefined)}>{t('hd2dRemoveReference')}</Button></Flex>}
      {error && <Alert type="error" title={error}/>}
      <div><Button type="primary" disabled={busy || !sources.length || !appearance.trim()} onClick={generate}>{t('hd2dGenerateSheet')}</Button></div>
      {raw && <Flex gap={8} align="center"><span>{words[7]} · {raw.name}</span><Button onClick={() => {
        const url = URL.createObjectURL(raw)
        const link = document.createElement('a')
        link.href = url
        link.download = raw.name
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }}>{words[8]}</Button></Flex>}
      {resizeNotice && <Alert type="info" title={resizeNotice}/>}
      {results.map((r, i) => <section key={version + '-' + i}><h3>{r.source.file.name}</h3>
        <SequenceFrameEditor name={r.file.name} frames={r.frames} initialColumns={r.source.columns} gifLoopCount={r.source.gifLoopCount}
          change={frames => setResults(current => current.map((entry, j) => j === i ? {...entry, frames} : entry))}/>
      </section>)}
    </Flex></Card>
}
