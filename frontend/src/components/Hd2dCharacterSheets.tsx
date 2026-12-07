import { useEffect, useId, useRef, useState } from 'react'
import { ArrowLeftOutlined, PictureOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Checkbox, Flex, Input, InputNumber, Select, theme, Typography } from 'antd'
import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { drawCharacterBrief } from '../lib/sceneCharacterDraw'
import SpriteSheetTool from './SpriteSheetTool'

import Hd2dCutout from './Hd2dCutout'
import { HostedJobRecovery } from './HostedJobRecovery'
import Hd2dMaxBatch from './Hd2dMaxBatch'
import Npc2000 from './Npc2000'
import { npc2000Copy } from '../i18n/npc2000'
import Hd2dGodotExport from './Hd2dGodotExport'
import MaxMotionExport from './MaxMotionExport'
import MaxResultViewer from './maxViewer/MaxResultViewer'
import { MaxSessionBanner } from './maxViewer/MaxSessionRestore'
import { useMaxSession } from './maxViewer/useMaxSession'
import type { MaxSessionRecord } from '../lib/maxSession'
import { maxMotionPrompt } from '../lib/maxMotion'
import { maxPoseGuide, renderHd2dGridPoseGuide, type Hd2dGridRowSpec } from '../lib/maxPoseGuide'
import MaxPoseAlignment from './MaxPoseAlignment'
import MaxCleanSummary from './MaxCleanSummary'
import type { MaxCleanReport } from '../lib/maxSheetClean'
import { cleanMaxSheetFile, maxCopy, normalizeGridSheetIfMismatched, normalizeMaxSheet, validMaxReference, validMaxSource } from './hd2dMax'
import { maxResultHandoff, type LocalResultHandoff } from '../lib/reskinLocalSources'

type SheetLayout = 'npc2000' | 'max1' | 'max2' | 'fourDirections' | 'eightDirections' | 'actions' | 'atlas6' | 'atlas10'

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
  initialLayout?: SheetLayout
  /** Opens Quick Reskin with a finished sheet as its local source. */
  onReskin?: (handoff: LocalResultHandoff) => void
}

const RESKIN_LABEL = { en: 'Reskin this sheet', zh: '用此图集快速换皮', ja: 'このシートをクイック着せ替え' }

interface AcceptedSheet {
  file: File
  url: string
  original?: { url: string; name: string; file: File }
  columns: number
  rows: number
  rowNames: string[]
  version: number
}

export default function Hd2dCharacterSheets({ onBack, initialLayout = 'fourDirections', onReskin }: Hd2dCharacterSheetsProps) {
  const { t, lang } = useLanguage()
  const copy = maxCopy[lang]
  const { token } = theme.useToken()
  const { openGenerator } = useAgentImageGenerator()
  const id = useId()
  const [layout, setLayout] = useState<SheetLayout>(initialLayout)
  const [animation, setAnimation] = useState(0)
  const [facing, setFacing] = useState(0)
  const [columns, setColumns] = useState(4)
  const [sheet, setSheet] = useState<AcceptedSheet | null>(null)
  const [alignment, setAlignment] = useState<{ file: File; url: string }>()
  useEffect(() => () => { if (alignment) URL.revokeObjectURL(alignment.url) }, [alignment])
  const [cutout, setCutout] = useState<{ file: File; url: string }>()
  useEffect(() => () => { if (cutout) URL.revokeObjectURL(cutout.url) }, [cutout])
  const displayed = cutout ?? alignment ?? sheet
  const [references, setReferences] = useState<Partial<Record<ReferenceView, File>>>({})
  const [referenceError, setReferenceError] = useState('')
  const inputs = useRef<Partial<Record<ReferenceView, HTMLInputElement | null>>>({})
  const selectionIds = useRef({ front: 0, side: 0, back: 0 })
  const [checking, setChecking] = useState<Partial<Record<ReferenceView, boolean>>>({})

  const [maxSource, setMaxSource] = useState<File | null>(null)
  const [character, setCharacter] = useState('')
  const [randomIdentity, setRandomIdentity] = useState(false)
  const hasFixedIdentity = Boolean(character.trim() || Object.values(references).some(Boolean))
  const [noWeapons, setNoWeapons] = useState(true)
  const [poseGuide, setPoseGuide] = useState(true)
  const [background, setBackground] = useState('#ffffff')
  const [solidBackground, setSolidBackground] = useState(false)
  const [limitPalette, setLimitPalette] = useState(false)
  const [autoClean, setAutoClean] = useState(true)
  const [cleanReport, setCleanReport] = useState<MaxCleanReport>()
  const [sourceError, setSourceError] = useState<1 | 2 | false>(false)
  const maxInputs = useRef<Partial<Record<1 | 2, HTMLInputElement | null>>>({})
  const sourceSelection = useRef(0)
  useEffect(() => {
    if (sheet) return () => {
      URL.revokeObjectURL(sheet.url)
      if (sheet.original) URL.revokeObjectURL(sheet.original.url)
    }
  }, [sheet])

  const maxSheet = sheet?.rowNames[0] === 'row_01' ? sheet : null
  const session = useMaxSession(maxSheet ? { layout: maxSheet.columns === 6 ? 'max1' : 'max2', sheet: maxSheet.file,
    original: maxSheet.original?.file, alignment: alignment?.file, edited: cutout?.file } : null)

  const max = layout === 'max1' || layout === 'max2'
  const npc = layout === 'npc2000'
  const atlas = max || layout === 'atlas6' || layout === 'atlas10'
  const gridColumns = atlas ? ((layout === 'atlas6' || layout === 'max1') ? 6 : 10) : columns
  const rowOrder = max
    ? Array.from({ length: layout === 'max1' ? 13 : 14 }, (_, i) => ({ label: `${copy.row} ${i + 1}`, prompt: `row_${String(i + 1).padStart(2, '0')}` }))
    : atlas
    ? ATLAS_ROW_ORDER.slice(0, layout === 'atlas6' ? 13 : 14).map(([action, direction]) => ({
      label: `${t(ACTIONS[action].key)} · ${t(DIRECTIONS[direction].key)}`,
      prompt: `${ACTIONS[action].prompt}, facing ${DIRECTIONS[direction].prompt}`,
    }))
    : (layout === 'actions' ? ACTIONS : layout === 'fourDirections' ? CARDINAL_DIRECTIONS : DIRECTIONS)
      .map(({ key, prompt }) => ({ label: t(key), prompt }))
  const rows = rowOrder.length

  async function selectReference(view: ReferenceView, file?: File) {
    const selection = ++selectionIds.current[view]
    setChecking(old => ({ ...old, [view]: false }))
    setReferenceError('')
    if (file && (!REFERENCE_TYPES.includes(file.type) || file.size === 0)) {
      setReferenceError(t('agentImageImportInvalid'))
      return
    }
    if ((max || npc) && file) {
      setChecking(old => ({ ...old, [view]: true }))
      const valid = await validMaxReference(file)
      if (selectionIds.current[view] !== selection) return
      setChecking(old => ({ ...old, [view]: false }))
      if (!valid) {
        setReferenceError(npc ? npc2000Copy[lang].limit : copy.referenceLimit)
        return
      }
    }
    const bytes = Object.values({ ...references, [view]: file }).reduce((total, image) => total + (image?.size ?? 0), 0)
    if (bytes > REFERENCE_LIMIT_MB * 1024 * 1024) {
      setReferenceError(t('hd2dReferenceTotalLimit'))
      return
    }
    if (file) setRandomIdentity(false)
    setReferences(old => ({ ...old, [view]: file }))
  }

  function acceptSheet(file: File, cols: number, rowNames: string[], raw?: File, report?: MaxCleanReport) {
    setAlignment(undefined)
    setCutout(undefined)
    setCleanReport(report)
    const url = URL.createObjectURL(file)
    const original = raw && { url: URL.createObjectURL(raw), name: raw.name, file: raw }
    setSheet(previous => ({ file, url, original, columns: cols, rows: rowNames.length, rowNames, version: (previous?.version ?? 0) + 1 }))
  }

  /** Fits a generated image into the Max grid, cleaning it first unless Auto clean is off. */
  async function fitMaxSheet(file: File, cols: number, count: number): Promise<{ file: File; report?: MaxCleanReport }> {
    return autoClean ? cleanMaxSheetFile(file, cols, count, limitPalette) : { file: await normalizeMaxSheet(file, cols, count, limitPalette, false) }
  }

  function maxRows(count: number) {
    return Array.from({ length: count }, (_, i) => `row_${String(i + 1).padStart(2, '0')}`)
  }

  /** Shows an edited Max sheet (cutout, super eraser, eyes, fine processing); the accepted sheet stays the restore baseline. */
  function showEdited(file: File) {
    setCutout({ file, url: URL.createObjectURL(file) })
    if (sheet?.columns === 6) { ++sourceSelection.current; setMaxSource(file) }
  }

  function restoreSession(record: MaxSessionRecord) {
    const plus1 = record.layout === 'max1'
    setLayout(record.layout)
    acceptSheet(record.sheet, plus1 ? 6 : 10, maxRows(plus1 ? 13 : 14), record.original)
    if (record.alignment) setAlignment({ file: record.alignment, url: URL.createObjectURL(record.alignment) })
    if (record.edited) setCutout({ file: record.edited, url: URL.createObjectURL(record.edited) })
    if (plus1) { ++sourceSelection.current; setMaxSource(record.edited ?? record.alignment ?? record.sheet) }
  }

  async function importMaxSource(file: File, version: 1 | 2 = 1) {
    const selection = ++sourceSelection.current
    let valid = false
    try { valid = await validMaxSource(file, version) } catch { /* Invalid or damaged PNG. */ }
    if (sourceSelection.current !== selection) return false
    setSourceError(valid ? false : version)
    if (!valid) return false
    if (version === 1) setMaxSource(file)
    acceptSheet(file, version === 1 ? 6 : 10, maxRows(version === 1 ? 13 : 14))
    return true
  }

  async function convertSheet() {
    if (!maxSource) return
    let guide: File | undefined
    try { guide = poseGuide ? await maxPoseGuide(2, !noWeapons) : undefined } catch { /* Fall back without guide if canvas export fails. */ }
    const refs = guide ? [maxSource, guide] : [maxSource]
    openGenerator({
      title: copy.converted,
      referenceImages: refs,
      initialPrompt: [
        'Convert the attached complete 384×832 Max+1 source atlas into a 640×896 Max+2 character atlas. Use exactly 10 columns and 14 rows of 64×64 cells. Preserve the original character, palette and pixel-art style. Build on the actions and facing directions visible in the source sheet, with consistent footing and transparent space around each sprite. Do not add text or grid lines.',
        guide ? 'The second reference image (max-plus-2-guide.png) is the exact 10×14 (640×896) mannequin pose guide. Repaint EVERY occupied mannequin cell in-place as the character from Reference 1, matching each cell’s exact row, column, facing direction, pose, scale, and foot baseline. Keep every empty cell completely empty and do NOT draw the yellow mannequin.' : '',
        maxMotionPrompt(640, 896, noWeapons),
        solidBackground ? `Use a flat uniform ${background} background in all empty areas.` : '',
        character.trim(),
        noWeapons
          ? 'No physical melee weapons: keep the exact action poses and timing of each row from the guide, adapting attack/ready rows into bare-handed or character-appropriate magic/casting gestures.'
          : 'Preserve weapons or held props matching each row’s action.',
      ].filter(Boolean).join('\n'),
      onUseImage: async file => {
        const selection = ++sourceSelection.current
        const fitted = await fitMaxSheet(file, 10, 14)
        if (sourceSelection.current === selection) acceptSheet(fitted.file, 10, maxRows(14), file, fitted.report)
      },
    })
  }

  async function generateSheet() {
    const rowInstructions = rowOrder.map(({ prompt }, index) => `Row ${index + 1}: ${prompt}.`).join('\n')
    const selected = REFERENCE_VIEWS.flatMap(({ view }) => {
      const file = references[view]
      return file ? [{ file, view }] : []
    })
    if (max && !(await Promise.all(selected.map(({ file }) => validMaxReference(file)))).every(Boolean)) {
      setReferenceError(npc ? npc2000Copy[lang].limit : copy.referenceLimit)
      return
    }
    let guide: File | undefined
    if (poseGuide && selected.length < 3) {
      if (max) {
        try { guide = await maxPoseGuide(layout === 'max1' ? 1 : 2, !noWeapons) } catch { /* Fall back without guide. */ }
      } else if (!npc) {
        const actionNames = ['idle', 'walk', 'run', 'attack'] as const
        const cardinals = [0, 2, 6, 4] as const
        const specs: Hd2dGridRowSpec[] = atlas
          ? ATLAS_ROW_ORDER.slice(0, rows).map(([a, d]) => ({ action: actionNames[a]!, direction: d }))
          : layout === 'actions'
            ? actionNames.map(action => ({ action, direction: facing }))
            : (layout === 'fourDirections' ? cardinals : [0, 1, 2, 3, 4, 5, 6, 7]).map(direction => ({
                action: actionNames[animation]!, direction,
              }))
        try { guide = await renderHd2dGridPoseGuide(specs, gridColumns) } catch { /* Fall back without guide. */ }
      }
    }
    const views = selected.map(({ view }, i) => `Reference ${i + 1}: ${view} view.`).join(' ')
    const weaponRule = max
      ? (noWeapons
          ? 'No physical steel weapons: keep the exact body poses, directions, and frame timing of each row from the pose guide, adapting attack/ready rows into bare-handed or character-appropriate magic/spellcasting gestures (e.g. fire/energy blasts for a mage) without drawing unrelated steel weapons.'
          : 'Draw character-appropriate weapons or magical implements matching each row’s action and pose.')
      : ''
    const initialPrompt = [
      `Create one ${max && solidBackground ? '' : 'transparent '}PNG sprite sheet of an original HD-2D game character.`,
      max && character.trim() ? `Character: ${character.trim()}. ${views}` : selected.length
        ? `Character: ${views} Preserve the character’s visual identity, silhouette, clothing, and palette across all views.`
        : max && randomIdentity ? `Character: ${drawCharacterBrief(false)}`
        : 'Character: a cheerful cartographer in a navy travel coat, rust-orange scarf, and small leather satchel.',
      'Use authentic 16-bit/32-bit HD-2D JRPG pixel art (Octopath Traveler / classic console RPG quality): classic chibi RPG proportions (2.5 to 3 heads tall) filling ~85% of each cell height, with a large clearly readable head, crisp distinct dark pixel eyes, clear hair silhouette, clean 1px dark selective outline, limited harmonious palette, hard pixel edges, zero anti-aliasing, zero blur, zero mixels, and the exact same face, costume, and palette in every frame. Generate at the highest available resolution (2K / 1536px+) so every face and eye reads sharply.',
      weaponRule,
      `The sheet must have exactly ${gridColumns} columns and ${rows} rows of equal-sized square cells, with a sheet aspect ratio of ${gridColumns}:${rows}.`,
      max ? `Use 64×64 pixel cells on a ${gridColumns * 64}×${rows * 64} ${solidBackground ? background : 'transparent'} canvas. Group poses by action and direction, with time advancing left to right. Leave unused cells ${solidBackground ? background : 'transparent'}.` : `Fill all ${gridColumns * rows} cells. In each row, place the ${gridColumns} sequential animation frames in time order, left to right.`,
      guide ? `The last reference image (${guide.name}) is a ${gridColumns}×${rows} (${gridColumns * 64}×${rows * 64}) mannequin pose guide in this exact cell layout. Repaint EVERY occupied mannequin cell in-place as the target character, matching each cell’s exact row, column, facing direction, limb motion, uniform character height, and foot baseline. Keep every empty cell completely empty. Do NOT copy the yellow mannequin — draw only the described character.` : '',
      max ? '' : atlas
        ? 'Follow the action and facing direction listed for each row. Keep the pose sequence and position consistent from frame to frame.'
        : layout === 'actions'
          ? `Keep every frame facing ${DIRECTIONS[facing].prompt}. Use the action listed for each row.`
          : `Use the same animation on every row: ${ACTIONS[animation].prompt}. Use the facing direction listed for each row.`,
      max ? maxMotionPrompt(gridColumns * 64, rows * 64, noWeapons) : rowInstructions,
      `Center each sprite in its cell with consistent footing and clear ${max && solidBackground ? background : 'transparent'} space between frames. No scenery, cast shadows, labels, dividers, grid lines, margins outside the grid, or checkerboard.`,
    ].filter(Boolean).join('\n')

    const refFiles = guide ? [...selected.map(({ file }) => file), guide] : selected.map(({ file }) => file)
    openGenerator({
      initialPrompt,
      title: t('hd2dGenerateSheet'),
      referenceImages: refFiles,
      onUseImage: async (file) => {
        const selection = ++sourceSelection.current
        const fitted = max ? await fitMaxSheet(file, gridColumns, rows) : { file: await normalizeGridSheetIfMismatched(file, gridColumns, rows) }
        const result = fitted.file
        if (sourceSelection.current !== selection) return
        const slug = (key: string) => key.replace('hd2d', '').toLowerCase()
        const names = max ? maxRows(rows) : atlas
          ? ATLAS_ROW_ORDER.slice(0, rows).map(([action, dir]) => `${slug(ACTIONS[action].key)}_${slug(DIRECTIONS[dir].key)}`)
          : layout === 'actions'
            ? ACTIONS.map(action => `${slug(action.key)}_${slug(DIRECTIONS[facing].key)}`)
            : (layout === 'fourDirections' ? CARDINAL_DIRECTIONS : DIRECTIONS).map(dir => `${slug(ACTIONS[animation].key)}_${slug(dir.key)}`)
        acceptSheet(result, gridColumns, names, max ? file : undefined, 'report' in fitted ? fitted.report : undefined)
        if (layout === 'max1') {
          ++sourceSelection.current
          setMaxSource(result)
          setSourceError(false)
        }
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
      {max && <HostedJobRecovery kind="max" canOpen={job => job.template === 'yitu-pro' || job.template === 'wushui-v2'}
        onOpenImage={async (file, job) => {
          const version = job.template === 'yitu-pro' ? 1 : 2
          if (!await importMaxSource(file, version)) throw Error(version === 1 ? copy.error : copy.errorMax2)
          setLayout(version === 1 ? 'max1' : 'max2')
        }} />}
      <MaxSessionBanner session={session} saving={!!maxSheet} onRestore={restoreSession} />

      <Flex gap={16} wrap="wrap" style={{ marginBottom: 16 }}>
        <Flex vertical gap={4}>
          <label htmlFor={`${id}-layout`}>{t('layout')}</label>
          <Select<SheetLayout>
            id={`${id}-layout`}
            value={layout}
            onChange={value => { ++sourceSelection.current; setSourceError(false); setLayout(value) }}
            options={[...LAYOUT_OPTIONS.map(({ value, key }) => ({ value, label: t(key) })), { value: 'npc2000', label: npc2000Copy[lang].name }, { value: 'max1', label: 'Max+1 (384×832)' }, { value: 'max2', label: 'Max+2 (640×896)' }]}
            style={{ minWidth: 170 }}
          />
        </Flex>
        {!atlas && !npc && (layout === 'actions' ? (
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
        {!atlas && !npc && (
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

      {max && <Flex vertical align="start" gap={8} style={{ marginBottom: 16 }}>
        <Typography.Text>{copy.info}</Typography.Text>
        <label htmlFor={`${id}-character`}>{copy.description}</label>
        <Input.TextArea id={`${id}-character`} value={character} onChange={event => {
          setCharacter(event.target.value)
          if (event.target.value.trim()) setRandomIdentity(false)
        }} />
        <Checkbox checked={randomIdentity} disabled={hasFixedIdentity} onChange={event => setRandomIdentity(event.target.checked)}>{copy.randomIdentity}</Checkbox>
        <Checkbox checked={noWeapons} onChange={event => setNoWeapons(event.target.checked)}>{copy.noWeapons}</Checkbox>
        <Checkbox checked={poseGuide} onChange={event => setPoseGuide(event.target.checked)}>{copy.poseGuide}</Checkbox>
        <Checkbox checked={solidBackground} onChange={e => setSolidBackground(e.target.checked)}>{npc2000Copy[lang].color}</Checkbox>
        {solidBackground && <input aria-label={npc2000Copy[lang].color} type="color" value={background} onChange={e => setBackground(e.target.value)} />}
        <Checkbox checked={autoClean} onChange={event => setAutoClean(event.target.checked)}>{copy.autoClean}</Checkbox>
        <Checkbox checked={limitPalette} onChange={event => setLimitPalette(event.target.checked)}>{copy.palette}</Checkbox>
        <Flex gap={8} wrap="wrap">
          {([1, 2] as const).map(version => <span key={version}>
            <Button onClick={() => maxInputs.current[version]?.click()}>{version === 1 ? copy.import : copy.importMax2}</Button>
            <input type="file" accept="image/png" hidden ref={element => { maxInputs.current[version] = element }} onChange={event => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void importMaxSource(file, version)
            }} />
          </span>)}
          <Button disabled={!maxSource} onClick={convertSheet}>{copy.convert}</Button>
        </Flex>
        {maxSource && <Typography.Text>{copy.source} · {maxSource.name}</Typography.Text>}
        {sourceError && <Alert type="error" title={sourceError === 2 ? copy.errorMax2 : copy.error} />}
      </Flex>}

      {atlas && !max && <Alert type="info" title={t('hd2dAtlasDraft')} style={{ marginBottom: 16 }} />}
      {!max && !npc && (
        <div style={{ marginBottom: 12 }}>
          <Checkbox checked={poseGuide} onChange={event => setPoseGuide(event.target.checked)}>{copy.poseGuide}</Checkbox>
        </div>
      )}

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
          {npc ? npc2000Copy[lang].limit : max ? copy.referenceLimit : t('hd2dReferenceNotice')}
        </Typography.Text>
        {referenceError && <Alert type="error" title={referenceError} />}
      </Flex>

      {max && <Hd2dMaxBatch references={references} checking={Object.values(checking).some(Boolean)} noWeapons={noWeapons} poseGuide={poseGuide} palette={limitPalette} background={solidBackground ? background : undefined} onReskin={onReskin} />}
      <div hidden={!npc} style={npc ? undefined : { display: 'none' }}><Npc2000 references={references} checking={Object.values(checking).some(Boolean)} onReskin={onReskin} /></div>
      <div hidden={npc} style={npc ? { display: 'none' } : undefined}>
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

      <Button type="primary" disabled={Object.values(checking).some(Boolean) || (max && !randomIdentity && !hasFixedIdentity)} onClick={generateSheet}>{t('hd2dGenerateSheet')}</Button>

      {sheet && displayed && (
        <section aria-labelledby={`${id}-frames`} style={{ marginTop: 24 }}>
          <Typography.Title id={`${id}-frames`} level={5}>{t('hd2dFrameExport')}</Typography.Title>
          <Flex gap={8} wrap="wrap" style={{ marginBottom: 10 }}>
            <Button type="primary" href={displayed.url} download={displayed.file.name}>{copy.download}</Button>
            {onReskin && <Button onClick={() => onReskin(sheet.rowNames[0] === 'row_01'
              ? maxResultHandoff(displayed.file, sheet.columns === 6 ? 'max1' : 'max2')
              : { file: displayed.file, kind: 'grid', grid: { columns: sheet.columns, rows: sheet.rows } })}>{RESKIN_LABEL[lang]}</Button>}
            {cutout && <Button onClick={() => {
              setCutout(undefined)
              if (sheet.rowNames[0] === 'row_01' && sheet.columns === 6) { ++sourceSelection.current; setMaxSource(alignment?.file ?? sheet.file) }
            }}>{{en:'Restore before cutout', zh:'恢复抠图前版本', ja:'切り抜き前に戻す'}[lang]}</Button>}
            {alignment && <Button href={sheet.url} download={sheet.file.name}>{copy.beforeAlignment}</Button>}
            {sheet.original && <Button href={sheet.original.url} download={sheet.original.name}>{copy.original}</Button>}
          </Flex>
          {cleanReport && sheet.rowNames[0] === 'row_01' && <div style={{ marginBottom: 10 }}><MaxCleanSummary report={cleanReport} /></div>}
          {sheet.rowNames[0] === 'row_01' && <MaxPoseAlignment key={`align-${sheet.version}`} file={sheet.file} columns={sheet.columns} rows={sheet.rows}
            onApply={file => {
              setCutout(undefined)
              setAlignment({ file, url: URL.createObjectURL(file) })
              if (sheet.columns === 6) { ++sourceSelection.current; setMaxSource(file) }
            }} />}
          <Hd2dCutout grid={{columns:sheet.columns, rows:sheet.rows}} key={alignment?.url ?? sheet.url} url={alignment?.url ?? sheet.url} background={background} onUseResult={file => {
            setCutout({file, url: URL.createObjectURL(file)})
            if (sheet.rowNames[0] === 'row_01' && sheet.columns === 6) { ++sourceSelection.current; setMaxSource(file) }
          }} />
          {sheet.rowNames[0] === 'row_01' && <MaxResultViewer key={`viewer-${sheet.version}`} items={[{ name: displayed.file.name, file: displayed.file }]}
            onReplace={(_, file) => showEdited(file)} onFineEdit={(_, file) => showEdited(file)} persistUndo />}
          {sheet.rowNames[0] === 'row_01'
            ? <MaxMotionExport key={sheet.version} file={displayed.file} url={displayed.url} columns={sheet.columns} rows={sheet.rowNames} />
            : <Hd2dGodotExport key={sheet.version} file={displayed.file} columns={sheet.columns} rows={sheet.rowNames} manifest />}
          <SpriteSheetTool key={displayed.url} initialSheet={{ ...sheet, file: displayed.file }} />
        </section>
      )}
      </div>
    </Card>
  )
}
