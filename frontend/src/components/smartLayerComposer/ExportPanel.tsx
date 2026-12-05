import { useEffect, useRef, useState } from 'react'
import { App, Button, Col, Flex, InputNumber, Row, Space, Typography } from 'antd'
import { DownloadOutlined, MergeCellsOutlined, PictureOutlined, SaveOutlined } from '@ant-design/icons'
import { downloadBlob } from '../../lib/imageFileInput'
import { buildCompositeZip, buildGodotZip, buildLayersZip, buildWeaponLibraryZip } from '../../lib/layerComposer/exports'
import { pickAsset, safeSlug } from '../../lib/layerComposer/geometry'
import { buildProjectJson, type ProjectMeta } from '../../lib/layerComposer/project'
import { canvasPng, renderAll, type RenderedSheets } from '../../lib/layerComposer/render'
import type { ComposeInput } from '../../lib/layerComposer/types'
import { MAX_MERGE_FILES, MAX_WEAPON_JSON_BYTES, mergeWeaponJson } from '../../lib/layerComposer/weaponLibrary'
import { sequenceGif } from '../../lib/sequenceFrames'
import StashableImage from '../StashableImage'
import type { ComposerCopy } from './composerCopy'
import { PANEL_STYLE } from './panelStyle'
import type { LayerComposerController } from './useLayerComposer'

interface PreviewResult {
  url: string
  blob: Blob
  rendered: RenderedSheets
  input: ComposeInput
}

function useCheckedInput(c: LayerComposerController, copy: ComposerCopy) {
  const { message } = App.useApp()
  return (): ComposeInput | null => {
    const { sources, derived } = c
    if (!sources.character || (!derived.weapons.length && !derived.effects.length)) {
      message.warning(copy.needInputs)
      return null
    }
    if (!derived.grid || derived.weapons.length !== sources.weapons.length || derived.effects.length !== sources.effects.length) {
      message.warning(copy.invalidGrid)
      return null
    }
    if (!derived.input) message.warning(copy.noFrames)
    return derived.input
  }
}

async function mergeFiles(files: File[]) {
  const texts = await Promise.all(files.map(async file => {
    if (file.size > MAX_WEAPON_JSON_BYTES) throw new Error(`JSON_TOO_LARGE:${file.name}`)
    return { fileName: file.name, text: await file.text() }
  }))
  return mergeWeaponJson(texts)
}

/** Picks two or more weapon.json files and downloads their merged actions. */
function MergeWeaponJsonButton({ copy }: { copy: ComposerCopy }) {
  const { message } = App.useApp()
  const input = useRef<HTMLInputElement>(null)
  const merge = async (files: File[]) => {
    const json = files.filter(file => /\.json$/i.test(file.name)).slice(0, MAX_MERGE_FILES)
    if (json.length < 2) {
      message.warning(copy.mergeNeedFiles)
      return
    }
    try {
      const result = await mergeFiles(json)
      downloadBlob(new Blob([result.json], { type: 'application/json' }), 'weapon.json')
      message.success(result.duplicates.length ? copy.mergeDuplicates(result.actionCount, result.duplicates.join(', ')) : copy.mergeDone(result.actionCount))
    } catch (error) {
      message.error(`${copy.mergeFailed}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return (
    <>
      <input ref={input} type="file" accept=".json,application/json" multiple hidden aria-label={copy.mergeWeaponJson}
        onChange={event => { void merge(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = '' }} />
      <Button icon={<MergeCellsOutlined />} onClick={() => input.current?.click()}>{copy.mergeWeaponJson}</Button>
    </>
  )
}

interface CompositePreviewProps {
  copy: ComposerCopy
  result: PreviewResult
  baseName: string
  fps: number
}

function CompositePreview({ copy, result, baseName, fps }: CompositePreviewProps) {
  const exportGif = () => {
    const delay = Math.max(20, Math.round(1000 / fps))
    downloadBlob(sequenceGif(result.rendered.frames.map(frame => ({ canvas: frame.composite, delay }))), `${baseName}_composite_preview.gif`)
  }
  return (
    <Flex vertical gap={8} style={{ marginTop: 14 }}>
      <Space wrap>
        <Typography.Text strong>{copy.compositePreview}</Typography.Text>
        <Button size="small" icon={<DownloadOutlined />} onClick={() => downloadBlob(result.blob, `${baseName}_composite_preview.png`)}>{copy.downloadPng}</Button>
        <Button size="small" icon={<DownloadOutlined />} onClick={exportGif}>{copy.exportGif}</Button>
      </Space>
      <div style={{ background: 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px', padding: 12, borderRadius: 8, display: 'inline-block', maxWidth: '100%', alignSelf: 'start' }}>
        <StashableImage src={result.url} alt={copy.compositeAlt}
          style={{ width: Math.min(640, result.rendered.sheets.composite.width * 4), maxWidth: '100%', height: 'auto', imageRendering: 'pixelated', display: 'block' }} />
      </div>
    </Flex>
  )
}

export default function ExportPanel({ c, copy }: { c: LayerComposerController; copy: ComposerCopy }) {
  const { message } = App.useApp()
  const checkedInput = useCheckedInput(c, copy)
  const [preview, setPreview] = useState<PreviewResult | null>(null)
  const previewUrl = useRef<string | null>(null)
  const frameCount = c.frameCount
  const outputCols = Math.max(1, Math.min(c.outputCols, Math.max(1, frameCount)))
  const meta: ProjectMeta = { cols: c.sources.cols, rows: c.sources.rows, actions: c.sources.actions, actionName: c.sources.actionName, outputCols, fps: c.sources.fps }
  const baseName = safeSlug(c.sources.character?.file.name ?? 'layer-composer', 'layer_composer')
  const current = preview && preview.input === c.derived.input ? preview : null

  useEffect(() => () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
  }, [])

  const run = async (key: string, task: (input: ComposeInput) => Promise<void>) => {
    const input = checkedInput()
    if (!input) return
    c.setBusy(key)
    try {
      await task(input)
    } catch (error) {
      message.error(`${copy.exportFailed}: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      c.setBusy(null)
    }
  }

  const generatePreview = () => run('preview', async input => {
    const rendered = renderAll(input, outputCols)
    const blob = await canvasPng(rendered.sheets.composite)
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = URL.createObjectURL(blob)
    setPreview({ url: previewUrl.current, blob, rendered, input })
    message.success(copy.previewDone)
  })

  const exportZip = (key: string, build: (input: ComposeInput, rendered: RenderedSheets) => Promise<Blob>, suffix: string) =>
    run(key, async input => {
      downloadBlob(await build(input, renderAll(input, outputCols)), `${baseName}_${suffix}.zip`)
      message.success(copy.exportDone)
    })

  const exportLibrary = () => run('library', async input => {
    const weapon = pickAsset(input.placements[c.frame], input.weapons) ?? input.weapons[0]
    if (!weapon) {
      message.warning(copy.noWeaponOnFrame)
      return
    }
    const { blob, folder } = await buildWeaponLibraryZip(input, meta, weapon)
    downloadBlob(blob, `${folder}_weapon_library.zip`)
    message.success(copy.exportDone)
  })

  const exportJson = () => run('json', async input => {
    downloadBlob(new Blob([buildProjectJson(input, meta)], { type: 'application/json' }), 'layer_composer.json')
  })

  const busy = c.busy
  return (
    <section aria-label={copy.generatePreview} style={PANEL_STYLE}>
      <Row gutter={[12, 12]} align="middle">
        <Col xs={24} md={6}>
          <Flex gap={8}>
            <label style={{ flex: 1 }}>{copy.outputCols}<InputNumber aria-label={copy.outputCols} min={1} max={Math.max(1, frameCount)} precision={0} value={outputCols} onChange={v => c.setOutputCols(Math.max(1, Math.round(v ?? 1)))} style={{ width: '100%' }} /></label>
            <label style={{ flex: 1 }}>{copy.fps}<InputNumber aria-label={copy.fps} min={1} max={60} precision={0} value={c.sources.fps} onChange={v => c.sources.setFps(v ?? 8)} style={{ width: '100%' }} /></label>
          </Flex>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.outputMeta(outputCols, Math.max(1, Math.ceil(frameCount / outputCols)))}</Typography.Text>
        </Col>
        <Col xs={24} md={18}>
          <Space wrap>
            <Button icon={<PictureOutlined />} loading={busy === 'preview'} onClick={() => void generatePreview()}>{copy.generatePreview}</Button>
            <Button type="primary" icon={<DownloadOutlined />} loading={busy === 'layers'} onClick={() => void exportZip('layers', (input, r) => buildLayersZip(input, meta, r), 'layers')}>{copy.exportLayers}</Button>
            <Button icon={<DownloadOutlined />} loading={busy === 'composite'} onClick={() => void exportZip('composite', (input, r) => buildCompositeZip(input, meta, r), 'composite')}>{copy.exportComposite}</Button>
            <Button icon={<SaveOutlined />} onClick={() => void exportJson()}>{copy.downloadJson}</Button>
            <Button icon={<DownloadOutlined />} loading={busy === 'godot'} onClick={() => void exportZip('godot', (input, r) => buildGodotZip(input, meta, r, c.frame), 'godot')}>{copy.exportGodot}</Button>
            <Button icon={<DownloadOutlined />} loading={busy === 'library'} onClick={() => void exportLibrary()}>{copy.exportLibrary}</Button>
            <MergeWeaponJsonButton copy={copy} />
          </Space>
        </Col>
      </Row>
      {current && <CompositePreview copy={copy} result={current} baseName={baseName} fps={c.sources.fps} />}
    </section>
  )
}
