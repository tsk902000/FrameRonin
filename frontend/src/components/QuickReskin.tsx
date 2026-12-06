import SequenceMatteOption from './SequenceMatteOption'
import { HostedJobRecovery } from './HostedJobRecovery'
import { useCallback, useMemo, useRef, useState } from 'react'
import { Alert, Button, Card, Flex, Input, InputNumber, Segmented, Typography } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { AgentImageImportError, useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { reskinColors, type ReskinBackground, prepareReskinSource, type ReskinSource } from '../lib/reskin'
import { readSequenceSheet, sequenceAtlas } from '../lib/sequenceFrames'
import { downloadBlob } from '../lib/imageFileInput'
import { restoreSource, type ReskinHistoryEntry } from '../lib/reskinHistory'
import { cellLimit, defaultReskinSettings, isHdMode, RESKIN_CUTOUTS, type RenderPlan, type ReskinCutout, type ReskinSettings } from '../lib/reskinOptions'
import { prepareReskin, previewPages, processDraw } from '../lib/reskinRun'
import { reskinCopy } from './quickReskin/copy'
import ReskinModeSettings from './quickReskin/ReskinModeSettings'
import ReskinQualityNotes from './quickReskin/ReskinQualityNotes'
import ReskinDraws from './quickReskin/ReskinDraws'
import ReskinHistoryPanel from './quickReskin/ReskinHistoryPanel'
import LocalResultSource from './quickReskin/LocalResultSource'
import MannequinPresetSource from './quickReskin/MannequinPresetSource'
import MannequinStageExport from './quickReskin/MannequinStageExport'
import ReskinSourceList from './quickReskin/ReskinSourceList'
import AppearanceReferences from './quickReskin/AppearanceReferences'
import { buildRequest, createRun, inputsKey, type ReskinInputs } from './quickReskin/runFactory'
import { useReskinRuns, type ReskinRun } from './quickReskin/useReskinRuns'
import type { LocalResultHandoff } from '../lib/reskinLocalSources'
import type { PresetId } from '../lib/reskinPresets/presets'
import DedupeToggle from './quickReskin/DedupeToggle'
import { dedupeFailure, dedupeNote, type DedupeNote } from './quickReskin/dedupeCopy'
import AdvancedReskin from './quickReskin/advanced/AdvancedReskin'
import { advancedCopy } from './quickReskin/advanced/advancedCopy'
import { useReskinView, type ReskinView } from './quickReskin/useReskinView'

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
const types = 'image/png,image/jpeg,image/webp'
const MAX_SOURCE_BYTES = 20 * 1024 * 1024
const MAX_FRAMES = 1000
const MAX_DRAWS = 20
const GRID_LIMIT = 64

const message = (cause: unknown) => cause instanceof Error ? cause.message : String(cause)

interface QuickReskinProps {
  onBack: () => void
  backLabel?: string
  /** A sheet handed over by another tool ('Reskin this sheet'), added as a local result source. */
  localSource?: LocalResultHandoff
  /** An original mannequin preset added as a source when the tool opens (One Image series routes). */
  initialPreset?: PresetId
}

export default function QuickReskin({ onBack, backLabel, localSource, initialPreset }: QuickReskinProps) {
  const {t, lang} = useLanguage()
  const copy = labels[lang]
  const extra = reskinCopy[lang]
  const { openGenerator } = useAgentImageGenerator()
  const [sources, setSources] = useState<ReskinSource[]>([])
  const words = workflowLabels[lang]
  const [autoSplit, setAutoSplit] = useState(false)
  const [gap, setGap] = useState(1)
  const [preset, setPreset] = useState(0)
  const [presetStart, setPresetStart] = useState(1)
  const [presetEnd, setPresetEnd] = useState(8)
  const presetCounts = [8, 8, 8]
  const [columns, setColumns] = useState(4)
  const [rows, setRows] = useState(2)
  const [refs, setRefs] = useState<Partial<Record<Role, File>>>({})
  const [appearance, setAppearance] = useState('')
  const [effect, setEffect] = useState<File>()
  const [background, setBackground] = useState<ReskinBackground>('transparent')
  const [aiMatte, setAiMatte] = useState(false)
  const [settings, setSettings] = useState<ReskinSettings>(defaultReskinSettings)
  const [cutout, setCutout] = useState<ReskinCutout>('exact')
  const [drawCount, setDrawCount] = useState(1)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const [repeatNote, setRepeatNote] = useState<DedupeNote | null>(null)
  const [view, setView] = useReskinView(localSource || initialPreset ? 'sequence' : undefined)
  const input = useRef<HTMLInputElement>(null)
  const resizeLabel = useCallback((plan: RenderPlan) => plan.smooth || plan.bigPixel ? reskinCopy[lang].resampled : labels[lang].resize, [lang])
  const runs = useReskinRuns(resizeLabel)
  const maxCell = cellLimit(settings)
  const inputs: ReskinInputs = { sources, settings, appearance, refs, background, effect, cutout, aiMatte }
  const pagePlan = useMemo(() => {
    try { return { count: previewPages(sources, settings).length, error: '' } }
    catch (cause) { return { count: 0, error: message(cause) } }
  }, [sources, settings])
  const currentKey = inputsKey(inputs)
  const pageStatus = runs.pageStatus && runs.pageStatus.run.inputs.every((value, i) => value === currentKey[i]) ? runs.pageStatus : null
  const remainingFrames = MAX_FRAMES - sources.reduce((sum, s) => sum + s.delays.length, 0)

  async function add(files: File[], range?: { start: number; end: number }) {
    if (!files.length) return
    setBusy(true)
    try {
      if ([...sources.map(source => source.file), ...files].reduce((sum, file) => sum + file.size, 0) > MAX_SOURCE_BYTES) throw new Error('20 MB')
      const prepared = []
      let remaining = remainingFrames
      for (const file of files) {
        let source = await prepareReskinSource(file, columns, rows, range ? MAX_FRAMES : remaining, autoSplit ? gap : undefined, maxCell)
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

  const acceptPage = (run: ReskinRun, index: number) => async (file: File) => {
    try {
      if (run.prepared.pages.length > 1) await runs.receivePage(index, file, run)
      else await runs.receive([file], run)
      return true
    } catch (cause) { throw new AgentImageImportError(message(dedupeFailure(lang, cause))) }
  }

  function openRun(run: ReskinRun, index: number) {
    const pages = run.prepared.pages.length
    const options = { title: t('sequenceReskinTitle') + (pages > 1 ? ` · ${index + 1}/${pages}` : ''),
      referenceImages: [run.prepared.packed[index], ...run.attachments], initialPrompt: run.prepared.prompts[index] }
    const onImage = (file: File) => runs.receive([file], run).catch(cause => { throw dedupeFailure(lang, cause) })
    if (pages === 1 && run.planned > 1) openGenerator({ ...options, batch: { count: run.planned, onImage } })
    else openGenerator({ ...options, onUseImage: acceptPage(run, index) })
  }

  async function generate() {
    setBusy(true)
    try {
      const request = await buildRequest(inputs, extra.cellLimit)
      const prepared = await prepareReskin(request)
      const referenceBytes = request.references.reduce((sum, ref) => sum + ref.file.size, 0)
      if (prepared.packed.some(file => file.size + referenceBytes > MAX_SOURCE_BYTES)) throw new Error(t('hd2dReferenceTotalLimit'))
      const run = createRun(request, prepared, prepared.pages.length > 1 ? 1 : drawCount, inputs)
      runs.begin(run)
      setError('')
      setInfo('')
      setRepeatNote(dedupeNote(lang, prepared))
      openRun(run, 0)
    } catch (e) { setError(String(e)) }
    finally { setBusy(false) }
  }

  async function recoverHosted(file: File) {
    setBusy(true)
    try {
      const request = await buildRequest(inputs, extra.cellLimit)
      const prepared = await prepareReskin(request)
      if (prepared.pages.length > 1) throw new Error(extra.recoverySinglePage)
      const run = createRun(request, prepared, 1, inputs)
      runs.begin(run)
      await runs.receive([file], run, false)
      setError('')
    } finally { setBusy(false) }
  }

  async function openHistory(entry: ReskinHistoryEntry) {
    setBusy(true)
    try {
      const restored = entry.sources.map(restoreSource)
      const effectFile = entry.effect ? new File([entry.effect], 'effect.png', { type: 'image/png' }) : undefined
      const restoredInputs: ReskinInputs = { sources: restored, settings: entry.settings, appearance: entry.appearance, refs: {},
        background: entry.color, effect: effectFile, cutout: entry.cutout, aiMatte: entry.aiMatte }
      const request = { sources: restored, settings: entry.settings, appearance: entry.appearance, references: [], color: entry.color, effect: effectFile }
      const prepared = await prepareReskin(request)
      const run = { ...createRun(request, prepared, entry.draws.length, restoredInputs, entry.id), entry }
      const draws = []
      for (const blobs of entry.draws) {
        const raws = blobs.map((blob, i) => new File([blob], `history-${i + 1}.png`, { type: blob.type || 'image/png' }))
        draws.push(await processDraw(raws, prepared, run.post, resizeLabel(prepared.plan)))
      }
      setSources(restored); setSettings(entry.settings); setAppearance(entry.appearance); setRefs({})
      setBackground(entry.color); setCutout(entry.cutout); setAiMatte(entry.aiMatte); setEffect(effectFile)
      runs.showRestored(run, draws)
      setInfo(extra.historyOpened)
      setError('')
    } finally { setBusy(false) }
  }

  return <Card><Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>{backLabel ?? t('backToHome')}</Button>
    <Typography.Title level={4}>{t('sequenceReskinTitle')}</Typography.Title>
    <Segmented<ReskinView> value={view} onChange={setView} style={{ marginBottom: 12 }}
      options={(['sequence', 'advanced'] as const).map(value => ({ value, label: advancedCopy[lang].views[value] }))} />
    {view === 'advanced' && <AdvancedReskin lang={lang} />}
    {view === 'sequence' && <>
    {!sources.length && <Typography.Paragraph>{{
      en: 'To edit a recovered atlas, add the original motion sources in the same order and with the same grids used for the hosted job. You can download the recovered files at any time.',
      zh: '要编辑领取的图集，请按云端任务中的顺序添加原始动作素材，并使用相同的网格。领取的文件可随时下载。',
      ja: '取得したアトラスを編集するには、クラウドジョブと同じ順序とグリッドで元のモーション素材を追加してください。取得したファイルはいつでもダウンロードできます。',
    }[lang]}</Typography.Paragraph>}
    <HostedJobRecovery kind="reskin" canOpen={() => sources.length > 0 && !busy} onOpenImage={recoverHosted} />
    <ReskinHistoryPanel revision={runs.historyRevision} disabled={busy} onOpen={openHistory} copy={extra} lang={lang} />
    <Flex vertical gap={12} style={{ width: '100%' }}>
      <label>{t('sequenceAppearance')}<Input.TextArea value={appearance} maxLength={1200} placeholder={extra.examples[settings.subject]} onChange={e => setAppearance(e.target.value)} /></label>
      <ReskinModeSettings settings={settings} change={setSettings} disabled={busy} copy={extra} />
      <Flex gap={12} align="center" wrap>
        <label>{{ en: 'Backdrop', zh: '背景色', ja: '背景色' }[lang]} <select value={background}
          onChange={e => setBackground(e.target.value as ReskinBackground)}>
          {(['transparent', 'auto', ...Object.keys(reskinColors)]).map((color, i) => <option key={color} value={color}>
            {{ en: ['Transparent','Automatic','White','Green','Blue','Purple','Red','Yellow','Cyan','Magenta'],
               zh: ['透明','自动','白','绿','蓝','紫','红','黄','青','品红'],
               ja: ['透明','自動','白','緑','青','紫','赤','黄','シアン','マゼンタ'] }[lang][i]}
          </option>)}
        </select></label>
        {!aiMatte && background !== 'transparent' && <label>{extra.cutout} <select value={cutout} onChange={e => setCutout(e.target.value as ReskinCutout)}>
          {RESKIN_CUTOUTS.map(value => <option key={value} value={value}>{extra.cutouts[value]}</option>)}
        </select></label>}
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
      <LocalResultSource disabled={busy} remainingFrames={remainingFrames} maxCell={maxCell} copy={extra} initial={localSource}
        onAdd={source => { setSources(current => [...current, source]); setError('') }} onError={setError} />
      <MannequinPresetSource disabled={busy} remainingFrames={remainingFrames} maxCell={maxCell} initial={initialPreset}
        onAdd={source => { setSources(current => [...current, source]); setError('') }} onError={setError} />
      <label><input type="checkbox" checked={autoSplit} onChange={e => setAutoSplit(e.target.checked)} /> {words[0]}</label>
      {autoSplit && <label>{words[1]} <InputNumber min={1} max={64} precision={0} value={gap} onChange={v => setGap(v ?? 1)} /></label>}
      <DedupeToggle checked={settings.dedupeFrames === true} disabled={busy} lang={lang} onChange={dedupeFrames => setSettings({ ...settings, dedupeFrames })} />
      <Flex gap={12}>{([{label: 'spriteColumns', value: columns, set: setColumns}, {label: 'spriteRows', value: rows, set: setRows}]).map(field =>
        <label key={field.label}>{t(field.label)} <InputNumber disabled={autoSplit} aria-label={t(field.label)} min={1} max={GRID_LIMIT} precision={0} value={field.value}
          onChange={n => n && field.set(Math.min(GRID_LIMIT, Math.max(1, n)))} /></label>)}</Flex>
      <div><Button disabled={busy} onClick={() => input.current?.click()}>{t('hd2dChooseReference')}</Button>
      <input ref={input} type="file" accept={types + ',image/gif'} multiple hidden onChange={e => {
        const files = Array.from(e.target.files || [])
        e.target.value = ''
        void add(files)
      }}/></div>
      <ReskinSourceList sources={sources} disabled={busy} framesLabel={copy.frames} previewLabel={copy.preview} removeLabel={t('hd2dRemoveReference')}
        onRemove={index => setSources(sources.filter((_, j) => j !== index))} />
      <ReskinQualityNotes sources={sources} pixelArt={!isHdMode(settings)} copy={extra} />
      <AppearanceReferences refs={refs} disabled={busy} accept={types} maxBytes={MAX_SOURCE_BYTES} label={t('sequenceStyleReference')} roleNames={copy}
        removeLabel={t('hd2dRemoveReference')} invalidMessage={t('agentImageImportInvalid')} onBusy={setBusy} onError={setError}
        onChange={(role, file) => setRefs(current => ({...current, [role]: file}))} />
      {settings.subject === 'humanoid' && <label><input type="checkbox" checked={settings.noHeldItems}
        onChange={e => setSettings({ ...settings, noHeldItems: e.target.checked })} /> {effectLabels[lang].hands}</label>}
      <label>{effectLabels[lang].file} <input type="file" accept="image/png" disabled={busy}
        onChange={e => { setEffect(e.target.files?.[0]); e.target.value = '' }} /></label>
      {sources.length > 0 && <span>{effectLabels[lang].size} · {Math.max(...sources.map(s => s.width * s.columns))} × {sources.reduce((sum, s) => sum + s.height * s.rows, 0)} px
        {pagePlan.count > 1 && <> · {extra.pages(pagePlan.count)}</>}</span>}
      {pagePlan.error && sources.length > 0 && <Typography.Text type="warning">{pagePlan.error}</Typography.Text>}
      {effect && <Flex align="center" gap={8}>{effect.name}<Button disabled={busy} onClick={() => setEffect(undefined)}>{t('hd2dRemoveReference')}</Button></Flex>}
      {pagePlan.count <= 1 && <label>{extra.draws} <select value={drawCount} disabled={busy} onChange={e => setDrawCount(Number(e.target.value))}>
        {Array.from({ length: MAX_DRAWS }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
      </select></label>}
      {error && <Alert type="error" title={error}/>}
      {info && <Typography.Text type="success">{info}</Typography.Text>}
      {repeatNote && <Typography.Text type={repeatNote.type} role="status">{repeatNote.text}</Typography.Text>}
      <Flex gap={8} align="center" wrap>
        <Button type="primary" disabled={busy || !sources.length || !appearance.trim()} onClick={generate}>{t('hd2dGenerateSheet')}</Button>
        {pageStatus && pageStatus.next >= 0 && <>
          <Button disabled={busy} onClick={() => openRun(pageStatus.run, pageStatus.next)}>{extra.generatePage(pageStatus.next + 1, pageStatus.total)}</Button>
          <Typography.Text type="secondary">{extra.pagesDone(pageStatus.done, pageStatus.total)}</Typography.Text>
        </>}
      </Flex>
      {runs.lastRaws.length === 1 && <Flex gap={8} align="center"><span>{words[7]} · {runs.lastRaws[0].name}</span>
        <Button onClick={() => downloadBlob(runs.lastRaws[0], runs.lastRaws[0].name)}>{words[8]}</Button></Flex>}
      {runs.lastRaws.length > 1 && <Flex gap={8} align="center" wrap><span>{words[7]}</span>
        {runs.lastRaws.map((raw, i) => <Button key={i} onClick={() => downloadBlob(raw, raw.name)}>{extra.pageOriginal(i + 1)}</Button>)}</Flex>}
      {runs.historyError && <Typography.Text type="warning">{runs.historyError}</Typography.Text>}
      <ReskinDraws draws={runs.draws} planned={runs.planned} active={runs.active} setActive={runs.setActive} change={runs.changeDraw}
        busy={busy} pixelArt={runs.meta.pixelArt} backdrop={runs.meta.backdrop} copy={extra} />
      <MannequinStageExport draws={runs.draws} active={runs.active} />
    </Flex></>}</Card>
}
