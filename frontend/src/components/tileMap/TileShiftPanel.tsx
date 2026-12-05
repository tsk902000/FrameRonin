import { useEffect, useRef, useState } from 'react'
import { DownloadOutlined, UploadOutlined } from '@ant-design/icons'
import { App, Button, Flex, InputNumber, Tag, Typography } from 'antd'
import { imagePixels } from '../../lib/tileBake'
import { readTileAtlas } from '../../lib/tileMapProject'
import {
  applyShiftRecipe, hostedShiftRecipe, invertShiftRecipe, isCyclicStep, isHostedShiftRecipe, parseShiftRecipe, shiftedSize, tile15Recipe,
  TILE_SHIFT_FORMAT, type RgbaImage, type ShiftRecipe, type ShiftStep,
} from '../../lib/tileShift'
import { PickPngButton } from './TileSourcesPanel'
import { useTileModelText } from './tileModelText'

const MAX_RECIPE_BYTES = 64 * 1024

interface TileShiftPanelProps {
  tileWidth: number
  tileHeight: number
  onDownload: (blob: Blob, name: string) => void
  onUseAtlas: (file: File, tileWidth: number, tileHeight: number) => void
}

interface Sheet {
  name: string
  image: RgbaImage
}

interface ConvertedSheet {
  file: File
  url: string
  recipe: ShiftRecipe
}

async function pngFile(image: RgbaImage, name: string): Promise<File> {
  const canvas = new OffscreenCanvas(image.width, image.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE')
  ctx.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0)
  return new File([await canvas.convertToBlob({ type: 'image/png' })], name, { type: 'image/png' })
}

async function readSheet(file: File): Promise<Sheet> {
  const bitmap = await readTileAtlas(file)
  try {
    const pixels = imagePixels(bitmap)
    return { name: file.name, image: { width: pixels.width, height: pixels.height, data: pixels.data } }
  } finally {
    bitmap.close()
  }
}

/** A recipe file of this tool, or a hosted v4.0 recipe whose conversion produced `converted`. */
async function readRecipe(file: File, converted: RgbaImage, tile: { tileWidth: number; tileHeight: number }): Promise<ShiftRecipe> {
  if (file.size > MAX_RECIPE_BYTES) throw new Error('INVALID_SHIFT_RECIPE')
  const value: unknown = JSON.parse(await file.text())
  return isHostedShiftRecipe(value) ? hostedShiftRecipe(value, converted, tile) : parseShiftRecipe(value)
}

interface ImageSize {
  width: number
  height: number
}

interface StepFieldsProps {
  step: ShiftStep
  /** Size of the image this step receives (earlier cuts of a band grow it); unknown before a sheet is chosen. */
  input?: ImageSize
  amountLabel: string
  bandLabel: string
  onChange: (step: ShiftStep) => void
}

/** Size each step receives when the recipe runs on `image`; after a step that does not fit, the last known size. */
function stepInputs(steps: readonly ShiftStep[], image?: ImageSize): (ImageSize | undefined)[] {
  let size = image
  return steps.map(step => {
    const input = size
    size = input && (shiftedSize(input, step) ?? input)
    return input
  })
}

function StepFields({ step, input, amountLabel, bandLabel, onChange }: StepFieldsProps) {
  const text = useTileModelText()
  const span = input ? (step.axis === 'x' ? input.width : input.height) : 4096
  const bandMax = input ? (step.axis === 'x' ? input.height : input.width) : 4096
  const number = (value: number | null) => typeof value === 'number' ? Math.round(value) : undefined
  return (
    <Flex gap={8} wrap="wrap" align="end">
      <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
        {amountLabel}
        <InputNumber size="small" aria-label={amountLabel} min={-span} max={span} value={step.amount}
          onChange={value => { const amount = number(value); if (amount !== undefined) onChange({ ...step, amount }) }} />
      </label>
      <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
        {bandLabel}
        <InputNumber size="small" aria-label={bandLabel} min={1} max={bandMax} value={step.band}
          onChange={value => { const band = number(value); if (band !== undefined) onChange({ ...step, band }) }} />
      </label>
      {input && <Tag>{isCyclicStep(step, input) ? text('cyclic') : text('cutSplice')}</Tag>}
    </Flex>
  )
}

/** Wall Tile15 ↔ Tile16 converter: half-tile cyclic shifts or band cut-and-splice, with a reversible recipe JSON (hosted v4.0 recipes revert too). */
export default function TileShiftPanel({ tileWidth, tileHeight, onDownload, onUseAtlas }: TileShiftPanelProps) {
  const text = useTileModelText()
  const { message } = App.useApp()
  const [sheet, setSheet] = useState<Sheet>()
  const [size, setSize] = useState({ tileWidth, tileHeight })
  const [recipe, setRecipe] = useState<ShiftRecipe>()
  const [result, setResult] = useState<ConvertedSheet>()
  const recipeInput = useRef<HTMLInputElement>(null)
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url) }, [result])

  const preset = (forward: boolean, image = sheet?.image, tiles = size) => {
    if (!image) return
    const base = tile15Recipe(image.width, image.height, tiles.tileWidth, tiles.tileHeight)
    setRecipe(forward ? base : invertShiftRecipe(base))
  }

  async function choose(file: File) {
    try {
      const next = await readSheet(file)
      setSheet(next)
      setResult(undefined)
      preset(true, next.image)
    } catch {
      void message.error(text('invalidImage'))
    }
  }

  async function run(applied: ShiftRecipe) {
    if (!sheet) return
    try {
      const image = applyShiftRecipe(sheet.image, applied)
      const name = sheet.name.replace(/\.[^.]*$/, '') + (applied.mode === 'tile16-to-tile15' ? '-tile15.png' : '-tile16.png')
      const file = await pngFile(image, name)
      setResult({ file, url: URL.createObjectURL(file), recipe: applied })
      void message.success(text('converted', { steps: applied.steps.length }))
    } catch {
      void message.error(text('invalidRecipe'))
    }
  }

  async function revert(file: File) {
    if (!sheet) return
    try {
      await run(invertShiftRecipe(await readRecipe(file, sheet.image, size)))
    } catch {
      void message.error(text('invalidRecipe'))
    }
  }

  const steps = recipe?.steps ?? []
  const inputs = stepInputs(steps, sheet?.image)
  const setStep = (index: number, step: ShiftStep) => recipe && setRecipe({ ...recipe, mode: 'custom', steps: steps.map((s, i) => i === index ? step : s) })
  return (
    <Flex vertical gap={6} role="region" aria-label={text('shift')}>
      <Typography.Text type="secondary">{text('shiftHint')}</Typography.Text>
      <PickPngButton label={text('shiftChoose')} icon={<UploadOutlined />} disabled={false} onFile={file => void choose(file)} />
      {sheet && <Typography.Text type="secondary">{sheet.name} · {sheet.image.width} × {sheet.image.height}</Typography.Text>}
      <Flex gap={8} wrap="wrap" align="end">
        {(['tileWidth', 'tileHeight'] as const).map(key => (
          <label key={key} style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
            {text(key)}
            <InputNumber size="small" aria-label={text(key)} min={2} max={256} value={size[key]}
              onChange={value => typeof value === 'number' && setSize(current => ({ ...current, [key]: Math.round(value) }))} />
          </label>
        ))}
        <Button size="small" disabled={!sheet} onClick={() => preset(true)}>{text('preset15')}</Button>
        <Button size="small" disabled={!sheet} onClick={() => preset(false)}>{text('preset16')}</Button>
      </Flex>
      {steps.map((step, index) => (
        <StepFields key={index} step={step} input={inputs[index]} onChange={next => setStep(index, next)}
          amountLabel={step.axis === 'x' ? text('cutLeft') : text('cutBottom')} bandLabel={step.axis === 'x' ? text('rowsFromTop') : text('columnsFromLeft')} />
      ))}
      <Flex gap={6} wrap="wrap">
        <Button size="small" type="primary" disabled={!sheet || !recipe} onClick={() => recipe && void run(recipe)}>{text('convert')}</Button>
        <Button size="small" disabled={!sheet} onClick={() => recipeInput.current?.click()}>{text('revert')}</Button>
        <input ref={recipeInput} type="file" hidden aria-label={text('revert')} accept=".json,application/json" onChange={event => {
          const file = event.currentTarget.files?.[0]
          if (file) void revert(file)
          event.currentTarget.value = ''
        }} />
      </Flex>
      {result && <ShiftResult result={result} onDownload={onDownload} onUseAtlas={file => onUseAtlas(file, size.tileWidth, size.tileHeight)} />}
    </Flex>
  )
}

interface ShiftResultProps {
  result: ConvertedSheet
  onDownload: (blob: Blob, name: string) => void
  onUseAtlas: (file: File) => void
}

/** Preview of a converted sheet with its PNG and recipe downloads. */
function ShiftResult({ result, onDownload, onUseAtlas }: ShiftResultProps) {
  const text = useTileModelText()
  const recipe = () => new Blob([JSON.stringify({ ...result.recipe, format: TILE_SHIFT_FORMAT }, null, 2)], { type: 'application/json' })
  return (
    <Flex vertical gap={6}>
      <img src={result.url} alt={result.file.name} style={{ maxWidth: '100%', imageRendering: 'pixelated', alignSelf: 'start' }} />
      <Flex gap={6} wrap="wrap">
        <Button size="small" icon={<DownloadOutlined />} onClick={() => onDownload(result.file, result.file.name)}>{text('downloadPng')}</Button>
        <Button size="small" icon={<DownloadOutlined />} onClick={() => onDownload(recipe(), result.file.name.replace(/\.png$/, '') + '.shift.json')}>
          {text('downloadRecipe')}
        </Button>
        <Button size="small" onClick={() => onUseAtlas(result.file)}>{text('useAsAtlas')}</Button>
      </Flex>
    </Flex>
  )
}
