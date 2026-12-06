import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, Input, Modal, Radio, Select, Typography } from 'antd'
import { generateAgentImage, type ImageAgent } from '../../api'
import type { AgentImageConnection } from '../../agentImage/context'
import type { Lang } from '../../i18n/locales'
import { CUSTOM_DESCRIPTION_LIMIT, customMapPrompt, customRequestProblem, layoutImageProblem } from '../../lib/mapCustomPrompt'
import { mapViewLabels, mapViews, type MapView } from '../../lib/mapView'
import {
  beginnerMapPrompt,
  beginnerRequestProblem,
  findMapStyle,
  mapAspects,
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
  /** Frame to start from (the last one used). */
  initialAspect?: MapAspect
  /** Custom generation: the user writes the whole brief and may add a layout image, instead of picking a type and style. */
  custom?: boolean
  onClose: () => void
  onUse: (file: File, view: MapView, aspect: MapAspect) => Promise<boolean>
}

/** An image file with its object URL; the URL is released when the file is replaced or the wizard closes. */
interface Preview { file: File; url: string }

const AGENTS: ImageAgent[] = ['codex', 'antigravity', 'claude']

function useRevokeOnChange(url: string | undefined): void {
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url)
  }, [url])
}

function CustomBrief({ copy, busy, description, onDescription, layout, onLayout, onError }: {
  copy: MapStitchCopy; busy: boolean; description: string; onDescription: (text: string) => void
  layout: Preview | null; onLayout: (layout: Preview | null) => void; onError: (text: string) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const choose = (file: File | undefined) => {
    if (!file) return
    const problem = layoutImageProblem(file)
    if (problem) onError(problem === 'notImage' ? copy.layoutNotImage : copy.layoutTooLarge)
    else onLayout({ file, url: URL.createObjectURL(file) })
  }
  return <>
    <label>{copy.customDescription}
      <Input.TextArea aria-label={copy.customDescription} rows={5} maxLength={CUSTOM_DESCRIPTION_LIMIT} showCount disabled={busy}
        placeholder={copy.customPlaceholder} value={description} onChange={event => onDescription(event.target.value)} />
    </label>
    <fieldset>
      <legend>{copy.layoutImage}</legend>
      <Text type="secondary">{copy.layoutHint}</Text>
      <input ref={inputRef} hidden type="file" accept="image/*" aria-label={copy.layoutImage}
        onChange={event => { choose(event.target.files?.[0]); event.target.value = '' }} />
      <Flex gap={8} align="center" wrap="wrap" className="map-beginner-layout-row">
        <Button disabled={busy} onClick={() => inputRef.current?.click()}>{copy.layoutChoose}</Button>
        {layout && <Button disabled={busy} onClick={() => onLayout(null)}>{copy.layoutRemove}</Button>}
        {layout && <img className="map-beginner-layout" src={layout.url} alt={copy.layoutPreview} />}
      </Flex>
    </fieldset>
  </>
}

function PresetSteps({ lang, copy, busy, typeId, onType, styleId, onStyle }: {
  lang: Lang; copy: MapStitchCopy; busy: boolean; typeId: string; onType: (id: string) => void; styleId: string; onStyle: (id: string) => void
}) {
  return <>
    <fieldset>
      <legend>{copy.stepType}</legend>
      <Radio.Group className="map-beginner-cards" value={typeId} onChange={event => onType(event.target.value)} disabled={busy}>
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
      <Radio.Group className="map-beginner-cards" value={styleId} onChange={event => onStyle(event.target.value)} disabled={busy}>
        {mapStylePresets.map(preset => (
          <Radio.Button key={preset.id} value={preset.id}>
            <strong>{preset.label[lang]}</strong>
            <small>{preset.summary[lang]}</small>
          </Radio.Button>
        ))}
      </Radio.Group>
    </fieldset>
  </>
}

export default function MapBeginnerWizard(props: MapBeginnerWizardProps) {
  const { open, lang, copy, provider, connection, custom = false } = props
  const [typeId, setTypeId] = useState('')
  const [styleId, setStyleId] = useState('')
  const [view, setView] = useState<MapView>(props.initialView)
  const [aspect, setAspect] = useState<MapAspect>(props.initialAspect ?? '16:9')
  const [details, setDetails] = useState('')
  const [description, setDescription] = useState('')
  const [layout, setLayout] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [using, setUsing] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  /** Beginner mode: the drawn layout guide (the custom mode's uploaded layout image is `layout`). */
  const [guide, setGuide] = useState<LayoutGuide | null>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])
  useRevokeOnChange(preview?.url)
  useRevokeOnChange(layout?.url)

  const style = custom ? undefined : findMapStyle(styleId)
  const effectiveView = style?.forcedView ?? view
  const mapRequest = { typeId, styleId, view: effectiveView, aspect, details }
  const customRequest = { description, view: effectiveView, aspect, hasLayout: Boolean(layout) }
  const problem = custom ? customRequestProblem(customRequest) : beginnerRequestProblem(mapRequest)
  const prompt = problem ? ''
    : custom ? customMapPrompt(customRequest)
    : firstMapPromptWithGuide(beginnerMapPrompt(mapRequest), guide, aspect)
  const connected = Boolean(connection.agents?.[provider]) && Boolean(connection.token.trim())

  async function generate() {
    if (problem || busy) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    try {
      const guideImage = custom ? null : await firstMapGuideReference(guide, aspect)
      const references = custom ? (layout ? [layout.file] : undefined) : (guideImage ? [guideImage] : undefined)
      const blob = await generateAgentImage(provider, prompt, connection.token.trim(), controller.signal, references)
      const file = new File([blob], custom ? 'custom_map.png' : `beginner_map_${typeId}.png`, { type: 'image/png' })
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
    <Modal zIndex={2100} width={760} open={open} title={custom ? copy.customTitle : copy.beginnerTitle} onCancel={close} footer={null} mask={{ closable: false }}>
      <Flex vertical gap={14} className="map-beginner">
        <Text type="secondary">{custom ? copy.customIntro : copy.beginnerIntro}</Text>
        {custom
          ? <CustomBrief copy={copy} busy={busy} description={description} onDescription={setDescription} layout={layout}
              onLayout={next => { setError(''); setLayout(next) }} onError={setError} />
          : <PresetSteps lang={lang} copy={copy} busy={busy} typeId={typeId} onType={setTypeId} styleId={styleId} onStyle={setStyleId} />}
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
              {mapAspects.map(value => <Radio.Button key={value} value={value}>{copy.aspectLabels[value]}</Radio.Button>)}
            </Radio.Group>
          </fieldset>
        </Flex>
        {style?.forcedView && <Alert type="info" showIcon title={copy.viewLocked} />}
        {!custom && <label>{copy.details}
          <Input.TextArea aria-label={copy.details} rows={2} maxLength={600} disabled={busy} placeholder={copy.detailsPlaceholder} value={details} onChange={event => setDetails(event.target.value)} />
        </label>}
        {!custom && <MapLayoutGuideField lang={lang} aspect={aspect} value={guide} onChange={setGuide} disabled={busy} />}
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
