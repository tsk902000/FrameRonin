import { Button, Space, Tooltip, Typography } from 'antd'
import { ArrowDownOutlined, ArrowUpOutlined, CopyOutlined, DeleteOutlined, EyeInvisibleOutlined, EyeOutlined, MergeCellsOutlined, PlusOutlined } from '@ant-design/icons'
import type { EditorDoc } from '../../../lib/fineEditor/document'
import type { FineEditorCopy } from './fineEditorCopy'

const { Text } = Typography

export interface LayerActions {
  select: (id: string) => void
  toggle: (id: string) => void
  add: () => void
  duplicate: () => void
  up: () => void
  down: () => void
  remove: () => void
  mergeAll: () => void
}

export interface FineEditorLayersPanelProps {
  doc: EditorDoc
  actions: LayerActions
  c: FineEditorCopy
}

/** Layer list (top first) with visibility toggles, active-layer selection and stacking actions. */
export default function FineEditorLayersPanel({ doc, actions, c }: FineEditorLayersPanelProps) {
  const index = doc.layers.findIndex((l) => l.id === doc.activeId)
  return (
    <div data-testid="fine-editor-layers" style={{ border: '1px solid #d6cbbb', borderRadius: 8, padding: 8, minWidth: 200 }}>
      <Text strong>{c.layers}</Text>
      <ul style={{ listStyle: 'none', margin: '6px 0', padding: 0 }}>
        {[...doc.layers].reverse().map((layer) => (
          <li key={layer.id} style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '2px 4px', borderRadius: 4, background: layer.id === doc.activeId ? 'rgba(181,82,51,.14)' : undefined }}>
            <Button size="small" type="text" aria-label={`${c.visible}: ${layer.name}`} aria-pressed={layer.visible}
              icon={layer.visible ? <EyeOutlined /> : <EyeInvisibleOutlined />} onClick={() => actions.toggle(layer.id)} />
            <Button size="small" type="text" aria-current={layer.id === doc.activeId} onClick={() => actions.select(layer.id)}
              style={{ flex: 1, textAlign: 'left', opacity: layer.visible ? 1 : 0.5 }}>
              {layer.name}
            </Button>
          </li>
        ))}
      </ul>
      <Space wrap size={2}>
        <Tooltip title={c.addLayer}><Button size="small" aria-label={c.addLayer} icon={<PlusOutlined />} onClick={actions.add} /></Tooltip>
        <Tooltip title={c.duplicateLayer}><Button size="small" aria-label={c.duplicateLayer} icon={<CopyOutlined />} onClick={actions.duplicate} /></Tooltip>
        <Tooltip title={c.layerUp}><Button size="small" aria-label={c.layerUp} icon={<ArrowUpOutlined />} disabled={index >= doc.layers.length - 1} onClick={actions.up} /></Tooltip>
        <Tooltip title={c.layerDown}><Button size="small" aria-label={c.layerDown} icon={<ArrowDownOutlined />} disabled={index <= 0} onClick={actions.down} /></Tooltip>
        <Tooltip title={c.deleteLayer}><Button size="small" aria-label={c.deleteLayer} danger icon={<DeleteOutlined />} disabled={doc.layers.length <= 1} onClick={actions.remove} /></Tooltip>
        <Tooltip title={c.mergeHint}><Button size="small" aria-label={c.mergeAll} icon={<MergeCellsOutlined />} disabled={doc.layers.length <= 1} onClick={actions.mergeAll}>{c.mergeAll}</Button></Tooltip>
      </Space>
    </div>
  )
}
