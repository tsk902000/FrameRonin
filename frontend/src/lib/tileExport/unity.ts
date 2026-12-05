import { tarMember } from '../mapRegionUnity'
import { declaredTiles, exportLayers, safeNames, slicedTiles, type ExportLayer, type TileExportInput } from './shared'

const utf8 = new TextEncoder()
const guid = () => crypto.randomUUID().replaceAll('-', '')
// Built-in UnityEngine.Tilemaps.Tile script and the default sprite material.
const TILE_SCRIPT = '{fileID: 13312, guid: 0000000000000000e000000000000000, type: 0}'
const SPRITE_MATERIAL = '{fileID: 10754, guid: 0000000000000000f000000000000000, type: 0}'
const IDENTITY = ['e00: 1', 'e01: 0', 'e02: 0', 'e03: 0', 'e10: 0', 'e11: 1', 'e12: 0', 'e13: 0',
  'e20: 0', 'e21: 0', 'e22: 1', 'e23: 0', 'e30: 0', 'e31: 0', 'e32: 0', 'e33: 1']
const YAML_HEADER = '%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n'
// TileFlags.LockColor plus the flag Unity writes for every serialized tile.
const TILE_FLAGS = 1073741825
const NO_OBJECT = 65535
const PLAIN_YAML_NAME = /^[\p{L}\p{N}_](?:[\p{L}\p{N}_ -]*[\p{L}\p{N}_-])?$/u

/** A name as a YAML scalar: plain when unambiguous, otherwise single-quoted the way Unity writes it. */
function yamlName(name: string) {
  return PLAIN_YAML_NAME.test(name) ? name : `'${name.replaceAll("'", "''")}'`
}

function textureMeta(pixelsPerUnit: number) {
  return ['TextureImporter:', '  serializedVersion: 12', '  mipmaps:', '    enableMipMap: 0', '  textureSettings:',
    '    serializedVersion: 2', '    filterMode: 0', '    wrapU: 1', '    wrapV: 1', '  spriteMode: 1',
    '  spriteAlignment: 0', '  spritePivot: {x: 0.5, y: 0.5}', `  spritePixelsToUnits: ${pixelsPerUnit}`,
    '  alphaIsTransparency: 1', '  textureType: 8', '  textureShape: 1', '  nPOTScale: 0', '  maxTextureSize: 2048', ''].join('\n')
}

function tileAsset(name: string, spriteGuid: string) {
  return [YAML_HEADER + '--- !u!114 &11400000', 'MonoBehaviour:', '  m_ObjectHideFlags: 0',
    '  m_CorrespondingSourceObject: {fileID: 0}', '  m_PrefabInstance: {fileID: 0}', '  m_PrefabAsset: {fileID: 0}',
    '  m_GameObject: {fileID: 0}', '  m_Enabled: 1', '  m_EditorHideFlags: 0', `  m_Script: ${TILE_SCRIPT}`,
    `  m_Name: ${yamlName(name)}`, '  m_EditorClassIdentifier: ', `  m_Sprite: {fileID: 21300000, guid: ${spriteGuid}, type: 3}`,
    '  m_Color: {r: 1, g: 1, b: 1, a: 1}', '  m_Transform:', ...IDENTITY.map(line => '    ' + line),
    '  m_InstancedGameObject: {fileID: 0}', '  m_Flags: 1', '  m_ColliderType: 1', ''].join('\n')
}

interface UnityTile {
  tile: number
  assetGuid: string
  spriteGuid: string
}

/** Unity cell for map cell (x, y): rows run downwards on screen, Unity's y axis runs up. */
function unityCell(x: number, y: number, input: TileExportInput) {
  return input.shape === 'isometric' ? { x: -y, y: -x } : { x, y: -y - 1 }
}

function gameObject(id: number, name: string, components: number[], active: boolean) {
  return [`--- !u!1 &${id}`, 'GameObject:', '  m_ObjectHideFlags: 0', '  serializedVersion: 6', '  m_Component:',
    ...components.map(c => `  - component: {fileID: ${c}}`), '  m_Layer: 0', `  m_Name: ${yamlName(name)}`,
    '  m_TagString: Untagged', `  m_IsActive: ${active ? 1 : 0}`, ''].join('\n')
}

function transform(id: number, go: number, parent: number, children: number[]) {
  return [`--- !u!4 &${id}`, 'Transform:', '  m_ObjectHideFlags: 0', `  m_GameObject: {fileID: ${go}}`, '  serializedVersion: 2',
    '  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}', '  m_LocalPosition: {x: 0, y: 0, z: 0}', '  m_LocalScale: {x: 1, y: 1, z: 1}',
    children.length ? '  m_Children:' : '  m_Children: []', ...children.map(c => `  - {fileID: ${c}}`),
    `  m_Father: {fileID: ${parent}}`, ''].join('\n')
}

function tilemapEntries(layer: ExportLayer, input: TileExportInput, tiles: Map<number, UnityTile>) {
  const used = [...new Set(layer.cells.filter(cell => cell >= 0 && tiles.has(cell)))]
  const slot = new Map(used.map((tile, index) => [tile, index]))
  const counts = used.map(tile => layer.cells.filter(cell => cell === tile).length)
  const entries: string[] = []
  layer.cells.forEach((tile, index) => {
    const position = slot.get(tile)
    if (position === undefined) return
    const cell = unityCell(index % input.grid.columns, Math.floor(index / input.grid.columns), input)
    entries.push(`  - first: {x: ${cell.x}, y: ${cell.y}, z: 0}`, '    second:', '      serializedVersion: 2',
      `      m_TileIndex: ${position}`, `      m_TileSpriteIndex: ${position}`, '      m_TileMatrixIndex: 0',
      '      m_TileColorIndex: 0', `      m_TileObjectToInstantiateIndex: ${NO_OBJECT}`, '      dummyAlignment: 0',
      `      m_AllTileFlags: ${TILE_FLAGS}`)
  })
  const total = counts.reduce((sum, n) => sum + n, 0)
  return { used, counts, entries, total }
}

function tilemapComponent(id: number, go: number, layer: ExportLayer, input: TileExportInput, tiles: Map<number, UnityTile>) {
  const { used, counts, entries, total } = tilemapEntries(layer, input, tiles)
  const iso = input.shape === 'isometric'
  const origin = iso ? `{x: ${1 - input.grid.rows}, y: ${1 - input.grid.columns}, z: 0}` : `{x: 0, y: ${-input.grid.rows}, z: 0}`
  const size = iso ? `{x: ${input.grid.rows}, y: ${input.grid.columns}, z: 1}` : `{x: ${input.grid.columns}, y: ${input.grid.rows}, z: 1}`
  const refs = (kind: 'assetGuid' | 'spriteGuid', fileId: number, type: number) => used.map((tile, i) => [
    `  - m_RefCount: ${counts[i]}`, `    m_Data: {fileID: ${fileId}, guid: ${tiles.get(tile)![kind]}, type: ${type}}`].join('\n'))
  return [`--- !u!1839735485 &${id}`, 'Tilemap:', '  m_ObjectHideFlags: 0', `  m_GameObject: {fileID: ${go}}`, '  m_Enabled: 1',
    entries.length ? '  m_Tiles:' : '  m_Tiles: []', ...entries, '  m_AnimatedTiles: {}',
    used.length ? '  m_TileAssetArray:' : '  m_TileAssetArray: []', ...refs('assetGuid', 11400000, 2),
    used.length ? '  m_TileSpriteArray:' : '  m_TileSpriteArray: []', ...refs('spriteGuid', 21300000, 3),
    total ? '  m_TileMatrixArray:' : '  m_TileMatrixArray: []',
    ...(total ? [`  - m_RefCount: ${total}`, '    m_Data:', ...IDENTITY.map(line => '      ' + line)] : []),
    total ? '  m_TileColorArray:' : '  m_TileColorArray: []',
    ...(total ? [`  - m_RefCount: ${total}`, '    m_Data: {r: 1, g: 1, b: 1, a: 1}'] : []),
    '  m_TileObjectToInstantiateArray: []', '  m_AnimationFrameRate: 1', '  m_Color: {r: 1, g: 1, b: 1, a: 1}',
    `  m_Origin: ${origin}`, `  m_Size: ${size}`, '  m_TileAnchor: {x: 0.5, y: 0.5, z: 0}', '  m_TileOrientation: 0',
    '  m_TileOrientationMatrix:', ...IDENTITY.map(line => '    ' + line), ''].join('\n')
}

function tilemapRenderer(id: number, go: number, order: number) {
  return [`--- !u!483693784 &${id}`, 'TilemapRenderer:', '  m_ObjectHideFlags: 0', `  m_GameObject: {fileID: ${go}}`,
    '  m_Enabled: 1', '  m_CastShadows: 0', '  m_ReceiveShadows: 0', '  m_Materials:', `  - ${SPRITE_MATERIAL}`,
    '  m_SortingLayerID: 0', '  m_SortingLayer: 0', `  m_SortingOrder: ${order}`, '  m_ChunkSize: {x: 32, y: 32, z: 32}',
    '  m_MaxChunkCount: 16', '  m_MaxFrameAge: 16', '  m_SortOrder: 0', '  m_Mode: 0', '  m_DetectChunkCullingBounds: 0',
    '  m_MaskInteraction: 0', ''].join('\n')
}

function prefabText(input: TileExportInput, tiles: Map<number, UnityTile>) {
  const layers = exportLayers(input)
  const names = safeNames(layers.map(layer => layer.name), 'Layer')
  const cellY = input.grid.tileHeight / input.grid.tileWidth
  const parts: string[] = []
  const childTransforms: number[] = []
  layers.forEach((layer, index) => {
    const go = 1000 + index * 10, tr = go + 1, map = go + 2, renderer = go + 3
    childTransforms.push(tr)
    parts.push(gameObject(go, names[index], [tr, map, renderer], layer.visible), transform(tr, go, 2, []),
      tilemapComponent(map, go, layer, input, tiles), tilemapRenderer(renderer, go, index))
  })
  const grid = ['--- !u!156049354 &3', 'Grid:', '  m_ObjectHideFlags: 0', '  m_GameObject: {fileID: 1}', '  m_Enabled: 1',
    `  m_CellSize: {x: 1, y: ${cellY}, z: ${input.shape === 'isometric' ? 1 : 0}}`, '  m_CellGap: {x: 0, y: 0, z: 0}',
    `  m_CellLayout: ${input.shape === 'isometric' ? 2 : 0}`, '  m_CellSwizzle: 0', ''].join('\n')
  return YAML_HEADER + [gameObject(1, 'TileMap', [2, 3], true), transform(2, 1, 0, childTransforms), grid, ...parts].join('')
}

/** Unity package: one sprite and Tile asset per tileset tile plus a Grid prefab with one Tilemap per layer. */
export async function unityTilePackage(input: TileExportInput): Promise<Blob> {
  const chunks: BlobPart[] = []
  const root = 'Assets/FrameRoninTiles/' + guid().slice(0, 8)
  const asset = (id: string, path: string, data: Uint8Array<ArrayBuffer>, meta: string) => {
    for (const [member, bytes] of [['pathname', utf8.encode(path)], ['asset', data],
      ['asset.meta', utf8.encode(`fileFormatVersion: 2\nguid: ${id}\n${meta}`)]] as const) chunks.push(...tarMember(`${id}/${member}`, bytes))
  }
  const declared = declaredTiles(input)
  const images = await slicedTiles(input.atlas, input.grid, input.layout, declared)
  const tiles = new Map<number, UnityTile>()
  for (const tile of declared) {
    const entry = { tile, assetGuid: guid(), spriteGuid: guid() }
    tiles.set(tile, entry)
    const name = `tile_${String(tile).padStart(4, '0')}`
    asset(entry.spriteGuid, `${root}/Sprites/${name}.png`, new Uint8Array(await images.get(tile)!.arrayBuffer()), textureMeta(input.grid.tileWidth))
    asset(entry.assetGuid, `${root}/Tiles/${name}.asset`, utf8.encode(tileAsset(name, entry.spriteGuid)),
      'NativeFormatImporter:\n  externalObjects: {}\n  mainObjectFileID: 11400000\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n')
  }
  asset(guid(), `${root}/TileMap.prefab`, utf8.encode(prefabText(input, tiles)),
    'PrefabImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n')
  chunks.push(new Uint8Array(1024))
  return new Response(new Blob(chunks).stream().pipeThrough(new CompressionStream('gzip'))).blob()
}
