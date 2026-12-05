import { useState } from 'react'
import { Button, Flex, Modal } from 'antd'
import { useLanguage } from '../../i18n/context'
import { canvasText } from '../../i18n/freeImageCanvas'
import { asFile, edgeNames, processCard, zeroEdges, type NodeKind } from '../../lib/freeImageCanvas'
import type { CardDialogProps } from './CardDialogs'

const chainNodes = ['crop', 'padExpand', 'resize', 'perfectPixel', 'colorQuantize', 'matteContiguous', 'matteGlobal', 'matteRegion', 'evenSplitStrip', 'mergeStrip', 'pngToJpg', 'toPng'] as const
type MatteKind = 'matteContiguous' | 'matteGlobal' | 'matteRegion'

function useChainSettings(card: CardDialogProps['card']) {
  const [nodes, setNodes] = useState<NodeKind[]>([])
  const [margin, setMargin] = useState(0)
  const [crop, setCrop] = useState(zeroEdges)
  const [region, setRegion] = useState({ x: 0, y: 0, w: card.width, h: card.height })
  const [padding, setPadding] = useState(zeroEdges)
  const [extra, setExtra] = useState({ splitCols: 4, splitRows: 4, mergeCols: 4, frameCount: 16, quality: 85 })
  const [width, setWidth] = useState(card.width)
  const [height, setHeight] = useState(card.height)
  const [colors, setColors] = useState(16)
  const [matte, setMatte] = useState<Record<MatteKind, { tolerance: number; feather: number }>>({
    matteContiguous: { tolerance: 24, feather: 0 }, matteGlobal: { tolerance: 24, feather: 0 }, matteRegion: { tolerance: 24, feather: 0 },
  })
  return { nodes, setNodes, margin, setMargin, crop, setCrop, region, setRegion, padding, setPadding, extra, setExtra, width, setWidth, height, setHeight, colors, setColors, matte, setMatte }
}

/** The ordered processing chain (crop, resize, matte, …) that turns a card into a new branch card. */
export default function ProcessDialog({ card, busy, error, onClose, onProduce }: CardDialogProps) {
  const { lang } = useLanguage()
  const tr = (key: Parameters<typeof canvasText>[1]) => canvasText(lang, key)
  const s = useChainSettings(card)
  const { nodes } = s
  const options = { margin: s.margin, crop: s.crop, padding: s.padding, region: s.region, ...s.extra, width: s.width, height: s.height, colors: s.colors, matte: s.matte, tolerance: 24 }
  return <Modal open title={tr('dialog')} okText={tr('run')} cancelText={tr('cancel')} zIndex={1100}
    okButtonProps={{ disabled: !nodes.length }} confirmLoading={busy} onCancel={() => { if (!busy) onClose() }}
    onOk={() => onProduce(async () => [asFile(await processCard(card, nodes, options))])}>
    <Flex vertical gap={10}>
      <img src={card.data} alt={card.name} style={{ height: 100, objectFit: 'contain' }} />
      <strong>{card.name}</strong>
      <Flex gap={8} wrap>{chainNodes.map(n => <Button key={n} aria-pressed={nodes.includes(n)}
        onClick={() => s.setNodes(old => old.includes(n) ? old.filter(v => v !== n) : [...old, n])}>{tr(n)}</Button>)}</Flex>
      <div>{nodes.map(tr).join(' → ')}</div>
      {nodes.includes('colorQuantize') && <label>{tr('colors')} <input type="number" min={2} max={256} value={Number.isNaN(s.colors) ? '' : s.colors} onChange={e => s.setColors(e.target.valueAsNumber)} /></label>}
      {(['matteContiguous', 'matteGlobal', 'matteRegion'] as const).filter(n => nodes.includes(n)).map(n =>
        <Flex gap={8} key={n} wrap>{(['tolerance', 'feather'] as const).map(key => <label key={key}>{tr(n)} · {tr(key)} <input type="number"
          min={0} max={key === 'tolerance' ? 255 : 100} value={s.matte[n][key]}
          onChange={e => { const value = Number(e.target.value); s.setMatte(old => ({ ...old, [n]: { ...old[n], [key]: value } })) }} /></label>)}</Flex>)}
      {nodes.includes('matteRegion') && <Flex gap={8} wrap>{(['x', 'y', 'w', 'h'] as const).map(key =>
        <label key={key}>{tr('matteRegion')} · {key.toUpperCase()} <input type="number" min={key === 'w' || key === 'h' ? 1 : 0} value={s.region[key]}
          onChange={e => s.setRegion(old => ({ ...old, [key]: Number(e.target.value) }))} /></label>)}</Flex>}
      {nodes.includes('crop') && <label>{tr('margin')} <input type="number" min={0} value={Number.isNaN(s.margin) ? '' : s.margin} onChange={e => { const v = e.target.valueAsNumber; s.setMargin(v); s.setCrop({ left: v, right: v, top: v, bottom: v }) }} /></label>}
      {(['crop', 'padExpand'] as const).filter(n => nodes.includes(n)).map(n => <Flex key={n} gap={8} wrap>
        {edgeNames.map(edge => <label key={edge}>{tr(n)} · {tr(edge)} <input type="number" min={0}
          value={(n === 'crop' ? s.crop : s.padding)[edge]} onChange={e => {
            const v = Number(e.target.value)
            const update = n === 'crop' ? s.setCrop : s.setPadding
            update(old => ({ ...old, [edge]: v }))
          }} /></label>)}</Flex>)}
      {(Object.keys(s.extra) as (keyof typeof s.extra)[]).filter(key => key === 'quality' ? nodes.includes('pngToJpg') : key.startsWith('split') ? nodes.includes('evenSplitStrip') : nodes.includes('mergeStrip'))
        .map(key => <label key={key}>{tr(key)} <input type="number" value={s.extra[key]} min={1}
          onChange={e => s.setExtra(old => ({ ...old, [key]: Number(e.target.value) }))} /></label>)}
      {nodes.includes('resize') && <><label>{tr('width')} <input type="number" min={1} value={Number.isNaN(s.width) ? '' : s.width} onChange={e => s.setWidth(e.target.valueAsNumber)} /></label>
        <label>{tr('height')} <input type="number" min={1} value={Number.isNaN(s.height) ? '' : s.height} onChange={e => s.setHeight(e.target.valueAsNumber)} /></label></>}
      {error && <div role="alert">{tr('failed')} · {error}</div>}
    </Flex>
  </Modal>
}
