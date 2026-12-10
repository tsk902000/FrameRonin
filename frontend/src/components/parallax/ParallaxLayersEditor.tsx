import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Flex, Input, InputNumber, Select, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { fill } from '../../lib/customActions/copy'
import { PARALLAX_COPY } from '../../lib/parallax/copy'
import { SCENES, withCustomLayer, withExtraLayer } from '../../lib/parallax/scenes'
import { LAYER_KINDS, MAX_LABEL, MAX_LAYERS, MAX_PROMPT, MIN_RISE, type LayerKind, type LayerSpec } from '../../lib/parallax/types'
import { useRunDraft } from '../useRunDraft'

interface Props {
  /** Back to front. */
  layers: readonly LayerSpec[]
  onChange: (layers: LayerSpec[]) => void
  /** The scene picked in the list is to be used: it replaces the layers and brings its own screen colour. */
  onScene: (sceneId: string) => void
}

/**
 * The layers of a background, back to front: a scene preset fills them in, and each can be renamed, described,
 * retyped, moved, removed or joined by clouds, a foreground or a layer of one's own.
 */
export default function ParallaxLayersEditor({ layers, onChange, onScene }: Props) {
  const { lang } = useLanguage()
  const copy = PARALLAX_COPY[lang]
  const [scene, setScene] = useRunDraft('background:scene', SCENES[0]!.id)
  const full = layers.length >= MAX_LAYERS

  const move = (from: number, to: number) => {
    const next = [...layers]
    next.splice(to, 0, ...next.splice(from, 1))
    onChange(next)
  }

  return <Flex vertical gap={10}>
    <Flex gap={8} wrap align="center">
      <label>{copy.scene} <Select<string> aria-label={copy.scene} value={scene} onChange={setScene} showSearch optionFilterProp="label" style={{ minWidth: 180 }}
        options={SCENES.map(item => ({ value: item.id, label: item.names[lang] }))} /></label>
      <Button onClick={() => onScene(scene)}>{copy.useScene}</Button>
    </Flex>
    <Typography.Text type="secondary">{copy.sceneHint}</Typography.Text>
    <ol className="bg-layer-list" aria-label={copy.layers}>
      {layers.map((layer, index) => {
        const name = layer.label.trim() || fill(copy.newLayer, { n: index + 1 })
        const patch = (change: Partial<LayerSpec>) => onChange(layers.map((item, at) => at === index ? { ...item, ...change } : item))
        return <li key={layer.id} className="bg-layer" data-layer={layer.id}>
          <Flex gap={6} wrap align="center">
            {/* A renamed layer takes its export name from the new name. */}
            <Input aria-label={fill(copy.layerName, { n: index + 1 })} value={layer.label} maxLength={MAX_LABEL} style={{ width: 150 }}
              onChange={event => patch({ label: event.target.value, slug: '' })} />
            <Select<LayerKind> aria-label={fill(copy.layerKind, { name })} value={layer.kind} style={{ width: 130 }} onChange={kind => patch({ kind })}
              options={LAYER_KINDS.map(kind => ({ value: kind, label: copy.kinds[kind] }))} />
            {layer.kind === 'ground' && <label>{copy.rise} <InputNumber aria-label={fill(copy.layerRise, { name })} min={MIN_RISE * 100} max={100} step={5}
              precision={0} value={Math.round(layer.rise * 100)} style={{ width: 72 }} onChange={value => { if (value !== null) patch({ rise: value / 100 }) }} /></label>}
            <Flex gap={4} className="bg-layer-actions">
              <Button size="small" icon={<ArrowUpOutlined />} disabled={index === 0} aria-label={fill(copy.moveBack, { name })} title={fill(copy.moveBack, { name })}
                onClick={() => move(index, index - 1)} />
              <Button size="small" icon={<ArrowDownOutlined />} disabled={index === layers.length - 1} aria-label={fill(copy.moveFront, { name })}
                title={fill(copy.moveFront, { name })} onClick={() => move(index, index + 1)} />
              <Button size="small" danger icon={<DeleteOutlined />} aria-label={fill(copy.remove, { name })} title={fill(copy.remove, { name })}
                onClick={() => onChange(layers.filter((_, at) => at !== index))} />
            </Flex>
          </Flex>
          <Input.TextArea aria-label={fill(copy.layerPrompt, { name })} rows={2} maxLength={MAX_PROMPT} value={layer.prompt}
            onChange={event => patch({ prompt: event.target.value })} />
        </li>
      })}
    </ol>
    <Flex gap={8} wrap>
      <Button icon={<PlusOutlined />} disabled={full} onClick={() => onChange(withExtraLayer(layers, 'clouds', lang))}>{copy.addClouds}</Button>
      <Button icon={<PlusOutlined />} disabled={full} onClick={() => onChange(withExtraLayer(layers, 'front', lang))}>{copy.addFront}</Button>
      <Button icon={<PlusOutlined />} disabled={full} onClick={() => onChange(withCustomLayer(layers, fill(copy.newLayer, { n: layers.length + 1 })))}>{copy.addLayer}</Button>
    </Flex>
    <Typography.Text type="secondary">{full ? fill(copy.layerLimit, { n: MAX_LAYERS }) : copy.kindHint}</Typography.Text>
  </Flex>
}
