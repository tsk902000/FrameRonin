import { Collapse } from 'antd'
import type { SequenceFrame } from '../../lib/sequenceFrames'
import type { LoopRange } from '../../lib/sequenceSelection'
import { HslPanel, QuantizePanel } from './ColorPanels'
import { EdgeCleanupPanel, ScalePanel } from './CleanupPanels'
import { EffectCutoutPanel, type SequenceSource } from './EffectCutoutPanel'
import { LoopPanel, NamedExportPanel } from './ExportPanels'
import type { AdjustPanelProps } from './PanelParts'

export interface ResultAdjustmentsProps extends AdjustPanelProps {
  source?: SequenceSource
  exportFrames: readonly SequenceFrame[]
  columns: number
  selectedIndices: readonly number[]
  loop: LoopRange | null
  onLoop: (loop: LoopRange | null) => void
  name: string
}

/** Collapsible post-processing (in place, undoable) and export panels of the Free Sequence result. */
export function ResultAdjustments(props: ResultAdjustmentsProps) {
  const { source, exportFrames, columns, selectedIndices, loop, onLoop, name, ...panel } = props
  const { copy, busy, run } = panel
  const exports = { exportFrames, columns, busy, run, copy }
  const items = [
    { key: 'effect', label: copy.effect, children: <EffectCutoutPanel {...panel} source={source} /> },
    { key: 'edge', label: copy.edge, children: <EdgeCleanupPanel {...panel} /> },
    { key: 'quantize', label: copy.quantize, children: <QuantizePanel {...panel} /> },
    { key: 'hsl', label: copy.hsl, children: <HslPanel {...panel} /> },
    { key: 'scale', label: copy.scale, children: <ScalePanel {...panel} exportCount={exportFrames.length} columns={columns} /> },
    { key: 'loop', label: copy.loop, children: <LoopPanel {...exports} total={panel.frames.length} selectedIndices={selectedIndices} loop={loop} onLoop={onLoop} name={name} /> },
    { key: 'named', label: copy.named, children: <NamedExportPanel {...exports} /> },
  ]
  return <Collapse size="small" items={items} style={{ width: '100%' }} aria-label={copy.tools} />
}
