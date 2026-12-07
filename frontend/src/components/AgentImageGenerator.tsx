import { AgentImageImportError } from '../agentImage/context'
import { useEffect, useId, useRef, useState } from 'react'
import { CheckOutlined, CopyOutlined, DownloadOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons'
import { Alert, App, Button, Checkbox, Flex, Input, Select, Tabs, Typography } from 'antd'
import { useAgentImageJobs, useAgentImageSession, type AgentImageDraw, type AgentImageGeneratorOptions, type UseAgentImage } from '../agentImage/context'
import { buildBackgroundRequests } from '../agentImage/backgroundRequests'
import { retryWhileBusy, runDrawPool, useBridgeConcurrency } from '../agentImage/bridgeConcurrency'
import BrowserImageSettings from '../agentImage/BrowserImageSettings'
import { browserKeyOwner, generateBrowserImage } from '../agentImage/browserImage'
import {
  RECHARGE_ASPECT_RATIOS,
  RECHARGE_IMAGE_SIZES,
  RECHARGE_GENERATOR_TAB,
  RECHARGE_MODELS,
  generateRechargeImage,
  type RechargeAspectRatio,
  type RechargeImageSize,
  type RechargeModel,
  type RechargeRoute,
} from '../agentImage/rechargeClient'
import EngineSettingsButtons from '../agentImage/EngineSettingsButtons'
import { generateAgentImage, getImageAgentConcurrency, getImageAgents, type ImageAgent } from '../api'
import { useLanguage } from '../i18n/context'
import { useImageStash } from '../stash/context'

import AreaRepaintEditor from './AreaRepaintEditor'
import { compositeRepaint, cropReference, repaintLabels, type RepaintArea } from './areaRepaint'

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
const REPAINT_PREFIX = 'Repaint the attached crop. Return the complete replacement crop with the same framing and aspect ratio. '
const IMPORT_MIMES = ['image/png', 'image/jpeg', 'image/webp']
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

interface ImagePreview {
  blob: Blob
  filename: string
  url: string
  ready: boolean
}

interface AgentImageGeneratorProps {
  batch?: AgentImageGeneratorOptions['batch']
  initialPrompt?: string
  /** Controlled request text (with `onPromptChange`): the host keeps edits, e.g. across setting changes and remounts. */
  prompt?: string
  onPromptChange?: (value: string) => void
  referenceImage?: File
  referenceImages?: readonly File[]
  onUseImage?: UseAgentImage
  onBusyChange?: (busy: boolean) => void
  showTitle?: boolean
  /** Title for background job cards; the background action is offered when `onBackground` is given. */
  jobTitle?: string
  /**
   * Called after jobs were queued in the global dock so the host can close its dialog. Pass it only when the
   * result callbacks still deliver after the host unmounts; otherwise background results would be lost.
   */
  onBackground?: () => void
  /** Shows the engine settings import/export buttons (always shown with `onBackground`). */
  engineSettings?: boolean
}

const parallelLabels = {
  en: (limit: number, count: number) => `The local bridge runs ${limit} generation${limit === 1 ? '' : 's'} at once, so up to ${Math.min(limit, count)} of these draws run together; the rest start as slots free up.`,
  zh: (limit: number, count: number) => `本地桥接同时运行 ${limit} 个生成，因此这些抽取最多 ${Math.min(limit, count)} 个同时进行，其余在有空位时开始。`,
  ja: (limit: number, count: number) => `ローカルブリッジは同時に ${limit} 件まで生成するため、このうち最大 ${Math.min(limit, count)} 件を同時に実行し、残りは空きが出しだい開始します。`,
}

const backgroundLabels = {
  en: { run: 'Run in background', hint: 'Queues the remaining images in the job dock and closes this dialog. Results arrive in this tool when they finish.' },
  zh: { run: '后台生成', hint: '把剩余图片加入右下角生成进程并关闭此窗口；完成后自动加入当前工具。' },
  ja: { run: 'バックグラウンドで生成', hint: '残りの画像をジョブ欄に追加してこのダイアログを閉じます。完了するとこのツールに追加されます。' },
}

export default function AgentImageGenerator({
  batch,
  initialPrompt = '',
  prompt: controlledPrompt,
  onPromptChange,
  referenceImage,
  referenceImages,
  onUseImage,
  onBusyChange,
  showTitle = true,
  jobTitle,
  onBackground,
  engineSettings = false,
}: AgentImageGeneratorProps) {
  const { t, lang } = useLanguage()
  const [repaint, setRepaint] = useState(false)
  const [area, setArea] = useState<RepaintArea | null>(null)
  const { message } = App.useApp()
  const { addImage } = useImageStash()
  const { provider, setProvider, connection, setConnection, browserKeys, model, recharge, setRecharge, openApiSettings } = useAgentImageSession()
  const { runner } = useAgentImageJobs()
  const { token, agents } = connection
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const requestRef = useRef<AbortController | null>(null)
  const [ownPrompt, setOwnPrompt] = useState(initialPrompt)
  const prompt = controlledPrompt ?? ownPrompt
  const setPrompt = (value: string) => {
    if (onPromptChange) onPromptChange(value)
    else setOwnPrompt(value)
  }
  const [busy, setBusy] = useState<'connect' | 'generate' | null>(null)
  const [completed, setCompleted] = useState(0)
  const [pending, setPending] = useState<{ file: File; url: string; draw?: AgentImageDraw } | null>(null)
  const [stopping, setStopping] = useState(false)
  const stopAfterDraw = useRef(false)
  const batchInserting = useRef(false)
  /** Draw indices already delivered to the tool; parallel batches finish out of order. */
  const finishedDraws = useRef(new Set<number>())
  const batchPrompt = useRef('')
  const [using, setUsing] = useState(false)
  const [localError, setLocalError] = useState('')
  const [importError, setImportError] = useState('')
  const [showManualPrompt, setShowManualPrompt] = useState(false)
  const [preview, setPreview] = useState<ImagePreview | null>(null)
  const [manualReferences, setManualReferences] = useState<File[]>([])
  const [invalidReferences, setInvalidReferences] = useState(false)
  const [lastBatchImage, setLastBatchImage] = useState<File>()

  const batchFull = !!batch && completed >= batch.count
  const repaintAllowed = !batch || !!batch.repaint
  const batchRun = !!batch && !repaint
  const stopLabel = { en: 'Stop after current image', zh: '当前图完成后停止', ja: '現在の画像の完了後に停止' }[lang]
  const name = AGENT_NAMES[provider]
  const description = prompt.trim()
  const canAttachReferences = !referenceImages && !referenceImage && !onUseImage
  const references = referenceImages ?? (referenceImage ? [referenceImage] : manualReferences)
  const referenceHint = {
    en: 'Appearance references (up to 3 images, 20 MiB total)',
    zh: '外观参考（最多 3 张，共 20 MiB）',
    ja: '参考画像（3 枚まで、合計 20 MiB）',
  }[lang]
  const desktopPrompt = [
    t(DESKTOP_PROMPT_KEYS[provider]),
    references.length ? t('agentImageAttachReference') : '',
    description,
    batch ? `Generate ${batch.count - completed} separate PNG images. Return each image as a separate file.` : '',
  ].filter(Boolean).join('\n\n')
  const previewUrl = preview?.url
  const localAgentHost = LOCAL_HOSTS.includes(window.location.hostname)
  const [route, setRoute] = useState(
    RECHARGE_GENERATOR_TAB && localAgentHost && recharge.activated && recharge.apiKey.trim()
      ? 'recharge'
      : localAgentHost
        ? 'local'
        : 'desktop',
  )
  const browser = route === 'browser'
  const isRecharge = route === 'recharge'
  const outputName = browser ? model : isRecharge ? recharge.model : provider
  const bridgeLimit = useBridgeConcurrency(token, !browser && !isRecharge && !!batch?.parallel && !!agents?.[provider])

  useEffect(() => () => requestRef.current?.abort(), [])
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  useEffect(() => () => {
    if (pending) URL.revokeObjectURL(pending.url)
  }, [pending])

  function retainOriginal(file: File, draw?: AgentImageDraw) {
    setPending({ file, url: URL.createObjectURL(file), draw })
  }

  async function insertPending() {
    if (!batch || !pending || requestRef.current || batchInserting.current) return
    batchInserting.current = true
    setUsing(true)
    onBusyChange?.(true)
    setLocalError('')
    try {
      const index = pending.draw?.index ?? nextDrawIndex()
      await batch.onImage(pending.file, pending.draw ?? { index, prompt: description, source: 'import' })
      finishedDraws.current.add(index)
      setCompleted(finishedDraws.current.size)
      setPending(null)
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : String(error))
    } finally {
      batchInserting.current = false
      setUsing(false)
      onBusyChange?.(false)
    }
  }

  /** The first draw of the batch that has not been delivered yet. */
  function nextDrawIndex(): number {
    let index = 0
    while (finishedDraws.current.has(index)) index++
    return index
  }

  /** Generates one batch draw and hands it to the tool; the original is kept for a manual retry when that fails. */
  async function runDraw(index: number, requestToken: string, signal: AbortSignal, retryBusy: boolean) {
    if (!batch) return
    const drawRequest = batch.promptForDraw?.(index)
    const drawPrompt = drawRequest?.prompt ?? description
    const generate = () => browser
      ? generateBrowserImage(model, browserKeys, drawPrompt, references, signal)
      : isRecharge
        ? generateRechargeImage({
            apiKey: recharge.apiKey,
            localToken: requestToken,
            route: recharge.route,
            model: recharge.model,
            prompt: drawPrompt,
            references,
            imageSize: recharge.imageSize,
            aspectRatio: recharge.aspectRatio,
            signal,
          })
        : generateAgentImage(provider, drawPrompt, requestToken, signal, references)
    const image = retryBusy ? await retryWhileBusy(generate, signal) : await generate()
    signal.throwIfAborted()
    const file = new File([image], `spritebook-${outputName}-${index + 1}.png`, { type: image.type })
    const draw: AgentImageDraw = {
      index,
      prompt: drawPrompt,
      description: drawRequest?.description,
      source: browser ? 'browser' : isRecharge ? 'recharge' : 'agent',
      provider: outputName,
    }
    try {
      await batch.onImage(file, draw)
    } catch (error) {
      retainOriginal(file, draw)
      throw error
    }
    finishedDraws.current.add(index)
    setLastBatchImage(file)
    setCompleted(finishedDraws.current.size)
  }

  /** Runs the remaining draws one at a time, or up to the bridge's limit at once for a parallel batch. */
  async function runBatch(requestToken: string, signal: AbortSignal) {
    if (!batch) return
    stopAfterDraw.current = false
    setStopping(false)
    const todo = Array.from({ length: batch.count }, (_, index) => index).filter(index => !finishedDraws.current.has(index))
    const limit = batch.parallel && !browser && !isRecharge ? bridgeLimit ?? await getImageAgentConcurrency(requestToken, signal) : 1
    await runDrawPool(todo, limit, index => runDraw(index, requestToken, signal, !!batch.parallel && !browser && !isRecharge),
      () => stopAfterDraw.current || signal.aborted)
  }

  /** In a batch the prompt is unlocked for the repaint instruction and restored when repaint is turned off. */
  function toggleRepaint(checked: boolean) {
    if (batch && checked) batchPrompt.current = prompt
    if (batch && !checked) setPrompt(batchPrompt.current)
    setRepaint(checked)
    setArea(null)
  }

  function showImage(blob: Blob, filename: string) {
    setImportError('')
    setPreview({ blob, filename, url: URL.createObjectURL(blob), ready: false })
  }

  async function runGenerationAction(action: 'connect' | 'generate') {
    if ((!browser && !localAgentHost) || requestRef.current || using || (action === 'generate' && pending)) return
    const request = new AbortController()
    const requestToken = token.trim()
    requestRef.current = request
    setBusy(action)
    onBusyChange?.(true)
    setLocalError('')
    try {
      if (action === 'connect') {
        setConnection((current) => ({ ...current, agents: null }))
        const available = await getImageAgents(requestToken, request.signal)
        if (!request.signal.aborted) {
          setConnection((current) => current.token.trim() === requestToken ? { ...current, agents: available } : current)
        }
      } else if (repaint && area) {
        const ref = await cropReference(area)
        const instructions = REPAINT_PREFIX + description
        const result = await generateAgentImage(provider, instructions, requestToken, request.signal, ref,
          patch => compositeRepaint(area, patch))
        if (!request.signal.aborted) showImage(result, `spritebook-${provider}-repaint.png`)
      } else if (batch) {
        await runBatch(requestToken, request.signal)
      } else {
        const png = browser
          ? await generateBrowserImage(model, browserKeys, description, references, request.signal)
          : isRecharge
            ? await generateRechargeImage({
                apiKey: recharge.apiKey,
                localToken: requestToken,
                route: recharge.route,
                model: recharge.model,
                prompt: description,
                references,
                imageSize: recharge.imageSize,
                aspectRatio: recharge.aspectRatio,
                signal: request.signal,
              })
            : await generateAgentImage(provider, description, requestToken, request.signal, references)
        if (!request.signal.aborted) showImage(png, `spritebook-${outputName}.png`)
      }
    } catch (error) {
      if (!request.signal.aborted) {
        const fallback = action === 'connect' ? 'agentImageConnectFailed' : 'agentImageGenerateFailed'
        setLocalError(error instanceof Error && error.message ? error.message : t(fallback))
      }
    } finally {
      requestRef.current = null
      if (!request.signal.aborted) {
        setBusy(null)
        onBusyChange?.(false)
      }
    }
  }

  /** Queues the remaining draws in the global job dock so the dialog can close while they run. */
  function runInBackground() {
    if (!onBackground || !localAgentHost || requestRef.current || using || pending || repaint) return
    const requests = buildBackgroundRequests({
      title: jobTitle ?? t('agentImageTitle'), description, provider, token: token.trim(), references, batch, completed, onUseImage,
    })
    if (!requests.length) return
    void runner.enqueue(requests)
    onBackground()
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
    if (batch) {
      if (!pending && completed < batch.count) retainOriginal(file)
    } else showImage(file, file.name)
  }

  async function sendPreviewToTool() {
    if (!onUseImage || !preview?.ready || using || busy !== null) return
    setUsing(true)
    onBusyChange?.(true)
    setImportError('')
    try {
      const file = new File([preview.blob], preview.filename, { type: preview.blob.type })
      await onUseImage(file)
    } catch (error) {
      setImportError(error instanceof AgentImageImportError ? error.message : t('agentImageUseFailed'))
    } finally {
      setUsing(false)
      onBusyChange?.(false)
    }
  }

  return (
    <section aria-labelledby={showTitle ? `${id}-title` : undefined} style={{ maxWidth: 720 }}>
      {showTitle && (
        <Title id={`${id}-title`} level={5} style={{ marginTop: 0 }}>
          {t('agentImageTitle')}
        </Title>
      )}

      <Flex vertical gap={12}>
        {!browser && !isRecharge && <Flex vertical gap={4} style={{ maxWidth: 256 }}>
          <Text strong><label htmlFor={`${id}-provider`}>{t('agentImageProvider')}</label></Text>
          <Select
            id={`${id}-provider`}
            options={AGENT_OPTIONS}
            value={provider}
            disabled={busy === 'generate' || using || completed > 0 || !!pending}
            onChange={(next: ImageAgent) => {
              setProvider(next)
              setLocalError('')
            }}
          />
        </Flex>}
        {!browser && !isRecharge && (engineSettings || onBackground) && <EngineSettingsButtons disabled={busy === 'generate' || using || completed > 0 || !!pending} />}

        <Flex vertical gap={4}>
          <Text strong><label htmlFor={`${id}-prompt`}>{t('agentImagePrompt')}</label></Text>
          <Input.TextArea
            id={`${id}-prompt`}
            rows={3}
            maxLength={repaint ? 4000 - REPAINT_PREFIX.length : 4000} showCount={repaint}
            value={prompt}
            placeholder={t('agentImagePromptPlaceholder')}
            disabled={busy === 'generate' || using || (!repaint && completed > 0) || !!pending}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </Flex>
        {canAttachReferences && !repaint && <Flex vertical align="start" gap={4}>
          <label>{referenceHint} <input type="file" accept={IMPORT_MIMES.join(',')} multiple disabled={busy !== null || using}
            onChange={event => {
              const files = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              const invalid = files.length > 3 || files.some(f => !IMPORT_MIMES.includes(f.type) || !f.size)
                || files.reduce((bytes, f) => bytes + f.size, 0) > 20 * 1024 * 1024
              setManualReferences(invalid ? [] : files)
              setInvalidReferences(invalid)
            }} /></label>
          {invalidReferences && <span role="alert">{t('agentImageImportInvalid')} {referenceHint}</span>}
          {(manualReferences.length > 0 || invalidReferences) && <Button size="small" disabled={busy !== null || using} onClick={() => {
            setManualReferences([])
            setInvalidReferences(false)
          }}>{{ en: 'Clear references', zh: '清除参考图', ja: '参考画像をクリア' }[lang]}</Button>}
        </Flex>}
        {references.map((file, index) => (
          <Text key={index} type="secondary">{t('agentImageReferenceSelected', { name: file.name })}</Text>
        ))}
      </Flex>

      <Tabs
        activeKey={route}
        onChange={next => {
          setRoute(next)
          if (repaint) toggleRepaint(false)
          setLocalError('')
        }}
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
                      disabled={busy !== null || using}
                      onChange={(event) => {
                        setConnection({ token: event.target.value, agents: null })
                        setLocalError('')
                      }}
                    />
                    <Button
                      loading={busy === 'connect'}
                      disabled={!token.trim() || busy === 'generate' || using}
                      onClick={() => void runGenerationAction('connect')}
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
                {repaintAllowed && <Checkbox checked={repaint} disabled={busy !== null || using} onChange={event => toggleRepaint(event.target.checked)}>{repaintLabels[lang].mode}</Checkbox>}
                {repaint && <AreaRepaintEditor area={area} onChange={setArea} preview={preview?.ready ? preview.blob : lastBatchImage} disabled={busy !== null || using} />}

                <div>
                  <Button
                    type="primary"
                    loading={busy === 'generate'}
                    disabled={!!pending || (batchRun && batchFull) || !agents?.[provider] || !description || (!repaint && invalidReferences) || (repaint && (!area || description.length + REPAINT_PREFIX.length > 4000)) || busy === 'connect' || using}
                    onClick={() => void runGenerationAction('generate')}
                  >
                    {busy === 'generate' ? t('agentImageGenerating') : repaint ? repaintLabels[lang].run : t('agentImageGenerate')}{batchRun && ` (${completed}/${batch.count})`}
                  </Button>
                  {batchRun && busy === 'generate' && <Button disabled={stopping} onClick={() => {
                    stopAfterDraw.current = true
                    setStopping(true)
                  }}>{stopLabel}</Button>}
                  {onBackground && !repaint && <Button
                    style={{ marginInlineStart: 8 }}
                    disabled={!!pending || (batchRun && batchFull) || !agents?.[provider] || !description || invalidReferences || busy !== null || using}
                    onClick={runInBackground}
                  >
                    {backgroundLabels[lang].run}{batch && ` (${batch.count - completed})`}
                  </Button>}
                </div>
                {onBackground && !repaint && <Text type="secondary">{backgroundLabels[lang].hint}</Text>}
                {batch?.parallel && bridgeLimit !== null && !repaint && <Text type="secondary" data-testid="bridge-limit">
                  {parallelLabels[lang](bridgeLimit, batch.count)}</Text>}
              </Flex>
            ),
          },
          {
            key: 'recharge',
            label: { en: 'Recharge API', zh: '代充 API', ja: 'チャージ API' }[lang],
            children: (
              <Flex vertical gap={10} style={{ maxWidth: 480 }}>
                <Text type="secondary">
                  {{
                    en: 'Generate with your Recharge API key via the local backend (GrsAI domestic/global route).',
                    zh: '通过本地后端使用代充 API 密钥生图（支持国内免魔法线路与 Nano Banana 2.1 / Pro）。',
                    ja: 'ローカルバックエンド経由でチャージ API キーから画像を生成します。',
                  }[lang]}
                </Text>
                <Flex gap={8} wrap="wrap" align="center">
                  <Button size="small" onClick={openApiSettings}>
                    {{ en: 'Open Global API Settings', zh: '打开全局 API 设置', ja: 'グローバル API 設定を開く' }[lang]}
                  </Button>
                  {recharge.credits !== null && (
                    <Text type="secondary">
                      {{ en: `Credits: ${recharge.credits}`, zh: `剩余次数：${recharge.credits}`, ja: `残高: ${recharge.credits}` }[lang]}
                    </Text>
                  )}
                </Flex>
                <Flex vertical gap={4}>
                  <Text strong><label htmlFor={`${id}-recharge-key`}>{{ en: 'Recharge API Key', zh: '代充 API Key', ja: 'チャージ API キー' }[lang]}</label></Text>
                  <Input.Password
                    id={`${id}-recharge-key`}
                    autoComplete="off"
                    value={recharge.apiKey}
                    disabled={busy !== null || using}
                    onChange={e => setRecharge(prev => ({ ...prev, apiKey: e.target.value }))}
                  />
                </Flex>
                <Flex vertical gap={4}>
                  <Text strong><label htmlFor={`${id}-recharge-token`}>{t('agentImageToken')}</label></Text>
                  <Input.Password
                    id={`${id}-recharge-token`}
                    autoComplete="off"
                    value={token}
                    disabled={busy !== null || using}
                    onChange={e => setConnection({ token: e.target.value, agents: null })}
                  />
                </Flex>
                <Flex gap={8} wrap="wrap">
                  <Select<RechargeRoute>
                    style={{ minWidth: 160 }}
                    value={recharge.route}
                    disabled={busy !== null || using}
                    onChange={value => setRecharge(prev => ({ ...prev, route: value }))}
                    options={[
                      { value: 'domestic', label: lang === 'zh' ? '国内线路（免魔法）' : 'Domestic (CN)' },
                      { value: 'global', label: lang === 'zh' ? '海外线路' : 'Global' },
                    ]}
                  />
                  <Select<RechargeModel>
                    style={{ minWidth: 160 }}
                    value={recharge.model}
                    disabled={busy !== null || using}
                    onChange={value => setRecharge(prev => ({ ...prev, model: value }))}
                    options={RECHARGE_MODELS.map(m => ({ value: m, label: m }))}
                  />
                  <Select<RechargeImageSize>
                    style={{ width: 88 }}
                    value={recharge.imageSize}
                    disabled={busy !== null || using}
                    onChange={value => setRecharge(prev => ({ ...prev, imageSize: value }))}
                    options={RECHARGE_IMAGE_SIZES.map(s => ({ value: s, label: s }))}
                  />
                  <Select<RechargeAspectRatio>
                    style={{ width: 92 }}
                    value={recharge.aspectRatio}
                    disabled={busy !== null || using}
                    onChange={value => setRecharge(prev => ({ ...prev, aspectRatio: value }))}
                    options={RECHARGE_ASPECT_RATIOS.map(r => ({ value: r, label: r }))}
                  />
                </Flex>
                <Flex gap={8} align="center">
                  <Button
                    type="primary"
                    loading={busy === 'generate'}
                    disabled={!recharge.apiKey.trim() || !token.trim() || !description || invalidReferences || !!pending || batchFull || busy !== null || using}
                    onClick={() => void runGenerationAction('generate')}
                  >
                    {busy === 'generate' ? t('agentImageGenerating') : t('agentImageGenerate')}{batch && ` (${completed}/${batch.count})`}
                  </Button>
                  {batch && busy === 'generate' && <Button disabled={stopping} onClick={() => {
                    stopAfterDraw.current = true
                    setStopping(true)
                  }}>{stopLabel}</Button>}
                </Flex>
              </Flex>
            ),
          },
          {
            key: 'browser',
            label: { en: 'Browser API', zh: '浏览器 API', ja: 'ブラウザ API' }[lang],
            children: <Flex vertical gap={10} style={{ maxWidth: 440 }}>
              <BrowserImageSettings disabled={busy !== null || using} lockModel={completed > 0} />
              <Button type="primary" loading={busy === 'generate'}
                disabled={!browserKeys[browserKeyOwner(model)].trim() || !description || invalidReferences || !!pending || batchFull || busy !== null || using}
                onClick={() => void runGenerationAction('generate')}>{t('agentImageGenerate')}{batch && ` (${completed}/${batch.count})`}</Button>
              {batch && busy === 'generate' && <Button disabled={stopping} onClick={() => {
                stopAfterDraw.current = true
                setStopping(true)
              }}>{stopLabel}</Button>}
            </Flex>,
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
                    disabled={!description || !!pending || batchFull}
                    onClick={() => void copyPrompt()}
                  >
                    {t('agentImageCopyPrompt')}
                  </Button>
                  <Button
                    icon={<UploadOutlined />}
                    disabled={busy === 'generate' || using || !!pending || batchFull}
                    onClick={() => inputRef.current?.click()}
                  >
                    {t('agentImageImport')}{batch && ` (${completed}/${batch.count})`}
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
        ].filter(({ key }) => key === 'recharge' ? RECHARGE_GENERATOR_TAB && localAgentHost : localAgentHost || key !== 'local').map(item => ({ ...item, disabled: busy !== null || using }))}
      />

      {localError && <Alert type="error" title={localError} showIcon />}
      {pending && <Flex gap={8} wrap align="center" style={{ marginTop: 12 }}>
        <Text>{pending.file.name}</Text>
        <Button icon={<DownloadOutlined />} href={pending.url} download={pending.file.name}>{t('agentImageDownload')}</Button>
        <Button loading={using} disabled={busy !== null} onClick={() => void insertPending()}>{t('agentImageUseInTool')}</Button>
      </Flex>}
      {importError && <Alert type="error" title={importError} showIcon style={{ marginTop: 12 }} />}
      {preview && (
        <Flex vertical gap={8} align="start" style={{ marginTop: 16 }}>
          <img
            src={preview.url}
            alt={t('agentImagePreview')}
            style={{ maxWidth: '100%', maxHeight: 320, objectFit: 'contain' }}
            onLoad={() => {
              setPreview((current) => current?.url === preview.url ? { ...current, ready: true } : current)
            }}
            onError={() => {
              setPreview(null)
              setImportError(t('agentImageImportInvalid'))
            }}
          />
          <Flex gap={8} wrap>
            {onUseImage && (
              <Button
                type="primary"
                icon={<CheckOutlined aria-hidden="true" />}
                loading={using}
                disabled={!preview.ready || busy !== null}
                onClick={() => void sendPreviewToTool()}
              >
                {t('agentImageUseInTool')}
              </Button>
            )}
            <Button icon={<DownloadOutlined />} href={preview.url} download={preview.filename} disabled={!preview.ready}>
              {t('agentImageDownload')}
            </Button>
            <Button
              icon={<PlusOutlined />}
              disabled={!preview.ready}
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
