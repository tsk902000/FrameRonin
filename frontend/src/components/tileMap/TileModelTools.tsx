import { Collapse, Typography } from 'antd'
import type { TileSourceMeta } from '../../lib/tileDefinitions'
import type { TileLayer } from '../../lib/tileLayers'
import type { TileMapGrid } from '../../lib/tileMapProject'
import type { TileProp } from '../../lib/tileProps'
import TileDefinitionPanel from './TileDefinitionPanel'
import TileFacesPanel from './TileFacesPanel'
import TileImageImportPanel from './TileImageImportPanel'
import type { PaletteAtlas } from './TilePalette'
import TileShiftPanel from './TileShiftPanel'
import TileSourcesPanel from './TileSourcesPanel'
import { useTileModelText } from './tileModelText'
import type { TileModelOps } from './useTileModelOps'
import type { TileSetController } from './useTileSet'

interface TileModelToolsProps {
  tileSets: TileSetController
  ops: TileModelOps
  grid: TileMapGrid
  layers: readonly TileLayer[]
  activeLayer: TileLayer
  selectedTile: number
  palette?: PaletteAtlas
  /** The plain atlas shown as the only source before the first definition edit. */
  atlasSource?: TileSourceMeta
  /** 3 × 3 palette selection for cliff and wall faces. */
  facePiece?: readonly number[]
  /** The project's props (1 × 3 props can be set into faces as notches). */
  tileProps: readonly TileProp[]
  cursor: { x: number; y: number }
  /** Why images cannot be placed on the active layer right now. */
  importBlocked?: string
  /** Terrain proxy target of the selected tile. */
  proxyTarget?: number
  disabled: boolean
  onDownload: (blob: Blob, name: string) => void
  onUseAtlas: (file: File, tileWidth: number, tileHeight: number) => void
}

/** Tile definitions, source sheets, image import with sync regions, cliff/wall faces and the Tile15 converter. */
export default function TileModelTools(props: TileModelToolsProps) {
  const { tileSets, ops, grid, layers, activeLayer, selectedTile, palette, atlasSource, disabled } = props
  const text = useTileModelText()
  const size = { tileWidth: grid.tileWidth, tileHeight: grid.tileHeight }
  const model = tileSets.state?.model
  const busy = disabled || tileSets.baking
  const items = [
    ...(palette ? [{
      key: 'definition', label: text('definition'), children: (
        <TileDefinitionPanel tile={selectedTile} model={model} atlasSource={atlasSource} size={size} palette={palette}
          disabled={disabled} baking={tileSets.baking} canPaste={!!ops.clipboard}
          picking={ops.picking?.tile === selectedTile ? ops.picking.kind : undefined} proxyTarget={props.proxyTarget}
          onEdit={update => ops.edit(update)} onCopy={() => ops.copy(selectedTile)} onPaste={() => ops.paste(selectedTile)}
          onDuplicate={() => ops.duplicateTile(selectedTile)} onClearLink={() => ops.clearLink(selectedTile)}
          onClearProxy={() => ops.clearTerrainProxy(selectedTile)}
          onPicking={kind => ops.setPicking(kind ? { kind, tile: selectedTile } : undefined)} />
      ),
    }, {
      key: 'sources', label: text('sources'), children: (
        <TileSourcesPanel model={model} atlasSource={atlasSource} size={size} disabled={busy}
          onAdd={file => void ops.addSourceSheet(file)} onAppend={id => void ops.appendSourceTiles(id)}
          onReplace={(id, file) => void ops.replaceSheet(id, file)} onRemove={ops.removeSourceSheet} />
      ),
    }] : []),
    {
      key: 'import', label: text('importImage'), children: (
        <TileImageImportPanel map={grid} blocked={props.importBlocked} disabled={busy} cursor={props.cursor} regions={ops.syncRegions}
          layerNames={new Map(layers.map(layer => [layer.id, layer.name]))} onImport={(file, at, keep) => void ops.importImage(file, at, keep)}
          onResync={(region, file) => void ops.replaceSheet(region.source, file)} onDeleteRegion={ops.deleteRegion} />
      ),
    },
    ...(palette ? [{
      key: 'faces', label: text('faces'), children: (
        <TileFacesPanel layers={layers} activeId={activeLayer.id} piece={props.facePiece} props={props.tileProps} palette={palette} disabled={busy}
          onGenerate={(layerId, height, notches) => ops.generateFaces(layerId, height, props.facePiece, notches)} />
      ),
    }] : []),
    {
      key: 'shift', label: text('shift'), children: (
        <TileShiftPanel tileWidth={grid.tileWidth} tileHeight={grid.tileHeight} onDownload={props.onDownload} onUseAtlas={props.onUseAtlas} />
      ),
    },
  ]
  return (
    <>
      <Typography.Text strong>{text('tools')}</Typography.Text>
      <Collapse size="small" items={items} />
    </>
  )
}
