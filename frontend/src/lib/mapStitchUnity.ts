/**
 * Map Stitch (v1) Unity export: a .unitypackage with point-filtered 1 px/unit sprites, the Ground and Objects
 * layers (one sorting order per tile, in stitch draw order), region cut-outs under an Annotations node, a runtime
 * regions MonoBehaviour on the map root (disabled by default) and an annotations JSON describing every region.
 */
import type { PixelPoint } from './mapRegionPolygons'
import { tarMember } from './mapRegionUnity'
import { cutRegionSprite, nodeName, type GodotTileInput } from './mapStitchGodot'
import { regionBounds, type StitchRegion, type StitchRegionKind } from './mapStitchRegions'
import { MAP_REGIONS_SCRIPT, MAP_REGIONS_SCRIPT_GUID, MAP_REGIONS_SCRIPT_PATH, UNITY_REGION_KIND } from './mapStitchUnityScript'
import type { MapView } from './mapView'
import { monoScriptMeta, prefabMeta, spriteTextureMeta, textAssetMeta, unityNumber, writePrefab, yamlString, type PrefabNode } from './unityPrefab'

/** Ground and objects are the highest order of their band: each tile gets its own order below it (see tileSortingOrders). */
export const UNITY_SORTING = { ground: -10, objects: -2, adjust: -1, occlusion: 90, top: 100 } as const
export const UNITY_ANNOTATIONS_FORMAT = 'spritebook-map-stitch-unity-annotations'
export const UNITY_PIXELS_PER_UNIT = 1

export interface UnityMapInput {
  name: string
  view: MapView
  /** Tiles at export scale 1, in draw order (see godotTiles). */
  tiles: readonly GodotTileInput[]
}

export interface UnityRegionAnnotation {
  name: string
  kind: StitchRegionKind
  tile: string
  /** Map pixels, origin at the top-left of the exported map, y down. */
  points: PixelPoint[]
  /** Map root local units (1 unit = 1 pixel), y up. */
  unityPoints: PixelPoint[]
  /** Lowest local y of the polygon, used by adjust (y-sort) regions. */
  baseline: number
  bounds: { x: number; y: number; width: number; height: number }
  sprite?: string
}

interface PackageWriter {
  root: string
  chunks: BlobPart[]
  add: (guid: string, path: string, data: Uint8Array<ArrayBuffer>, meta: string) => void
}

const utf8 = new TextEncoder()
const newGuid = () => crypto.randomUUID().replaceAll('-', '')

function packageWriter(name: string): PackageWriter {
  const chunks: BlobPart[] = []
  const add = (guid: string, path: string, data: Uint8Array<ArrayBuffer>, meta: string) => {
    chunks.push(...tarMember(`${guid}/pathname`, utf8.encode(path)), ...tarMember(`${guid}/asset`, data),
      ...tarMember(`${guid}/asset.meta`, utf8.encode(meta)))
  }
  return { root: `Assets/SpriteBookMaps/${name}_${newGuid().slice(0, 6)}`, chunks, add }
}

async function addSprite(writer: PackageWriter, path: string, blob: Blob): Promise<string> {
  const guid = newGuid()
  writer.add(guid, `${writer.root}/${path}`, new Uint8Array(await blob.arrayBuffer()), spriteTextureMeta(guid))
  return guid
}

function toUnity(tile: GodotTileInput, points: readonly PixelPoint[]): PixelPoint[] {
  return points.map(([x, y]) => [tile.pixel.x + x, -(tile.pixel.y + y)])
}

function annotation(tile: GodotTileInput, region: StitchRegion, name: string, sprite?: string): UnityRegionAnnotation {
  const box = regionBounds(region.points)
  const unityPoints = toUnity(tile, region.points)
  return {
    name, kind: region.kind, tile: tile.key, sprite, unityPoints,
    points: region.points.map(([x, y]) => [tile.pixel.x + x, tile.pixel.y + y]),
    baseline: Math.min(...unityPoints.map(point => point[1])),
    bounds: { x: tile.pixel.x + box.left, y: tile.pixel.y + box.top, width: box.right - box.left, height: box.bottom - box.top },
  }
}

function regionOrder(kind: StitchRegionKind): number {
  return kind === 'top' ? UNITY_SORTING.top : kind === 'occlusion' ? UNITY_SORTING.occlusion : UNITY_SORTING.adjust
}

interface RegionNodes { nodes: PrefabNode[]; annotations: UnityRegionAnnotation[] }

async function regionNodes(writer: PackageWriter, tiles: readonly GodotTileInput[]): Promise<RegionNodes> {
  const nodes: PrefabNode[] = [], annotations: UnityRegionAnnotation[] = []
  for (const tile of tiles) {
    for (const [index, region] of tile.regions.entries()) {
      const name = `${region.kind}_${nodeName(tile.name)}_${index}`
      const box = regionBounds(region.points)
      let spritePath: string | undefined
      let sprite: PrefabNode['sprite']
      if (region.kind !== 'collision') {
        spritePath = `Regions/${name}.png`
        const cut = await cutRegionSprite(tile, region)
        sprite = { guid: await addSprite(writer, spritePath, cut.blob), order: regionOrder(region.kind) }
      }
      nodes.push({ name, x: tile.pixel.x + box.left, y: -(tile.pixel.y + box.top), sprite, children: [] })
      annotations.push(annotation(tile, region, name, spritePath))
    }
  }
  return { nodes, annotations }
}

function behaviourFields(annotations: readonly UnityRegionAnnotation[], nodes: readonly PrefabNode[]) {
  return (renderer: (node: PrefabNode) => number): string[] => {
    const regions = annotations.flatMap((item, i) => [
      `  - name: ${yamlString(item.name)}`, `    kind: ${UNITY_REGION_KIND[item.kind]}`, '    points:',
      ...item.unityPoints.map(([x, y]) => `    - {x: ${unityNumber(x)}, y: ${unityNumber(y)}}`),
      `    sprite: {fileID: ${item.sprite ? renderer(nodes[i]) : 0}}`, `    baseline: ${unityNumber(item.baseline)}`,
    ])
    return [
      '  player: {fileID: 0}', '  playerTag: Player', '  blockFootPoint: 1', '  createPhysicsColliders: 1',
      '  occludedAlpha: 0.4', '  fadePerSecond: 4', `  occlusionSortingOrder: ${UNITY_SORTING.occlusion}`, `  topSortingOrder: ${UNITY_SORTING.top}`,
      regions.length ? '  regions:' : '  regions: []', ...regions,
    ]
  }
}

interface TileSortingOrders { ground: number; objects: number }

/**
 * Sorting orders of the tile drawn at `index` of `count`. Unity draws sprites with equal sorting layer, order and
 * depth in an undefined order, so every tile gets its own order, rising with draw order (the last-drawn tile is
 * highest), which keeps overlaps and feathered seams as stitched. Every Objects order sits below the adjust
 * regions (-1) and above every Ground order; Ground tops out at -10, or lower on maps with more than 8 tiles.
 */
function tileSortingOrders(index: number, count: number): TileSortingOrders {
  const below = count - 1 - index
  const groundTop = Math.min(UNITY_SORTING.ground, UNITY_SORTING.objects - count)
  return { ground: groundTop - below, objects: UNITY_SORTING.objects - below }
}

interface TileFiles { order: number; overall: string; object?: string; sortingOrder: { ground: number; objects?: number } }
interface LayerNodes { ground: PrefabNode[]; objects: PrefabNode[]; files: Record<string, TileFiles> }

async function layerNodes(writer: PackageWriter, tiles: readonly GodotTileInput[]): Promise<LayerNodes> {
  const ground: PrefabNode[] = [], objects: PrefabNode[] = []
  const files: Record<string, TileFiles> = {}
  for (const [index, tile] of tiles.entries()) {
    const base = nodeName(tile.name)
    const overall = `Sprites/${base}_overall.png`
    const sorting = tileSortingOrders(index, tiles.length)
    ground.push({ name: base, x: tile.pixel.x, y: -tile.pixel.y, sprite: { guid: await addSprite(writer, overall, tile.render), order: sorting.ground }, children: [] })
    files[tile.key] = { order: index, overall, sortingOrder: { ground: sorting.ground } }
    const object = tile.layers.object
    if (!object) continue
    const objectPath = `Sprites/${base}_object.png`
    objects.push({ name: `${base}_object`, x: tile.pixel.x, y: -tile.pixel.y, sprite: { guid: await addSprite(writer, objectPath, object), order: sorting.objects }, children: [] })
    files[tile.key] = { order: index, overall, object: objectPath, sortingOrder: sorting }
  }
  return { ground, objects, files }
}

/** Lowest and highest Ground and Objects orders used for `count` tiles. */
function sortingSummary(count: number) {
  const first = tileSortingOrders(0, count), last = tileSortingOrders(count - 1, count)
  return {
    ground: { from: first.ground, to: last.ground }, objects: { from: first.objects, to: last.objects },
    adjust: UNITY_SORTING.adjust, occlusion: UNITY_SORTING.occlusion, top: UNITY_SORTING.top,
  }
}

function canvasSize(tiles: readonly GodotTileInput[]): { width: number; height: number } {
  return {
    width: Math.max(...tiles.map(tile => tile.pixel.x + tile.pixel.width)),
    height: Math.max(...tiles.map(tile => tile.pixel.y + tile.pixel.height)),
  }
}

export function unityReadme(name: string): string {
  return [
    `SpriteBook Map Stitch - Unity package for "${name}"`, '',
    `1. Import the package, then drag ${name}.prefab from this folder into a scene (Unity 2022.3 or later).`,
    `2. Sprites use point filtering, no compression and ${UNITY_PIXELS_PER_UNIT} pixel per unit, with a top-left pivot.`,
    '   One unit is one map pixel: set an orthographic camera size of half the view height in pixels, or use a Pixel Perfect Camera with Assets PPU 1.',
    '3. Each Ground tile and each Objects sprite has its own sorting order, rising with the stitch draw order (the last-drawn',
    '   tile is highest), so overlaps and feathered seams look as stitched. Do not give them equal orders.',
    `   Objects use ${UNITY_SORTING.objects} and below; Ground uses ${UNITY_SORTING.ground} and below, under every Objects sprite.`,
    `   Adjust regions use ${UNITY_SORTING.adjust} until runtime sorting starts, occlusion regions ${UNITY_SORTING.occlusion}, top regions ${UNITY_SORTING.top}.`,
    '   The annotations JSON lists each tile\'s draw order and sorting orders. Keep your character on the Default sorting layer near order 0.',
    '4. The black and white helper layers are not exported.',
    '5. Runtime regions are off by default. Enable the SpriteBookMapRegions component on the map root to turn on collision,',
    '   occlusion fading and adjust sorting. Assign your character to Player, or tag it Player.',
    '6. The foot point comes from a child SpriteRenderer whose name or parent name contains Shadow, Foot, Feet, 影 or 脚;',
    '   without one, the bottom centre of the character\'s first sprite is used.',
    '7. Collision regions move the character back to its last free position. While enabled, the component also adds',
    '   PolygonCollider2D shapes under RuntimeCollisions for characters with a Rigidbody2D and a Collider2D.',
    '8. Every region is listed under the Annotations node and in the annotations JSON next to the prefab',
    '   (map pixels with y down, and Unity units with y up).', '',
  ].join('\n')
}

/** Build the .unitypackage (a gzipped tar of GUID folders) for a stitched map. */
export async function buildUnityMapPackage(input: UnityMapInput): Promise<Blob> {
  if (!input.tiles.length) throw new Error('No tiles to export')
  const name = nodeName(input.name)
  const writer = packageWriter(name)
  const layers = await layerNodes(writer, input.tiles)
  const regions = await regionNodes(writer, input.tiles)
  const root: PrefabNode = {
    name, x: 0, y: 0,
    behaviour: { scriptGuid: MAP_REGIONS_SCRIPT_GUID, enabled: false, fields: behaviourFields(regions.annotations, regions.nodes) },
    children: [
      { name: 'Ground', x: 0, y: 0, children: layers.ground },
      { name: 'Objects', x: 0, y: 0, children: layers.objects },
      { name: 'Annotations', x: 0, y: 0, children: regions.nodes },
    ],
  }
  const prefabGuid = newGuid()
  writer.add(prefabGuid, `${writer.root}/${name}.prefab`, utf8.encode(writePrefab(root)), prefabMeta(prefabGuid))
  const annotations = {
    format: UNITY_ANNOTATIONS_FORMAT, version: 1, map: input.name, view: input.view, pixelsPerUnit: UNITY_PIXELS_PER_UNIT,
    canvas: canvasSize(input.tiles), sorting: sortingSummary(input.tiles.length), prefab: `${name}.prefab`,
    tiles: input.tiles.map(tile => ({ key: tile.key, name: tile.name, pixel: tile.pixel, ...layers.files[tile.key] })),
    regions: regions.annotations,
  }
  const jsonGuid = newGuid(), readmeGuid = newGuid()
  writer.add(jsonGuid, `${writer.root}/${name}_annotations.json`, utf8.encode(JSON.stringify(annotations)), textAssetMeta(jsonGuid))
  writer.add(readmeGuid, `${writer.root}/README.txt`, utf8.encode(unityReadme(name)), textAssetMeta(readmeGuid))
  writer.add(MAP_REGIONS_SCRIPT_GUID, MAP_REGIONS_SCRIPT_PATH, utf8.encode(MAP_REGIONS_SCRIPT), monoScriptMeta(MAP_REGIONS_SCRIPT_GUID))
  writer.chunks.push(new Uint8Array(1024))
  return new Response(new Blob(writer.chunks).stream().pipeThrough(new CompressionStream('gzip'))).blob()
}
