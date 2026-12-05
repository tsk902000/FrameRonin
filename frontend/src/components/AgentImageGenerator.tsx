import { useEffect, useId, useRef, useState } from 'react'
import { CopyOutlined, DownloadOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Flex, Input, Select, Tabs, Typography } from 'antd'
import { generateAgentImage, getImageAgents, type ImageAgent } from '../api'
import { useLanguage } from '../i18n/context'
import { useImageStash } from '../stash/context'

const { Text, Title } = Typography

const AGENT_NAMES: Record<ImageAgent, string> = {
  codex: 'Codex',
  antigravity: 'Antigravity',
  claude: 'Claude Code',
}

const AGENT_OPTIONS = Object.entries(AGENT_NAMES).map(([value, label]) => ({ value, label }))
const DESKTOP_PROMPT_KEYS: Record<ImageAgent, string> = {
  codex: 'agentImageCodexPrompt',
  antigravity: 'agentImageAntigravityPrompt',
  claude: 'agentImageClaudePrompt',
}
const IMPORT_MIMES = ['image/png', 'image/jpeg', 'image/webp']
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

interface ImagePreview {
  blob: Blob
  filename: string
  url: string
}

export default function AgentImageGenerator() {
  const { t } = useLanguage()
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const requestRef = useRef<AbortController | null>(null)
  const [provider, setProvider] = useState<ImageAgent>('codex')
  const [prompt, setPrompt] = useState('')
  const [token, setToken] = useState('')
  const [agents, setAgents] = useState<Record<ImageAgent, boolean> | null>(null)
  const [busy, setBusy] = useState<'connect' | 'generate' | null>(null)
  const [localError, setLocalError] = useState('')
  const [importError, setImportError] = useState('')
  const [showManualPrompt, setShowManualPrompt] = useState(false)
  const [preview, setPreview] = useState<ImagePreview | null>(null)

  const name = AGENT_NAMES[provider]
  const description = prompt.trim()
  const desktopPrompt = `${t(DESKTOP_PROMPT_KEYS[provider])}\n\n${description}`
  const previewUrl = preview?.url
  const localAgentHost = LOCAL_HOSTS.includes(window.location.hostname)

  useEffect(() => () => requestRef.current?.abort(), [])
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  function showImage(blob: Blob, filename: string) {
    setImportError('')
    setPreview({ blob, filename, url: URL.createObjectURL(blob) })
  }

  async function runLocalAction(action: 'connect' | 'generate') {
    if (!localAgentHost || requestRef.current) return
    const request = new AbortController()
    requestRef.current = request
    setBusy(action)
    setLocalError('')
    try {
      if (action === 'connect') {
        setAgents(null)
        const available = await getImageAgents(token.trim(), request.signal)
        if (!request.signal.aborted) setAgents(available)
      } else {
        const png = await generateAgentImage(provider, description, token.trim(), request.signal)
        if (!request.signal.aborted) showImage(png, `frameronin-${provider}.png`)
      }
    } catch (error) {
      if (!request.signal.aborted) {
        const fallback = action === 'connect' ? 'agentImageConnectFailed' : 'agentImageGenerateFailed'
        setLocalError(error instanceof Error && error.message ? error.message : t(fallback))
      }
    } finally {
      requestRef.current = null
      if (!request.signal.aborted) setBusy(null)
    }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(desktopPrompt)
      setShowManualPrompt(false)
      void message.success(t('agentImagePromptCopied'))
    } catch {
      setShowManualPrompt(true)
    }
  }

  function importImage(file: File | undefined) {
    if (!file) return
    if (!IMPORT_MIMES.includes(file.type)) {
      setImportError(t('agentImageImportInvalid'))
      return
    }
    showImage(file, file.name)
  }

  return (
    <section aria-labelledby={`${id}-title`} style={{ maxWidth: 720 }}>
      <Title id={`${id}-title`} level={5} style={{ marginTop: 0 }}>
        {t('agentImageTitle')}
      </Title>

      <Flex vertical gap={12}>
        <Flex vertical gap={4} style={{ maxWidth: 256 }}>
          <Text strong><label htmlFor={`${id}-provider`}>{t('agentImageProvider')}</label></Text>
          <Select
            id={`${id}-provider`}
            options={AGENT_OPTIONS}
            value={provider}
            disabled={busy === 'generate'}
            onChange={(next: ImageAgent) => {
              setProvider(next)
              setLocalError('')
            }}
          />
        </Flex>

        <Flex vertical gap={4}>
          <Text strong><label htmlFor={`${id}-prompt`}>{t('agentImagePrompt')}</label></Text>
          <Input.TextArea
            id={`${id}-prompt`}
            rows={3}
            maxLength={4000}
            value={prompt}
            placeholder={t('agentImagePromptPlaceholder')}
            disabled={busy === 'generate'}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </Flex>
      </Flex>

      <Tabs
        defaultActiveKey={localAgentHost ? 'local' : 'desktop'}
        items={[
          {
            key: 'local',
            label: t('agentImageLocalTab'),
            children: (
              <Flex vertical gap={12}>
                <Text type="secondary">{t('agentImageLocalHint')}</Text>
                <Flex vertical gap={4} style={{ maxWidth: 400 }}>
                  <Text strong><label htmlFor={`${id}-token`}>{t('agentImageToken')}</label></Text>
                  <Flex gap={8}>
                    <Input.Password
                      id={`${id}-token`}
                      autoComplete="off"
                      value={token}
                      disabled={busy !== null}
                      onChange={(event) => {
                        setToken(event.target.value)
                        setAgents(null)
                        setLocalError('')
                      }}
                    />
                    <Button
                      loading={busy === 'connect'}
                      disabled={!token.trim() || busy === 'generate'}
                      onClick={() => void runLocalAction('connect')}
                    >
                      {t('agentImageConnect')}
                    </Button>
                  </Flex>
                </Flex>

                {agents && (
                  <Text type={agents[provider] ? 'success' : 'warning'} role="status">
                    {agents[provider]
                      ? t('agentImageAvailable', { name })
                      : t('agentImageUnavailable', { name })}
                  </Text>
                )}
                {localError && <Alert type="error" title={localError} showIcon />}
                <div>
                  <Button
                    type="primary"
                    loading={busy === 'generate'}
                    disabled={!agents?.[provider] || !description || busy === 'connect'}
                    onClick={() => void runLocalAction('generate')}
                  >
                    {t(busy === 'generate' ? 'agentImageGenerating' : 'agentImageGenerate')}
                  </Button>
                </div>
              </Flex>
            ),
          },
          {
            key: 'desktop',
            label: t('agentImageDesktopTab'),
            children: (
              <Flex vertical gap={12}>
                <Text type="secondary">{t('agentImageDesktopHint', { name })}</Text>
                {provider === 'claude' && <Text type="secondary">{t('agentImageClaudeToolHint')}</Text>}
                <Flex gap={8} wrap>
                  <Button
                    type="primary"
                    icon={<CopyOutlined />}
                    disabled={!description}
                    onClick={() => void copyPrompt()}
                  >
                    {t('agentImageCopyPrompt')}
                  </Button>
                  <Button
                    icon={<UploadOutlined />}
                    disabled={busy === 'generate'}
                    onClick={() => inputRef.current?.click()}
                  >
                    {t('agentImageImport')}
                  </Button>
                  <input
                    ref={inputRef}
                    type="file"
                    accept={IMPORT_MIMES.join(',')}
                    hidden
                    onChange={(event) => {
                      importImage(event.target.files?.[0])
                      event.target.value = ''
                    }}
                  />
                </Flex>
                {showManualPrompt && description && (
                  <Flex vertical gap={4}>
                    <Text><label htmlFor={`${id}-copy`}>{t('agentImageManualCopy')}</label></Text>
                    <Input.TextArea
                      id={`${id}-copy`}
                      readOnly
                      value={desktopPrompt}
                      autoSize={{ minRows: 2, maxRows: 6 }}
                      onFocus={(event) => event.target.select()}
                    />
                  </Flex>
                )}
              </Flex>
            ),
          },
        ].filter(({ key }) => localAgentHost || key === 'desktop')}
      />

      {importError && <Alert type="error" title={importError} showIcon style={{ marginTop: 12 }} />}
      {preview && (
        <Flex vertical gap={8} align="start" style={{ marginTop: 16 }}>
          <img
            src={preview.url}
            alt={t('agentImagePreview')}
            style={{ maxWidth: '100%', maxHeight: 320, objectFit: 'contain' }}
            onError={() => {
              setPreview(null)
              setImportError(t('agentImageImportInvalid'))
            }}
          />
          <Flex gap={8} wrap>
            <Button icon={<DownloadOutlined />} href={preview.url} download={preview.filename}>
              {t('agentImageDownload')}
            </Button>
            <Button
              icon={<PlusOutlined />}
              onClick={() => {
                addImage(URL.createObjectURL(preview.blob), preview.filename)
                void message.success(t('agentImageStashed'))
              }}
            >
              {t('agentImageStash')}
            </Button>
          </Flex>
        </Flex>
      )}
    </section>
  )
}
