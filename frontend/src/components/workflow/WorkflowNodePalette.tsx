import { useState, type CSSProperties } from 'react'
import { Button, Typography } from 'antd'
import { AppstoreAddOutlined, CloseOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import type { WorkflowNodeType } from '../../lib/roninProWorkflow'
import { workflowUiCopy } from './workflowUiCopy'

const OUTER: CSSProperties = {
  position: 'fixed',
  right: 16,
  top: 'max(72px, 8vh)',
  bottom: 24,
  width: 'min(320px, calc(100vw - 32px))',
  display: 'flex',
  flexDirection: 'column',
  boxSizing: 'border-box',
  padding: 12,
  gap: 10,
  background: 'var(--ant-color-bg-container)',
  borderRadius: 12,
  boxShadow: '0 8px 32px rgba(0,0,0,0.14), 0 0 0 1px rgba(0,0,0,0.06)',
  border: '1px solid var(--ant-color-border-secondary)',
}

const SCROLL: CSSProperties = { flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 2 }
const ITEM: CSSProperties = { textAlign: 'left', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, maxWidth: '100%' }

interface NodePaletteProps {
  types: readonly WorkflowNodeType[]
  label: (type: WorkflowNodeType) => string
  title: string
  zIndex: number
  onAdd: (type: WorkflowNodeType) => void
}

/** Floating preset-node palette (drag onto the canvas or click to add) that can be collapsed to a small button. */
export default function WorkflowNodePalette({ types, label, title, zIndex, onAdd }: NodePaletteProps) {
  const { lang } = useLanguage()
  const copy = workflowUiCopy[lang]
  const [open, setOpen] = useState(true)
  if (!open) {
    return (
      <Button type="primary" icon={<AppstoreAddOutlined />} onClick={() => setOpen(true)}
        style={{ position: 'fixed', right: 16, top: 'max(72px, 8vh)', zIndex }}>
        {copy.openPalette}
      </Button>
    )
  }
  return (
    <aside style={{ ...OUTER, zIndex }} aria-label={title}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
        <Typography.Text strong style={{ fontSize: 13 }}>{title}</Typography.Text>
        <Button size="small" type="text" icon={<CloseOutlined />} aria-label={copy.closePalette} title={copy.closePalette} onClick={() => setOpen(false)} />
      </div>
      <div style={SCROLL}>
        {types.map(type => (
          <Button key={type} size="small" block draggable style={ITEM}
            onDragStart={(e) => {
              e.dataTransfer.setData('application/workflow-node-type', type)
              e.dataTransfer.effectAllowed = 'copy'
            }}
            onClick={() => onAdd(type)}>
            {label(type)}
          </Button>
        ))}
      </div>
    </aside>
  )
}
