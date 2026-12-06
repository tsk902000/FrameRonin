import { useRef, useState, type ChangeEvent } from 'react'
import { DeleteOutlined, PlusOutlined, UndoOutlined } from '@ant-design/icons'
import { Alert, Button, Flex, Input, Modal, Radio, Slider, Typography } from 'antd'
import type { Lang } from '../../i18n/locales'
import { decodeBoundedRaster } from '../../lib/rasterDimensions'
import {
  EMPTY_LAYOUT_GUIDE,
  LAYOUT_COLORS,
  LAYOUT_TOOLS,
  MAX_BRUSH_WIDTH,
  MAX_ELEMENT_BYTES,
  MAX_ELEMENT_SIZE,
  MAX_LAYOUT_ELEMENTS,
  MAX_LAYOUT_STROKES,
  MIN_BRUSH_WIDTH,
  MIN_ELEMENT_SIZE,
  isLayoutGuideEmpty,
  type LayoutColorId,
  type LayoutElement,
  type LayoutGuide,
  type LayoutTool,
  type NormPoint,
} from '../../lib/mapLayoutGuide'
import { fill } from './copy'
import LayoutCanvas from './LayoutCanvas'
import { planningCopy } from './planningCopy'
import './mapLayout.css'

const { Text } = Typography
const MAX_HISTORY = 50
const MAX_ELEMENT_PIXELS = 32_000_000
const ELEMENT_TYPES = ['image/png', 'image/jpeg', 'image/webp']

export interface MapLayoutPlannerProps {
  lang: Lang
  phase: 'first' | 'expansion'
  /** Shown in the expansion title. */
  tileKey?: string
  /** Canvas width / height. */
  aspect: number
  /** Optional picture under the sketch, e.g. the tile's overlap template. */
  background?: string | null
  initial: LayoutGuide | null
  onCancel: () => void
  /** Called with null when the guide was cleared. */
  onDone: (guide: LayoutGuide | null) => void
}

async function loadElement(file: File): Promise<LayoutElement> {
  if (!ELEMENT_TYPES.includes(file.type) || file.size > MAX_ELEMENT_BYTES) throw new Error('bad image')
  const bitmap = await decodeBoundedRaster(file, MAX_ELEMENT_BYTES, MAX_ELEMENT_PIXELS)
  const aspect = bitmap.width / Math.max(1, bitmap.height)
  bitmap.close()
  const id = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${file.name}-${file.size}-${file.lastModified}`
  return { id, file, aspect, center: { x: 0.5, y: 0.5 }, sizePercent: 25 }
}

function ColorLegend({ lang, guide, colorId, onColor, onLabel }: {
  lang: Lang; guide: LayoutGuide; colorId: LayoutColorId; onColor: (id: LayoutColorId) => void; onLabel: (id: LayoutColorId, text: string) => void
}) {
  const copy = planningCopy[lang]
  return (
    <div className="map-layout-legend">
      {LAYOUT_COLORS.map(item => (
        <div key={item.id} className="map-layout-legend-row">
          <Radio checked={colorId === item.id} onChange={() => onColor(item.id)}>
            <span className="map-layout-swatch" style={{ background: item.color }} />{copy.colors[item.id]}
          </Radio>
          <Input size="small" maxLength={40} aria-label={fill(copy.colorMeaning, { color: copy.colors[item.id] })} placeholder={copy.colors[item.id]}
            value={guide.labels[item.id] ?? ''} onChange={event => onLabel(item.id, event.target.value)} />
        </div>
      ))}
    </div>
  )
}

/** Sketch roads, rivers and zones, or place pictures, to steer the first map or a new tile. */
export default function MapLayoutPlanner(props: MapLayoutPlannerProps) {
  const copy = planningCopy[props.lang]
  const [guide, setGuide] = useState<LayoutGuide>(props.initial ?? EMPTY_LAYOUT_GUIDE)
  const [history, setHistory] = useState<LayoutGuide[]>([])
  const [tool, setTool] = useState<LayoutTool>(props.initial?.elements.length ? 'element' : 'brush')
  const [colorId, setColorId] = useState<LayoutColorId>('road')
  const [width, setWidth] = useState(3)
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const selectedElement = guide.elements.find(element => element.id === selected) ?? null

  const commit = (next: LayoutGuide) => {
    setHistory(previous => [...previous, guide].slice(-MAX_HISTORY))
    setGuide(next)
  }
  const undo = () => {
    const previous = history[history.length - 1]
    if (!previous) return
    setHistory(history.slice(0, -1))
    setGuide(previous)
  }
  const moveElement = (id: string, center: NormPoint) => setGuide(current => ({
    ...current, elements: current.elements.map(element => (element.id === id ? { ...element, center } : element)),
  }))
  const resizeElement = (sizePercent: number) => {
    if (!selected) return
    setGuide(current => ({ ...current, elements: current.elements.map(element => (element.id === selected ? { ...element, sizePercent } : element)) }))
  }
  const removeElement = () => {
    if (!selected) return
    commit({ ...guide, elements: guide.elements.filter(element => element.id !== selected) })
    setSelected(null)
  }

  const addElements = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])]
    event.currentTarget.value = ''
    const room = MAX_LAYOUT_ELEMENTS - guide.elements.length
    if (files.length > room) setError(fill(copy.elementLimit, { n: MAX_LAYOUT_ELEMENTS }))
    const added: LayoutElement[] = []
    for (const file of files.slice(0, Math.max(0, room))) {
      try {
        added.push(await loadElement(file))
      } catch {
        setError(copy.badImage)
      }
    }
    if (!added.length) return
    commit({ ...guide, elements: [...guide.elements, ...added] })
    setSelected(added[added.length - 1].id)
    setTool('element')
  }

  const title = props.phase === 'first' ? copy.firstTitle : fill(copy.expansionTitle, { key: props.tileKey ?? '' })
  const footer = (
    <Flex justify="space-between" wrap="wrap" gap={8}>
      <Text type="secondary">{fill(copy.summary, { strokes: guide.strokes.length, elements: guide.elements.length })}</Text>
      <Flex gap={8}>
        <Button onClick={props.onCancel}>{copy.cancel}</Button>
        <Button type="primary" onClick={() => props.onDone(isLayoutGuideEmpty(guide) ? null : guide)}>{copy.done}</Button>
      </Flex>
    </Flex>
  )
  return (
    <Modal open zIndex={2300} width={980} title={title} onCancel={props.onCancel} footer={footer} mask={{ closable: false }} keyboard={false}>
      <Flex vertical gap={10} className="map-layout-planner">
        <Text type="secondary">{props.phase === 'first' ? copy.firstIntro : copy.expansionIntro}</Text>
        <Radio.Group value={tool} onChange={event => setTool(event.target.value)} optionType="button" buttonStyle="solid" size="small"
          options={LAYOUT_TOOLS.map(value => ({ value, label: copy.tool[value] }))} />
        <Text type="secondary">{copy.toolHint[tool]}</Text>
        <div className="map-layout-body">
          <LayoutCanvas label={copy.canvas} aspect={props.aspect} background={props.background} guide={guide} tool={tool} colorId={colorId}
            widthPercent={width} selectedElement={selected} onSelectElement={setSelected}
            onAddStroke={stroke => guide.strokes.length < MAX_LAYOUT_STROKES && commit({ ...guide, strokes: [...guide.strokes, stroke] })}
            onMoveElement={moveElement} />
          <Flex vertical gap={10} className="map-layout-side">
            <ColorLegend lang={props.lang} guide={guide} colorId={colorId} onColor={setColorId}
              onLabel={(id, text) => setGuide(current => ({ ...current, labels: { ...current.labels, [id]: text } }))} />
            <label>{fill(copy.width, { n: width })}
              <Slider min={MIN_BRUSH_WIDTH} max={MAX_BRUSH_WIDTH} step={0.5} value={width} onChange={setWidth} aria-label={fill(copy.width, { n: width })} />
            </label>
            <input ref={fileRef} type="file" accept={ELEMENT_TYPES.join(',')} multiple hidden aria-label={copy.addElement} onChange={event => void addElements(event)} />
            <Button icon={<PlusOutlined />} disabled={guide.elements.length >= MAX_LAYOUT_ELEMENTS} onClick={() => fileRef.current?.click()}>{copy.addElement}</Button>
            <Text type="secondary">{fill(copy.elementLimit, { n: MAX_LAYOUT_ELEMENTS })}</Text>
            {selectedElement && <>
              <label>{fill(copy.elementSize, { n: selectedElement.sizePercent })}
                <Slider min={MIN_ELEMENT_SIZE} max={MAX_ELEMENT_SIZE} value={selectedElement.sizePercent} onChange={resizeElement}
                  aria-label={fill(copy.elementSize, { n: selectedElement.sizePercent })} />
              </label>
              <Button danger icon={<DeleteOutlined />} onClick={removeElement}>{copy.removeElement}</Button>
            </>}
            <Flex gap={8}>
              <Button icon={<UndoOutlined />} disabled={!history.length} onClick={undo}>{copy.undo}</Button>
              <Button danger disabled={isLayoutGuideEmpty(guide)} onClick={() => { commit({ ...EMPTY_LAYOUT_GUIDE, labels: guide.labels }); setSelected(null) }}>{copy.clear}</Button>
            </Flex>
          </Flex>
        </div>
        {error && <Alert type="warning" showIcon closable title={error} onClose={() => setError('')} />}
      </Flex>
    </Modal>
  )
}
