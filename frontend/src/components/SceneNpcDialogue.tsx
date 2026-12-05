import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Input } from 'antd'
import { useLanguage } from '../i18n/context'
import { canConnect, studioRequest, type StudioCredentials } from '../lib/modelStudio'
import { StudioConnection } from './ModelStudioConnection'
import type { Actor } from '../lib/scenePlayground'

export default function SceneNpcDialogue({
  actor,
  credentials,
  setCredentials,
  provider,
  setProvider,
  model,
  setModel,
}: {
  actor: Actor
  credentials: StudioCredentials
  setCredentials: (credentials: StudioCredentials) => void
  provider: 'ollama' | 'qwen'
  setProvider: (provider: 'ollama' | 'qwen') => void
  model: string
  setModel: (model: string) => void
}) {
  const { lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const [draft, setDraft] = useState('')
  const [turns, setTurns] = useState<{ role: 'user' | 'assistant'; text: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const cloud = provider === 'qwen'
  const ready = canConnect(credentials, cloud) && /^[a-zA-Z0-9_./:-]{1,128}$/.test(model)
  async function send() {
    if (!ready || !draft.trim() || active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    const next = [...turns, { role: 'user' as const, text: draft.trim() }]
    try {
      const prompt = `Roleplay the NPC "${actor.name}". Speak briefly in character. Authored dialogue: ${JSON.stringify(actor.dialogue)}. Answer the player's next message in ${lang}.`
      const response = await studioRequest(
        'chat',
        credentials,
        {
          provider,
          model,
          workspace: credentials.workspace,
          region: credentials.region,
          messages: next
            .slice(-21)
            .map((message, index) =>
              index === 0 ? { ...message, text: prompt + '\nPlayer: ' + message.text } : message,
            ),
        },
        cloud,
        controller.signal,
      )
      const { text } = await response.json()
      if (typeof text !== 'string' || !text.trim()) throw Error('No NPC reply')
      if (!controller.signal.aborted) {
        setTurns([...next, { role: 'assistant', text }])
        setDraft('')
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(String(e))
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return (
    <fieldset>
      <legend>
        {l('Model conversation with', '与角色对话', 'モデルで会話')} {actor.name}
      </legend>
      <Flex vertical gap={6}>
        <label>
          {l('Dialogue provider', '对话服务', '会話プロバイダー')}{' '}
          <select
            disabled={busy}
            value={provider}
            onChange={(e) => {
              const next = e.target.value as typeof provider
              setProvider(next)
              setModel(next === 'ollama' ? 'gemma3' : 'qwen3-vl-plus')
              setTurns([])
            }}
          >
            <option value="ollama">Ollama</option>
            <option value="qwen">Alibaba Model Studio</option>
          </select>
        </label>
        <label>
          {l('Dialogue model', '对话模型', '会話モデル')}{' '}
          <Input
            disabled={busy}
            value={model}
            maxLength={128}
            onChange={(e) => {
              setModel(e.target.value)
              setTurns([])
            }}
          />
        </label>
        <StudioConnection value={credentials} cloud={cloud} disabled={busy} change={next => {
          if (next.workspace !== credentials.workspace || next.region !== credentials.region || next.apiKey !== credentials.apiKey) setTurns([])
          setCredentials(next)
        }} />
        {turns.map((m, index) => (
          <p key={index}>
            <b>{m.role === 'assistant' ? actor.name : l('Player', '玩家', 'プレイヤー')}</b> {m.text}
          </p>
        ))}
        <label>
          {l('Say to NPC', '对 NPC 说', 'NPC に話す')}{' '}
          <Input.TextArea
            disabled={busy}
            value={draft}
            maxLength={4000}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <Button disabled={!ready || !draft.trim() || busy} loading={busy} onClick={() => void send()}>
          {l('Send to NPC', '发送给 NPC', 'NPC に送信')}
        </Button>
        {error && <Alert type="error" title={error} />}
      </Flex>
    </fieldset>
  )
}
