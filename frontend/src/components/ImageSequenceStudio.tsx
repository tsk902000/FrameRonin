import { useId, useRef, useState } from 'react'
import { ArrowLeftOutlined, PictureOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Flex, Input, InputNumber, Select, theme, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { sequenceCopy } from '../i18n/sequenceFrames'
import { SequenceFrameEditor } from './SequenceFrameEditor'
import { posePair, readMotionGif, readSequenceSheet, sequenceAtlas, type SequenceFrame } from '../lib/sequenceFrames'
import SpriteSheetTool from './SpriteSheetTool'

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
type ReferenceSlot = 'primary' | 'start' | 'end' | 'style'

const REFERENCE_LABELS = {
  primary: 'hd2dChooseReference',
  start: 'sequenceStartReference',
  end: 'sequenceEndReference',
  style: 'sequenceStyleReference',
} as const

const REFERENCE_ROLES = {
  primary: 'the primary source artwork',
  start: 'the pose and framing for the first frame',
  end: 'the pose and framing for the last frame',
  style: 'the new character appearance, not the source motion',
} as const

const REFERENCE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const REFERENCE_LIMIT_MB = 20
const EMPTY_CENTER = [4] as const

interface ImageSequenceStudioProps {
  mode: ImageSequenceMode
  onBack: () => void
}

interface SheetGrid {
  columns: number
  rows: number
  omitCells?: readonly number[]
}

interface AcceptedSheet extends SheetGrid {
  file: File
  version: number
}

function gridDescription({ columns, rows }: SheetGrid) {
  return `Use exactly ${columns} columns and ${rows} rows of equal-size cells.`
}

function sequencePrompt(
  mode: ImageSequenceMode,
  grid: SheetGrid,
  description: string,
  referenceNotes: string,
) {
  const layout = gridDescription(grid)
  const canvas = 'Return one PNG with a truly transparent background. No captions, borders, checkerboard, or visible grid lines.'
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
  if (mode === 'reskin') {
    return [
      'Reskin the attached sprite sheet. Use the attachment as the source.',
      referenceNotes,
      `Replacement appearance: ${description}`,
      layout,
      'Preserve the exact source canvas proportions, frame order, occupied and empty cells, facing directions, poses, silhouette, framing, and anchor alignment. Apply the new appearance consistently to the existing frames.',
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

export default function ImageSequenceStudio({ mode, onBack }: ImageSequenceStudioProps) {
  const { t, lang } = useLanguage()
  const copy = sequenceCopy[lang]
  const [motion, setMotion] = useState<{name: string; frames: SequenceFrame[]} | null>(null)
  const [resultFrames, setResultFrames] = useState<SequenceFrame[]>([])
  const [working, setWorking] = useState(false)
  const resultVersion = useRef(0)
  const { token } = theme.useToken()
  const { openGenerator } = useAgentImageGenerator()
  const id = useId()
  const referenceInput = useRef<HTMLInputElement>(null)
  const activeReferenceSlot = useRef<ReferenceSlot>('primary')
  const [references, setReferences] = useState<Partial<Record<ReferenceSlot, File>>>({})
  const [referenceError, setReferenceError] = useState('')
  const [description, setDescription] = useState('')
  const [effect, setEffect] = useState<Effect>('fire')
  const [effectDescription, setEffectDescription] = useState<string>(EFFECTS[0].prompt)
  const [frameCount, setFrameCount] = useState(8)
  const [preferredColumns, setPreferredColumns] = useState(4)
  const [sourceColumns, setSourceColumns] = useState(4)
  const [sourceRows, setSourceRows] = useState(2)
  const [sheet, setSheet] = useState<AcceptedSheet | null>(null)
  const requiresReference = mode === 'turnaround' || mode === 'reskin'
  const usesFrameGrid = mode === 'freeSequence' || mode === 'effects'
  const activeDescription = (mode === 'effects' ? effectDescription : description).trim()
  const { title, intro } = MODE_LABELS[mode]
  const maxFrames = mode === 'freeSequence' ? 54 : 16
  const activeSlots: ReferenceSlot[] = mode === 'freeSequence' ? ['primary', 'start', 'end']
    : mode === 'reskin' ? ['primary', 'style'] : ['primary']

  const gridChoices = Array.from({ length: frameCount }, (_, index) => index + 1)
    .filter((columns) => columns <= 16 && frameCount % columns === 0)
  const sequenceColumns = gridChoices.includes(preferredColumns)
    ? preferredColumns
    : (gridChoices.find((columns) => columns >= Math.sqrt(frameCount)) ?? 1)
  const grid: SheetGrid = mode === 'turnaround'
    ? { columns: 3, rows: 3, omitCells: EMPTY_CENTER }
    : mode === 'reskin'
      ? { columns: sourceColumns, rows: sourceRows }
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

  async function acceptSheet(file: File, layout: SheetGrid) {
    const version = ++resultVersion.current
    let frames: SequenceFrame[] = []
    try {
      if (mode === 'freeSequence') frames = await readSequenceSheet(file, layout.columns, layout.rows)
    } catch (cause) {
      if (version !== resultVersion.current) return false
      throw cause
    }
    if (version !== resultVersion.current) return false
    setResultFrames(frames)
    setSheet({ file, ...layout, version })
    setReferenceError('')
    return true
  }

  async function generateSheet() {
    if (!canGenerate) return
    const selected = activeSlots.flatMap((slot) => {
      const file = references[slot]
      return file ? [{ role: REFERENCE_ROLES[slot] as string, file }] : []
    })
    let motionFile: File | undefined
    if (mode === 'freeSequence' && motion) {
      setWorking(true)
      try {
        // The agent accepts three reference files. Preserve both endpoint poses at their original size.
        if (selected.length === 3 && references.start && references.end) {
          const file = await posePair(references.start, references.end)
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
    openGenerator({
      initialPrompt: sequencePrompt(mode, grid, activeDescription, referenceNotes.join(' ')),
      title: t(title),
      referenceImages: [...selected.map(({ file }) => file), ...(motionFile ? [motionFile] : [])],
      onUseImage: file => acceptSheet(file, grid),
    })
  }

  return (
    <Card>
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ marginBottom: 16 }}>
        {t('backToHome')}
      </Button>
      <Typography.Title level={4} style={{ marginTop: 0 }}>{t(title)}</Typography.Title>
      <Typography.Paragraph type="secondary">{t(intro)}</Typography.Paragraph>

      <Flex vertical gap={16} style={{ maxWidth: 640 }}>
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
        {mode !== 'turnaround' && (
          <Flex vertical gap={4}>
            <label htmlFor={`${id}-description`}>
              {t(mode === 'effects' ? 'sequenceEffectDescription' : mode === 'reskin' ? 'sequenceAppearance' : 'sequenceMotion')}
            </label>
            <Input.TextArea
              id={`${id}-description`}
              rows={3}
              maxLength={1200}
              value={mode === 'effects' ? effectDescription : description}
              placeholder={mode === 'effects' ? undefined : t(mode === 'reskin' ? 'sequenceAppearancePlaceholder' : 'sequenceMotionPlaceholder')}
              onChange={(event) => {
                if (mode === 'effects') setEffectDescription(event.currentTarget.value)
                else setDescription(event.currentTarget.value)
              }}
            />
          </Flex>
        )}

        {usesFrameGrid && (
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
        {mode === 'reskin' && (
          <Flex gap={16} wrap="wrap">
            <Flex vertical gap={4}>
              <label htmlFor={`${id}-columns`}>{t('spriteColumns')}</label>
              <InputNumber<number>
                id={`${id}-columns`}
                min={1}
                max={16}
                precision={0}
                value={sourceColumns}
                onChange={(value) => {
                  if (value !== null) setSourceColumns(Math.max(1, Math.min(16, value)))
                }}
              />
            </Flex>
            <Flex vertical gap={4}>
              <label htmlFor={`${id}-rows`}>{t('spriteRows')}</label>
              <InputNumber<number>
                id={`${id}-rows`}
                min={1}
                max={16}
                precision={0}
                value={sourceRows}
                onChange={(value) => {
                  if (value !== null) setSourceRows(Math.max(1, Math.min(16, value)))
                }}
              />
            </Flex>
          </Flex>
        )}

        {mode === 'freeSequence' && <Flex vertical gap={8}>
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
        {mode !== 'effects' && (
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

        {mode === 'freeSequence' && <label>{copy.sheet} <input type="file" aria-label={copy.sheet} accept={REFERENCE_TYPES.join(',')} onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) acceptSheet(file, grid).catch(cause => setReferenceError(copy.failure + ' (' + String(cause) + ')'))
        }} /></label>}
        <div>
          <Button type="primary" onClick={generateSheet} disabled={!canGenerate || working}>{t('hd2dGenerateSheet')}</Button>
        </div>
      </Flex>

      {sheet && (
        <section aria-labelledby={`${id}-frames`} style={{ marginTop: 24 }}>
          <Typography.Title id={`${id}-frames`} level={5}>{t('hd2dFrameExport')}</Typography.Title>
          {mode === 'freeSequence' && resultFrames.length > 0 && <SequenceFrameEditor key={sheet.version} initialColumns={sheet.columns} frames={resultFrames} name={sheet.file.name} change={setResultFrames} />}
          <SpriteSheetTool key={sheet.version} initialSheet={sheet} />
        </section>
      )}
    </Card>
  )
}
