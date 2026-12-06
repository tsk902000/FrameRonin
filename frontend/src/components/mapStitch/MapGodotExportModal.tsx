import { useState } from 'react'
import { Alert, Button, Checkbox, Flex, Modal, Radio, Slider, Typography } from 'antd'
import { formatBytes } from '../../lib/mapStitchCore'
import { fill, type MapStitchCopy } from './copy'

const { Text } = Typography
/** Scaled export range: shrink to 10% or enlarge up to 200% (nearest-neighbour pixels). */
const MIN_SCALE_PERCENT = 10
const MAX_SCALE_PERCENT = 200

export interface GodotExportOptions {
  scale: number
  pixelCrisp: boolean
  characters: 'all' | 'one'
  /** Recovery export: skips raw copies and the black, white and surface layers, releasing each tile's canvases as it goes. */
  lean?: boolean
}

export interface GodotExportOutcome { spawnFound: boolean; bytes: number }

interface MapGodotExportModalProps {
  open: boolean
  copy: MapStitchCopy
  /** Error from a one-click export that failed, shown with the recovery options. */
  initialFailure?: string
  onClose: () => void
  onExport: (options: GodotExportOptions) => Promise<GodotExportOutcome>
}

export default function MapGodotExportModal({ open, copy, initialFailure, onClose, onExport }: MapGodotExportModalProps) {
  const [scaled, setScaled] = useState(false)
  const [scalePercent, setScalePercent] = useState(50)
  const [pixelCrisp, setPixelCrisp] = useState(true)
  const [characters, setCharacters] = useState<'all' | 'one'>('all')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState(initialFailure ?? '')
  const [reducePercent, setReducePercent] = useState(50)
  const [result, setResult] = useState<GodotExportOutcome | null>(null)

  async function run(options: GodotExportOptions) {
    setBusy(true)
    setResult(null)
    try {
      const outcome = await onExport(options)
      setFailure('')
      setResult(outcome)
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const exportNormal = () => run({ scale: scaled ? scalePercent / 100 : 1, pixelCrisp, characters })

  return (
    <Modal zIndex={2100} open={open} title={copy.godotTitle} onCancel={() => !busy && onClose()} closable={!busy} footer={null} mask={{ closable: false }}>
      <Flex vertical gap={12}>
        <Text type="secondary">{copy.godotHelp}</Text>
        <Checkbox checked={pixelCrisp} disabled={busy} onChange={event => setPixelCrisp(event.target.checked)}>{copy.pixelCrisp}</Checkbox>
        <Flex gap={12} align="center" wrap="wrap">
          <Checkbox checked={scaled} disabled={busy} onChange={event => setScaled(event.target.checked)}>{copy.scaledExport}</Checkbox>
          {scaled && <div style={{ minWidth: 200 }}>
            <Text>{fill(copy.scalePercent, { n: scalePercent })}</Text>
            <Slider aria-label={copy.scaledExport} min={MIN_SCALE_PERCENT} max={MAX_SCALE_PERCENT} step={5} value={scalePercent} disabled={busy} onChange={setScalePercent} />
            {scalePercent > 100 && <Text type="secondary">{copy.scaleEnlargeHint}</Text>}
          </div>}
        </Flex>
        <label>{copy.characters}{' '}
          <Radio.Group value={characters} disabled={busy} onChange={event => setCharacters(event.target.value)}>
            <Radio value="all">{copy.allCharacters}</Radio>
            <Radio value="one">{copy.oneCharacter}</Radio>
          </Radio.Group>
        </label>
        <Button type="primary" loading={busy} onClick={() => void exportNormal()}>{copy.exportGodot}</Button>
        {busy && <Text role="status">{copy.exporting}</Text>}
        {result && <Alert type="success" showIcon title={fill(copy.godotDone, { size: formatBytes(result.bytes) })} />}
        {result && !result.spawnFound && <Alert type="warning" showIcon title={copy.noSpawn} />}
        {failure && (
          <section className="map-godot-recovery" aria-label={copy.recoveryTitle}>
            <Alert type="error" showIcon title={copy.recoveryTitle} description={fill(copy.recoveryText, { error: failure })} />
            <Flex vertical gap={8}>
              <Button disabled={busy} onClick={() => void run({ scale: 1, pixelCrisp, characters: 'one', lean: true })}>{copy.forceOriginal}</Button>
              <Text type="secondary">{copy.forceHint}</Text>
              <Slider aria-label={fill(copy.reduceTo, { n: reducePercent })} min={10} max={90} step={5} value={reducePercent} disabled={busy} onChange={setReducePercent} />
              <Button disabled={busy} onClick={() => void run({ scale: reducePercent / 100, pixelCrisp, characters: 'one', lean: true })}>{fill(copy.reduceTo, { n: reducePercent })}</Button>
              <Text type="secondary">{copy.reduceHint}</Text>
            </Flex>
          </section>
        )}
      </Flex>
    </Modal>
  )
}
