import { useEffect, useState } from 'react'
import { Button, Flex, Modal, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { langIndex } from '../../i18n/freeImagePresets'
import type { ImageCard } from '../../lib/freeImageCanvas'
import { alphaBinarizeCard, runCardNode, splitCard, splitProblem } from '../../lib/freeImageCardOps'
import { cardNodeSpecs, clampParam, nodeParamLabels, type CardNodeSpec } from '../../lib/freeImageNodes'
import { useCardText } from './useCardText'

export interface CardDialogProps {
  card: ImageCard
  busy: boolean
  error: string
  onClose: () => void
  /** Runs a card operation; its files become new cards branching from `card`. */
  onProduce: (produce: () => Promise<File[]>) => void
}

export function DialogError({ error }: { error: string }) {
  return error ? <div role="alert">{error}</div> : null
}

export function SplitDialog({ card, busy, error, onClose, onProduce }: CardDialogProps) {
  const ct = useCardText()
  const [rows, setRows] = useState(2)
  const [cols, setCols] = useState(2)
  const problem = splitProblem(card.width, card.height, rows, cols)
  return <Modal open title={ct('splitTitle')} okText={ct('splitRun')} zIndex={1100}
    okButtonProps={{ disabled: !!problem }} confirmLoading={busy} onCancel={() => { if (!busy) onClose() }}
    onOk={() => onProduce(() => splitCard(card, rows, cols))}>
    <Flex vertical gap={10}>
      <Typography.Text type="secondary">{ct('splitHint')}</Typography.Text>
      <Flex gap={12} wrap>
        <label>{ct('rows')} <input type="number" min={1} max={100} value={Number.isNaN(rows) ? '' : rows} onChange={e => setRows(e.target.valueAsNumber)} /></label>
        <label>{ct('cols')} <input type="number" min={1} max={100} value={Number.isNaN(cols) ? '' : cols} onChange={e => setCols(e.target.valueAsNumber)} /></label>
      </Flex>
      <Typography.Text>{card.width} × {card.height} → {Number.isFinite(rows * cols) ? rows * cols : 0} {ct('pieces')}</Typography.Text>
      {problem && <Typography.Text type="danger">{ct('splitInvalid')}</Typography.Text>}
      <DialogError error={error} />
    </Flex>
  </Modal>
}

export function AlphaDialog({ card, busy, error, onClose, onProduce }: CardDialogProps) {
  const ct = useCardText()
  const [threshold, setThreshold] = useState(128)
  const valid = Number.isInteger(threshold) && threshold >= 1 && threshold <= 255
  return <Modal open title={ct('alpha')} okText={ct('run')} okButtonProps={{ disabled: !valid }} confirmLoading={busy} zIndex={1100}
    onCancel={() => { if (!busy) onClose() }} onOk={() => onProduce(async () => [await alphaBinarizeCard(card, threshold)])}>
    <Flex vertical gap={10}>
      <Typography.Text type="secondary">{ct('alphaHint')}</Typography.Text>
      <label>{ct('alphaThreshold')} <input type="number" min={1} max={255} value={Number.isNaN(threshold) ? '' : threshold} onChange={e => setThreshold(e.target.valueAsNumber)} /></label>
      <DialogError error={error} />
    </Flex>
  </Modal>
}

type Palette = Readonly<Record<string, Readonly<Record<string, number>>>>

function defaultsFor(spec: CardNodeSpec, palette: Palette | null): Record<string, number> {
  const base = palette?.[spec.type] ?? {}
  return Object.fromEntries(spec.params.map(param => [param.key, clampParam(param, base[param.key] ?? param.min)]))
}

export function NodeDialog({ card, busy, error, onClose, onProduce }: CardDialogProps) {
  const ct = useCardText()
  const { lang } = useLanguage()
  const index = langIndex(lang)
  const [spec, setSpec] = useState<CardNodeSpec>(cardNodeSpecs[0])
  const [palette, setPalette] = useState<Palette | null>(null)
  const [values, setValues] = useState<Record<string, number>>({})
  useEffect(() => {
    let live = true
    void import('../../lib/roninProWorkflow').then(module => {
      if (!live) return
      const table: Palette = Object.fromEntries(module.WORKFLOW_PALETTE.map(item => [item.type, item.defaultParams]))
      setPalette(table)
      setValues(defaultsFor(cardNodeSpecs[0], table))
    })
    return () => { live = false }
  }, [])
  function choose(type: string) {
    const next = cardNodeSpecs.find(item => item.type === type)
    if (!next) return
    setSpec(next)
    setValues(defaultsFor(next, palette))
  }
  return <Modal open title={ct('nodeTitle')} okText={ct('run')} okButtonProps={{ disabled: !palette }} confirmLoading={busy} zIndex={1100}
    onCancel={() => { if (!busy) onClose() }} onOk={() => onProduce(async () => [await runCardNode(card, spec, values)])}>
    <Flex vertical gap={10}>
      <label>{ct('nodePick')}{' '}
        <select value={spec.type} onChange={e => choose(e.target.value)}>
          {cardNodeSpecs.map(item => <option key={item.type} value={item.type}>{item.label[index]}</option>)}
        </select>
      </label>
      <Flex justify="space-between" align="center">
        <Typography.Text strong>{spec.label[index]} · {ct('nodeParams')}</Typography.Text>
        <Button size="small" onClick={() => setValues(defaultsFor(spec, palette))}>{ct('reset')}</Button>
      </Flex>
      {!spec.params.length && <Typography.Text type="secondary">{ct('nodeNoParams')}</Typography.Text>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,200px),1fr))', gap: 8 }}>
        {spec.params.map(param => <label key={param.key}>{spec.label[index]}: {nodeParamLabels[param.key]?.[index] ?? param.key}{' '}
          <input type="number" min={param.min} max={param.max} value={Number.isFinite(values[param.key]) ? values[param.key] : ''}
            onChange={e => setValues(old => ({ ...old, [param.key]: e.target.valueAsNumber }))} /></label>)}
      </div>
      <DialogError error={error} />
    </Flex>
  </Modal>
}
