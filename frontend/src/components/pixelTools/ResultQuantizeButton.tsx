import { useRef, useState } from 'react'
import { App, Button, InputNumber, Modal, Space, Typography } from 'antd'
import { BgColorsOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'

const copy: Record<Lang, { open: string; title: string; hint: string; colors: string; apply: string; restore: string; failed: string }> = {
  zh: {
    open: '颜色量化', title: '限制结果颜色数', apply: '应用量化', restore: '恢复量化前', colors: '颜色数',
    hint: '只减少当前结果的颜色总数，不改变尺寸和像素边缘，也不加抖动。每次调整都从量化前的结果重新计算。',
    failed: '颜色量化失败',
  },
  en: {
    open: 'Quantize colours', title: 'Limit result colours', apply: 'Apply', restore: 'Restore original', colors: 'Colours',
    hint: 'Reduces the colour count of the current result without dithering, keeping its size and hard edges. Each change starts again from the pre-quantize result.',
    failed: 'Colour quantize failed',
  },
  ja: {
    open: '減色', title: '結果の色数を制限', apply: '減色を適用', restore: '減色前に戻す', colors: '色数',
    hint: 'ディザなしで現在の結果の色数を減らします。サイズと画素の輪郭は保持されます。調整のたびに減色前の結果から計算し直します。',
    failed: '減色に失敗しました',
  },
}

export interface ResultQuantizeButtonProps {
  blob: Blob
  onResult: (blob: Blob) => void
}

/** Opens a quantize dialog; the pre-quantize result is kept so repeated adjustments never compound. */
export default function ResultQuantizeButton({ blob, onResult }: ResultQuantizeButtonProps) {
  const { lang } = useLanguage()
  const c = copy[lang]
  const { message } = App.useApp()
  const [open, setOpen] = useState(false)
  const [colors, setColors] = useState(16)
  const [busy, setBusy] = useState(false)
  const original = useRef<Blob | null>(null)
  const produced = useRef<Blob | null>(null)

  const openDialog = () => {
    if (produced.current !== blob) original.current = blob
    setOpen(true)
  }

  const apply = async () => {
    const source = original.current
    if (!source) return
    setBusy(true)
    try {
      const { createWorkflowNode, runWorkflowOnBlob } = await import('../../lib/roninProWorkflow')
      const node = createWorkflowNode('colorQuantize')
      node.params = { qColors: colors, qDelta: 0 }
      const out = await runWorkflowOnBlob(source, [node])
      produced.current = out
      onResult(out)
      setOpen(false)
    } catch (error) {
      message.error(`${c.failed}: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setBusy(false)
    }
  }

  const restore = () => {
    if (!original.current) return
    produced.current = original.current
    onResult(original.current)
    setOpen(false)
  }

  return (
    <>
      <Button icon={<BgColorsOutlined />} onClick={openDialog}>{c.open}</Button>
      <Modal open={open} title={c.title} okText={c.apply} confirmLoading={busy} onOk={apply} onCancel={() => setOpen(false)} destroyOnHidden
        footer={(_, { OkBtn, CancelBtn }) => (
          <Space>
            <Button onClick={restore} disabled={busy}>{c.restore}</Button>
            <CancelBtn />
            <OkBtn />
          </Space>
        )}>
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Typography.Text type="secondary">{c.hint}</Typography.Text>
          <label>
            {c.colors}{' '}
            <InputNumber aria-label={c.colors} min={2} max={256} precision={0} value={colors} onChange={(v) => setColors(v ?? 16)} />
          </label>
        </Space>
      </Modal>
    </>
  )
}
