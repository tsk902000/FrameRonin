import { useState } from 'react'
import { Alert, Button, Checkbox, Flex, Modal, Slider, Typography } from 'antd'
import { formatBytes } from '../../lib/mapStitchCore'
import { opaqueLayers, type StitchLayer } from '../../lib/mapTileLayers'
import { fill, type MapStitchCopy } from './copy'

const { Text } = Typography

export interface JpgOutcome { count: number; saved: number }

interface MapJpgModalProps {
  open: boolean
  copy: MapStitchCopy
  onClose: () => void
  onConvert: (layers: StitchLayer[], quality: number) => Promise<JpgOutcome>
}

export function MapJpgModal({ open, copy, onClose, onConvert }: MapJpgModalProps) {
  const [layers, setLayers] = useState<StitchLayer[]>(['overall'])
  const [quality, setQuality] = useState(85)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null)

  async function convert() {
    if (!layers.length) {
      setNotice({ type: 'info', text: copy.jpgChoose })
      return
    }
    setBusy(true)
    try {
      const outcome = await onConvert(layers, quality)
      setNotice(outcome.count
        ? { type: 'success', text: fill(copy.jpgDone, { n: outcome.count, saved: formatBytes(Math.max(0, outcome.saved)) }) }
        : { type: 'info', text: copy.jpgNone })
    } catch (error) {
      setNotice({ type: 'error', text: error instanceof Error ? error.message : String(error) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal zIndex={2100} open={open} title={copy.jpgTitle} onCancel={() => !busy && onClose()} closable={!busy} footer={null}>
      <Flex vertical gap={12}>
        <Checkbox.Group value={layers} disabled={busy} onChange={value => setLayers(value as StitchLayer[])}
          options={opaqueLayers.map(layer => ({ value: layer, label: copy.layer[layer] }))} />
        <div>
          <Text>{fill(copy.jpgQuality, { n: quality })}</Text>
          <Slider min={1} max={100} value={quality} disabled={busy} onChange={setQuality} />
        </div>
        <Text type="secondary">{copy.jpgHint}</Text>
        <Button type="primary" loading={busy} onClick={() => void convert()}>{copy.jpgStart}</Button>
        {notice && <Alert type={notice.type} showIcon title={notice.text} />}
      </Flex>
    </Modal>
  )
}

export function MapHelpModal({ open, copy, onClose }: { open: boolean; copy: MapStitchCopy; onClose: () => void }) {
  return (
    <Modal zIndex={2100} open={open} title={copy.helpTitle} onCancel={onClose} footer={null}>
      <ol className="map-help-steps">
        {copy.helpSteps.map(step => <li key={step}>{step}</li>)}
      </ol>
    </Modal>
  )
}
