import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Input, Modal, Radio, Select, Typography } from 'antd'
import { generateAgentImage, type ImageAgent } from '../../api'
import type { AgentImageConnection } from '../../agentImage/context'
import type { Lang } from '../../i18n/locales'
import { mapViewLabels, mapViews, type MapView } from '../../lib/mapView'
import {
  beginnerMapPrompt,
  beginnerRequestProblem,
  findMapStyle,
  mapStylePresets,
  mapTypePresets,
  type MapAspect,
} from '../../lib/mapStylePresets'
import { firstMapGuideReference, firstMapPromptWithGuide, type LayoutGuide } from '../../lib/mapLayoutGuide'
import { fill, type MapStitchCopy } from './copy'
import MapLayoutGuideField from './MapLayoutGuideField'

const { Text } = Typography

interface MapBeginnerWizardProps {
  open: boolean
  lang: Lang
  copy: MapStitchCopy
  provider: ImageAgent
  onProvider: (provider: ImageAgent) => void
  connection: AgentImageConnection
  onConnect: () => void
  initialView: MapView
  onClose: () => void
  onUse: (file: File, view: MapView, aspect: MapAspect) => Promise<boolean>
}

interface Preview { file: File; url: string }

const AGENTS: ImageAgent[] = ['codex', 'antigravity', 'claude']

export default function MapBeginnerWizard(props: MapBeginnerWizardProps) {
  const { open, lang, copy, provider, connection } = props
  const [typeId, setTypeId] = useState('')
  const [styleId, setStyleId] = useState('')
  const [view, setView] = useState<MapView>(props.initialView)
  const [aspect, setAspect] = useState<MapAspect>('16:9')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [using, setUsing] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [layout, setLayout] = useState<LayoutGuide | null>(null)
  const request = useRef<AbortController | null>(null)
  const previewUrl = preview?.url

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const style = findMapStyle(styleId)
  const effectiveView = style?.forcedView ?? view
  const mapRequest = { typeId, styleId, view: effectiveView, aspect, details }
  const problem = beginnerRequestProblem(mapRequest)
  const prompt = problem ? '' : firstMapPromptWithGuide(beginnerMapPrompt(mapRequest), layout, aspect)
  const connected = Boolean(connection.agents?.[provider]) && Boolean(connection.token.trim())

  async function generate() {
    if (problem || busy) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      const guide = await firstMapGuideReference(layout, aspect)
      const blob = await generateAgentImage(provider, prompt, connection.token.trim(), controller.signal, guide ? [guide] : undefined)
      const file = new File([blob], `beginner_map_${typeId}.png`, { type: 'image/png' })
      setPreview({ file, url: URL.createObjectURL(file) })
    } catch (reason) {
      if (!controller.signal.aborted) setError(fill(copy.generationFailed, { error: reason instanceof Error ? reason.message : String(reason) }))
    } finally {
      if (request.current === controller) request.current = null
      setBusy(false)
    }
  }

  async function applyMap() {
    if (!preview) return
    setUsing(true)
    try {
      if (await props.onUse(preview.file, effectiveView, aspect)) props.onClose()
    } finally {
      setUsing(false)
    }
  }

  function close() {
    request.current?.abort()
    props.onClose()
  }

  return (
    <Modal zIndex={2100} width={760} open={open} title={copy.beginnerTitle} onCancel={close} footer={null} mask={{ closable: false }}>
      <Flex vertical gap={14} className="map-beginner">
        <Text type="secondary">{copy.beginnerIntro}</Text>
        <fieldset>
          <legend>{copy.stepType}</legend>
          <Radio.Group className="map-beginner-cards" value={typeId} onChange={event => setTypeId(event.target.value)} disabled={busy}>
            {mapTypePresets.map(preset => (
              <Radio.Button key={preset.id} value={preset.id}>
                <strong>{preset.label[lang]}</strong>
                <small>{preset.description[lang]}</small>
              </Radio.Button>
            ))}
          </Radio.Group>
        </fieldset>
        <fieldset>
          <legend>{copy.stepStyle}</legend>
          <Radio.Group className="map-beginner-cards" value={styleId} onChange={event => setStyleId(event.target.value)} disabled={busy}>
            {mapStylePresets.map(preset => (
              <Radio.Button key={preset.id} value={preset.id}>
                <strong>{preset.label[lang]}</strong>
                <small>{preset.summary[lang]}</small>
              </Radio.Button>
            ))}
          </Radio.Group>
        </fieldset>
        <Flex wrap="wrap" gap={18}>
          <fieldset>
            <legend>{copy.stepView}</legend>
            <Radio.Group value={effectiveView} onChange={event => setView(event.target.value)} disabled={busy}>
              {mapViews.map(value => (
                <Radio.Button key={value} value={value} disabled={Boolean(style?.forcedView && style.forcedView !== value)}>{mapViewLabels[lang][value]}</Radio.Button>
              ))}
            </Radio.Group>
          </fieldset>
          <fieldset>
            <legend>{copy.aspect}</legend>
            <Radio.Group value={aspect} onChange={event => setAspect(event.target.value)} disabled={busy}>
              <Radio.Button value="16:9">{copy.aspectWide}</Radio.Button>
              <Radio.Button value="1:1">{copy.aspectSquare}</Radio.Button>
            </Radio.Group>
          </fieldset>
        </Flex>
        {style?.forcedView && <Alert type="info" showIcon title={copy.viewLocked} />}
        <label>{copy.details}
          <Input.TextArea aria-label={copy.details} rows={2} maxLength={600} disabled={busy} placeholder={copy.detailsPlaceholder} value={details} onChange={event => setDetails(event.target.value)} />
        </label>
        <MapLayoutGuideField lang={lang} aspect={aspect} value={layout} onChange={setLayout} disabled={busy} />
        <label>{copy.promptPreview}
          <Input.TextArea aria-label={copy.promptPreview} readOnly rows={5} value={prompt} />
        </label>
        <Flex wrap="wrap" gap={8} align="center">
          <Select aria-label={copy.agent} value={provider} onChange={props.onProvider} disabled={busy} options={AGENTS.map(value => ({ value, label: value }))} />
          {!connected && <Button onClick={props.onConnect}>{copy.connect}</Button>}
          <Button type="primary" loading={busy} disabled={Boolean(problem) || !connected} onClick={() => void generate()}>
            {preview ? copy.regenerate : copy.generateMap}
          </Button>
          {busy && <Text role="status">{copy.generating}</Text>}
        </Flex>
        {error && <Alert type="error" showIcon title={error} />}
        {preview && (
          <Flex vertical gap={8}>
            <img className="map-beginner-preview" src={preview.url} alt={copy.generatedPreview} />
            <Text type="secondary">{copy.useMapHint}</Text>
            <Button type="primary" loading={using} disabled={busy} onClick={() => void applyMap()}>{copy.useMap}</Button>
          </Flex>
        )}
      </Flex>
    </Modal>
  )
}
