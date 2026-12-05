import { useState, type ReactNode } from 'react'
import { Button, Flex, Input, InputNumber, Select, Slider, Typography } from 'antd'
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EyeInvisibleOutlined, EyeOutlined } from '@ant-design/icons'
import { layerDuration, MAX_LAYERS, type ComposerLayer, type ComposerSettings, type LayerEnding } from '../../lib/gifComposer/model'
import type { GifComposerCopy } from './gifComposerCopy'

export interface GifLayerPanelProps {
  copy: GifComposerCopy
  layers: ComposerLayer[]
  selectedId: string
  settings: ComposerSettings
  disabled: boolean
  onSelect: (id: string) => void
  onPatch: (id: string, patch: Partial<ComposerLayer>) => void
  onMove: (index: number, delta: number) => void
  onRemove: (id: string) => void
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 90px', minWidth: 0 }}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{label}</Typography.Text>
      {children}
    </label>
  )
}

interface NumberInputProps {
  label: string
  value: number
  min: number
  max: number
  precision?: number
  onValue: (value: number) => void
}

function NumberInput({ label, value, min, max, precision, onValue }: NumberInputProps) {
  return (
    <Field label={label}>
      <InputNumber aria-label={label} size="small" value={value} min={min} max={max} precision={precision}
        onChange={v => { if (typeof v === 'number' && v >= min && v <= max) onValue(v) }} style={{ width: '100%' }} />
    </Field>
  )
}

interface LayerEditorProps {
  copy: GifComposerCopy
  layer: ComposerLayer
  onPatch: (patch: Partial<ComposerLayer>) => void
}

function FrameOrder({ copy, layer, onPatch }: LayerEditorProps) {
  const [index, setIndex] = useState(0)
  const current = Math.min(index, layer.frames.length - 1)
  const swap = (delta: number) => {
    const frames = [...layer.frames]
    ;[frames[current], frames[current + delta]] = [frames[current + delta], frames[current]]
    onPatch({ frames })
    setIndex(current + delta)
  }
  const remove = () => {
    onPatch({ frames: layer.frames.filter((_, i) => i !== current) })
    setIndex(Math.max(0, current - 1))
  }
  return (
    <details>
      <summary>{copy.frameOrder(layer.frames.length)}</summary>
      <Flex vertical gap={6} style={{ marginTop: 6 }}>
        <Button size="small" onClick={() => onPatch({ frames: [...layer.frames].reverse() })}>{copy.reverse}</Button>
        <Flex gap={6} wrap="wrap" align="end">
          <NumberInput label={copy.frame} value={current + 1} min={1} max={layer.frames.length} precision={0} onValue={v => setIndex(v - 1)} />
          <NumberInput label={copy.delay} value={layer.frames[current].delay} min={10} max={60000} precision={0}
            onValue={delay => onPatch({ frames: layer.frames.map((frame, i) => (i === current ? { ...frame, delay } : frame)) })} />
        </Flex>
        <Typography.Text type="secondary" ellipsis style={{ fontSize: 12 }}>{layer.frames[current].name}</Typography.Text>
        <Flex gap={6} wrap="wrap">
          <Button size="small" disabled={current === 0} onClick={() => swap(-1)}>{copy.moveEarlier}</Button>
          <Button size="small" disabled={current === layer.frames.length - 1} onClick={() => swap(1)}>{copy.moveLater}</Button>
          <Button size="small" danger disabled={layer.frames.length === 1} onClick={remove}>{copy.removeFrame}</Button>
        </Flex>
      </Flex>
    </details>
  )
}

function LayerSettings({ copy, layer, settings, onPatch }: LayerEditorProps & { settings: ComposerSettings }) {
  const center = () => onPatch({
    x: Math.round((settings.width - layer.width * layer.scale) / 2),
    y: Math.round((settings.height - layer.height * layer.scale) / 2),
  })
  return (
    <section aria-label={copy.selected} style={{ borderTop: '1px solid var(--ant-color-border-secondary, #eee)', paddingTop: 10 }}>
      <Flex vertical gap={8}>
        <Typography.Text strong>{copy.selected}</Typography.Text>
        <Field label={copy.name}>
          <Input aria-label={copy.name} size="small" value={layer.name} maxLength={200} onChange={event => onPatch({ name: event.target.value })} />
        </Field>
        <Flex gap={6} wrap="wrap">
          <NumberInput label="X" value={layer.x} min={-8192} max={8192} precision={0} onValue={x => onPatch({ x })} />
          <NumberInput label="Y" value={layer.y} min={-8192} max={8192} precision={0} onValue={y => onPatch({ y })} />
          <NumberInput label={copy.scale} value={Math.round(layer.scale * 100)} min={1} max={1000} precision={0} onValue={v => onPatch({ scale: v / 100 })} />
          <NumberInput label={copy.rotation} value={layer.rotation} min={-360} max={360} onValue={rotation => onPatch({ rotation })} />
        </Flex>
        <Button size="small" block onClick={center}>{copy.center}</Button>
        <Field label={copy.opacity}>
          <Flex gap={8} align="center">
            <InputNumber aria-label={copy.opacity} size="small" min={0} max={100} precision={0} value={Math.round(layer.opacity * 100)}
              onChange={v => { if (typeof v === 'number') onPatch({ opacity: Math.min(1, Math.max(0, v / 100)) }) }} style={{ width: 72 }} />
            <Slider min={0} max={100} value={Math.round(layer.opacity * 100)} onChange={v => onPatch({ opacity: v / 100 })} style={{ flex: 1 }} />
          </Flex>
        </Field>
        <Flex gap={6} wrap="wrap">
          <NumberInput label={copy.speed} value={layer.speed} min={1} max={1000} precision={0} onValue={speed => onPatch({ speed })} />
          <NumberInput label={copy.start} value={layer.start} min={0} max={60000} precision={0} onValue={start => onPatch({ start })} />
        </Flex>
        <Field label={copy.ending}>
          <Select aria-label={copy.ending} size="small" value={layer.ending} onChange={(ending: LayerEnding) => onPatch({ ending })}
            options={[{ value: 'loop', label: copy.endLoop }, { value: 'hold', label: copy.endHold }, { value: 'hide', label: copy.endHide }]} />
        </Field>
        <FrameOrder key={layer.id} copy={copy} layer={layer} onPatch={onPatch} />
      </Flex>
    </section>
  )
}

export default function GifLayerPanel(props: GifLayerPanelProps) {
  const { copy, layers, selectedId, disabled } = props
  const selected = layers.find(layer => layer.id === selectedId)
  return (
    <aside aria-label={copy.layers} style={{ border: '1px solid var(--ant-color-border-secondary, #ddd)', borderRadius: 8, padding: 10 }}>
      <Flex vertical gap={8}>
        <Flex justify="space-between" align="baseline" wrap="wrap">
          <Typography.Text strong>{copy.layers}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.layersMeta(layers.length, MAX_LAYERS)}</Typography.Text>
        </Flex>
        {!layers.length && <Typography.Text type="secondary">{copy.layersEmpty}</Typography.Text>}
        {layers.map((layer, i) => (
          <Flex key={layer.id} gap={4} align="center" style={{ padding: 4, borderRadius: 6, background: layer.id === selectedId ? 'rgba(181,82,51,0.12)' : undefined }}>
            <button type="button" disabled={disabled} aria-pressed={layer.id === selectedId} onClick={() => props.onSelect(layer.id)}
              style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 0, cursor: 'pointer', padding: 2 }}>
              <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{layer.name}</strong>
              <small>{copy.layerMeta(layer.frames.length, (layerDuration(layer) / 1000).toFixed(2))}</small>
            </button>
            <Button size="small" aria-label={copy.toggle(layer.name)} aria-pressed={layer.visible} icon={layer.visible ? <EyeOutlined /> : <EyeInvisibleOutlined />}
              disabled={disabled} onClick={() => props.onPatch(layer.id, { visible: !layer.visible })} />
            <Button size="small" aria-label={copy.moveUp(layer.name)} icon={<ArrowUpOutlined />} disabled={disabled || i === 0} onClick={() => props.onMove(i, -1)} />
            <Button size="small" aria-label={copy.moveDown(layer.name)} icon={<ArrowDownOutlined />} disabled={disabled || i === layers.length - 1} onClick={() => props.onMove(i, 1)} />
            <Button size="small" danger aria-label={copy.remove(layer.name)} icon={<DeleteOutlined />} disabled={disabled} onClick={() => props.onRemove(layer.id)} />
          </Flex>
        ))}
        {selected && <LayerSettings copy={copy} layer={selected} settings={props.settings} onPatch={patch => props.onPatch(selected.id, patch)} />}
      </Flex>
    </aside>
  )
}
