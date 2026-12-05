import { useState } from 'react'
import { Button, Flex, Input, Segmented, Select, Typography } from 'antd'
import type { ImageAgent } from '../../api'
import type { TileKey } from '../../lib/mapStitchCore'
import { REGION_COLORS, stitchRegionKinds, stitchRegionTools, type StitchRegionKind, type StitchRegionTool } from '../../lib/mapStitchRegions'
import { derivedLayers, stitchLayers, type DerivedLayer, type LayerPromptSettings, type StitchLayer } from '../../lib/mapTileLayers'
import { fill, type MapStitchCopy } from './copy'
import type { TileLayerPipeline } from './useTileLayers'

const { Text } = Typography
const AGENTS: ImageAgent[] = ['codex', 'antigravity', 'claude']

export interface RegionControls {
  drawing: boolean
  onDrawing: (drawing: boolean) => void
  kind: StitchRegionKind
  onKind: (kind: StitchRegionKind) => void
  tool: StitchRegionTool
  onTool: (tool: StitchRegionTool) => void
  deleteMode: boolean
  onDeleteMode: (on: boolean) => void
  count: number
}

interface MapLayerPanelProps {
  copy: MapStitchCopy
  activeLayer: StitchLayer
  onLayer: (layer: StitchLayer) => void
  pipeline: TileLayerPipeline
  selectedKey: TileKey | null
  selectedHasOverall: boolean
  prompts: LayerPromptSettings
  onPrompts: (prompts: LayerPromptSettings) => void
  provider: ImageAgent
  onProvider: (provider: ImageAgent) => void
  connected: boolean
  onConnect: () => void
  disabled: boolean
  regions: RegionControls
}

function LayerPrompts({ copy, prompts, onPrompts, disabled }: Pick<MapLayerPanelProps, 'copy' | 'prompts' | 'onPrompts' | 'disabled'>) {
  const field = (key: keyof LayerPromptSettings, label: string, rows: number) => (
    <label className="map-panel-field">{label}
      <Input.TextArea aria-label={label} rows={rows} disabled={disabled} value={prompts[key]} maxLength={1200}
        onChange={event => onPrompts({ ...prompts, [key]: event.target.value })} />
    </label>
  )
  return (
    <details className="map-panel-details">
      <summary>{copy.layerPrompts}</summary>
      {field('include', copy.include, 2)}
      {field('exclude', copy.exclude, 3)}
      {field('blackExtra', copy.blackExtra, 2)}
      {field('surfaceExtra', copy.surfaceExtra, 2)}
    </details>
  )
}

function RegionSection({ copy, regions, enabled }: { copy: MapStitchCopy; regions: RegionControls; enabled: boolean }) {
  return (
    <section className="map-panel-section" aria-label={copy.regions}>
      <Flex justify="space-between" align="center">
        <strong>{copy.regions}</strong>
        <Button size="small" type={regions.drawing ? 'primary' : 'default'} disabled={!enabled && !regions.drawing}
          onClick={() => regions.onDrawing(!regions.drawing)}>
          {regions.drawing ? copy.finishRegions : copy.drawRegions}
        </Button>
      </Flex>
      {!enabled && !regions.drawing && <Text type="secondary">{copy.selectTileFirst}</Text>}
      {regions.drawing && (
        <Flex vertical gap={8}>
          <Segmented<StitchRegionKind> size="small" block value={regions.kind} onChange={regions.onKind}
            options={stitchRegionKinds.map(kind => ({ value: kind, label: <span style={{ color: REGION_COLORS[kind] }}>{copy.regionKind[kind]}</span> }))} />
          <Segmented<StitchRegionTool> size="small" block value={regions.tool} onChange={regions.onTool}
            options={stitchRegionTools.map(tool => ({ value: tool, label: copy.regionTool[tool] }))} />
          <Flex gap={8} align="center" justify="space-between">
            <Button size="small" danger={regions.deleteMode} onClick={() => regions.onDeleteMode(!regions.deleteMode)}>
              {regions.deleteMode ? copy.exitDelete : copy.deleteMode}
            </Button>
            <Text type="secondary">{fill(copy.regionCount, { n: regions.count })}</Text>
          </Flex>
          <Text type="secondary" className="map-panel-hint">{regions.deleteMode ? copy.deleteHint : copy.regionHint}</Text>
        </Flex>
      )}
    </section>
  )
}

function TileActions({ copy, activeLayer, pipeline, selectedKey, disabled }: Pick<MapLayerPanelProps, 'copy' | 'activeLayer' | 'pipeline' | 'selectedKey' | 'disabled'>) {
  if (!selectedKey) return null
  const layer = activeLayer === 'overall' ? null : (activeLayer as DerivedLayer)
  return (
    <Flex wrap="wrap" gap={6}>
      {layer && (
        <Button size="small" disabled={disabled || Boolean(pipeline.layers[selectedKey]?.[layer])} onClick={() => void pipeline.generate(layer, [selectedKey])}>
          {fill(copy.generateTile, { layer: copy.layer[layer] })}
        </Button>
      )}
      <Button size="small" title={copy.regenerateHint} disabled={disabled} onClick={() => void pipeline.regenerateObjects(selectedKey)}>
        {copy.regenerateObjects}
      </Button>
    </Flex>
  )
}

export default function MapLayerPanel(props: MapLayerPanelProps) {
  const { copy, pipeline, disabled } = props
  const [collapsed, setCollapsed] = useState(false)
  const busy = disabled || pipeline.running
  const agentReady = props.connected
  return (
    <aside className={`map-layer-panel ${collapsed ? 'map-layer-panel-collapsed' : ''}`} aria-label={copy.layers}>
      <Flex justify="space-between" align="center">
        <strong>{copy.layers}</strong>
        <Button size="small" type="text" aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>{collapsed ? '▸' : '▾'}</Button>
      </Flex>
      {!collapsed && (
        <Flex vertical gap={10}>
          <Segmented<StitchLayer> size="small" block value={props.activeLayer} onChange={props.onLayer}
            options={stitchLayers.map(layer => ({ value: layer, label: copy.layer[layer] }))} />
          {props.activeLayer === 'mask' && <Text type="secondary" className="map-panel-hint">{copy.maskReadonly}</Text>}
          <Flex gap={6} align="center" wrap="wrap">
            <Select size="small" aria-label={copy.agent} value={props.provider} onChange={props.onProvider} disabled={pipeline.running}
              popupClassName="map-stitch-split-popup"
              options={AGENTS.map(value => ({ value, label: value }))} />
            {!agentReady && <Button size="small" onClick={props.onConnect}>{copy.connect}</Button>}
          </Flex>
          {props.selectedHasOverall && <TileActions copy={copy} activeLayer={props.activeLayer} pipeline={pipeline} selectedKey={props.selectedKey} disabled={busy || !agentReady} />}
          <Flex wrap="wrap" gap={6}>
            {derivedLayers.map(layer => (
              <Button key={layer} size="small" disabled={busy || (layer !== 'mask' && !agentReady)} onClick={() => void pipeline.generate(layer)}>
                {copy.generateAll[layer]}
              </Button>
            ))}
          </Flex>
          {pipeline.running && (
            <Button size="small" danger disabled={pipeline.stopping} onClick={pipeline.stop}>{pipeline.stopping ? copy.stopping : copy.stop}</Button>
          )}
          {pipeline.status && <Text role="status" aria-label={copy.layers} className="map-panel-status">{pipeline.status}</Text>}
          <LayerPrompts copy={copy} prompts={props.prompts} onPrompts={props.onPrompts} disabled={pipeline.running} />
          <RegionSection copy={copy} regions={props.regions} enabled={props.selectedHasOverall && !disabled && props.activeLayer !== 'mask'} />
        </Flex>
      )}
    </aside>
  )
}
