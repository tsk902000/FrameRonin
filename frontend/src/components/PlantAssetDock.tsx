// Vegetation Asset Dock: one slot per plant kind for a user GLB mesh or a sprite PNG, with scale or height, and
// asset-pack save/load. Used by the Terrain Editor and the World Generator; their Godot exports bundle the files.
import { useState } from 'react'
import { Alert, Button, Card, Flex, InputNumber, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import {
  ASSET_SIZE_RANGE, assetPackJson, hasAssets, makePlantAsset, MAX_MESH_BYTES, MAX_PACK_BYTES, MAX_SPRITE_BYTES, readAssetPack,
  withAsset, withAssetSize, withoutAsset, type PlantAsset, type PlantAssets, type PlantAssetType,
} from '../lib/plantAssets'
import { PLANT_KINDS, type PlantKind } from '../lib/terrainPlants'
import { download } from './buildingGenerator/files'
import { plantAssetCopy, type PlantAssetCopy } from './plantAssetCopy'

interface Props {
  assets: PlantAssets
  onChange: (assets: PlantAssets) => void
}

const ACCEPT: Readonly<Record<PlantAssetType, string>> = { mesh: '.glb,model/gltf-binary', sprite: 'image/png,.png' }
const LIMIT: Readonly<Record<PlantAssetType, number>> = { mesh: MAX_MESH_BYTES, sprite: MAX_SPRITE_BYTES }

function describe(asset: PlantAsset | undefined, c: PlantAssetCopy): string {
  if (!asset) return c.builtIn
  return asset.type === 'mesh' ? c.mesh(asset.name) : c.sprite(asset.name, asset.width, asset.height)
}

interface SlotProps {
  kind: PlantKind
  asset?: PlantAsset
  c: PlantAssetCopy
  onFile: (kind: PlantKind, type: PlantAssetType, file: File) => void
  onSize: (kind: PlantKind, size: number | null) => void
  onReset: (kind: PlantKind) => void
}

interface FileInputProps { label: string; accept: string; onFile: (file: File) => void }

function FileInput({ label, accept, onFile }: FileInputProps) {
  return <input type="file" aria-label={label} accept={accept} style={{ maxWidth: 190 }}
    onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onFile(file) }} />
}

function AssetSlot({ kind, asset, c, onFile, onSize, onReset }: SlotProps) {
  const name = c.kinds[kind]
  const sizeLabel = asset?.type === 'sprite' ? c.heightFor(name) : c.scaleFor(name)
  return <Flex gap={8} wrap align="center" role="group" aria-label={name}>
    <strong style={{ minWidth: 110 }}>{name}</strong>
    <span style={{ minWidth: 160, opacity: asset ? 1 : 0.7 }}>{describe(asset, c)}</span>
    <label>{c.importMesh} <FileInput label={c.meshFor(name)} accept={ACCEPT.mesh} onFile={file => onFile(kind, 'mesh', file)} /></label>
    <label>{c.importSprite} <FileInput label={c.spriteFor(name)} accept={ACCEPT.sprite} onFile={file => onFile(kind, 'sprite', file)} /></label>
    {asset && <InputNumber aria-label={sizeLabel} title={sizeLabel} size="small" style={{ width: 90 }} step={0.1}
      min={ASSET_SIZE_RANGE[asset.type][0]} max={ASSET_SIZE_RANGE[asset.type][1]} value={asset.size} onChange={v => onSize(kind, v)} />}
    {asset && <Button size="small" aria-label={c.removeFor(name)} onClick={() => onReset(kind)}>{c.reset}</Button>}
  </Flex>
}

/** Plant asset slots with validation errors shown inline; every change goes through `onChange` as a new object. */
export default function PlantAssetDock({ assets, onChange }: Props) {
  const { lang } = useLanguage()
  const c = plantAssetCopy[lang]
  const [error, setError] = useState('')

  async function importFile(kind: PlantKind, type: PlantAssetType, file: File) {
    setError('')
    try {
      if (file.size > LIMIT[type]) throw new Error('too large')
      onChange(withAsset(assets, makePlantAsset(kind, type, file.name, new Uint8Array(await file.arrayBuffer()))))
    } catch { setError(type === 'mesh' ? c.invalidMesh : c.invalidSprite) }
  }
  async function loadPack(file: File) {
    setError('')
    try {
      if (file.size > MAX_PACK_BYTES) throw new Error('too large')
      onChange(readAssetPack(await file.text()))
    } catch { setError(c.invalidPack) }
  }
  function resize(kind: PlantKind, size: number | null) {
    if (size === null) return
    try { setError(''); onChange(withAssetSize(assets, kind, size)) } catch { setError(c.invalidSize) }
  }

  return <Card size="small" title={c.title}><Flex vertical gap={10}>
    <Typography.Text type="secondary">{c.intro}</Typography.Text>
    {PLANT_KINDS.map(kind => <AssetSlot key={kind} kind={kind} asset={assets[kind]} c={c}
      onFile={(k, type, file) => void importFile(k, type, file)} onSize={resize} onReset={k => onChange(withoutAsset(assets, k))} />)}
    <Flex gap={10} wrap align="center">
      <Button disabled={!hasAssets(assets)} onClick={() => download('spritebook-plant-assets.json', assetPackJson(assets), 'application/json')}>{c.savePack}</Button>
      <label>{c.loadPack} <FileInput label={c.loadPack} accept=".json,application/json" onFile={file => void loadPack(file)} /></label>
    </Flex>
    {error && <Alert type="error" showIcon role="alert" title={error} />}
  </Flex></Card>
}
