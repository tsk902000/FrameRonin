import { useState } from 'react'
import { App, Button, Flex, InputNumber, Select, Typography, Upload } from 'antd'
import { DeleteOutlined, FileTextOutlined, PictureOutlined, SwapOutlined } from '@ant-design/icons'
import { downloadPublicFile } from '../../lib/downloadPublicFile'
import { sheetGrid } from '../../lib/layerComposer/geometry'
import { MAX_IMAGE_MB } from '../../lib/layerComposer/render'
import type { FrameMode, LayerKind, SheetAsset } from '../../lib/layerComposer/types'
import OfficialWeaponPicker from '../OfficialWeaponPicker'
import { PublisherAssetPicker } from '../PublisherAssets'
import StashDropZone from '../StashDropZone'
import type { ComposerCopy } from './composerCopy'
import { PANEL_STYLE } from './panelStyle'
import type { LayerComposerController } from './useLayerComposer'

const IMAGE_ACCEPT = '.png,.jpg,.jpeg,.jfif,.webp,.gif,.bmp'
const JSON_ACCEPT = '.json,application/json'
const THUMB = { background: 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 12px 12px', border: '1px solid #9a8b78', borderRadius: 6 }

interface DropAreaProps {
  copy: ComposerCopy
  label: string
  multiple: boolean
  onFiles: (files: File[]) => void
}

function DropArea({ copy, label, multiple, onFiles }: DropAreaProps) {
  const { message } = App.useApp()
  return (
    <StashDropZone onStashDrop={file => onFiles([file])} maxSizeMB={MAX_IMAGE_MB} onSizeError={() => message.error(copy.imageSize)}>
      <Upload.Dragger accept={IMAGE_ACCEPT} multiple={multiple} showUploadList={false}
        beforeUpload={(file, list) => { if (file === list[0]) onFiles(multiple ? list : [file]); return false }}>
        <p className="ant-upload-drag-icon"><PictureOutlined /></p>
        <p className="ant-upload-text">{label}</p>
      </Upload.Dragger>
    </StashDropZone>
  )
}

export function CharacterPanel({ c, copy }: { c: LayerComposerController; copy: ComposerCopy }) {
  const s = c.sources
  const grid = c.derived.grid
  const clip = s.actions?.clips.find(item => item.name === s.actionName)
  return (
    <section aria-label={copy.character} style={PANEL_STYLE}>
      <Flex vertical gap={10}>
        <Typography.Text strong>{copy.character}</Typography.Text>
        <DropArea copy={copy} label={copy.characterUpload} multiple={false} onFiles={files => void s.loadCharacter(files[0])} />
        {s.character && (
          <Flex gap={10} align="center">
            <img src={s.character.url} alt={s.character.file.name} style={{ ...THUMB, width: 64, height: 64, objectFit: 'contain', imageRendering: 'pixelated' }} />
            <Typography.Text type="secondary">{s.character.file.name} · {s.character.width} × {s.character.height}px</Typography.Text>
          </Flex>
        )}
        <Upload accept={JSON_ACCEPT} showUploadList={false} beforeUpload={file => { void s.loadActions(file); return false }}>
          <Button icon={<FileTextOutlined />}>{copy.loadJson}</Button>
        </Upload>
        {s.actions && (
          <Flex vertical gap={6}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.jsonMeta(s.actions.fileName, s.actions.clips.length)}</Typography.Text>
            <Select aria-label={copy.action} value={s.actionName} onChange={s.selectAction}
              options={[{ value: '', label: copy.allFrames }, ...s.actions.clips.map(item => ({ value: item.name, label: `${item.name} (${item.frames.length})` }))]} />
          </Flex>
        )}
        <Flex gap={10}>
          <label style={{ flex: 1 }}>{copy.cols}<InputNumber aria-label={copy.cols} min={1} max={64} precision={0} value={s.cols} onChange={v => s.setCols(v ?? 1)} style={{ width: '100%' }} /></label>
          <label style={{ flex: 1 }}>{copy.rows}<InputNumber aria-label={copy.rows} min={1} max={64} precision={0} value={s.rows} onChange={v => s.setRows(v ?? 1)} style={{ width: '100%' }} /></label>
        </Flex>
        {grid && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.gridMeta(grid.frameW, grid.frameH, grid.frameCount)}</Typography.Text>}
        {clip && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.actionMeta(clip.name, c.frameCount)}</Typography.Text>}
      </Flex>
    </section>
  )
}

interface AssetCardProps {
  c: LayerComposerController
  copy: ComposerCopy
  kind: LayerKind
  asset: SheetAsset
}

function AssetCard({ c, copy, kind, asset }: AssetCardProps) {
  const grid = sheetGrid(asset.sheet.width, asset.sheet.height, asset.cols, asset.rows)
  const s = c.sources
  return (
    <div style={{ border: '1px solid var(--ant-color-border-secondary, #ddd)', borderRadius: 8, padding: 10 }}>
      <Flex gap={10} align="center">
        <img src={asset.sheet.url} alt="" style={{ ...THUMB, width: 56, height: 56, objectFit: 'contain', imageRendering: 'pixelated', flexShrink: 0 }} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <Typography.Text strong ellipsis style={{ display: 'block' }}>{asset.name}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{grid ? copy.gridMeta(grid.frameW, grid.frameH, grid.frameCount) : copy.invalidGrid}</Typography.Text>
        </div>
        <Upload accept={IMAGE_ACCEPT} showUploadList={false} beforeUpload={file => { void s.replaceAsset(kind, asset.id, file); return false }}>
          <Button size="small" icon={<SwapOutlined />}>{copy.replaceImage}</Button>
        </Upload>
        <Button size="small" danger icon={<DeleteOutlined />} aria-label={copy.removeAsset(asset.name)} onClick={() => c.removeAsset(kind, asset.id)} />
      </Flex>
      <Flex gap={8} style={{ marginTop: 8 }}>
        <InputNumber aria-label={copy.assetCols(asset.name)} prefix={copy.cols} min={1} max={64} precision={0} value={asset.cols}
          onChange={v => s.patchAsset(kind, asset.id, { cols: Math.max(1, Math.min(64, v ?? 1)) })} style={{ flex: 1 }} />
        <InputNumber aria-label={copy.assetRows(asset.name)} prefix={copy.rows} min={1} max={64} precision={0} value={asset.rows}
          onChange={v => s.patchAsset(kind, asset.id, { rows: Math.max(1, Math.min(64, v ?? 1)) })} style={{ flex: 1 }} />
      </Flex>
      <Select aria-label={copy.frameMatch(asset.name)} value={asset.frameMode} style={{ width: '100%', marginTop: 8 }}
        onChange={(frameMode: FrameMode) => s.patchAsset(kind, asset.id, { frameMode })}
        options={[{ value: 'loop', label: copy.loop }, { value: 'clamp', label: copy.clamp }]} />
    </div>
  )
}

function PublisherWeapons({ c, copy }: { c: LayerComposerController; copy: ComposerCopy }) {
  const { message } = App.useApp()
  const [loading, setLoading] = useState(false)
  const choose = async (id: number, url: string) => {
    setLoading(true)
    const controller = new AbortController()
    try {
      const file = await downloadPublicFile(url, controller.signal, 1024 * 1024, `weapon-${id}.png`, 'image/png')
      await c.sources.addAssets('weapon', [file])
      message.success(copy.publisherWeapon)
    } catch {
      message.error(copy.publisherFailed)
    } finally {
      setLoading(false)
    }
  }
  return <OfficialWeaponPicker disabled={loading} choose={(id, url) => void choose(id, url)} />
}

export function AssetPanel({ c, copy, kind }: { c: LayerComposerController; copy: ComposerCopy; kind: LayerKind }) {
  const assets = kind === 'weapon' ? c.sources.weapons : c.sources.effects
  const title = kind === 'weapon' ? copy.weapon : copy.effect
  const jsonDisabled = !assets.length || !c.frameCount
  return (
    <section aria-label={title} style={PANEL_STYLE}>
      <Flex vertical gap={10}>
        <Typography.Text strong>{title}</Typography.Text>
        <DropArea copy={copy} label={kind === 'weapon' ? copy.weaponUpload : copy.effectUpload} multiple onFiles={files => void c.sources.addAssets(kind, files)} />
        {kind === 'weapon' && <PublisherWeapons c={c} copy={copy} />}
        {kind === 'weapon' && <PublisherAssetPicker kinds={['weapon']} onChoose={async file => { await c.sources.addAssets('weapon', [file]) }} />}
        {assets.map(asset => <AssetCard key={asset.id} c={c} copy={copy} kind={kind} asset={asset} />)}
        {kind === 'weapon' && (
          <Upload accept={JSON_ACCEPT} showUploadList={false} disabled={jsonDisabled} beforeUpload={file => { void c.loadWeaponJson(file); return false }}>
            <Button icon={<FileTextOutlined />} disabled={jsonDisabled}>{copy.loadWeaponJson}</Button>
          </Upload>
        )}
      </Flex>
    </section>
  )
}
