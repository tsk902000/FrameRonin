import type { ReactNode } from 'react'
import { Button, Checkbox, Flex, InputNumber, Select, Typography } from 'antd'
import { ExpandOutlined } from '@ant-design/icons'
import { MAX_DURATION_MS, MAX_FRAME_SIDE, MAX_SOURCE_FRAMES, type ComposerSettings, type LayerSourceKind } from '../../lib/gifComposer/model'
import type { ImportOptions } from '../../lib/gifComposer/store'
import StashDropZone from '../StashDropZone'
import type { GifComposerCopy } from './gifComposerCopy'

export interface GifSourcePanelProps {
  copy: GifComposerCopy
  options: ImportOptions
  settings: ComposerSettings
  duration: number
  busy: boolean
  canFit: boolean
  onOptions: (patch: Partial<ImportOptions>) => void
  onSettings: (patch: Partial<ComposerSettings>) => void
  onFiles: (files: File[], kind?: LayerSourceKind) => void
  onFit: () => void
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 100px', minWidth: 0 }}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{label}</Typography.Text>
      {children}
    </label>
  )
}

interface IntInputProps {
  label: string
  value: number
  min: number
  max: number
  onValue: (value: number) => void
}

function IntInput({ label, value, min, max, onValue }: IntInputProps) {
  return (
    <Labeled label={label}>
      <InputNumber aria-label={label} size="small" value={value} min={min} max={max} precision={0}
        onChange={v => { if (typeof v === 'number' && v >= min && v <= max) onValue(v) }} style={{ width: '100%' }} />
    </Labeled>
  )
}

type SourceProps = Pick<GifSourcePanelProps, 'copy' | 'options' | 'busy' | 'onOptions' | 'onFiles'>

function SourceSection({ copy, options, busy, onOptions, onFiles }: SourceProps) {
  const { kind } = options
  return (
    <Flex vertical gap={8}>
      <Typography.Text strong>{copy.materials}</Typography.Text>
      <Select aria-label={copy.source} value={kind} onChange={(value: LayerSourceKind) => onOptions({ kind: value })}
        options={[{ value: 'gif', label: copy.gif }, { value: 'sequence', label: copy.sequence }, { value: 'sheet', label: copy.sheet }]} />
      {kind === 'sheet' && (
        <>
          <Flex gap={6}>
            <IntInput label={copy.cols} value={options.cols} min={1} max={MAX_SOURCE_FRAMES} onValue={cols => onOptions({ cols, count: cols * options.rows })} />
            <IntInput label={copy.rows} value={options.rows} min={1} max={MAX_SOURCE_FRAMES} onValue={rows => onOptions({ rows, count: options.cols * rows })} />
            <IntInput label={copy.count} value={options.count} min={1} max={Math.min(MAX_SOURCE_FRAMES, options.cols * options.rows)} onValue={count => onOptions({ count })} />
          </Flex>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.sheetHelp}</Typography.Text>
        </>
      )}
      {kind !== 'gif' && <IntInput label={copy.sequenceFps} value={options.fps} min={1} max={50} onValue={fps => onOptions({ fps })} />}
      {kind === 'gif' && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.gifHelp}</Typography.Text>}
      <StashDropZone onStashDrop={file => onFiles([file], /\.gif$/i.test(file.name) ? 'gif' : 'sequence')} maxSizeMB={30} allowGenerate={false}>
        <label style={{ display: 'block', border: '1px dashed #9a8b78', borderRadius: 8, padding: 10 }}>
          {copy.addLayer}{' '}
          <input type="file" disabled={busy} multiple={kind !== 'sheet'} accept={kind === 'gif' ? '.gif,image/gif' : '.png,.jpg,.jpeg,.jfif,.webp,.bmp'}
            onChange={event => { onFiles(Array.from(event.target.files ?? [])); event.target.value = '' }} />
        </label>
      </StashDropZone>
    </Flex>
  )
}

type OutputProps = Pick<GifSourcePanelProps, 'copy' | 'settings' | 'duration' | 'canFit' | 'onSettings' | 'onFit'>

function OutputSection({ copy, settings, duration, canFit, onSettings, onFit }: OutputProps) {
  const followLongest = (checked: boolean) => onSettings({ followLongest: checked, duration: Math.min(MAX_DURATION_MS, Math.max(20, Math.round(duration))) })
  return (
    <Flex vertical gap={8}>
      <Typography.Text strong>{copy.output}</Typography.Text>
      <Flex gap={6}>
        <IntInput label={copy.canvasWidth} value={settings.width} min={1} max={MAX_FRAME_SIDE} onValue={width => onSettings({ width })} />
        <IntInput label={copy.canvasHeight} value={settings.height} min={1} max={MAX_FRAME_SIDE} onValue={height => onSettings({ height })} />
      </Flex>
      <Button size="small" icon={<ExpandOutlined />} disabled={!canFit} onClick={onFit}>{copy.fitCanvas}</Button>
      <Flex gap={6}>
        <IntInput label={copy.fps} value={settings.fps} min={1} max={50} onValue={fps => onSettings({ fps })} />
        <Labeled label={copy.duration}>
          <InputNumber aria-label={copy.duration} size="small" min={0.02} max={MAX_DURATION_MS / 1000} step={0.1} disabled={settings.followLongest}
            value={Math.round(duration) / 1000} onChange={v => { if (typeof v === 'number') onSettings({ duration: Math.round(v * 1000) }) }} style={{ width: '100%' }} />
        </Labeled>
      </Flex>
      <Checkbox checked={settings.followLongest} onChange={event => followLongest(event.target.checked)}>{copy.followLongest}</Checkbox>
      <Checkbox checked={settings.transparent} onChange={event => onSettings({ transparent: event.target.checked })}>{copy.transparent}</Checkbox>
      {!settings.transparent && (
        <label>{copy.background}{' '}<input type="color" aria-label={copy.background} value={settings.background} onChange={event => onSettings({ background: event.target.value })} /></label>
      )}
      <Checkbox checked={settings.loop} onChange={event => onSettings({ loop: event.target.checked })}>{copy.loop}</Checkbox>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.alphaHelp}</Typography.Text>
    </Flex>
  )
}

export default function GifSourcePanel(props: GifSourcePanelProps) {
  return (
    <aside aria-label={props.copy.materials} style={{ border: '1px solid var(--ant-color-border-secondary, #ddd)', borderRadius: 8, padding: 10 }}>
      <Flex vertical gap={16}>
        <SourceSection {...props} />
        <OutputSection {...props} />
      </Flex>
    </aside>
  )
}
