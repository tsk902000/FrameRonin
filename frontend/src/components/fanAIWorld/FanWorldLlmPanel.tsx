import { useState } from 'react'
import { Alert, Button, Checkbox, Flex, Input, InputNumber, Typography } from 'antd'
import { fill } from '../../lib/fanAIWorld/copy'
import { FAN_LLM_LIMITS, FAN_MODEL_PATTERN, type FanLlmProvider, type FanLlmSettings } from '../../lib/fanAIWorld/llm'
import { studioAccountChanged, studioModels, type StudioCredentials } from '../../lib/modelStudio'
import { StudioConnection } from '../ModelStudioConnection'
import type { FanUiCopy } from './fanWorldUiCopy'
import type { FanLlmState } from './useFanWorldLlm'

interface Props {
  settings: FanLlmSettings
  onChange: (next: FanLlmSettings) => void
  credentials: StudioCredentials
  setCredentials: (next: StudioCredentials) => void
  ready: boolean
  llm: FanLlmState
  copy: FanUiCopy
}

type NumberKey = 'temperature' | 'timeoutMs' | 'batchSize' | 'intervalMs' | 'npcCooldownMs'

interface NumberFieldProps {
  label: string
  field: NumberKey
  step: number
  settings: FanLlmSettings
  onChange: (next: FanLlmSettings) => void
}

function NumberField({ label, field, step, settings, onChange }: NumberFieldProps) {
  const [min, max] = FAN_LLM_LIMITS[field]
  return (
    <label className="fan-world-field">
      <span>{label}</span>
      <InputNumber size="small" aria-label={label} min={min} max={max} step={step} value={settings[field]}
        onChange={value => { if (typeof value === 'number') onChange({ ...settings, [field]: value }) }} />
    </label>
  )
}

function Hud({ llm, copy }: { llm: FanLlmState; copy: FanUiCopy }) {
  const kindLabel = { decision: copy.hudDecision, fallback: copy.hudFallback, dialogue: copy.hudDialogue }
  return (
    <section>
      <Flex justify="space-between" align="center">
        <Typography.Text strong>{copy.hudTitle}</Typography.Text>
        <Button size="small" onClick={llm.clearHud}>{copy.hudClear}</Button>
      </Flex>
      <ol className="fan-world-log" aria-label={copy.hudTitle}>
        {llm.hud.length === 0 && <li className="fan-world-empty">{copy.hudEmpty}</li>}
        {llm.hud.map(entry => (
          <li key={entry.id} data-kind={entry.kind}>
            <b>{kindLabel[entry.kind]}</b> {entry.npc && <span>{entry.npc}: </span>}{entry.text}
            {entry.detail && <div className="fan-world-detail">{entry.detail}</div>}
          </li>
        ))}
      </ol>
    </section>
  )
}

interface SettingsProps { settings: FanLlmSettings; onChange: (next: FanLlmSettings) => void; copy: FanUiCopy }

function Toggles({ settings, onChange, copy }: SettingsProps) {
  const toggle = (key: 'enabled' | 'batch' | 'dialogue', checked: boolean) => onChange({ ...settings, [key]: checked })
  return (
    <>
      <Checkbox checked={settings.enabled} onChange={e => toggle('enabled', e.target.checked)}>{copy.llmEnabled}</Checkbox>
      <Checkbox checked={settings.batch} onChange={e => toggle('batch', e.target.checked)}>{copy.llmBatch}</Checkbox>
      <Checkbox checked={settings.dialogue} onChange={e => toggle('dialogue', e.target.checked)}>{copy.llmDialogue}</Checkbox>
    </>
  )
}

/** Provider and model; a model name is applied only once it is valid, the draft keeps what the user typed. */
function ModelFields({ settings, onChange, copy }: SettingsProps) {
  const [modelDraft, setModelDraft] = useState(settings.model)
  const modelValid = FAN_MODEL_PATTERN.test(modelDraft)
  return (
    <>
      <label className="fan-world-field">
        <span>{copy.provider}</span>
        <select aria-label={copy.provider} value={settings.provider} onChange={e => {
          const provider = e.target.value as FanLlmProvider
          setModelDraft(studioModels[provider])
          onChange({ ...settings, provider, model: studioModels[provider] })
        }}>
          <option value="ollama">Ollama</option>
          <option value="qwen">Alibaba Model Studio</option>
          <option value="grsai">FrameRonin / GrsAI</option>
        </select>
      </label>
      <label className="fan-world-field">
        <span>{copy.model}</span>
        <Input size="small" aria-label={copy.model} value={modelDraft} maxLength={128} status={modelValid ? undefined : 'error'}
          onChange={e => {
            setModelDraft(e.target.value)
            if (FAN_MODEL_PATTERN.test(e.target.value)) onChange({ ...settings, model: e.target.value })
          }} />
      </label>
    </>
  )
}

function NumberFields({ settings, onChange, copy }: SettingsProps) {
  const field = (label: string, key: NumberKey, step: number) =>
    <NumberField label={label} field={key} step={step} settings={settings} onChange={onChange} />
  return (
    <>
      {field(copy.temperature, 'temperature', 0.1)}
      {field(copy.timeout, 'timeoutMs', 1000)}
      {field(copy.batchSize, 'batchSize', 1)}
      {field(copy.interval, 'intervalMs', 1000)}
      {field(copy.cooldown, 'npcCooldownMs', 1000)}
    </>
  )
}

export default function FanWorldLlmPanel({ settings, onChange, credentials, setCredentials, ready, llm, copy }: Props) {
  return (
    <Flex vertical gap={8}>
      <Typography.Title level={5} style={{ margin: 0 }}>{copy.llmTitle}</Typography.Title>
      <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: 0 }}>{copy.llmIntro}</Typography.Paragraph>
      <Toggles settings={settings} onChange={onChange} copy={copy} />
      <ModelFields settings={settings} onChange={onChange} copy={copy} />
      <NumberFields settings={settings} onChange={onChange} copy={copy} />
      <StudioConnection value={credentials} service={settings.provider} change={next => {
        if (studioAccountChanged(next, credentials)) llm.clearHud()
        setCredentials(next)
      }} />
      <Typography.Text type={ready ? 'success' : 'warning'} style={{ fontSize: 12 }} data-testid="fan-llm-status">
        {ready ? fill(copy.llmReady, { s: Math.round(settings.intervalMs / 1000) }) : copy.llmNotReady}
        {llm.pending && ` · ${copy.llmPending}`}
      </Typography.Text>
      <Button size="small" disabled={!ready || llm.pending} onClick={llm.runNow}>{copy.runNow}</Button>
      {llm.lastError && <Alert type="error" showIcon title={`${copy.lastError}: ${llm.lastError}`} />}
      <Typography.Text type="secondary" style={{ fontSize: 11 }}>{copy.urlHint}</Typography.Text>
      <Hud llm={llm} copy={copy} />
    </Flex>
  )
}
