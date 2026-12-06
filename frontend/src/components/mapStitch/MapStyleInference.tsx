import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Input, Select, Typography } from 'antd'
import type { Lang } from '../../i18n/locales'
import { inferStyleDescription } from '../../lib/mapStyleInference'
import { canConnect, studioModels, type StudioCredentials, type StudioService } from '../../lib/modelStudio'
import { fill } from './copy'
import { planningCopy } from './planningCopy'
import './mapLayout.css'

const { Text } = Typography
const SERVICES: StudioService[] = ['ollama', 'qwen', 'grsai']
const LOCAL_FILE = '__local__'

export interface StyleSourceOption { key: string; label: string; file: File }

interface MapStyleInferenceProps {
  lang: Lang
  /** Local bridge token; the studio relay uses the same loopback token. */
  token: string
  /** Map tiles that can be read. */
  sources: readonly StyleSourceOption[]
  disabled: boolean
  onResult: (text: string) => void
}

function credentialsFor(token: string, service: StudioService, apiKey: string): StudioCredentials {
  return {
    token, region: 'ap-southeast-1', workspace: '', grsaiRoute: 'domestic',
    apiKey: service === 'qwen' ? apiKey : '', grsaiKey: service === 'grsai' ? apiKey : '',
  }
}

/** Fill the style description by asking a vision chat route (local Ollama, or a keyed provider) to read a picture. */
export default function MapStyleInference({ lang, token, sources, disabled, onResult }: MapStyleInferenceProps) {
  const copy = planningCopy[lang]
  const [sourceKey, setSourceKey] = useState<string>(sources[0]?.key ?? '')
  const [localFile, setLocalFile] = useState<File | null>(null)
  const [service, setService] = useState<StudioService>('ollama')
  const [model, setModel] = useState<string>(studioModels.ollama)
  const [apiKey, setApiKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const request = useRef<AbortController | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => () => request.current?.abort(), [])

  const chosen = sourceKey === LOCAL_FILE ? localFile : sources.find(source => source.key === sourceKey)?.file ?? null
  const credentials = credentialsFor(token.trim(), service, apiKey.trim())
  const available = canConnect(credentials, service)

  const run = async () => {
    if (!chosen) {
      setStatus({ type: 'error', text: copy.noImage })
      return
    }
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setStatus(null)
    try {
      const text = await inferStyleDescription({ file: chosen, service, model, credentials, signal: controller.signal })
      onResult(text)
      setStatus({ type: 'success', text: fill(copy.inferDone, { name: chosen.name }) })
    } catch (error) {
      if (!controller.signal.aborted) setStatus({ type: 'error', text: fill(copy.inferFailed, { error: error instanceof Error ? error.message : String(error) }) })
    } finally {
      if (request.current === controller) request.current = null
      setBusy(false)
    }
  }

  const options = [...sources.map(source => ({ value: source.key, label: source.label })), { value: LOCAL_FILE, label: localFile ? localFile.name : copy.pickLocal }]
  return (
    <section className="map-style-inference" aria-label={copy.inferStyle}>
      <Text strong>{copy.inferStyle}</Text>
      <Flex wrap="wrap" gap={8} align="center">
        <Select aria-label={copy.inferSource} style={{ minWidth: 180 }} disabled={busy || disabled} value={sourceKey || undefined} placeholder={copy.inferSource}
          options={options} onChange={value => (value === LOCAL_FILE && !localFile ? fileRef.current?.click() : setSourceKey(value))} />
        <Button disabled={busy || disabled} onClick={() => fileRef.current?.click()}>{copy.pickLocal}</Button>
        <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label={copy.pickLocal}
          onChange={event => {
            const file = event.target.files?.[0] ?? null
            event.currentTarget.value = ''
            if (!file) return
            setLocalFile(file)
            setSourceKey(LOCAL_FILE)
          }} />
      </Flex>
      <Flex wrap="wrap" gap={8} align="center">
        <Select aria-label={copy.service} disabled={busy || disabled} value={service} style={{ minWidth: 170 }}
          options={SERVICES.map(value => ({ value, label: copy.services[value] }))}
          // A key belongs to one provider: switching drops it so it is never sent to another one.
          onChange={value => { setService(value); setModel(studioModels[value]); setApiKey('') }} />
        <Input aria-label={copy.model} style={{ width: 170 }} disabled={busy || disabled} value={model} maxLength={128} onChange={event => setModel(event.target.value)} />
        {service !== 'ollama' && <Input.Password aria-label={copy.apiKey} placeholder={copy.apiKey} style={{ width: 220 }} disabled={busy || disabled}
          autoComplete="off" value={apiKey} onChange={event => setApiKey(event.target.value)} />}
        {busy
          ? <Button danger onClick={() => request.current?.abort()}>{copy.stopInfer}</Button>
          : <Button type="primary" disabled={disabled || !available || !chosen} onClick={() => void run()}>{copy.infer}</Button>}
      </Flex>
      {busy && <Text role="status">{copy.inferring}</Text>}
      {!available && <Text type="secondary">{copy.inferUnavailable}</Text>}
      {status && <Alert type={status.type} showIcon title={status.text} />}
    </section>
  )
}
