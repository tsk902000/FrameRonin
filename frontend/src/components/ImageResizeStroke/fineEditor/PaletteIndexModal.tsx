import { useState } from 'react'
import { Alert, ColorPicker, Modal, Space, Typography } from 'antd'
import { rgbHex } from '../../../lib/colorLab'
import type { FineEditorCopy } from './fineEditorCopy'

const { Text } = Typography

export interface PaletteIndexModalProps {
  open: boolean
  palette: number[]
  overflow: boolean
  onReplace: (from: number, toHex: string) => void
  onClose: () => void
  c: FineEditorCopy
}

/** Lists the active layer's colours; choosing a swatch and a new colour replaces that colour everywhere on the layer. */
export default function PaletteIndexModal({ open, palette, overflow, onReplace, onClose, c }: PaletteIndexModalProps) {
  const [picked, setPicked] = useState<number | null>(null)
  return (
    <Modal open={open} title={c.paletteTitle} footer={null} onCancel={onClose} destroyOnHidden>
      <Space orientation="vertical" style={{ width: '100%' }}>
        <Text type="secondary">{c.paletteHint}</Text>
        {overflow && <Alert type="warning" showIcon title={c.paletteMore} />}
        <div role="listbox" aria-label={c.palette} style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {palette.map((color) => (
            <button key={color} type="button" role="option" aria-selected={picked === color} aria-label={rgbHex(color)} onClick={() => setPicked(color)}
              style={{ width: 22, height: 22, borderRadius: 3, background: rgbHex(color), cursor: 'pointer', border: picked === color ? '2px solid #1677ff' : '1px solid rgba(0,0,0,.3)' }} />
          ))}
        </div>
        {picked !== null && (
          <Space align="center">
            <Text>{rgbHex(picked)} → {c.paletteReplace}</Text>
            <ColorPicker size="small" value={rgbHex(picked)} onChangeComplete={(color) => {
              onReplace(picked, color.toHexString())
              setPicked(null)
            }} />
          </Space>
        )}
      </Space>
    </Modal>
  )
}
