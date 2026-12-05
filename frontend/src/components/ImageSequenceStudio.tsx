import { SequenceArchive } from './SequenceArchive'
import { HostedJobRecovery } from './HostedJobRecovery'
import { rememberSequencePrompt, type SequenceResultArchive } from '../lib/sequenceResultArchive'
import { SequenceColorKeyOption } from './SequenceColorKeyOption'
import { defaultSequenceColorKey, keySequenceSheet } from '../lib/sequenceColorKey'
import SequenceMatteOption from './SequenceMatteOption'
import { matteSheet } from '../lib/localMatte'
import type { EffectTemplateHandoff } from '../lib/effectLibrary'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { ArrowLeftOutlined, PictureOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Flex, Input, InputNumber, Select, theme, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { sequenceCopy } from '../i18n/sequenceFrames'
import { SequenceFrameEditor } from './SequenceFrameEditor'
import { defaultSequenceOutput } from '../lib/sequenceOutput'
import { rasterDimensions } from '../lib/rasterDimensions'
import { checkCanvasSize, posePair, readMotionGif, readSequenceSheet, sequenceAtlas, type SequenceFrame } from '../lib/sequenceFrames'
import SequencePosePreview from './SequencePosePreview'
import { defaultPoseLayout, prepareEndpoints } from '../lib/sequencePoseLayout'
import QuickReskin from './QuickReskin'
import GatheringMotions from './GatheringMotions'
import { motions } from '../lib/gatheringMotions'
import SequenceMotionLibrary from './SequenceMotionLibrary'
import { EffectsLibrary, EffectExports } from './EffectsLibrary'
import SpriteSheetTool from './SpriteSheetTool'
import { editedSheetFile } from '../lib/sequenceFrameOps'

export type ImageSequenceMode = 'turnaround' | 'freeSequence' | 'reskin' | 'effects'

const MODE_LABELS: Record<ImageSequenceMode, { title: string; intro: string }> = {
  turnaround: { title: 'sequenceTurnaroundTitle', intro: 'sequenceTurnaroundIntro' },
  freeSequence: { title: 'sequenceFreeSequenceTitle', intro: 'sequenceFreeSequenceIntro' },
  reskin: { title: 'sequenceReskinTitle', intro: 'sequenceReskinIntro' },
  effects: { title: 'sequenceEffectsTitle', intro: 'sequenceEffectsIntro' },
}

const COMPASS_GRID = [
  { key: 'hd2dNorthwest', prompt: 'Northwest, facing away and to the left' },
  { key: 'hd2dNorth', prompt: 'North, facing fully away' },
  { key: 'hd2dNortheast', prompt: 'Northeast, facing away and to the right' },
  { key: 'hd2dWest', prompt: 'West, facing left in profile' },
  { key: 'sequenceEmptyCell', prompt: 'Completely transparent, with no artwork' },
  { key: 'hd2dEast', prompt: 'East, facing right in profile' },
  { key: 'hd2dSouthwest', prompt: 'Southwest, facing the viewer and to the left' },
  { key: 'hd2dSouth', prompt: 'South, facing the viewer head-on' },
  { key: 'hd2dSoutheast', prompt: 'Southeast, facing the viewer and to the right' },
] as const

const EFFECTS = [
  { value: 'fire', label: 'sequenceEffectFire', prompt: 'An orange flame burst builds from sparks, flares, and fades into falling embers.' },
  { value: 'ice', label: 'sequenceEffectIce', prompt: 'A pale blue ice crystal grows from a central frost point, fractures, and disperses into small shards.' },
  { value: 'lightning', label: 'sequenceEffectLightning', prompt: 'A white-blue lightning bolt gathers in place, branches at its brightest peak, and dissipates.' },
  { value: 'smoke', label: 'sequenceEffectSmoke', prompt: 'A gray puff of smoke expands from a tight cluster and breaks into soft, fading wisps.' },
] as const

type Effect = typeof EFFECTS[number]['value']
type ReferenceSlot = 'primary' | 'start' | 'end'

const REFERENCE_LABELS = {
  primary: 'hd2dChooseReference',
  start: 'sequenceStartReference',
  end: 'sequenceEndReference',
} as const

const REFERENCE_ROLES = {
  primary: 'the primary source artwork',
  start: 'the pose and framing for the first frame',
  end: 'the pose and framing for the last frame',
} as const

const REFERENCE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const REFERENCE_LIMIT_MB = 20
const EMPTY_CENTER = [4] as const

interface ImageSequenceStudioProps {
  mode: ImageSequenceMode
  onBack: () => void
  effectTemplate?: EffectTemplateHandoff
  onOpenEffectTemplate?: (template: EffectTemplateHandoff) => void
  backLabel?: string
  initialMotion?: typeof motions[number]['id']
  initialReference?: File
  /** Navigates to Sheet Pro after the result editor handed a sheet off to it. */
  onOpenSheetPro?: () => void
}

interface SheetGrid {
  columns: number
  rows: number
  omitCells?: readonly number[]
}

interface AcceptedSheet extends SheetGrid {
  file: File
  original?: File
  version: number
  archiveView?: SequenceResultArchive['view']
}

function gridDescription({ columns, rows }: SheetGrid) {
  return `Use exactly ${columns} columns and ${rows} rows of equal-size cells.`
}

function sequencePrompt(
  mode: ImageSequenceMode,
  grid: SheetGrid,
  description: string,
  referenceNotes: string,
  backdrop = 'a truly transparent background',
) {
  const layout = gridDescription(grid)
  const canvas = `Return one PNG with ${backdrop}. No captions, borders, checkerboard, or visible grid lines.`
  if (mode === 'turnaround') {
    const positions = COMPASS_GRID.map(({ prompt }, index) =>
      `Row ${Math.floor(index / 3) + 1}, column ${index % 3 + 1}: ${prompt}.`,
    )
    return [
      'Create an eight-direction pixel art character turnaround sheet from the attached source character.',
      referenceNotes,
      layout,
      'All eight views show the same neutral standing pose. Preserve identity, clothing, silhouette, palette, proportions, and scale. Align the feet consistently in their cells.',
      ...positions,
      canvas,
    ].join('\n')
  }
  const subject = mode === 'effects'
    ? 'Create a sprite sheet for an original pixel art effect.'
    : 'Create a game sprite sheet showing an original pixel art motion sequence.'
  return [
    subject,
    `${mode === 'effects' ? 'Effect description' : 'Motion'}: ${description}`,
    referenceNotes,
    mode === 'freeSequence' ? 'Keep the same subject, scale and palette throughout the sequence.' : '',
    layout,
    `Fill all ${grid.columns * grid.rows} cells. Place distinct sequential frames in chronological order, left to right across each row, then top to bottom.`,
    'Keep the effect origin or character anchor stable, the same scale and style in every frame, and visible space between neighboring sprites.',
    canvas,
  ].filter(Boolean).join('\n')
}

export default function ImageSequenceStudio(props: ImageSequenceStudioProps) {
  return props.mode === 'reskin' ? <QuickReskin onBack={props.onBack} backLabel={props.backLabel} /> : <SequenceStudio {...props} />
}

function SequenceStudio({ mode, onBack, backLabel, initialMotion, initialReference, effectTemplate: incomingTemplate, onOpenEffectTemplate, onOpenSheetPro }: ImageSequenceStudioProps) {
  const { t, lang } = useLanguage()
  const preset = motions.find(m => m.id === initialMotion)
  const template = mode === 'freeSequence' ? incomingTemplate : undefined
  const copy = sequenceCopy[lang]
  const [motion, setMotion] = useState<{name: string; frames: SequenceFrame[]} | null>(null)
  const [resultFrames, setResultFrames] = useState<SequenceFrame[]>([])
  const [working, setWorking] = useState(false)
  const resultVersion = useRef(0)
  const archiveView = useRef<SequenceResultArchive['view']>({ index: 0, columns: 1 })
  const rememberView = useCallback((view: SequenceResultArchive['view']) => { archiveView.current = view }, [])
  const { token } = theme.useToken()
  const { openGenerator } = useAgentImageGenerator()
  const id = useId()
  const referenceInput = useRef<HTMLInputElement>(null)
  const activeReferenceSlot = useRef<ReferenceSlot>('primary')
  const [references, setReferences] = useState<Partial<Record<ReferenceSlot, File>>>(() => {
    if (initialReference && REFERENCE_TYPES.includes(initialReference.type) && initialReference.size > 0
      && initialReference.size <= REFERENCE_LIMIT_MB * 1024 * 1024) return { primary: initialReference }
    return {}
  })
  const [referenceError, setReferenceError] = useState(() => {
    if (!initialReference || references.primary) return ''
    return t(initialReference.size > REFERENCE_LIMIT_MB * 1024 * 1024 ? 'hd2dReferenceTotalLimit' : 'agentImageImportInvalid')
  })
  const [poseLayout, setPoseLayout] = useState(defaultPoseLayout)
  const [background, setBackground] = useState('auto')
  const [customColor, setCustomColor] = useState('#00ff00')
  const [processingMatte, setProcessingMatte] = useState(false)
  const [traditional, setTraditional] = useState(false)
  const [colorKey, setColorKey] = useState(defaultSequenceColorKey)
  const [aiMatte, setAiMatte] = useState(false)
  const activeMatte = useRef<AbortController | null>(null)
  useEffect(() => () => activeMatte.current?.abort(), [])
  const [rawUrl, setRawUrl] = useState('')
  const words = lang === 'zh' ? ['动作留边与位置', '左', '右', '上', '下', '水平偏移', '垂直偏移', '背景', '自动选色', '透明', '自定义', '下载原始图集'] :
    lang === 'ja' ? ['余白と位置', '左', '右', '上', '下', '横位置', '縦位置', '背景', '自動選択', '透明', '指定色', '元のシートを保存'] :
    ['Motion padding and placement', 'Left', 'Right', 'Top', 'Bottom', 'Horizontal offset', 'Vertical offset', 'Background', 'Auto color', 'Transparent', 'Custom', 'Download original sheet']
  const [character, setCharacter] = useState('')
  const [description, setDescription] = useState(template?.name ?? preset?.description[lang] ?? '')
  const [effect, setEffect] = useState<Effect>('fire')
  const [effectDescription, setEffectDescription] = useState<string>(EFFECTS[0].prompt)
  const [frameCount, setFrameCount] = useState(template?.delays.length ?? (preset ? preset.columns * preset.rows : 8))
  const [preferredColumns, setPreferredColumns] = useState(template?.columns ?? preset?.columns ?? 4)
  const [sheet, setSheet] = useState<AcceptedSheet | null>(null)
  const [variants, setVariants] = useState<{ sheet: AcceptedSheet; frames: SequenceFrame[] }[]>([])
  const batchVersion = useRef(0)
  const [resultCount, setResultCount] = useState(1)
  const quantityLabel = {en:'Result count', zh:'生成数量', ja:'生成数'}[lang]
  const retained = useRef(new Map<File, { pixels: number; bytes: number }>())
  const capacityError = {en:'Results can hold 20 variants, 32 MP and 128 MiB total. Remove a result variant to free space.',
    zh:'结果最多保留 20 个候选，总计 3200 万像素及 128 MiB。可移除结果候选释放空间。',
    ja:'結果は合計20件、3200万画素、128 MiBまでです。結果の候補を削除すると空きが増えます。'}[lang]
  const [outputSettings, setOutputSettings] = useState(defaultSequenceOutput)
  const variantLabel = { en: 'Result variant', zh: '结果候选', ja: '結果の候補' }[lang]
  useEffect(() => {
    if (!sheet) return
    const url = URL.createObjectURL(sheet.original ?? sheet.file)
    setRawUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [sheet])
  const requiresReference = mode === 'turnaround'
  const usesFrameGrid = mode === 'freeSequence' || mode === 'effects'
  const activeDescription = (mode === 'effects' ? effectDescription : description).trim()
  const { title, intro } = MODE_LABELS[mode]
  const maxFrames = mode === 'freeSequence' ? 256 : 16
  const activeSlots: ReferenceSlot[] = mode === 'freeSequence' ? ['primary', 'start', 'end']
    : ['primary']

  const gridChoices = Array.from({ length: frameCount }, (_, index) => index + 1)
    .filter((columns) => columns <= 16 && frameCount % columns === 0)
  const sequenceColumns = gridChoices.includes(preferredColumns)
    ? preferredColumns
    : (gridChoices.find((columns) => columns >= Math.sqrt(frameCount)) ?? 1)
  const grid: SheetGrid = template ? { columns: template.columns, rows: template.rows } : mode === 'turnaround'
    ? { columns: 3, rows: 3, omitCells: EMPTY_CENTER }
    : { columns: sequenceColumns, rows: frameCount / sequenceColumns }

  function selectReference(file: File, slot: ReferenceSlot) {
    setReferenceError('')
    if (!REFERENCE_TYPES.includes(file.type) || file.size === 0) {
      setReferenceError(t('agentImageImportInvalid'))
      return
    }
    const next = { ...references, [slot]: file }
    const totalSize = Object.values(next).reduce((total, reference) => total + (reference?.size ?? 0), 0)
    if (totalSize > REFERENCE_LIMIT_MB * 1024 * 1024) {
      setReferenceError(t('hd2dReferenceTotalLimit'))
      return
    }
    setReferences(next)
  }

  const canGenerate = (!requiresReference || Boolean(references.primary))
    && (mode === 'turnaround' || Boolean(activeDescription))
    && (mode !== 'freeSequence' || resultCount + variants.length <= 20)

  async function acceptSheet(file: File, layout: SheetGrid, restore?: Pick<SequenceResultArchive, 'frames' | 'view' | 'processed'>) {
    const version = ++resultVersion.current
    activeMatte.current?.abort()
    const controller = new AbortController()
    activeMatte.current = controller
    setProcessingMatte(!restore?.processed && mode === 'freeSequence' && (aiMatte || traditional))
    let processed = file
    let frames: SequenceFrame[] = []
    let pixels = 0
    let retainedBytes = 0
    try {
      if (mode === 'freeSequence') {
        if (file.size > 64 * 1024 ** 2) throw Error('64 MiB')
        const previous = Array.from(retained.current).filter(([original]) => original !== file)
        retainedBytes = previous.reduce((total, [, entry]) => total + entry.bytes, 0)
        if (previous.length >= 20 || retainedBytes + file.size > 128 * 1024 ** 2) throw Error(capacityError)
        const {width, height} = rasterDimensions(await file.arrayBuffer(), file.type)
        if (version !== resultVersion.current) return false
        checkCanvasSize(width, height)
        const padded = (w: number, h: number) => Math.ceil(w / layout.columns) * layout.columns * Math.ceil(h / layout.rows) * layout.rows
        pixels = padded(width, height)
        if (file.type === 'image/jpeg') pixels = Math.max(pixels, padded(height, width))
        if (previous.reduce((sum, [, entry]) => sum + entry.pixels, pixels) > 32_000_000) throw Error(capacityError)
      }
      if (restore?.processed) processed = restore.processed
      else if (mode === 'freeSequence' && aiMatte) processed = await matteSheet(file, layout.columns, layout.rows, controller.signal)
      else if (mode === 'freeSequence' && traditional) processed = await keySequenceSheet(file, layout.columns, layout.rows, colorKey, controller.signal)
      if (mode === 'freeSequence' && retainedBytes + file.size + (processed === file ? 0 : processed.size) > 128 * 1024 ** 2) throw Error(capacityError)
      if (mode === 'freeSequence' || mode === 'effects') frames = await readSequenceSheet(processed, layout.columns, layout.rows)
    } catch (cause) {
      if (version !== resultVersion.current) return false
      throw cause
    } finally {
      if (version === resultVersion.current) setProcessingMatte(false)
    }
    if (version !== resultVersion.current) return false
    if (template) {
      if (frames.length !== template.delays.length || frames.some(f => f.canvas.width !== template.width || f.canvas.height !== template.height)) {
        throw new Error(`Expected ${template.columns * template.width} × ${template.rows * template.height} px (${template.name})`)
      }
      frames = frames.map((f, i) => ({ ...f, delay: template.delays[i] }))
    }
    if (restore) {
      frames = restore.frames.map(({ sourceIndex, delay }) => {
        const frame = frames[sourceIndex]
        if (!frame) throw Error(copy.failure)
        return { ...frame, delay }
      })
    }
    setResultFrames(frames)
    const accepted = { file:processed, original:file, ...layout, version, archiveView: restore?.view }
    setSheet(accepted)
    if (mode === 'freeSequence') retained.current.set(file, {pixels, bytes: file.size + (processed === file ? 0 : processed.size)})
    if (mode === 'freeSequence') setVariants(previous => {
      const entry = { sheet: accepted, frames }
      return previous.some(v => v.sheet.original === file)
        ? previous.map(v => v.sheet.original === file ? entry : v)
        : [...previous, entry]
    })
    setReferenceError('')
    return true
  }

  async function generateSheet() {
    if (!canGenerate) return
    if (mode === 'freeSequence') {
      try { rememberSequencePrompt(activeDescription) }
      catch (e) { setReferenceError(String(e)) }
    }
    const batch = mode === 'freeSequence' && resultCount > 1 ? {
      count: resultCount,
      onImage: async (file: File) => {
        if (!await acceptSheet(file, grid)) throw Error(copy.failure)
      },
    } : undefined
    if (template) {
      openGenerator({ title: template.name, referenceImage: template.reference, batch,
        initialPrompt: [activeDescription, `Effect template: ${template.name}; ${template.columns} columns × ${template.rows} rows, ${template.width} × ${template.height} pixels per frame.`,
          'Match the attached template atlas and return a transparent PNG at its original dimensions.',
          'Frame durations in milliseconds: ' + template.delays.join(', ') + '.',
          template.variation ? 'Allow variation in the effect motion.' : 'Keep the timing, motion path and origin fixed.'].join('\n'),
        onUseImage: file => acceptSheet(file, grid),
      })
      return
    }
    const inputs = { ...references }
    let canvasNote = ''
    if (mode === 'freeSequence' && (inputs.start || inputs.end || inputs.primary)) {
      setWorking(true)
      try {
        const poses = await prepareEndpoints({ start: inputs.start ?? inputs.primary, end: inputs.end }, poseLayout, background === 'custom' ? customColor : background)
        if (inputs.start) inputs.start = poses.files.start
        else if (inputs.primary) inputs.primary = poses.files.start
        inputs.end = poses.files.end
        canvasNote = `Endpoint canvases are ${poses.side}×${poses.side} px with ${poses.color} background. Preserve the subject's original size, anchor and movement space.`
      } catch (cause) { setReferenceError(copy.failure + ' (' + String(cause) + ')'); return }
      finally { setWorking(false) }
    }
    const selected = activeSlots.flatMap((slot) => {
      const file = inputs[slot]
      return file ? [{ role: REFERENCE_ROLES[slot] as string, file }] : []
    })
    let motionFile: File | undefined
    if (mode === 'freeSequence' && motion) {
      setWorking(true)
      try {
        // The agent accepts three reference files. Preserve both endpoint poses at their original size.
        if (selected.length === 3 && inputs.start && inputs.end) {
          const file = await posePair(inputs.start, inputs.end)
          selected.splice(1, 2, { role: 'the first pose on the left and the last pose on the right', file })
        }
        const atlas = await sequenceAtlas(motion.frames)
        motionFile = new File([atlas], 'motion-reference.png', { type: 'image/png' })
        if (selected.reduce((sum, ref) => sum + ref.file.size, atlas.size) > REFERENCE_LIMIT_MB * 1024 * 1024) {
          setReferenceError(t('hd2dReferenceTotalLimit'))
          return
        }
        setReferenceError('')
      } catch (cause) { setReferenceError(copy.failure + ' (' + String(cause) + ')'); return }
      finally { setWorking(false) }
    }
    const referenceNotes = selected.map(({ role }, index) => `Reference ${index + 1} is ${role}.`)
    if (motionFile && motion) {
      const frames = motion.frames
      const timing = frames.length <= 128
        ? 'Frame durations in milliseconds: ' + frames.map(frame => frame.delay).join(', ') + '.'
        : 'Total motion duration in milliseconds: ' + frames.reduce((sum, frame) => sum + frame.delay, 0) + '.'
      referenceNotes.push(`Reference ${selected.length + 1} is a motion guide with ${frames.length} poses in reading order, ${Math.ceil(Math.sqrt(frames.length))} columns. ${timing} Follow its movement.`)
    }
    if (selected.reduce((bytes, ref) => bytes + ref.file.size, motionFile?.size ?? 0) > REFERENCE_LIMIT_MB * 1024 * 1024) {
      setReferenceError(t('hd2dReferenceTotalLimit'))
      return
    }
    if (canvasNote) referenceNotes.push(canvasNote)
    if (mode === 'freeSequence' && character.trim()) referenceNotes.push('Target character: ' + character.trim())
    openGenerator({
      batch,
      initialPrompt: sequencePrompt(mode, grid, activeDescription, referenceNotes.join(' '),
        mode === 'freeSequence' && traditional ? `a flat solid ${colorKey.color} background edge to edge, including the spaces between frames` : undefined),
      title: t(title),
      referenceImages: [...selected.map(({ file }) => file), ...(motionFile ? [motionFile] : [])],
      onUseImage: file => acceptSheet(file, grid),
    })
  }

  return (
    <Card>
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ marginBottom: 16 }}>
        {backLabel ?? t('backToHome')}
      </Button>
      <Typography.Title level={4} style={{ marginTop: 0 }}>{t(title)}</Typography.Title>
      <Typography.Paragraph type="secondary">{t(intro)}</Typography.Paragraph>

      <Flex vertical gap={16} style={{ maxWidth: 640 }}>
        {mode === 'effects' && <EffectsLibrary onOpenEffectTemplate={onOpenEffectTemplate} />}
        {mode === 'effects' && (
          <Flex vertical gap={4}>
            <label htmlFor={`${id}-effect`}>{t('sequenceEffect')}</label>
            <Select<Effect>
              id={`${id}-effect`}
              value={effect}
              virtual={false}
              options={EFFECTS.map(({ value, label }) => ({ value, label: t(label) }))}
              onChange={(value) => {
                setEffect(value)
                setEffectDescription(EFFECTS.find((preset) => preset.value === value)?.prompt ?? '')
              }}
              style={{ width: 180 }}
            />
          </Flex>
        )}
        {template && <Card size="small" title={template.name}><strong>{template.columns} × {template.rows}</strong> · {template.width} × {template.height} px · {template.delays.length} {t('sequenceFrameCount')} · {template.delays.join(' / ')} ms</Card>}
        {mode === 'freeSequence' && !template && <>
          <GatheringMotions onSelect={(motion, columns, rows) => {
            setDescription(motion)
            setPreferredColumns(columns)
            setFrameCount(columns * rows)
          }} />
          <SequenceMotionLibrary apply={setDescription} />
          <label>{{ en: 'Target character', zh: '目标角色', ja: '対象キャラクター' }[lang]}
            <Input value={character} maxLength={1200} onChange={e => setCharacter(e.target.value)} />
          </label>
        </>}
        {mode !== 'turnaround' && (
          <Flex vertical gap={4}>
            <label htmlFor={`${id}-description`}>
              {t(mode === 'effects' ? 'sequenceEffectDescription' : 'sequenceMotion')}
            </label>
            <Input.TextArea
              id={`${id}-description`}
              rows={3}
              maxLength={1200}
              value={mode === 'effects' ? effectDescription : description}
              placeholder={mode === 'effects' ? undefined : t('sequenceMotionPlaceholder')}
              onChange={(event) => {
                if (mode === 'effects') setEffectDescription(event.currentTarget.value)
                else setDescription(event.currentTarget.value)
              }}
            />
          </Flex>
        )}

        {usesFrameGrid && !template && (
          <Flex gap={16} wrap="wrap">
            <Flex vertical gap={4}>
              <label htmlFor={`${id}-count`}>{t('sequenceFrameCount')}</label>
              <InputNumber<number>
                id={`${id}-count`}
                min={2}
                max={maxFrames}
                precision={0}
                value={frameCount}
                onChange={(value) => {
                  if (value !== null) setFrameCount(Math.max(2, Math.min(maxFrames, value)))
                }}
              />
            </Flex>
            <Flex vertical gap={4}>
              <label htmlFor={`${id}-layout`}>{t('layout')}</label>
              <Select<number>
                id={`${id}-layout`}
                value={sequenceColumns}
                virtual={false}
                onChange={setPreferredColumns}
                options={gridChoices.map((columns) => ({
                  value: columns,
                  label: t('hd2dLayoutSize', { columns, rows: frameCount / columns }),
                }))}
                style={{ minWidth: 150 }}
              />
            </Flex>
          </Flex>
        )}
        {mode === 'freeSequence' && !template && <Flex vertical gap={8}>
          <details><summary>{words[0]}</summary>
            <Flex gap={8} wrap="wrap">
              {(Object.keys(poseLayout) as (keyof typeof poseLayout)[]).map((key, i) => <label key={key}>{words[i + 1]} <InputNumber
                min={key === 'x' || key === 'y' ? -4096 : 0} max={4096} precision={0} value={poseLayout[key]} onChange={value => setPoseLayout({ ...poseLayout, [key]: value ?? 0 })} /></label>)}
              <label>{words[7]} <select aria-label={words[7]} value={background} onChange={e => setBackground(e.target.value)}>
                {['auto', 'transparent', 'custom'].map((value, i) => <option key={value} value={value}>{words[8 + i]}</option>)}
              </select></label>
              {background === 'custom' && <input aria-label={words[10]} type="color" value={customColor} onChange={e => setCustomColor(e.target.value)} />}
            </Flex>
            <SequencePosePreview start={references.start ?? references.primary} end={references.end} layout={poseLayout} background={background === 'custom' ? customColor : background} />
          </details>
          <label>{copy.motion} <input type="file" aria-label={copy.motion} accept="image/gif,.gif" disabled={working} onChange={async event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (!file) return
            setWorking(true)
            try {
              const frames = await readMotionGif(file)
              setMotion({ name: file.name, frames })
              setReferenceError('')
            } catch (error) { setReferenceError(copy.failure + ' (' + String(error) + ')') }
            finally { setWorking(false) }
          }} /></label>
          {motion && <>
            <Flex gap={8} align="center">{motion.name}<Button disabled={working} onClick={() => setMotion(null)}>{copy.clear}</Button></Flex>
            <SequenceFrameEditor frames={motion.frames} name={motion.name} change={frames => setMotion({ ...motion, frames })} />
          </>}
        </Flex>}
        {mode !== 'effects' && !template && (
          <Flex vertical gap={6}>
            {activeSlots.map((slot) => (
              <Flex key={slot} gap={8} align="center" wrap="wrap">
                <Button
                  icon={<PictureOutlined />}
                  onClick={() => {
                    activeReferenceSlot.current = slot
                    referenceInput.current?.click()
                  }}
                  aria-describedby={`${id}-reference-notice`}
                >
                  {t(REFERENCE_LABELS[slot])}
                </Button>
                {references[slot] && (
                  <>
                    <Typography.Text style={{ overflowWrap: 'anywhere' }}>{references[slot]?.name}</Typography.Text>
                    <Button
                      type="text"
                      onClick={() => {
                        setReferences((current) => ({ ...current, [slot]: undefined }))
                        setReferenceError('')
                      }}
                    >
                      {t('hd2dRemoveReference')}
                    </Button>
                  </>
                )}
              </Flex>
            ))}
            <input
              ref={referenceInput}
              type="file"
              aria-label={t('hd2dChooseReference')}
              accept={REFERENCE_TYPES.join(',')}
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                if (file) selectReference(file, activeReferenceSlot.current)
                event.currentTarget.value = ''
              }}
            />
            <Typography.Text type="secondary" id={`${id}-reference-notice`}>
              {t(requiresReference ? 'sequenceReferenceRequired' : 'hd2dReferenceNotice')}
            </Typography.Text>
            {referenceError && <Alert type="error" title={referenceError} />}
          </Flex>
        )}

        {template && referenceError && <Alert type="error" title={referenceError} />}
        <table aria-label={t('hd2dLayoutPreview')} style={{ tableLayout: 'fixed', borderSpacing: 4, width: '100%', maxWidth: 480 }}>
          <caption style={{ textAlign: 'left', marginBottom: 6 }}>
            {t('hd2dLayoutSize', { columns: grid.columns, rows: grid.rows })}
          </caption>
          <tbody>
            {Array.from({ length: grid.rows }, (_, row) => (
              <tr key={row}>
                {Array.from({ length: grid.columns }, (_, column) => {
                  const index = row * grid.columns + column
                  const empty = grid.omitCells?.includes(index)
                  return (
                    <td
                      key={column}
                      style={{
                        height: mode === 'turnaround' ? 46 : 24,
                        textAlign: 'center',
                        overflowWrap: 'anywhere',
                        borderRadius: 3,
                        background: empty ? undefined : token.colorFillSecondary,
                        border: empty ? `1px dashed ${token.colorBorder}` : undefined,
                        fontSize: mode === 'turnaround' ? 13 : 11,
                      }}
                    >
                      {mode === 'turnaround' ? t(COMPASS_GRID[index].key) : index + 1}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>

        {mode === 'freeSequence' && <>
          <SequenceMatteOption enabled={aiMatte} change={value => { setAiMatte(value); if (value) setTraditional(false) }}/>
          <SequenceColorKeyOption enabled={traditional} settings={colorKey} change={setColorKey}
            toggle={value => { setTraditional(value); if (value) setAiMatte(false) }} />
          {sheet?.original && <Button disabled={processingMatte} onClick={() => {
            void acceptSheet(sheet.original!, { columns: sheet.columns, rows: sheet.rows }, {
              view: { ...archiveView.current },
              frames: resultFrames.map(({sourceIndex, delay}) => ({ sourceIndex: sourceIndex!, delay })),
            })
              .catch(cause => setReferenceError(copy.failure + ' (' + String(cause) + ')'))
          }}>{{ en: 'Rebuild frames from original with current settings', zh: '按当前设置从原图重建帧', ja: '現在の設定で元画像からコマを再作成' }[lang]}</Button>}
        </>}
        {processingMatte && <span role="status">{{en:'Removing frame backgrounds locally…',zh:'正在本地逐帧去除背景…',ja:'ローカルで各コマの背景を除去しています…'}[lang]}</span>}
        {mode === 'freeSequence' && <label>{copy.sheet} <input type="file" multiple aria-label={copy.sheet} accept={REFERENCE_TYPES.join(',')} onChange={async event => {
          const files = Array.from(event.currentTarget.files ?? [])
          const batch = ++batchVersion.current
          event.currentTarget.value = ''
          if (files.length > 20) { setReferenceError(capacityError); return }
          const errors: string[] = []
          for (const file of files) {
            if (batch !== batchVersion.current) return
            try { if (!await acceptSheet(file, grid)) return }
            catch (cause) { errors.push(file.name + ': ' + String(cause)) }
          }
          if (errors.length && batch === batchVersion.current) setReferenceError(copy.failure + ' (' + errors.join(', ') + ')')
        }} /></label>}
        {mode === 'freeSequence' && <label>{quantityLabel} <InputNumber aria-label={quantityLabel} min={1} max={20} precision={0} value={resultCount}
          onChange={value => setResultCount(Math.max(1, Math.min(20, value ?? 1)))} /></label>}
        {mode === 'freeSequence' && resultCount + variants.length > 20 && <Alert type="warning" title={capacityError} />}
        <div>
          <Button type="primary" onClick={generateSheet} disabled={!canGenerate || working}>{t('hd2dGenerateSheet')}</Button>
        </div>
      </Flex>

      {sheet && (
        <section aria-labelledby={`${id}-frames`} style={{ marginTop: 24 }}>
          <Typography.Title id={`${id}-frames`} level={5}>{t('hd2dFrameExport')}</Typography.Title>
          {mode === 'freeSequence' && variants.length > 1 && <label>{variantLabel} <select aria-label={variantLabel} value={sheet.version} onChange={event => {
            const selected = variants.find(v => v.sheet.version === Number(event.target.value))
            if (!selected) return
            ++batchVersion.current
            ++resultVersion.current
            activeMatte.current?.abort()
            setProcessingMatte(false)
            setSheet(selected.sheet)
            setResultFrames(selected.frames)
          }}>
            {variants.map((v, i) => <option key={v.sheet.version} value={v.sheet.version}>{i + 1}. {v.sheet.original?.name}</option>)}
          </select></label>}
          {mode === 'freeSequence' && <Button onClick={() => {
            ++batchVersion.current
            ++resultVersion.current
            activeMatte.current?.abort()
            setProcessingMatte(false)
            retained.current.delete(sheet.original ?? sheet.file)
            const remaining = variants.filter(v => v.sheet.version !== sheet.version)
            const next = remaining[remaining.length - 1]
            setVariants(remaining)
            setSheet(next?.sheet ?? null)
            setResultFrames(next?.frames ?? [])
            setReferenceError('')
          }}>{{en:'Remove result variant', zh:'移除结果候选', ja:'結果の候補を削除'}[lang]}</Button>}
          {mode === 'freeSequence' && rawUrl && <Button href={rawUrl} download={(sheet.original ?? sheet.file).name}>{words[11]}</Button>}
          {mode === 'effects' && resultFrames.length > 0 && <EffectExports key={`effects-${sheet.version}`} frames={resultFrames} name={sheet.file.name} initialColumns={sheet.columns} change={setResultFrames} />}
          {mode === 'freeSequence' && resultFrames.length > 0 && <SequenceFrameEditor onViewChange={rememberView} initialView={sheet.archiveView} outputSettings={outputSettings} changeOutput={setOutputSettings} key={`frames-${sheet.version}`} initialColumns={sheet.columns} frames={resultFrames} name={sheet.file.name}
            source={sheet.original ? { file: sheet.original, columns: sheet.columns, rows: sheet.rows } : undefined} onOpenSheetPro={onOpenSheetPro} selectionTools change={frames => {
            setResultFrames(frames)
            setVariants(previous => previous.map(v => v.sheet.version === sheet.version ? { ...v, frames } : v))
          }} />}
          {mode === 'freeSequence' && <Typography.Title level={5}>{{en:'Source sheet tools', zh:'源图集工具', ja:'元シートのツール'}[lang]}</Typography.Title>}
          <SpriteSheetTool key={`sheet-${sheet.version}`} initialSheet={sheet} />
        </section>
      )}
      {mode === 'freeSequence' && <HostedJobRecovery kind="sequence" canOpen={job => !!job.layout && (!template ||
        job.layout.columns === template.columns && job.layout.rows === template.rows && job.layout.frames === template.delays.length)}
        onOpenImage={async (file, job) => {
          const layout = job.layout!
          const { columns, rows, frames } = layout
          if (![columns, rows, frames].every(n => Number.isInteger(n) && n > 0) || columns * rows > 512 || frames > columns * rows) throw Error(copy.failure)
          const { width, height } = rasterDimensions(await file.arrayBuffer(), file.type)
          if (width % columns || height % rows || (layout.frameWidth && width !== layout.frameWidth * columns) ||
              (layout.frameHeight && height !== layout.frameHeight * rows)) throw Error(copy.failure)
          const restored = {
            processed: file, view: { index: 0, columns }, frames: Array.from({length: frames}, (_, i) => ({
              sourceIndex: i, delay: layout.durationsMs?.[i] ?? template?.delays[i] ?? 100,
            })),
          }
          if (await acceptSheet(file, {columns, rows}, restored)) {
            setOutputSettings(defaultSequenceOutput)
            if (!template && columns <= 16 && columns * rows >= 2 && columns * rows <= 256) {
              setFrameCount(columns * rows)
              setPreferredColumns(columns)
            }
          }
        }} />}
      {mode === 'freeSequence' && <SequenceArchive ready={!!sheet && resultFrames.length > 0 && !processingMatte}
        prompt={description} changePrompt={setDescription}
        capture={async () => sheet && ({
          original: sheet.original ?? sheet.file,
          processed: resultFrames.some(frame => frame.edited) ? await editedSheetFile(resultFrames, sheet.columns, sheet.rows, sheet.file.name)
            : sheet.original !== sheet.file ? sheet.file : undefined,
          columns: sheet.columns, rows: sheet.rows, description, character, view: { ...archiveView.current },
          output: outputSettings, frames: resultFrames.map(frame => ({ sourceIndex: frame.sourceIndex!, delay: frame.delay })),
        })}
        restore={async entry => {
          ++batchVersion.current
          if (!await acceptSheet(entry.original, { columns: entry.columns, rows: entry.rows }, {
            ...entry, processed: entry.processed ?? entry.original,
          })) return
          setDescription(entry.description)
          setCharacter(entry.character)
          setFrameCount(entry.columns * entry.rows)
          setPreferredColumns(entry.columns)
          setOutputSettings(entry.output)
        }}
      />}
    </Card>
  )
}
