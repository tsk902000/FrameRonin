import { useEffect, useRef, useState } from 'react'
import { Button, Flex } from 'antd'
import { CaretRightOutlined, PauseOutlined } from '@ant-design/icons'
import { useLanguage } from '../i18n/context'
import { useAgentImageGenerator } from '../agentImage/context'
import { getOfficialEffect, prepareEffectSample, type EffectFormat, type EffectSample, type OfficialEffect } from '../lib/officialEffectSample'
import { readSequenceSheet, type SequenceFrame } from '../lib/sequenceFrames'
import { rasterDimensions } from '../lib/rasterDimensions'
import { SequenceFrameEditor } from './SequenceFrameEditor'
import EffectGallery from './officialEffects/EffectGallery'
import PausableGif from './officialEffects/PausableGif'
import { useEffectFavorites } from './officialEffects/useEffectFavorites'
import { EFFECT_COLOR_PRESETS, effectUiCopy } from './officialEffects/effectUiCopy'
import { clearEffectDraft, effectVersionLabel, effectVersions, loadEffectDraft, saveEffectDraft, type EffectDraft } from '../lib/officialEffectVariants'
import records from '../../../skills/frameronin-local/assets/effects/official-catalog.json'

const catalogue: OfficialEffect[] = records
const copy = {
  en: { title: 'Publisher effects', search: 'Search effects', all: 'All', element: 'Element', use: 'Use', pick: 'Effect', preview: 'Preview sample', load: 'Load publisher sample', local: 'Import downloaded PNG and GIF', favorites: 'Favorites', save: 'Favorite', open: 'Customize with image agent', size: 'Frame size', speed: 'Playback speed', color: 'Color', intensity: 'Intensity (%)', radius: 'Radius (%)', frames: 'Output frames', prompt: 'Additional instructions', original: 'Original', background: 'Preview background', black: 'Black', white: 'White', grid: 'Checkerboard', failure: 'Could not load this sample. Select the matching publisher PNG sheet and GIF to import them locally.', cancel: 'Cancel', no: 'No matching effects', files: 'Publisher files', blackGif: 'Black GIF', blackSheet: 'Black PNG atlas', transparentGif: 'Transparent GIF', transparentSheet: 'Transparent PNG atlas', godot: 'Godot 4 preset (ZIP)', editor: 'Generated frames', sort: 'Sort', order: 'Catalogue order', name: 'Name', timing: 'frames', sample: 'Source sample', parameter: 'Template settings', count: 'Count' },
  zh: { title: '官方特效目录', search: '搜索特效', all: '全部', element: '元素', use: '用途', pick: '特效', preview: '预览样例', load: '载入官方样例', local: '导入已下载的 PNG 和 GIF', favorites: '仅收藏', save: '收藏', open: '用图像代理定制', size: '单帧尺寸', speed: '播放速度', color: '颜色', intensity: '强度 (%)', radius: '范围 (%)', frames: '输出帧数', prompt: '补充描述', original: '原样', background: '预览底色', black: '黑底', white: '白底', grid: '棋盘', failure: '无法载入样例。可选择匹配的官方 PNG 序列图和 GIF 本地导入。', cancel: '取消', no: '无匹配特效', files: '官方文件', blackGif: '黑底 GIF', blackSheet: '黑底 PNG 序列图', transparentGif: '透明 GIF', transparentSheet: '透明 PNG 序列图', godot: 'Godot 4 预设（ZIP）', editor: '生成帧', sort: '排序', order: '目录顺序', name: '名称', timing: '帧', sample: '原始样例', parameter: '模板设置', count: '数量' },
  ja: { title: '公式エフェクト集', search: 'エフェクト検索', all: 'すべて', element: '属性', use: '用途', pick: 'エフェクト', preview: 'サンプルを表示', load: '公式サンプルを読み込む', local: '保存した PNG と GIF を読み込む', favorites: 'お気に入りのみ', save: 'お気に入り', open: '画像エージェントでカスタマイズ', size: 'フレームサイズ', speed: '再生速度', color: '色', intensity: '強度 (%)', radius: '範囲 (%)', frames: '出力フレーム数', prompt: '追加指示', original: '元の設定', background: 'プレビュー背景', black: '黒', white: '白', grid: '市松模様', failure: '読み込みに失敗しました。対応する公式の PNG シートと GIF を選んでください。', cancel: '中止', no: '一致する項目がありません', files: '公式ファイル', blackGif: '黒背景 GIF', blackSheet: '黒背景 PNG アトラス', transparentGif: '透過 GIF', transparentSheet: '透過 PNG アトラス', godot: 'Godot 4 プリセット (ZIP)', editor: '生成フレーム', sort: '並べ替え', order: 'カタログ順', name: '名前', timing: 'フレーム', sample: '元のサンプル', parameter: 'テンプレート設定', count: '個数' },
}
const elements: Record<string, [string,string]> = { 火焰: ['Fire','炎'], 水系: ['Water','水'], 冰霜: ['Frost','氷'], 雷电: ['Lightning','雷'], 通用: ['General','汎用'] }
const usageNames: Record<string, [string, string]> = { 命中: ['Hit','命中'], 投射: ['Projectile','飛び道具'], 蓄力: ['Charge','チャージ'], 爆发: ['Burst','バースト'], 地面: ['Ground','地面'], 持续表现: ['Persistent','持続'] }
const formats: EffectFormat[] = ['transparentGif','transparentSheet','blackGif','blackSheet','godot']

export default function OfficialEffects() {
  const { lang } = useLanguage()
  const l = copy[lang]
  const [query, setQuery] = useState('')
  const [element, setElement] = useState('')
  const [use, setUse] = useState('')
  const [alpha, setAlpha] = useState(false)
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const { favorites, isFavorite, toggle: toggleFavorite } = useEffectFavorites()
  const [selected, setSelected] = useState(catalogue[0].name)
  const [playing, setPlaying] = useState(true)
  const ui = effectUiCopy[lang]
  const elementLabel = (key: string) => lang === 'zh' ? key : elements[key]?.[lang === 'en' ? 0 : 1] ?? key
  const usageLabel = (key: string) => lang === 'zh' ? key : usageNames[key]?.[lang === 'en' ? 0 : 1] ?? key
  const visible = catalogue.filter(row => (!element || row.element === element) && (!use || row.uses.includes(use)) &&
    (!onlyFavorites || favorites.includes(row.name)) && [row.name, row.element, elementLabel(row.element), ...row.uses, ...row.uses.map(usageLabel)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  if (alpha) visible.sort((a,b) => a.name.localeCompare(b.name, 'zh'))
  const active = visible.find(row => row.name === selected) ?? visible[0]
  const uses = [...new Set(catalogue.flatMap(row => row.uses))]
  return <section aria-label={l.title} style={{ width: '100%', paddingBlock: 12 }}>
    <h3>{l.title} · {catalogue.length}</h3>
    <Flex gap={12} wrap="wrap" align="center">
      <input type="search" aria-label={l.search} placeholder={l.search} value={query} onChange={e => setQuery(e.target.value)} />
      <label>{l.element} <select aria-label={l.element} value={element} onChange={e => setElement(e.target.value)}><option value="">{l.all}</option>{Object.keys(elements).map(key => <option key={key} value={key}>{elementLabel(key)}</option>)}</select></label>
      <label>{l.use} <select aria-label={l.use} value={use} onChange={e => setUse(e.target.value)}><option value="">{l.all}</option>{uses.map(key => <option key={key} value={key}>{usageLabel(key)}</option>)}</select></label>
      <label>{l.sort} <select value={Number(alpha)} onChange={e => setAlpha(e.target.value === '1')}><option value="0">{l.order}</option><option value="1">{l.name}</option></select></label>
      <label><input type="checkbox" checked={onlyFavorites} onChange={e => setOnlyFavorites(e.target.checked)} /> {l.favorites}</label>
      <Button aria-pressed={!playing} onClick={() => setPlaying(p => !p)}>{playing ? ui.pauseAll : ui.playAll}</Button>
    </Flex>
    <EffectGallery title={ui.gallery} records={visible} activeName={active?.name} playing={playing} elementLabel={elementLabel} onSelect={setSelected}
      isFavorite={isFavorite} onToggleFavorite={toggleFavorite}
      favoriteLabel={(name, favorite) => (favorite ? ui.removeFavorite : ui.addFavorite).replace('{name}', name)} />
    {active ? <><Flex gap={10} wrap="wrap" align="center" style={{ marginBlock: 12 }}>
      <label>{l.pick} ({visible.length}) <select aria-label={l.pick + " (" + visible.length + ")"} value={active.name} onChange={e => setSelected(e.target.value)}>{visible.map(r => <option key={r.name}>{r.name}</option>)}</select></label>
      {effectVersions(visible, active.name).length > 1 && <span role="group" aria-label={ui.styles}>{ui.styles}:{' '}
        {effectVersions(visible, active.name).map(version => <Button key={version.name} size="small" type={version.name === active.name ? 'primary' : 'default'}
          onClick={() => setSelected(version.name)}>{effectVersionLabel(version.name) ?? version.name}</Button>)}</span>}
      <Button aria-pressed={isFavorite(active.name)} onClick={() => toggleFavorite(active.name)}>{l.save}</Button>
    </Flex><EffectDetails key={active.name} effect={active} /></> : <p>{onlyFavorites ? ui.noFavorites : l.no}</p>}
  </section>
}

function EffectDetails({ effect }: { effect: OfficialEffect }) {
  const { lang } = useLanguage()
  const l = copy[lang]
  const { openGenerator } = useAgentImageGenerator()
  const [showImage, setShowImage] = useState(false)
  const [previewPlaying, setPreviewPlaying] = useState(true)
  const [backdrop, setBackdrop] = useState('grid')
  const [sample, setSample] = useState<EffectSample>()
  const [frames, setFrames] = useState<SequenceFrame[]>([])
  const [resultColumns, setResultColumns] = useState(1)
  const [generation, setGeneration] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [size, setSize] = useState(0)
  const [count, setCount] = useState(0)
  const [color, setColor] = useState('')
  const [speed, setSpeed] = useState(1)
  const [intensity, setIntensity] = useState(100)
  const [radius, setRadius] = useState(100)
  const [amount, setAmount] = useState('')
  const [direction, setDirection] = useState('')
  const [prompt, setPrompt] = useState('')
  const ui = effectUiCopy[lang]
  const [savedDraft, setSavedDraft] = useState<EffectDraft | null>(() => loadEffectDraft(effect.name))
  /** Every customization edit after a sample is loaded is persisted per effect. */
  function edit<K extends keyof EffectDraft>(key: K, value: EffectDraft[K], set: (next: EffectDraft[K]) => void) {
    set(value)
    if (!sample) return
    const next: EffectDraft = { size, count, color, speed, intensity, radius, amount, direction, prompt, [key]: value }
    saveEffectDraft(effect.name, next)
    setSavedDraft(next)
  }
  function continueDraft() {
    if (!savedDraft) return
    setSize(savedDraft.size); setCount(savedDraft.count); setColor(savedDraft.color); setSpeed(savedDraft.speed)
    setIntensity(savedDraft.intensity); setRadius(savedDraft.radius); setAmount(savedDraft.amount)
    setDirection(savedDraft.direction); setPrompt(savedDraft.prompt)
  }
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => { controller.current?.abort(); controller.current = null }, [])
  async function load(files?: File[]) {
    controller.current?.abort()
    const task = new AbortController()
    controller.current = task
    setBusy(true); setError('')
    try {
      let value: EffectSample
      if (files) {
        const png = files.find(f => /\.png$/i.test(f.name))
        const gif = files.find(f => /\.gif$/i.test(f.name))
        if (files.length !== 2 || !png || !gif) throw new Error('PNG + GIF')
        value = await prepareEffectSample(png, gif)
      } else value = await getOfficialEffect(effect, task.signal)
      if (task.signal.aborted) return
      setSample(value); setFrames([]); setSize(value.width); setCount(value.delays.length)
    } catch (cause) { if (!task.signal.aborted) { setError(l.failure + ' (' + String(cause) + ')'); task.abort() } }
    finally { if (controller.current === task) { controller.current = null; setBusy(false) } }
  }
  const numberField = effect.fields?.find(field => /数$|数量|数目/.test(field) && field !== '生成帧数')
  function customize() {
    if (!sample || size <= 0 || count < 1 || count > 256) return
    const columns = count === sample.delays.length ? sample.columns : Math.ceil(Math.sqrt(count))
    const rows = Math.ceil(count / columns)
    const boundaries = [0]
    for (const delay of sample.delays) boundaries.push(boundaries[boundaries.length - 1] + delay)
    function elapsed(position: number) {
      const sourceFrame = position * sample!.delays.length / count
      const index = Math.floor(sourceFrame)
      return Math.round((boundaries[index] + (sourceFrame - index) * (sample!.delays[index] ?? 0)) / speed)
    }
    const delays = Array.from({ length: count }, (_, index) => Math.max(1, elapsed(index + 1) - elapsed(index)))
    openGenerator({ title: effect.name, referenceImage: sample.sheet,
      initialPrompt: [
        'Customize the attached publisher sample ' + effect.name + ' (' + effect.element + ', ' + effect.uses.join(', ') + ').',
        `Source atlas: ${sample.columns} columns × ${sample.rows} rows, ${sample.width} × ${sample.height} per cell; ${sample.delays.length} active frames in reading order.`,
        `Output a transparent PNG atlas with ${columns} columns × ${rows} rows, ${size} × ${size} pixels per frame and ${count} active frames. Leave trailing cells transparent.`,
        `Frame durations in milliseconds: ${delays.join(', ')}. Color: ${color.trim() || 'preserve the sample palette'}; intensity: ${intensity}%; radius: ${radius}% of the sample.`,
        numberField && amount.trim() ? numberField + ': ' + amount : '', direction.trim() ? 'Motion direction: ' + direction.trim() : '', prompt.trim(),
      ].filter(Boolean).join('\n'),
      onUseImage: async file => {
        const dims = rasterDimensions(await file.arrayBuffer(), file.type)
        if (dims.width !== columns * size || dims.height !== rows * size) throw new Error(`Expected ${columns * size} × ${rows * size} PNG`)
        const extracted = (await readSequenceSheet(file, columns, rows)).slice(0, count)
        setGeneration(id => id + 1); setResultColumns(columns); setFrames(extracted.map((f,i) => ({ ...f, delay: delays[i] })))
        return true
      } })
  }
  return <div>
    <Flex gap={12} wrap="wrap" align="center"><strong>{l.files}</strong>{formats.filter(key => effect.downloads[key]).map(key => <a key={key} href={effect.downloads[key]} target="_blank" rel="noreferrer">{l[key]}</a>)}</Flex>
    <Flex gap={12} wrap="wrap" align="center" style={{ marginBlock: 12 }}><Button onClick={() => setShowImage(!showImage)} aria-pressed={showImage}>{l.preview}</Button>
      {showImage && <label>{l.background} <select value={backdrop} onChange={e => setBackdrop(e.target.value)}>{(['grid','black','white'] as const).map(k => <option key={k} value={k}>{l[k]}</option>)}</select></label>}
      {showImage && <Button aria-pressed={!previewPlaying} icon={previewPlaying ? <PauseOutlined /> : <CaretRightOutlined />}
        onClick={() => setPreviewPlaying(value => !value)}>{previewPlaying ? ui.pausePreview : ui.playPreview}</Button>}
      {effect.downloads.transparentGif && effect.downloads.transparentSheet && <Button loading={busy} onClick={() => load()}>{l.load}</Button>}
      {busy && <Button onClick={() => controller.current?.abort()}>{l.cancel}</Button>}
      <label>{l.local} <input type="file" multiple accept=".png,.gif" onChange={e => { const files = Array.from(e.target.files || []); e.target.value = ''; if (files.length) void load(files) }} /></label>
    </Flex>
    {showImage && <div data-testid="effect-detail-preview" data-playing={previewPlaying ? 'true' : 'false'}>
      <PausableGif src={effect.preview} alt={effect.name} playing={previewPlaying} width={160} height={160}
        background={backdrop === 'grid' ? 'repeating-conic-gradient(#adb0b3 0 25%, #d7dade 0 50%) 0 0 / 16px 16px' : backdrop} /></div>}
    {error && <p role="alert">{error}</p>}
    {sample && <><h4>{l.sample} · {sample.width} × {sample.height} · {sample.delays.length} {l.timing}</h4>
      {savedDraft && <Flex gap={8} wrap="wrap" align="center" style={{ marginBottom: 8 }} data-testid="effect-draft-bar">
        <span>{ui.draftSaved}</span>
        <Button size="small" onClick={continueDraft}>{ui.continueDraft}</Button>
        <Button size="small" danger onClick={() => { clearEffectDraft(effect.name); setSavedDraft(null) }}>{ui.clearDraft}</Button>
      </Flex>}
      <Flex gap={6} wrap="wrap" align="center" role="group" aria-label={ui.swatches} style={{ marginBottom: 8 }}>
        <span>{ui.swatches}</span>
        {EFFECT_COLOR_PRESETS.map(preset => <Button key={preset.id} size="small" aria-pressed={color === preset.value} onClick={() => edit('color', preset.value, setColor)}
          icon={<span aria-hidden style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: preset.swatch, border: '1px solid #0003' }} />}>
          {preset.label[lang]}</Button>)}
      </Flex>
      <Flex gap={12} wrap="wrap" align="center">
        <label>{l.size} <select aria-label={l.size} value={size} onChange={e => edit('size', Number(e.target.value), setSize)}>{[...new Set([sample.width, ...effect.sizes])].sort((a,b) => a-b).map(n => <option key={n}>{n}</option>)}</select></label>
        <label>{l.frames} <input type="number" min={1} max={256} value={count} onChange={e => edit('count', Number(e.target.value), setCount)} /></label>
        <label>{l.speed} <select aria-label={l.speed} value={speed} onChange={e => edit('speed', Number(e.target.value), setSpeed)}>{[0.5,1,1.5,2].map(v => <option key={v} value={v}>{v}×</option>)}</select></label>
        <label>{l.color} <input value={color} placeholder={l.original} onChange={e => edit('color', e.target.value, setColor)} /></label>
        <label>{l.intensity} <input type="number" min={0} max={200} value={intensity} onChange={e => edit('intensity', Number(e.target.value), setIntensity)} /></label>
        <label>{l.radius} <input type="number" min={0} max={200} value={radius} onChange={e => edit('radius', Number(e.target.value), setRadius)} /></label>
        {numberField && <label>{numberField} <input type="number" min={1} value={amount} onChange={e => edit('amount', e.target.value, setAmount)} /></label>}
        {effect.fields?.includes('运动方向') && <label>{{ en: 'Motion direction', zh: '运动方向', ja: '移動方向' }[lang]} <input value={direction} placeholder={l.original} onChange={e => edit('direction', e.target.value, setDirection)} /></label>}
        <label>{l.prompt} <input value={prompt} maxLength={1000} onChange={e => edit('prompt', e.target.value, setPrompt)} /></label>
        <Button onClick={customize} disabled={!Number.isInteger(count) || count < 1 || count > 256 || intensity < 0 || intensity > 200 || radius < 0 || radius > 200 || Boolean(amount && (!Number.isInteger(Number(amount)) || Number(amount) < 1))}>{l.open}</Button>
      </Flex>
    </>}
    {frames.length > 0 && <><h4>{l.editor}</h4><SequenceFrameEditor key={generation} frames={frames} change={setFrames} name={effect.name + '.png'} initialColumns={resultColumns} /></>}
  </div>
}
