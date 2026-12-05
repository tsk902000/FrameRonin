import { useId, useRef, useState } from 'react'
import { ArrowLeftOutlined, PictureOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Flex, InputNumber, Select, theme, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import SpriteSheetTool from './SpriteSheetTool'

type SheetLayout = 'fourDirections' | 'eightDirections' | 'actions' | 'atlas6' | 'atlas10'

const ACTIONS = [
  { key: 'hd2dIdle', prompt: 'Idle: small, natural breathing motion' },
  { key: 'hd2dWalk', prompt: 'Walk: even alternating steps' },
  { key: 'hd2dRun', prompt: 'Run: long, energetic alternating strides' },
  { key: 'hd2dAttack', prompt: 'Attack: wind-up, strike, and recovery' },
] as const

const DIRECTIONS = [
  { key: 'hd2dSouth', prompt: 'South (down, toward the viewer)' },
  { key: 'hd2dSouthwest', prompt: 'Southwest (down-left)' },
  { key: 'hd2dWest', prompt: 'West (left)' },
  { key: 'hd2dNorthwest', prompt: 'Northwest (up-left)' },
  { key: 'hd2dNorth', prompt: 'North (up, facing away)' },
  { key: 'hd2dNortheast', prompt: 'Northeast (up-right)' },
  { key: 'hd2dEast', prompt: 'East (right)' },
  { key: 'hd2dSoutheast', prompt: 'Southeast (down-right)' },
] as const

const CARDINAL_DIRECTIONS = [DIRECTIONS[0], DIRECTIONS[2], DIRECTIONS[6], DIRECTIONS[4]]

const ATLAS_ROW_ORDER = [
  [0, 0], [0, 2], [0, 6],
  [1, 0], [1, 2], [1, 6], [1, 4],
  [2, 0], [2, 2], [2, 6],
  [3, 0], [3, 2], [3, 6], [3, 4],
] as const

const LAYOUT_OPTIONS = [
  { value: 'fourDirections', key: 'hd2dLayoutFour' },
  { value: 'eightDirections', key: 'hd2dLayoutEight' },
  { value: 'actions', key: 'hd2dLayoutActions' },
  { value: 'atlas6', key: 'hd2dLayoutAtlas6' },
  { value: 'atlas10', key: 'hd2dLayoutAtlas10' },
] as const

const REFERENCE_VIEWS = [
  { view: 'front', key: 'hd2dFrontReference' },
  { view: 'side', key: 'hd2dSideReference' },
  { view: 'back', key: 'hd2dBackReference' },
] as const

type ReferenceView = typeof REFERENCE_VIEWS[number]['view']

const REFERENCE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const REFERENCE_LIMIT_MB = 20

interface Hd2dCharacterSheetsProps {
  onBack: () => void
}

interface AcceptedSheet {
  file: File
  columns: number
  rows: number
  version: number
}

export default function Hd2dCharacterSheets({ onBack }: Hd2dCharacterSheetsProps) {
  const { t } = useLanguage()
  const { token } = theme.useToken()
  const { openGenerator } = useAgentImageGenerator()
  const id = useId()
  const [layout, setLayout] = useState<SheetLayout>('fourDirections')
  const [animation, setAnimation] = useState(0)
  const [facing, setFacing] = useState(0)
  const [columns, setColumns] = useState(4)
  const [sheet, setSheet] = useState<AcceptedSheet | null>(null)
  const [references, setReferences] = useState<Partial<Record<ReferenceView, File>>>({})
  const [referenceError, setReferenceError] = useState('')
  const inputs = useRef<Partial<Record<ReferenceView, HTMLInputElement | null>>>({})

  const atlas = layout === 'atlas6' || layout === 'atlas10'
  const gridColumns = atlas ? (layout === 'atlas6' ? 6 : 10) : columns
  const rowOrder = atlas
    ? ATLAS_ROW_ORDER.slice(0, layout === 'atlas6' ? 13 : 14).map(([action, direction]) => ({
      label: `${t(ACTIONS[action].key)} · ${t(DIRECTIONS[direction].key)}`,
      prompt: `${ACTIONS[action].prompt}, facing ${DIRECTIONS[direction].prompt}`,
    }))
    : (layout === 'actions' ? ACTIONS : layout === 'fourDirections' ? CARDINAL_DIRECTIONS : DIRECTIONS)
      .map(({ key, prompt }) => ({ label: t(key), prompt }))
  const rows = rowOrder.length

  function selectReference(view: ReferenceView, file?: File) {
    setReferenceError('')
    if (file && (!REFERENCE_TYPES.includes(file.type) || file.size === 0)) {
      setReferenceError(t('agentImageImportInvalid'))
      return
    }
    const next = { ...references, [view]: file }
    const bytes = Object.values(next).reduce((total, image) => total + (image?.size ?? 0), 0)
    if (bytes > REFERENCE_LIMIT_MB * 1024 * 1024) {
      setReferenceError(t('hd2dReferenceTotalLimit'))
      return
    }
    setReferences(next)
  }

  function generateSheet() {
    const rowInstructions = rowOrder.map(({ prompt }, index) => `Row ${index + 1}: ${prompt}.`).join('\n')
    const selected = REFERENCE_VIEWS.flatMap(({ view }) => {
      const file = references[view]
      return file ? [{ file, view }] : []
    })
    const views = selected.map(({ view }, i) => `Reference ${i + 1}: ${view} view.`).join(' ')
    const initialPrompt = [
      'Create one transparent PNG sprite sheet of an original HD-2D game character.',
      selected.length
        ? `Character: ${views} Preserve the character’s visual identity, silhouette, clothing, and palette across all views.`
        : 'Character: a cheerful cartographer in a navy travel coat, rust-orange scarf, and small leather satchel.',
      'Use detailed hand-painted pixel art, hard edges, warm lighting, and the same proportions, costume, and palette in every frame.',
      `The sheet must have exactly ${gridColumns} columns and ${rows} rows of equal-sized square cells, with a sheet aspect ratio of ${gridColumns}:${rows}.`,
      `Fill all ${gridColumns * rows} cells. In each row, place the ${gridColumns} sequential animation frames in time order, left to right.`,
      atlas
        ? 'Follow the action and facing direction listed for each row. Keep the pose sequence and position consistent from frame to frame.'
        : layout === 'actions'
          ? `Keep every frame facing ${DIRECTIONS[facing].prompt}. Use the action listed for each row.`
          : `Use the same animation on every row: ${ACTIONS[animation].prompt}. Use the facing direction listed for each row.`,
      rowInstructions,
      'Center each sprite in its cell with consistent footing and clear transparent space between frames. No backdrop, cast shadows, labels, dividers, grid lines, margins outside the grid, or checkerboard.',
    ].join('\n')

    openGenerator({
      initialPrompt,
      title: t('hd2dGenerateSheet'),
      referenceImages: selected.map(({ file }) => file),
      onUseImage: (file) => {
        setSheet((previous) => ({ file, columns: gridColumns, rows, version: (previous?.version ?? 0) + 1 }))
      },
    })
  }

  return (
    <Card>
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ marginBottom: 16 }}>
        {t('backToHome')}
      </Button>
      <Typography.Title level={4} style={{ marginTop: 0 }}>{t('hd2dTitle')}</Typography.Title>
      <Typography.Paragraph type="secondary">{t('hd2dIntro')}</Typography.Paragraph>

      <Flex gap={16} wrap="wrap" style={{ marginBottom: 16 }}>
        <Flex vertical gap={4}>
          <label htmlFor={`${id}-layout`}>{t('layout')}</label>
          <Select<SheetLayout>
            id={`${id}-layout`}
            value={layout}
            onChange={setLayout}
            options={LAYOUT_OPTIONS.map(({ value, key }) => ({ value, label: t(key) }))}
            style={{ minWidth: 170 }}
          />
        </Flex>
        {!atlas && (layout === 'actions' ? (
          <Flex vertical gap={4}>
            <label htmlFor={`${id}-facing`}>{t('hd2dFacing')}</label>
            <Select
              id={`${id}-facing`}
              value={facing}
              onChange={setFacing}
              options={DIRECTIONS.map(({ key }, value) => ({ value, label: t(key) }))}
              style={{ minWidth: 140 }}
            />
          </Flex>
        ) : (
          <Flex vertical gap={4}>
            <label htmlFor={`${id}-animation`}>{t('hd2dAnimation')}</label>
            <Select
              id={`${id}-animation`}
              value={animation}
              onChange={setAnimation}
              options={ACTIONS.map(({ key }, value) => ({ value, label: t(key) }))}
              style={{ minWidth: 140 }}
            />
          </Flex>
        ))}
        {!atlas && (
          <Flex vertical gap={4}>
            <label htmlFor={`${id}-columns`}>{t('hd2dFramesPerRow')}</label>
            <InputNumber
              id={`${id}-columns`}
              min={1}
              max={8}
              precision={0}
              value={columns}
              onChange={(value) => {
                if (value !== null) setColumns(Math.max(1, Math.min(8, Math.round(value))))
              }}
            />
          </Flex>
        )}
      </Flex>

      {atlas && <Alert type="info" title={t('hd2dAtlasDraft')} style={{ marginBottom: 16 }} />}

      <Flex vertical gap={6} style={{ marginBottom: 16 }}>
        {REFERENCE_VIEWS.map(({ view, key }) => (
          <Flex key={view} gap={8} align="center" wrap="wrap">
            <Button
              icon={<PictureOutlined />}
              onClick={() => inputs.current[view]?.click()}
              aria-describedby={`${id}-reference-notice`}
            >
              {t(key)}
            </Button>
            <input
              ref={(node) => { inputs.current[view] = node }}
              type="file"
              accept={REFERENCE_TYPES.join(',')}
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                if (file) selectReference(view, file)
                event.currentTarget.value = ''
              }}
            />
            {references[view] && (
              <>
                <Typography.Text style={{ overflowWrap: 'anywhere' }}>{references[view].name}</Typography.Text>
                <Button type="text" aria-label={`${t('hd2dRemoveReference')} (${references[view].name})`} onClick={() => selectReference(view)}>
                  {t('hd2dRemoveReference')}
                </Button>
              </>
            )}
          </Flex>
        ))}
        <Typography.Text type="secondary" id={`${id}-reference-notice`}>
          {t('hd2dReferenceNotice')}
        </Typography.Text>
        {referenceError && <Alert type="error" title={referenceError} />}
      </Flex>

      <table aria-label={t('hd2dLayoutPreview')} style={{ borderSpacing: 4, width: '100%', maxWidth: 420, marginBottom: 12 }}>
        <caption style={{ textAlign: 'left', marginBottom: 6 }}>
          {t('hd2dLayoutSize', { columns: gridColumns, rows })}
        </caption>
        <thead>
          <tr>
            <td />
            {Array.from({ length: gridColumns }, (_, i) => <th key={i} scope="col">{i + 1}</th>)}
          </tr>
        </thead>
        <tbody>
          {rowOrder.map(({ label, prompt }) => (
            <tr key={prompt}>
              <th scope="row" style={{ textAlign: 'left', paddingRight: 4, fontWeight: 500 }}>{label}</th>
              {Array.from({ length: gridColumns }, (_, i) => (
                <td key={i} style={{ height: 18, minWidth: 16, borderRadius: 3, background: token.colorFillSecondary }} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <Button type="primary" onClick={generateSheet}>{t('hd2dGenerateSheet')}</Button>

      {sheet && (
        <section aria-labelledby={`${id}-frames`} style={{ marginTop: 24 }}>
          <Typography.Title id={`${id}-frames`} level={5}>{t('hd2dFrameExport')}</Typography.Title>
          <SpriteSheetTool key={sheet.version} initialSheet={sheet} />
        </section>
      )}
    </Card>
  )
}
