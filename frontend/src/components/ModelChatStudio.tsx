import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Card, Flex, Input, Radio, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import {
  canConnect,
  hostedChatModels,
  studioModels,
  studioAccountChanged,
  type StudioService,
  referenceData,
  serializeStudioPayload,
  studioBodyLimit,
  studioRequest,
  studioSettings,
  useStudioCredentials,
} from '../lib/modelStudio'
import { StudioConnection } from './ModelStudioConnection'
import ModelChatReplyMeta from './ModelChatReplyMeta'
import { CONTINUE_MESSAGE, IMAGE_ANIMATION_INSTRUCTION, parseChatReply, type TokenUsage } from '../lib/modelChatReply'

interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  images: string[]
  usage?: TokenUsage
  truncated?: boolean
}

/** The bridge accepts only role, text and images per message. */
function wireMessages(messages: readonly ChatMessage[]) {
  return messages.map(({ role, text, images }) => ({ role, text, images }))
}

export default function ModelChatStudio({ onBack }: { onBack: () => void }) {
  const { t, lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const [credentials, setCredentials] = useStudioCredentials()
  const [provider, setProvider] = useState<StudioService>('ollama')
  const [model, setModel] = useState('gemma3')
  const [turns, setTurns] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [refs, setRefs] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  async function send() {
    if (busy || abort.current || !draft.trim() || !model.trim() || turns.length >= 80 || !canConnect(credentials, provider)) return
    const next: ChatMessage[] = [...turns, { role: 'user', text: draft.trim(), images: refs }]
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setError('')
    try {
      const response = await studioRequest(
        'chat',
        credentials,
        { provider, model, messages: wireMessages(next), ...studioSettings(credentials, provider) },
        provider,
        controller.signal,
      )
      const { text, usage, truncated } = parseChatReply(await response.json())
      if (controller.signal.aborted) return
      setTurns([...next, { role: 'assistant', text, images: [], usage, truncated }])
      setDraft('')
      setRefs([])
    } catch (e) {
      if (!controller.signal.aborted) setError(String(e))
    } finally {
      abort.current = null
      setBusy(false)
    }
  }
  async function add(files: File[]) {
    setBusy(true)
    setError('')
    try {
      if (provider === 'grsai' && files.some(f => f.size > 5 * 1024 * 1024))
        throw Error(l('GrsAI accepts up to 5 MiB per image.', 'GrsAI 每张图片最多 5 MiB。', 'GrsAI の画像は 1 枚 5 MiB までです。'))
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
        ...studioSettings(credentials, provider),
        messages: wireMessages([...turns, { role: 'user', text: draft, images: refs }]),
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
            const next = e.target.value as StudioService
            setProvider(next)
            setModel(studioModels[next])
            setRefs([])
            setError('')
          }}
          options={[
            { label: 'Ollama', value: 'ollama' },
            { label: 'Alibaba Qwen', value: 'qwen' },
            { label: l('FrameRonin top-up (GrsAI)', 'FrameRonin 代充（GrsAI）', 'FrameRonin チャージ（GrsAI）'), value: 'grsai' },
          ]}
        />
        <StudioConnection value={credentials} service={provider} disabled={busy} change={next => {
          if (studioAccountChanged(next, credentials)) {
            setTurns([])
            setRefs([])
          }
          setCredentials(next)
        }} />
        <label>
          {l('Model ID', '模型 ID', 'モデル ID')}{' '}
          <Input
            list={provider === 'grsai' ? 'hosted-chat-models' : undefined}
            disabled={busy || !!turns.length}
            value={model}
            onChange={(e) => setModel(e.target.value)}
            maxLength={128}
          />
        </label>
        {provider === 'grsai' && <datalist id="hosted-chat-models">{hostedChatModels.map(name => <option key={name} value={name}/>)}</datalist>}
        {provider === 'ollama' && (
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
            {turn.role === 'assistant' && <ModelChatReplyMeta text={turn.text} usage={turn.usage} truncated={turn.truncated}
              disabled={busy} onContinue={i === turns.length - 1 ? () => setDraft(CONTINUE_MESSAGE[lang]) : undefined} />}
          </article>
        ))}
        {turns.length === 0 && !draft && <Flex gap={6} wrap="wrap">
          {[
            l('Write a pixel-art forest scene prompt', '帮我写一段像素风森林场景的提示词', 'ピクセルアートの森のプロンプトを書く'),
            l('Design a game NPC with three lines of dialogue', '设计一个有趣的游戏 NPC 和三句台词', 'ゲーム NPC と3つのセリフを考える'),
            l('How can I make a walk cycle feel natural?', '如何让角色的行走动画更自然？', '歩行アニメーションを自然にするには？'),
          ].map(prompt => <Button key={prompt} disabled={busy} onClick={() => setDraft(prompt)}>{prompt}</Button>)}
          <Button disabled={busy} onClick={() => setDraft(IMAGE_ANIMATION_INSTRUCTION[lang])}>
            {l('Write an animation prompt for my image', '基于图片生成动画提示词', '画像を元にアニメーションのプロンプトを書く')}
          </Button>
        </Flex>}
        <Input.TextArea
          aria-label={l('Message', '消息', 'メッセージ')}
          rows={3}
          disabled={busy}
          value={draft}
          maxLength={provider === 'grsai' ? 20000 : 100000}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() }
          }}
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
            disabled={busy || !canConnect(credentials, provider) || !model.trim() || !draft.trim() || turns.length >= 80}
            onClick={() => void send()}
          >
            {provider === 'grsai' ? l('Send to GrsAI', '发送至 GrsAI', 'GrsAI に送信') : provider === 'qwen'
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
