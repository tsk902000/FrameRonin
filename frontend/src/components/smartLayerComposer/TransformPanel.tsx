import { useState, type ReactNode } from 'react'
import { Button, Flex, InputNumber, Select, Slider, Space, Typography } from 'antd'
import {
  AimOutlined, ArrowDownOutlined, ArrowLeftOutlined, ArrowRightOutlined, ArrowUpOutlined, CopyOutlined, RotateLeftOutlined,
  RotateRightOutlined, UndoOutlined,
} from '@ant-design/icons'
import { clampInt, clampNumber, resolveTransform, round3, SCALE_MAX, SCALE_MIN } from '../../lib/layerComposer/geometry'
import type { Placement } from '../../lib/layerComposer/types'
import type { ComposerCopy } from './composerCopy'
import { PANEL_STYLE } from './panelStyle'
import type { LayerComposerController } from './useLayerComposer'

const MAX_FRAME_BUTTONS = 96
const POSITION_LIMIT = 8192

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 96px', minWidth: 0 }}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{label}</Typography.Text>
      {children}
    </label>
  )
}

function FramePicker({ c, copy }: { c: LayerComposerController; copy: ComposerCopy }) {
  const count = c.frameCount
  return (
    <Flex vertical gap={6}>
      <Typography.Text strong>{copy.frame}</Typography.Text>
      <Flex gap={6} wrap="wrap" align="center">
        <InputNumber aria-label={copy.frame} min={1} max={Math.max(1, count)} precision={0} value={count ? c.frame + 1 : 1} disabled={!count}
          onChange={value => { if (typeof value === 'number') c.setFrame(value - 1) }} style={{ width: 84 }} />
        {Array.from({ length: Math.min(count, MAX_FRAME_BUTTONS) }, (_, i) => (
          <Button key={i} size="small" type={i === c.frame ? 'primary' : 'default'} aria-pressed={i === c.frame} onClick={() => c.setFrame(i)}>{i + 1}</Button>
        ))}
        {count > MAX_FRAME_BUTTONS && <Typography.Text type="secondary">+{count - MAX_FRAME_BUTTONS}</Typography.Text>}
      </Flex>
    </Flex>
  )
}

interface NumberFieldProps {
  label: string
  value: number
  disabled: boolean
  onValue: (value: number) => void
  min?: number
  max?: number
}

function NumberField({ label, value, disabled, onValue, min = -POSITION_LIMIT, max = POSITION_LIMIT }: NumberFieldProps) {
  return (
    <Field label={label}>
      <InputNumber aria-label={label} min={min} max={max} precision={0} value={value} disabled={disabled}
        onChange={v => { if (typeof v === 'number') onValue(Math.round(v)) }} style={{ width: '100%' }} />
    </Field>
  )
}

interface SliderFieldProps {
  label: string
  value: number
  min: number
  max: number
  disabled: boolean
  onValue: (value: number) => void
}

function SliderField({ label, value, min, max, disabled, onValue }: SliderFieldProps) {
  return (
    <Field label={label}>
      <Flex gap={8} align="center">
        <InputNumber aria-label={label} min={min} max={max} value={value} disabled={disabled}
          onChange={v => { if (typeof v === 'number') onValue(v) }} style={{ width: 96 }} />
        <Slider min={min} max={max} value={Math.max(min, Math.min(max, value))} disabled={disabled} onChange={onValue} style={{ flex: 1 }} />
      </Flex>
    </Field>
  )
}

function NudgeRow({ c, copy, disabled }: { c: LayerComposerController; copy: ComposerCopy; disabled: boolean }) {
  const [step, setStep] = useState(1)
  const buttons = [
    { label: copy.moveLeft, icon: <ArrowLeftOutlined />, run: () => c.nudge(-step, 0) },
    { label: copy.moveUp, icon: <ArrowUpOutlined />, run: () => c.nudge(0, -step) },
    { label: copy.moveDown, icon: <ArrowDownOutlined />, run: () => c.nudge(0, step) },
    { label: copy.moveRight, icon: <ArrowRightOutlined />, run: () => c.nudge(step, 0) },
    { label: copy.rotateLeft, icon: <RotateLeftOutlined />, run: () => c.rotateBy(-15) },
    { label: copy.rotateRight, icon: <RotateRightOutlined />, run: () => c.rotateBy(15) },
  ]
  return (
    <Flex gap={6} wrap="wrap" align="center">
      <Typography.Text type="secondary">{copy.nudge}</Typography.Text>
      <InputNumber aria-label={copy.nudge} size="small" min={1} max={64} precision={0} value={step} onChange={v => setStep(clampInt(v ?? 1, 1, 64))} style={{ width: 64 }} />
      {buttons.map(item => (
        <Button key={item.label} size="small" disabled={disabled} icon={item.icon} aria-label={item.label} title={item.label} onClick={item.run} />
      ))}
    </Flex>
  )
}

export default function TransformPanel({ c, copy }: { c: LayerComposerController; copy: ComposerCopy }) {
  const isEffect = c.target === 'effect'
  const layerName = isEffect ? copy.effectLayer : copy.weaponLayer
  const asset = c.currentAsset
  const t = resolveTransform(c.current, asset?.grid.frameW ?? 0, asset?.grid.frameH ?? 0)
  const disabled = !asset
  const options = (isEffect ? c.derived.effects : c.derived.weapons).map(item => ({ value: item.asset.id, label: item.asset.name }))
  const set = (change: (p: Placement) => Placement) => c.update(change)
  return (
    <section aria-label={isEffect ? copy.effectTransform : copy.weaponTransform} style={PANEL_STYLE}>
      <Flex vertical gap={12}>
        <FramePicker c={c} copy={copy} />
        <Flex justify="space-between" align="center" wrap="wrap" gap={6}>
          <Typography.Text strong>{isEffect ? copy.effectTransform : copy.weaponTransform}</Typography.Text>
          <Space size={6} wrap>
            <Button size="small" icon={<UndoOutlined />} disabled={!c.history.canUndo} onClick={c.history.undo}>{copy.undoStep}</Button>
            <Button size="small" type={isEffect ? 'primary' : 'default'} disabled={!c.derived.effects.length} onClick={() => c.setTarget(isEffect ? 'weapon' : 'effect')}>
              {isEffect ? copy.adjustWeapon : copy.adjustEffect}
            </Button>
          </Space>
        </Flex>
        <Field label={copy.layerAsset(layerName)}>
          <Select aria-label={copy.layerAsset(layerName)} value={asset?.asset.id ?? 'none'}
            options={[{ value: 'none', label: copy.none }, ...options]}
            onChange={(value: string) => set(p => ({ ...p, visible: value !== 'none', assetId: value === 'none' ? undefined : value }))} />
        </Field>
        <Flex gap={8} wrap="wrap">
          <NumberField label="X" value={t.x} disabled={disabled} onValue={x => set(p => ({ ...p, x }))} />
          <NumberField label="Y" value={t.y} disabled={disabled} onValue={y => set(p => ({ ...p, y }))} />
          <NumberField label={`${copy.pivot} X`} value={t.pivotX} disabled={disabled} onValue={pivotX => set(p => ({ ...p, pivotX }))} />
          <NumberField label={`${copy.pivot} Y`} value={t.pivotY} disabled={disabled} onValue={pivotY => set(p => ({ ...p, pivotY }))} />
        </Flex>
        <SliderField label={copy.rotation} min={-180} max={180} value={round3(t.rotationDeg)} disabled={disabled}
          onValue={v => set(p => ({ ...p, rotation: clampNumber(v, -360, 360) }))} />
        <SliderField label={copy.scale} min={SCALE_MIN * 100} max={SCALE_MAX * 100} value={Math.round(t.scale * 100)} disabled={disabled}
          onValue={v => set(p => ({ ...p, scale: round3(clampNumber(v / 100, SCALE_MIN, SCALE_MAX)) }))} />
        {isEffect && (
          <SliderField label={copy.opacity} min={0} max={100} value={Math.round(c.current.opacity * 100)} disabled={disabled}
            onValue={v => set(p => ({ ...p, opacity: clampNumber(v / 100, 0, 1) }))} />
        )}
        <NudgeRow c={c} copy={copy} disabled={disabled} />
        <Flex gap={6} wrap="wrap">
          <Button size="small" icon={<AimOutlined />} disabled={disabled} onClick={c.centerPivot}>{copy.centerPivot}</Button>
          <Button size="small" icon={<CopyOutlined />} disabled={!c.frameCount} onClick={() => c.applyTransform(false)}>{copy.applyAll(layerName)}</Button>
          <Button size="small" icon={<CopyOutlined />} disabled={!c.frameCount} onClick={() => c.applyTransform(true)}>{copy.applyRemaining(layerName)}</Button>
          <Button size="small" disabled={disabled} onClick={c.resetFrame}>{copy.resetFrame}</Button>
        </Flex>
      </Flex>
    </section>
  )
}
