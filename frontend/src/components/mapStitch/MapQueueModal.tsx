import { Button, Checkbox, Flex, Input, InputNumber, Modal, Select, Slider, Space, Typography } from 'antd'
import type { ImageAgent } from '../../api'
import type { Lang } from '../../i18n/locales'
import type { Side, TileKey } from '../../lib/mapStitchCore'
import { mapStylePresets } from '../../lib/mapStylePresets'
import { clampMemoryLimitMb, CONCURRENCY_OPTIONS, MEMORY_LIMIT_MAX_MB, MEMORY_LIMIT_MIN_MB, MEMORY_LIMIT_STEP_MB } from '../../lib/mapStitchSettings'
import { fill, type MapStitchCopy } from './copy'
import MapQueueStyle, { type OutsideStyleImage } from './MapQueueStyle'
import { planningCopy } from './planningCopy'

const { Text } = Typography
const MAX_STYLE_REFS = 3

export interface StyleRefOption { key: TileKey; url: string; label: string; file?: File }

/** Style description inputs: the local token for inference and the outside style pictures. */
export interface QueueStyleProps {
  token: string
  outside: readonly OutsideStyleImage[]
  onAddOutside: (files: File[]) => void
  onRemoveOutside: (id: string) => void
}

export interface QueueControls {
  /** grid: one direction; positions: chosen frames; ring: full auto in every direction until stopped. */
  mode: 'grid' | 'positions' | 'ring'
  direction: Side
  columns: number
  rows: number
  positions: string[]
  prompt: string
  styleId: string
  styleRefs: TileKey[]
  /** Free-text style description (written or inferred from a picture). */
  styleText: string
  extra: string
  concurrency: number
  autoStart: boolean
  /** Pause dispatching while decoded image memory is above memoryLimitMb (off by default). */
  memoryGuard: boolean
  memoryLimitMb: number
}

interface MapQueueModalProps {
  open: boolean
  lang: Lang
  copy: MapStitchCopy
  controls: QueueControls
  onControls: (next: QueueControls) => void
  running: boolean
  stopping: boolean
  status: string
  provider: ImageAgent
  onProvider: (provider: ImageAgent) => void
  agentAvailable: boolean
  tokenReady: boolean
  /** Generations the local bridge allows at once, or null while unknown. */
  bridgeLimit: number | null
  plannedCount: number
  pendingCount: number
  tileOptions: Array<{ value: string; label: string }>
  styleRefOptions: StyleRefOption[]
  promptPreview: string
  style?: QueueStyleProps
  /** Most tiles a full-auto run grows the map to. */
  ringLimit?: number
  onConnect: () => void
  onClose: () => void
  onRun: () => void
  onStop: () => void
}

function StyleRefPicker({ copy, selected, options, disabled, onChange }: { copy: MapStitchCopy; selected: TileKey[]; options: StyleRefOption[]; disabled: boolean; onChange: (keys: TileKey[]) => void }) {
  const toggle = (key: TileKey) => onChange(selected.includes(key) ? selected.filter(item => item !== key) : [...selected, key].slice(-MAX_STYLE_REFS))
  return (
    <fieldset className="map-style-refs">
      <legend>{fill(copy.styleRefs, { n: selected.length })}</legend>
      {options.length ? (
        <Flex wrap="wrap" gap={6}>
          {options.map(option => (
            <button key={option.key} type="button" disabled={disabled} aria-pressed={selected.includes(option.key)} className="map-style-ref" onClick={() => toggle(option.key)} title={option.label}>
              <img src={option.url} alt={option.label} />
            </button>
          ))}
        </Flex>
      ) : <Text type="secondary">{copy.noStyleRefs}</Text>}
      <Text type="secondary">{copy.styleRefsHint}</Text>
    </fieldset>
  )
}

function MemoryGuardControls({ copy, controls, disabled, onChange }: { copy: MapStitchCopy; controls: QueueControls; disabled: boolean; onChange: (patch: Partial<QueueControls>) => void }) {
  return (
    <fieldset className="map-memory-guard">
      <Checkbox checked={controls.memoryGuard} disabled={disabled} onChange={event => onChange({ memoryGuard: event.target.checked })}>{copy.memoryGuard}</Checkbox>
      {controls.memoryGuard && <Flex align="center" gap={8} wrap="wrap">
        <Text type="secondary">{copy.memoryLimit}</Text>
        <Slider style={{ flex: '1 1 160px', minWidth: 140 }} min={MEMORY_LIMIT_MIN_MB} max={MEMORY_LIMIT_MAX_MB} step={MEMORY_LIMIT_STEP_MB} disabled={disabled}
          value={controls.memoryLimitMb} onChange={value => onChange({ memoryLimitMb: clampMemoryLimitMb(value) })} />
        <InputNumber aria-label={copy.memoryLimit} min={MEMORY_LIMIT_MIN_MB} max={MEMORY_LIMIT_MAX_MB} step={MEMORY_LIMIT_STEP_MB} precision={0} disabled={disabled}
          value={controls.memoryLimitMb} onChange={value => onChange({ memoryLimitMb: clampMemoryLimitMb(value, controls.memoryLimitMb) })} />
      </Flex>}
      <Text type="secondary">{copy.memoryGuardHint}</Text>
    </fieldset>
  )
}

export default function MapQueueModal(props: MapQueueModalProps) {
  const { controls, running, copy, lang } = props
  const set = (patch: Partial<QueueControls>) => props.onControls({ ...controls, ...patch })
  const selectedRefs = controls.styleRefs.filter(key => props.styleRefOptions.some(option => option.key === key))
  const planning = planningCopy[lang]
  const ring = controls.mode === 'ring'
  const canStart = props.pendingCount > 0 && Boolean(controls.prompt.trim()) && props.agentAvailable && props.tokenReady
  const footer = running
    ? <Button danger disabled={props.stopping} onClick={props.onStop}>{props.stopping ? '等待当前图块' : ring ? planning.stopRing : '停止队列'}</Button>
    : <Button type="primary" disabled={!canStart} onClick={props.onRun}>{ring ? planning.startRing : `开始生成 ${props.pendingCount} 块`}</Button>
  const styleSources = props.styleRefOptions.flatMap(option => (option.file ? [{ key: option.key, label: option.label, file: option.file }] : []))
  return (
    <Modal zIndex={2100} title="自动扩图" open={props.open} closable={!running} mask={{ closable: false }} keyboard={!running} onCancel={props.onClose} footer={footer}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Space wrap>
          <Select aria-label="生成代理" disabled={running} value={props.provider} onChange={props.onProvider}
            options={(['codex', 'antigravity', 'claude'] as ImageAgent[]).map(value => ({ value, label: value }))} />
          {!props.agentAvailable && <Button onClick={props.onConnect}>连接本地生成代理</Button>}
          <Select aria-label="安排图块" disabled={running} value={controls.mode} onChange={mode => set({ mode })}
            options={[{ value: 'grid', label: '从中心向外铺设' }, { value: 'positions', label: '按指定位置生成' }, { value: 'ring', label: planning.modeRing }]} />
          <label>{copy.concurrency}{' '}
            <Select aria-label={copy.concurrency} disabled={running} value={controls.concurrency} onChange={concurrency => set({ concurrency })}
              options={CONCURRENCY_OPTIONS.map(value => ({ value, label: String(value) }))} />
          </label>
        </Space>
        {props.bridgeLimit !== null && <Text type="secondary" data-testid="map-bridge-limit">
          {fill(copy.bridgeLimit, { limit: props.bridgeLimit, effective: Math.min(props.bridgeLimit, controls.concurrency) })}
          {props.bridgeLimit < controls.concurrency && <> {copy.bridgeEnvHint}</>}</Text>}
        {ring ? <Text type="secondary" data-testid="map-ring-hint">{fill(planning.ringHint, { n: props.ringLimit ?? 0 })}</Text> : controls.mode === 'grid' ? <Space wrap>
          <Select aria-label="扩展方向" disabled={running} value={controls.direction} onChange={direction => set({ direction })}
            options={[{ value: 'right', label: '向右' }, { value: 'left', label: '向左' }, { value: 'top', label: '向上' }, { value: 'bottom', label: '向下' }]} />
          <label>沿方向 <InputNumber aria-label="沿方向块数" disabled={running} min={1} max={16} precision={0} value={controls.columns} onChange={v => set({ columns: v ?? 1 })} /></label>
          <label>并排 <InputNumber aria-label="并排块数" disabled={running} min={1} max={16} precision={0} value={controls.rows} onChange={v => set({ rows: v ?? 1 })} /></label>
        </Space> : <Select mode="multiple" aria-label="按生成顺序选择图块" placeholder="按生成顺序选择图块" style={{ width: '100%' }}
          disabled={running} value={controls.positions.filter(key => props.tileOptions.some(option => option.value === key))} onChange={positions => set({ positions })}
          options={props.tileOptions} />}
        <label>{copy.stylePreset}{' '}
          <Select aria-label={copy.stylePreset} style={{ minWidth: 200 }} disabled={running} value={controls.styleId} onChange={styleId => set({ styleId })}
            options={[{ value: '', label: copy.noPreset }, ...mapStylePresets.map(preset => ({ value: preset.id, label: preset.label[lang] }))]} />
        </label>
        <Input.TextArea aria-label="地图提示词" placeholder="描述地貌、视角、光照与道路走向" disabled={running} rows={3} value={controls.prompt} onChange={event => set({ prompt: event.target.value })} />
        <Input.TextArea aria-label={copy.extraRequest} placeholder={copy.extraRequest} disabled={running} rows={2} value={controls.extra} onChange={event => set({ extra: event.target.value })} />
        <StyleRefPicker copy={copy} selected={selectedRefs} options={props.styleRefOptions} disabled={running} onChange={styleRefs => set({ styleRefs })} />
        {props.style && <MapQueueStyle lang={lang} disabled={running} styleText={controls.styleText} onStyleText={styleText => set({ styleText })}
          token={props.style.token} sources={styleSources} outside={props.style.outside} onAddOutside={props.style.onAddOutside} onRemoveOutside={props.style.onRemoveOutside} />}
        <details>
          <summary>{copy.promptPreview}</summary>
          <Input.TextArea aria-label={copy.promptPreview} readOnly rows={6} value={props.promptPreview} />
        </details>
        <Checkbox checked={controls.autoStart} disabled={running} onChange={event => set({ autoStart: event.target.checked })}>{copy.autoStart}</Checkbox>
        <MemoryGuardControls copy={copy} controls={controls} disabled={running} onChange={set} />
        {!ring && <Text>计划 {props.plannedCount} 块，跳过已填充的 {props.plannedCount - props.pendingCount} 块。</Text>}
        <Text role="status">{props.status}</Text>
      </Space>
    </Modal>
  )
}
