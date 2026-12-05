import { useEffect, useRef, useState } from 'react'
import { Button, Flex, Input } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { drawCharacterBrief } from '../lib/sceneCharacterDraw'
import { decodeBoundedRaster } from '../lib/rasterDimensions'
import { ASPECT_RATIOS } from '../lib/templateCatalog'

/** Meditation and shooter run through the template dialog (settings, layout reference, processing). */
const TEMPLATE_ACTIONS = { meditation: 'xianxia-dazuo', shooter: 'one-image-shooting' } as const
const STYLE_CLAUSES: Record<string, string> = {
  'pixel art': 'Style: pixel art.',
  cartoon: 'Style: cartoon illustration with smooth outlines and flat colour. Do not use pixel art.',
  realistic: 'Style: realistic painted rendering with natural lighting. Do not use pixel art.',
}

const prompts = {
  pro: 'Generate an original game character action atlas. Use a four-column, four-row grid. Row 1 is a front-facing walk; row 2 is the same character walking away, fully back-facing; row 3 is side-facing movement; row 4 is a side-facing dodge. Put the first standing pose in column one of each walking row.',
  battle: 'Generate an original top-down battle sprite atlas in eight rows: south, southwest, west, northwest, north, northeast, east, southeast. Each row has four consecutive poses: ready, wind-up, action and recovery. Match the front and back appearance references when provided.',
}
const format = ' Use equal cells, fixed scale and a transparent background. Keep the entire sprite inside each cell. Return one PNG without labels or grid lines.'
const labels = {
  en: { pro: 'One Image Pro', battle: 'Battle Eight', meditation: 'Wuxia meditation', shooter: 'Side-scrolling shooter', next: 'Continue to Battle Eight', load: 'Open a Pro sheet', raw: 'Download Pro original', cols: 'Columns', rows: 'Rows', front: 'Front frame', back: 'Back frame', invalid: 'Choose two different frames within the grid. Each frame must contain visible pixels.', hint: 'Frame numbers start at 1 and run left to right from the top row.' },
  zh: { pro: '一图全动作 Pro', battle: '一图八方向战斗', meditation: '一图修仙 / 武侠打坐', shooter: '横版射击', next: '续战八', load: '导入 Pro 成果', raw: '下载 Pro 原图', cols: '列数', rows: '行数', front: '正面帧', back: '背面帧', invalid: '请在网格内选择两个不同的帧，帧中需包含可见像素。', hint: '帧从 1 起按行从左向右编号。' },
  ja: { pro: '全アクション Pro', battle: '8方向バトル', meditation: '武侠の瞑想', shooter: '横スクロールシューティング', next: '8方向バトルに引き継ぐ', load: 'Pro シートを開く', raw: 'Pro 元画像を保存', cols: '列数', rows: '行数', front: '正面コマ', back: '背面コマ', invalid: 'グリッド内で別々のコマを選んでください。各コマに可視ピクセルが必要です。', hint: 'コマ番号は左上の 1 から行ごとに進みます。' },
}

async function extractPose(image: ImageBitmap, cols: number, rows: number, frame: number, name: string) {
  const col = (frame - 1) % cols
  const row = Math.floor((frame - 1) / cols)
  const x = Math.floor(col * image.width / cols)
  const y = Math.floor(row * image.height / rows)
  const canvas = document.createElement('canvas')
  canvas.width = Math.floor((col + 1) * image.width / cols) - x
  canvas.height = Math.floor((row + 1) * image.height / rows) - y
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, -x, -y)
  if (!ctx.getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 3 && v !== 0)) throw new Error('empty')
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG'))))
  return new File([blob], name, { type: 'image/png' })
}

export default function CharacterActionTemplates({ selected }: { selected?: "pro" | "battle" } = {}) {
  const { lang } = useLanguage()
  const l = labels[lang]
  const { openGenerator } = useAgentImageGenerator()
  const [sheet, setSheet] = useState<File>()
  const [count, setCount] = useState(1)
  const [aspect, setAspect] = useState('auto')
  const [resolution, setResolution] = useState('1K')
  const [backdrop, setBackdrop] = useState('transparent')
  const [style, setStyle] = useState('pixel art')
  const [items, setItems] = useState(false)
  const label = (en: string, zh: string, ja: string) => ({en,zh,ja})[lang]
  const [draws, setDraws] = useState<File[]>([])
  const retained = useRef<File[]>([])
  const drawLabel = {en:'Result count', zh:'生成数量', ja:'生成数'}[lang]
  const [character, setCharacter] = useState('')
  const [appearance, setAppearance] = useState<File>()
  const [cols, setCols] = useState(4)
  const [rows, setRows] = useState(4)
  const [front, setFront] = useState(1)
  const [back, setBack] = useState(5)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const link = useRef<HTMLAnchorElement>(null)
  const preview = useRef<HTMLImageElement>(null)
  const fileError = { en: 'Choose a PNG, JPEG or WebP up to 20 MiB and 16 megapixels.', zh: '请选择不超过 20 MiB、1600 万像素的 PNG、JPEG 或 WebP。', ja: '20 MiB、1600 万画素以内の PNG、JPEG、WebP を選んでください。' }[lang]
  useEffect(() => {
    if (!sheet) return
    const url = URL.createObjectURL(sheet)
    if (link.current) link.current.href = url
    if (preview.current) preview.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [sheet])

  function promptFor(key: keyof typeof prompts) {
    const layout = selected ? format.replace('a transparent background', 'a ' + backdrop + ' background') : format
    return [prompts[key] + layout, character.trim() && 'Target character: ' + character.trim(),
      selected && `Requested resolution: ${resolution}. ${STYLE_CLAUSES[style] ?? ''}`,
      selected && aspect !== 'auto' && 'Requested sheet aspect ratio: ' + aspect + '.',
      selected && (items ? 'Include the character’s held item consistently across poses.' : 'Keep both hands empty: no weapons, tools or handheld props.'),
    ].filter(Boolean).join('\n')
  }

  async function accept(file: File) {
    const image = await decodeBoundedRaster(file, 20 * 1024 ** 2, 16 * 1024 ** 2)
    image.close()
    setSheet(file)
    setError('')
  }
  async function acceptDraw(file: File) {
    if (retained.current.length >= 20 || retained.current.reduce((sum, draw) => sum + draw.size, file.size) > 128 * 1024 ** 2)
      throw new Error({en:'Remove a result variant to free space.',zh:'请移除一个结果候选以腾出空间。',ja:'結果の候補を削除して空きを確保してください。'}[lang])
    await accept(file)
    retained.current = [...retained.current, file]
    setDraws(retained.current)
  }
  async function continueBattle() {
    if (!sheet) return
    setError('')
    setBusy(true)
    try {
      if (![cols, rows, front, back].every(Number.isInteger) || cols < 1 || cols > 64 || rows < 1 || rows > 64 || front === back || Math.min(front, back) < 1 || Math.max(front, back) > cols * rows) throw new Error('grid')
      const image = await decodeBoundedRaster(sheet, 20 * 1024 ** 2, 16 * 1024 ** 2)
      try {
        const refs = [await extractPose(image, cols, rows, front, 'front.png'), await extractPose(image, cols, rows, back, 'back.png')]
        openGenerator({ title: l.battle, initialPrompt: promptFor('battle'), referenceImages: refs })
      } finally { image.close() }
    } catch { setError(l.invalid) }
    finally { setBusy(false) }
  }
  return <Flex vertical gap={8} style={{ marginBottom: 20 }}>
    <label>{{ en: 'Target character', zh: '目标角色', ja: '対象キャラクター' }[lang]}
      <Input value={character} maxLength={1200} onChange={e => setCharacter(e.target.value)} />
    </label>
    {selected && <Button disabled={Boolean(appearance)} onClick={() => setCharacter(drawCharacterBrief(false))}>
      {label('Suggest a random appearance', '随机生成外观描述', '外見をランダムに提案')}
    </Button>}
    <label>{{en: 'Character reference (optional)', zh: '角色参考图（可选）', ja: 'キャラクターの参考画像（任意）'}[lang]} <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e => {
      const file = e.currentTarget.files?.[0]
      if (!file) { setAppearance(undefined); return }
      try {
        const image = await decodeBoundedRaster(file, 20 * 1024 ** 2, 16 * 1024 ** 2)
        image.close()
        setAppearance(file)
        setError('')
      } catch { setAppearance(undefined); setError(fileError) }
    }} /></label>
    {selected && <Flex gap={12} wrap>
      <label>{label('Sheet aspect ratio','图片比例','縦横比')} <select value={aspect} onChange={e => setAspect(e.target.value)}>
        {ASPECT_RATIOS.map(v => <option key={v}>{v}</option>)}</select></label>
      <label>{label('Requested resolution','期望分辨率','希望解像度')} <select value={resolution} onChange={e => setResolution(e.target.value)}>
        {['1K','2K','4K'].map(v => <option key={v}>{v}</option>)}</select></label>
      <label>{label('Background','背景','背景')} <select value={backdrop} onChange={e => setBackdrop(e.target.value)}>
        {([['transparent',label('Transparent','透明','透明')],['white',label('White','白色','白')],['black',label('Black','黑色','黒')],['green',label('Green','绿色','緑')],['blue',label('Blue','蓝色','青')],['purple',label('Purple','紫色','紫')]]).map(([v,text]) => <option key={v} value={v}>{text}</option>)}</select></label>
      <label>{label('Drawing style','生成风格','描画スタイル')} <select value={style} onChange={e => setStyle(e.target.value)}>
        {([['pixel art',label('Pixel art','像素画','ドット絵')],['cartoon',label('Cartoon','卡通','漫画風')],['realistic',label('Realistic','写实','写実風')]]).map(([v,text]) => <option key={v} value={v}>{text}</option>)}</select></label>
      <label><input type="checkbox" checked={items} onChange={e => setItems(e.target.checked)} /> {label('Include held item','包含手持物','持ち物を含める')}</label>
      <label>{drawLabel} <input type="number" min={1} max={20} value={count || ''} onChange={e => setCount(Number(e.target.value))} /></label></Flex>}
    <Flex gap={8} wrap="wrap">
      {(Object.keys(prompts) as (keyof typeof prompts)[]).filter(key => !selected || key === selected).map(key => <Button key={key} disabled={!Number.isInteger(count) || count < 1 || count > 20} onClick={() => openGenerator({
        title: l[key], initialPrompt: promptFor(key), referenceImages: appearance ? [appearance] : [], onUseImage: selected ? acceptDraw : key === 'pro' ? accept : undefined,
        batch: selected && count > 1 ? { count, onImage: acceptDraw } : undefined,
      })}>{l[key]}</Button>)}
      {!selected && (Object.keys(TEMPLATE_ACTIONS) as (keyof typeof TEMPLATE_ACTIONS)[]).map(key => <Button key={key} onClick={() => openGenerator({
        title: l[key], templateId: TEMPLATE_ACTIONS[key],
      })}>{l[key]}</Button>)}
      {selected !== 'battle' && <label>{l.load} <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
        const file = e.currentTarget.files?.[0]
        e.currentTarget.value = ''
        if (file) void accept(file).catch(() => setError(fileError))
      }} /></label>}
    </Flex>
    {!!draws.length && <Flex gap={8}><label>{{en:'Result variant',zh:'结果候选',ja:'結果の候補'}[lang]} <select value={draws.indexOf(sheet!)} onChange={e => setSheet(draws[Number(e.target.value)])}>
      {draws.map((file, i) => <option value={i} key={i}>{i + 1} · {file.name}</option>)}
    </select></label><Button disabled={!sheet || !draws.includes(sheet)} onClick={() => {
      retained.current = draws.filter(file => file !== sheet)
      setDraws(retained.current)
      setSheet(retained.current.at(-1))
    }}>{{en:'Remove result variant',zh:'移除结果候选',ja:'結果の候補を削除'}[lang]}</Button></Flex>}
    {sheet && <>
      <img ref={preview} alt={sheet.name} style={{ maxWidth: 280, maxHeight: 240, objectFit: 'contain', alignSelf: 'start', imageRendering: 'pixelated' }} />
      <a ref={link} download={sheet.name}>{selected === 'battle' ? {en:'Download battle original',zh:'下载战斗原图',ja:'バトル元画像を保存'}[lang] : l.raw}</a>
      {selected !== 'battle' && <><span>{l.hint}</span>
      <Flex gap={12} wrap="wrap">{([
        [l.cols, cols, setCols, 64], [l.rows, rows, setRows, 64],
        [l.front, front, setFront, cols * rows], [l.back, back, setBack, cols * rows],
      ] as const).map(([label, value, change, max]) => <label key={label}>{label} <input type="number" min={1} max={max} value={value || ''} onChange={e => change(Number(e.target.value))} /></label>)}
        <Button disabled={busy} onClick={() => void continueBattle()}>{l.next}</Button>
      </Flex></>}
    </>}
    {error && <span role="alert">{error}</span>}
  </Flex>
}
