import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, AutoComplete, Button, Checkbox, Flex, Input, Select, Tag, Typography, message } from 'antd'
import { useAgentImageGenerator } from '../../agentImage/context'
import { useLanguage } from '../../i18n/context'
import { ASSET_COPY } from '../../lib/assetStudio/copy'
import { SheetError } from '../../lib/assetStudio/process'
import { CUSTOM_COPY, fill } from '../../lib/customActions/copy'
import { BACKGROUND_COLORS, parseBackground } from '../../lib/customActions/reference'
import { downloadBlob } from '../../lib/imageFileInput'
import { PARALLAX_COPY } from '../../lib/parallax/copy'
import { DEFAULT_BACKGROUND, parallaxPrompt, sheetAspect, type ParallaxSettings } from '../../lib/parallax/prompt'
import type { ParallaxResult } from '../../lib/parallax/results'
import { SCENES, sceneLayers, sceneScreen } from '../../lib/parallax/scenes'
import { DEFAULT_VIEW, MAX_IMPORTED_LAYERS, VIEWS, type LayerSpec } from '../../lib/parallax/types'
import { errorText } from '../../lib/spriteCanvas'
import { ReferencePreview, StyleReference } from '../assetStudio/AssetStudioSetup'
import { AgentRunner } from '../CustomActionsJobs'
import { useFileUrl } from '../mapStitch/useFileUrl'
import { useRunDraft } from '../useRunDraft'
import ParallaxLayersEditor from './ParallaxLayersEditor'
import { importOwnLayers, sheetReferences, useParallaxJobs, type ParallaxRunContext } from './parallaxRun'

interface Props { onResult: (result: ParallaxResult) => void }

const MAX_THEME = 300
const MAX_NAME = 40
const IMAGE_TYPES = 'image/png,image/jpeg,image/webp'
const FULL_LINE = { flexBasis: '100%' }

/** The generated sheet the layers were cut from. */
function SheetPreview({ raw, label }: { raw: File; label: string }) {
  const { lang } = useLanguage()
  const url = useFileUrl(raw)
  return <div className="ca-job-preview as-preview">
    {url && <img src={url} alt={label} />}
    <Button size="small" type="link" onClick={() => downloadBlob(raw, raw.name)}>{CUSTOM_COPY[lang].originalImage}</Button>
  </div>
}

/**
 * Background Studio's setup as three steps on the left (style, layers, generate) and the output on the right (the
 * sheet, or the user's own layer images), in the same layout as the other studios.
 */
export default function ParallaxSetup({ onResult }: Props) {
  const { lang } = useLanguage()
  const copy = PARALLAX_COPY[lang], studio = ASSET_COPY[lang], shared = CUSTOM_COPY[lang]
  const { openGenerator } = useAgentImageGenerator()
  // Kept while the page is closed, so a running sheet keeps its layers and progress when the user returns.
  const [name, setName] = useRunDraft('background:name', '')
  const [theme, setTheme] = useRunDraft('background:theme', '')
  const [reference, setReference] = useRunDraft<File | undefined>('background:reference', undefined)
  const [background, setBackground] = useRunDraft('background:background', DEFAULT_BACKGROUND.input)
  const [viewIndex, setViewIndex] = useRunDraft('background:view', VIEWS.indexOf(DEFAULT_VIEW))
  const [guide, setGuide] = useRunDraft('background:guide', true)
  const [layers, setLayers] = useRunDraft<LayerSpec[]>('background:layers', sceneLayers(SCENES[0]!.id, lang))
  const [importing, setImporting] = useState(false)
  const sheetInput = useRef<HTMLInputElement>(null)
  const ownInput = useRef<HTMLInputElement>(null)
  const parsed = parseBackground(background)
  const hex = parsed?.hex ?? DEFAULT_BACKGROUND.hex, backgroundName = parsed?.name ?? DEFAULT_BACKGROUND.name
  const view = VIEWS[viewIndex] ?? DEFAULT_VIEW
  const settings: ParallaxSettings = useMemo(() => ({ theme, background: hex, backgroundName, guide }), [theme, hex, backgroundName, guide])
  const context: ParallaxRunContext = useMemo(() => ({ layers, view, settings, reference, name, title: copy.title }),
    [layers, view, settings, reference, name, copy.title])
  const jobs = useParallaxJobs(context)
  const { pendingResult, takeResult, state } = jobs
  const described = layers.every(layer => layer.prompt.trim())
  const ready = layers.length > 0 && described && !!parsed
  const status = state?.status ?? 'pending'
  const [across, down] = sheetAspect(layers.length)
  const sheetTitle = `${copy.title} · ${copy.sheet}`
  const named = (indexes: readonly number[]) => indexes.map(index => layers[index]?.label ?? String(index + 1)).join(' · ')

  // A background finished in the background (also while this page was closed) opens as soon as the page shows it.
  useEffect(() => {
    if (!pendingResult) return
    const result = takeResult()
    if (result) onResult(result)
  }, [pendingResult, takeResult, onResult])

  async function openDialog() {
    try {
      const references = await sheetReferences(layers, settings, reference)
      openGenerator({
        title: sheetTitle, initialPrompt: parallaxPrompt(layers, settings, !!reference),
        referenceImages: references.length ? references : undefined, onUseImage: file => jobs.accept(file),
      })
    } catch (error) {
      void message.error(errorText(error))
    }
  }

  async function importOwn(files: File[]) {
    if (!files.length) return
    if (files.length > MAX_IMPORTED_LAYERS) {
      void message.warning(fill(copy.ownLimit, { n: MAX_IMPORTED_LAYERS }))
      return
    }
    setImporting(true)
    try {
      await importOwnLayers(files, context)
    } catch (error) {
      void message.error((error instanceof SheetError && studio.errors[error.code]) || errorText(error))
    } finally {
      setImporting(false)
    }
  }

  /**
   * A scene replaces the layers and brings the screen colour its palette stays away from. It takes the place of
   * another scene's colour and of text that is no colour; a colour of the user's own, which no scene brings, stays.
   */
  const applyScene = (sceneId: string) => {
    setLayers(sceneLayers(sceneId, lang))
    if (!parsed || SCENES.some(scene => scene.screen.hex === parsed.hex)) setBackground(sceneScreen(sceneId).input)
  }

  const downloadGuide = () => sheetReferences(layers, { ...settings, guide: true })
    .then(([file]) => { if (file) downloadBlob(file, file.name) }, error => void message.error(errorText(error)))

  return <div className="ca-studio">
    <div className="ca-steps">
      <section className="ca-step" aria-labelledby="bg-step-style">
        <Typography.Title level={5} id="bg-step-style">{studio.stepStyle}</Typography.Title>
        <label>{copy.backgroundName}<Input aria-label={copy.backgroundName} maxLength={MAX_NAME} value={name} placeholder={copy.name}
          onChange={event => setName(event.target.value)} /></label>
        <label>{studio.theme}<Input.TextArea aria-label={studio.theme} rows={2} maxLength={MAX_THEME} value={theme} placeholder={copy.theme}
          onChange={event => setTheme(event.target.value)} /></label>
        <StyleReference reference={reference} onChange={setReference} />
      </section>

      <section className="ca-step" aria-labelledby="bg-step-layers">
        <Typography.Title level={5} id="bg-step-layers">{copy.stepLayers}</Typography.Title>
        <ParallaxLayersEditor layers={layers} onChange={setLayers} onScene={applyScene} />
      </section>

      <section className="ca-step" aria-labelledby="bg-generate">
        <Typography.Title level={5} id="bg-generate">{shared.stepGenerate}</Typography.Title>
        <label>{copy.viewSize} <Select<number> aria-label={copy.viewSize} value={viewIndex} onChange={setViewIndex} style={{ width: 130 }}
          options={VIEWS.map(([width, height], index) => ({ value: index, label: `${width}×${height}` }))} /></label>
        <Typography.Text type="secondary">{copy.viewHint}</Typography.Text>
        {!ready && <Typography.Text type="warning">{!layers.length ? copy.needLayers : !described ? copy.needPrompt : shared.backgroundInvalid}</Typography.Text>}
        <AgentRunner copy={shared} busy={jobs.busy} disabled={!ready} onStop={jobs.stop} runLabel={fill(copy.run, { n: layers.length })}
          onRun={(provider, token) => void jobs.runAll(provider, token, () => sheetTitle)} />
        <details className="ca-advanced">
          <summary>{shared.advanced}</summary>
          <Flex vertical gap={10} style={{ marginTop: 10 }}>
            <Flex gap={8} wrap align="center">
              <label>{shared.background} <AutoComplete aria-label={shared.background} value={background} onChange={setBackground} style={{ width: 160 }}
                options={BACKGROUND_COLORS.map(color => ({ value: color.names[lang], label: `${color.names[lang]} · ${color.hex}` }))} /></label>
              <span aria-hidden style={{ width: 20, height: 20, borderRadius: 4, border: '1px solid #9a8b78', background: parsed?.hex ?? 'transparent' }} />
              <Typography.Text type={parsed ? 'secondary' : 'danger'}>{parsed ? shared.backgroundHint : shared.backgroundInvalid}</Typography.Text>
            </Flex>
            <Checkbox checked={guide} onChange={event => setGuide(event.target.checked)}>{studio.guide}</Checkbox>
            <Typography.Text type="secondary">{studio.guideHint}</Typography.Text>
          </Flex>
        </details>
      </section>
    </div>

    <div className="ca-output">
      {reference && <ReferencePreview reference={reference} label={studio.styleReference} />}
      <section className="ca-step" aria-labelledby="bg-sheet">
        <Typography.Title level={5} id="bg-sheet">{copy.sheet}</Typography.Title>
        <div className="ca-job" data-status={status} data-job="1">
          <Typography.Text strong>{fill(copy.sheetInfo, { n: layers.length, aspect: `${across}:${down}` })}</Typography.Text>
          <Tag>{shared[status]}</Tag>
          <Typography.Text type="secondary" style={FULL_LINE}>{layers.map(layer => layer.label).join(' · ')}</Typography.Text>
          <Button size="small" type="primary" disabled={!ready || jobs.busy || status === 'running'} onClick={() => void openDialog()}>{shared.generateJob}</Button>
          <Button size="small" disabled={!layers.length || !parsed || status === 'running'} onClick={() => sheetInput.current?.click()}>{copy.importSheet}</Button>
          <input ref={sheetInput} type="file" hidden accept={IMAGE_TYPES} aria-label={copy.importSheet} onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void jobs.accept(file)
          }} />
          <Button size="small" type="link" disabled={!layers.length} onClick={() => void downloadGuide()}>{studio.guideLink}</Button>
          {state?.error && <Typography.Text type="danger" style={FULL_LINE} role="alert">{(state.errorCode && studio.errors[state.errorCode]) ?? state.error}</Typography.Text>}
          {!!state?.report?.empty.length && <Typography.Text type="warning" style={FULL_LINE} data-sheet-empty>{fill(copy.empty, { list: named(state.report.empty) })}</Typography.Text>}
          {!!state?.report?.solid.length && <Typography.Text type="warning" style={FULL_LINE} data-sheet-solid>{fill(copy.solid, { list: named(state.report.solid) })}</Typography.Text>}
          {status === 'done' && state?.raw && <SheetPreview raw={state.raw} label={copy.sheet} />}
        </div>
        <Typography.Text type="secondary" className="custom-actions-caption">{shared.continueNote}</Typography.Text>
        {jobs.paused && <Alert type="warning" showIcon title={fill(shared.quotaPaused, { reason: jobs.paused })} data-quota-paused />}
        {jobs.error && <Typography.Paragraph type="danger" role="alert">{jobs.error}</Typography.Paragraph>}
        <Flex gap={8} wrap>
          <Button disabled={jobs.busy} onClick={jobs.reset}>{shared.resetJobs}</Button>
        </Flex>
      </section>

      <section className="ca-step" aria-labelledby="bg-own">
        <Typography.Title level={5} id="bg-own">{copy.ownTitle}</Typography.Title>
        <Typography.Text type="secondary">{copy.ownHint}</Typography.Text>
        <Flex gap={8} wrap>
          <Button loading={importing} disabled={!parsed} onClick={() => ownInput.current?.click()}>{copy.ownButton}</Button>
        </Flex>
        <input ref={ownInput} type="file" hidden multiple accept={IMAGE_TYPES} aria-label={copy.ownButton} onChange={event => {
          const files = [...event.currentTarget.files ?? []]
          event.currentTarget.value = ''
          void importOwn(files)
        }} />
      </section>
    </div>
  </div>
}
