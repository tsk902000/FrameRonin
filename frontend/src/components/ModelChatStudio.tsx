import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Flex, Input, Radio, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import {
  canConnect,
  referenceData,
  serializeStudioPayload,
  studioBodyLimit,
  studioRequest,
  useStudioCredentials,
} from '../lib/modelStudio'
import { StudioConnection } from './ModelStudioConnection'

interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  images: string[]
}

export default function ModelChatStudio({ onBack }: { onBack: () => void }) {
  const { t, lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const [credentials, setCredentials] = useStudioCredentials()
  const [provider, setProvider] = useState<'ollama' | 'qwen'>('ollama')
  const [model, setModel] = useState('gemma3')
  const [turns, setTurns] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [refs, setRefs] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const cloud = provider === 'qwen'
  async function send() {
    if (busy || !draft.trim()) return
    const next: ChatMessage[] = [...turns, { role: 'user', text: draft.trim(), images: refs }]
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setError('')
    try {
      const response = await studioRequest(
        'chat',
        credentials,
        { provider, model, messages: next, workspace: credentials.workspace, region: credentials.region },
        cloud,
        controller.signal,
      )
      const { text } = await response.json()
      if (typeof text !== 'string') throw Error('No model reply')
      setTurns([...next, { role: 'assistant', text, images: [] }])
      setDraft('')
      setRefs([])
    } catch (e) {
      if (!controller.signal.aborted) setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  async function add(files: File[]) {
    setBusy(true)
    setError('')
    try {
      if (files.length + refs.length > 4)
        throw Error(
          l(
            'Up to four reference images per message.',
            '每条消息最多四张参考图。',
            '各メッセージの参照画像は4枚までです。',
          ),
        )
      const payload = {
        provider,
        model,
        workspace: credentials.workspace,
        region: credentials.region,
        messages: [...turns, { role: 'user', text: draft, images: refs }],
      }
      const bytes = new Blob([serializeStudioPayload(payload)]).size
      if (bytes + files.reduce((n, f) => n + 4 * Math.ceil(f.size / 3) + 40, 0) > studioBodyLimit)
        throw Error(
          l(
            'The conversation and references exceed 32 MiB. Remove images or start a new conversation.',
            '对话与参考图超过 32 MiB。请移除参考图或新建对话。',
            '会話と参照画像が 32 MiB を超えます。画像を削除するか新しい会話を開始してください。',
          ),
        )
      const images = await Promise.all(files.map((file) => referenceData(file)))
      setRefs([...refs, ...images])
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <Button onClick={onBack}>{t('backToHome')}</Button>
      <Typography.Title level={4}>{l('Model Chat', '模型对话', 'モデルチャット')}</Typography.Title>
      <Flex vertical gap={12}>
        <Radio.Group
          disabled={busy || !!turns.length}
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value)
            setModel(e.target.value === 'ollama' ? 'gemma3' : 'qwen3-vl-plus')
          }}
          options={[
            { label: 'Ollama', value: 'ollama' },
            { label: 'Alibaba Qwen', value: 'qwen' },
          ]}
        />
        <StudioConnection value={credentials} cloud={cloud} disabled={busy} change={next => {
          if (next.workspace !== credentials.workspace || next.region !== credentials.region || next.apiKey !== credentials.apiKey) {
            setTurns([])
            setRefs([])
          }
          setCredentials(next)
        }} />
        <label>
          {l('Model ID', '模型 ID', 'モデル ID')}{' '}
          <Input
            disabled={busy || !!turns.length}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            maxLength={128}
          />
        </label>
        {!cloud && (
          <Typography.Text type="secondary">
            {l(
              'Use an installed Ollama model. Image references require a vision model.',
              '使用已安装的 Ollama 模型。图片参考需要视觉模型。',
              'インストール済みの Ollama モデルを指定してください。画像には視覚モデルが必要です。',
            )}
          </Typography.Text>
        )}
        {turns.map((turn, i) => (
          <article key={i}>
            <strong>{turn.role === 'user' ? l('You', '你', 'あなた') : model}</strong>
            <p style={{ whiteSpace: 'pre-wrap' }}>{turn.text}</p>
            {turn.images.map((src, j) => (
              <img
                key={j}
                src={src}
                alt={l('Reference', '参考图', '参照画像') + ' ' + (j + 1)}
                style={{ maxWidth: 80, maxHeight: 80 }}
              />
            ))}
          </article>
        ))}
        <Input.TextArea
          aria-label={l('Message', '消息', 'メッセージ')}
          rows={3}
          disabled={busy}
          value={draft}
          maxLength={12000}
          onChange={(e) => setDraft(e.target.value)}
        />
        <label>
          {l('Reference images', '参考图片', '参照画像')}{' '}
          <input
            disabled={busy}
            multiple
            accept="image/png,image/jpeg,image/webp"
            type="file"
            onChange={(e) => {
              void add(Array.from(e.target.files || []))
              e.target.value = ''
            }}
          />
        </label>
        <Flex wrap="wrap" gap={8}>
          {refs.map((src, i) => (
            <button
              key={i}
              disabled={busy}
              aria-label={l('Remove reference', '移除参考图', '参照を削除') + ' ' + (i + 1)}
              onClick={() => setRefs(refs.filter((_, j) => j !== i))}
            >
              <img src={src} alt="" style={{ maxWidth: 70, maxHeight: 70 }} /> ×
            </button>
          ))}
        </Flex>
        <Flex gap={8}>
          <Button
            type="primary"
            loading={busy}
            disabled={busy || !canConnect(credentials, cloud) || !model.trim() || !draft.trim() || turns.length >= 80}
            onClick={() => void send()}
          >
            {cloud
              ? l('Send to Alibaba', '发送至阿里云', 'Alibaba に送信')
              : l('Send to Ollama', '发送至 Ollama', 'Ollama に送信')}
          </Button>
          {busy && <Button onClick={() => abort.current?.abort()}>{l('Stop', '停止', '停止')}</Button>}
          <Button
            disabled={busy || !turns.length}
            onClick={() => {
              setTurns([])
              setRefs([])
              setDraft('')
              setError('')
            }}
          >
            {l('New conversation', '新对话', '新しい会話')}
          </Button>
        </Flex>
        {error && <Alert type="error" title={error} />}
      </Flex>
    </Card>
  )
}
