import { readMapView, type MapView } from './mapView'
import JSZip from 'jszip'
import { MapArchiveReader } from './mapRegionArchive'
import { validateRegionPolygon, type RegionPolygon } from './mapRegionPolygons'
import { decodeBoundedRaster } from './rasterDimensions'

export const mapLayers = ['ground', 'foreground', 'black', 'white'] as const
export type MapLayer = (typeof mapLayers)[number]
export interface MapRegion {
  x: number
  y: number
  hidden: boolean
  cached: boolean
  polygons: RegionPolygon[]
  files: Partial<Record<MapLayer, File>>
}
export interface RegionMap {
  view?: MapView
  width: number
  height: number
  regions: MapRegion[]
}
export const newRegion = (x: number, y: number): MapRegion => ({ x, y, hidden: false, cached: false, polygons: [], files: {} })
export const emptyMap = (): RegionMap => ({ width: 0, height: 0, regions: [newRegion(0, 0)] })
const maxBytes = 128 * 1024 * 1024
const manifestName = 'spritebook-map.json'
export function mapCanvas(width: number, height: number) {
  if (width < 1 || height < 1 || width > 16384 || height > 16384 || width * height > 32_000_000)
    throw Error('Maximum canvas: 16384 px / 32 MP')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}
export function canvasPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error('PNG export failed'))), 'image/png'),
  )
}
export async function normalizeMapImage(file: File) {
  const bitmap = await decodeBoundedRaster(file, 32 * 1024 * 1024, 16_000_000)
  try {
    const canvas = mapCanvas(bitmap.width, bitmap.height)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    return {
      file: new File([await canvasPng(canvas)], 'layer.png', { type: 'image/png' }),
      width: bitmap.width,
      height: bitmap.height,
    }
  } finally {
    bitmap.close()
  }
}
async function drawFile(ctx: CanvasRenderingContext2D, file: File) {
  const image = await createImageBitmap(file)
  try {
    ctx.drawImage(image, 0, 0)
  } finally {
    image.close()
  }
}
export async function renderRegion(
  map: Pick<RegionMap, 'width' | 'height'>,
  region: Pick<MapRegion, 'files'>,
  part: 'composite' | 'ground' | 'foreground' = 'composite',
) {
  const stage = mapCanvas(map.width, map.height)
  const ctx = stage.getContext('2d')!
  if (part !== 'foreground' && region.files.ground) await drawFile(ctx, region.files.ground)
  if (part === 'ground' || !region.files.foreground) return stage
  const overlay = mapCanvas(map.width, map.height)
  const fg = overlay.getContext('2d', { willReadFrequently: true })!
  await drawFile(fg, region.files.foreground)
  if (region.files.black || region.files.white) {
    const image = fg.getImageData(0, 0, map.width, map.height)
    const coverage = new Float32Array(map.width * map.height).fill(1)
    for (const key of ['black', 'white'] as const) {
      const file = region.files[key]
      if (!file) continue
      fg.clearRect(0, 0, map.width, map.height)
      await drawFile(fg, file)
      const data = fg.getImageData(0, 0, map.width, map.height).data
      for (let i = 0; i < coverage.length; i++) {
        const p = i * 4
        const luminance = (data[p] * 0.2126 + data[p + 1] * 0.7152 + data[p + 2] * 0.0722) / 255
        const a = data[p + 3] / 255
        coverage[i] = key === 'black' ? 1 - a * (1 - luminance) : coverage[i] + (1 - coverage[i]) * a * luminance
      }
    }
    for (let i = 0; i < coverage.length; i++) image.data[i * 4 + 3] *= coverage[i]
    fg.putImageData(image, 0, 0)
  }
  ctx.drawImage(overlay, 0, 0)
  return stage
}
export function mapBounds(regions: MapRegion[]) {
  return {
    left: Math.min(...regions.map((r) => r.x)),
    right: Math.max(...regions.map((r) => r.x)),
    top: Math.min(...regions.map((r) => r.y)),
    bottom: Math.max(...regions.map((r) => r.y)),
  }
}
export async function mapProjectZip(map: RegionMap) {
  const zip = new JSZip()
  const regions = []
  for (const [i, region] of map.regions.entries()) {
    const files: Partial<Record<MapLayer, string>> = {}
    for (const layer of mapLayers) {
      if (!region.files[layer]) continue
      const path = 'sources/' + i + '-' + layer + '.png'
      zip.file(path, await region.files[layer]!.arrayBuffer())
      files[layer] = path
    }
    regions.push({ ...region, files })
  }
  zip.file(manifestName, JSON.stringify({ version: 1, view: readMapView(map.view), width: map.width, height: map.height, regions }))
  return zip
}
const layerLimit = 32 * 1024 * 1024

async function openLegacyGodotMap(zip: JSZip, reader: MapArchiveReader): Promise<RegionMap> {
  const entry = zip.file('map_stitch_godot.json')
  if (!entry) throw Error('Missing SpriteBook map manifest')
  const manifest = JSON.parse(await (await reader.read(entry, 1024 * 1024)).text())
  const w = manifest.source?.width,
    h = manifest.source?.height
  const width = manifest.canvas?.width,
    height = manifest.canvas?.height
  if (
    manifest.version !== 1 ||
    manifest.coordinate_system !== 'top_left_origin_y_down_pixels' ||
    ![w, h, width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= 16384) ||
    w * h > 16_000_000 ||
    Math.ceil(width / w) * Math.ceil(height / h) > 256 ||
    !Array.isArray(manifest.tiles) ||
    !manifest.tiles.length ||
    manifest.tiles.length > 256
  )
    throw Error('Invalid Godot tile manifest')
  const combined = mapCanvas(width, height)
  const ctx = combined.getContext('2d')!
  for (const tile of manifest.tiles) {
    if (typeof tile.image !== 'string' || !/^images\/[\w.,-]+\.png$/.test(tile.image))
      throw Error('Invalid Godot texture')
    const item = zip.file(tile.image)
    const rect = tile.pixel
    if (
      !item ||
      !rect ||
      ![rect.x, rect.y, rect.width, rect.height].every(Number.isInteger) ||
      rect.x < 0 ||
      rect.y < 0 ||
      rect.width < 1 ||
      rect.height < 1 ||
      rect.x + rect.width > width ||
      rect.y + rect.height > height
    )
      throw Error('Invalid Godot texture bounds')
    const bitmap = await decodeBoundedRaster(
      new File([await reader.read(item, layerLimit)], 'tile.png', { type: 'image/png' }),
      32 * 1024 * 1024,
      16_000_000,
    )
    try {
      if (bitmap.width !== rect.width || bitmap.height !== rect.height) throw Error('Invalid Godot texture dimensions')
      ctx.drawImage(bitmap, rect.x, rect.y)
    } finally {
      bitmap.close()
    }
  }
  // Earlier Map Stitch scenes permit overlapping rectangles. Bake their original draw order
  // before cutting into editable ground regions so append and neighbor expansion share a grid.
  return splitStitchedRegions(combined, w, h, readMapView(manifest.view))
}

export async function splitStitchedRegions(combined: HTMLCanvasElement, w: number, h: number, view: MapView): Promise<RegionMap> {
  const { width, height } = combined
  if (w * h > 16_000_000 || Math.ceil(width / w) * Math.ceil(height / h) > 256) throw Error('Region map exceeds editor limits')
  const regions: MapRegion[] = []
  let outputBytes = 0
  for (let y = 0; y < Math.ceil(height / h); y++)
    for (let x = 0; x < Math.ceil(width / w); x++) {
      const cell = mapCanvas(w, h)
      cell.getContext('2d')!.drawImage(combined, -x * w, -y * h)
      const region = newRegion(x, y)
      const png = await canvasPng(cell)
      cell.width = cell.height = 1
      outputBytes += png.size
      if (png.size > layerLimit || outputBytes > maxBytes) throw Error('Layer archive limit')
      region.files.ground = new File([png], 'ground.png', { type: 'image/png' })
      regions.push(region)
    }
  return { width: w, height: h, view, regions }
}
export async function openRegionMap(file: File): Promise<RegionMap> {
  if (file.size > maxBytes) throw Error('128 MiB archive limit')
  const zip = await JSZip.loadAsync(file)
  const manifest = zip.file(manifestName)
  const reader = new MapArchiveReader(maxBytes)
  if (!manifest) return openLegacyGodotMap(zip, reader)
  const data = JSON.parse(await (await reader.read(manifest, 8 * 1024 * 1024)).text())
  if (
    data.version !== 1 ||
    !Number.isInteger(data.width) ||
    !Number.isInteger(data.height) ||
    data.width < 1 ||
    data.height < 1 ||
    data.width * data.height > 16_000_000 ||
    data.width > 16384 ||
    data.height > 16384 ||
    !Array.isArray(data.regions) ||
    !data.regions.length ||
    data.regions.length > 256
  )
    throw Error('Invalid region map')
  const regions: MapRegion[] = []
  const positions = new Set<string>()
  const decodedFiles = new Map<string, File>()
  let layerBytes = 0
  for (const item of data.regions) {
    const position = item.x + ',' + item.y
    if (
      !Number.isInteger(item.x) ||
      !Number.isInteger(item.y) ||
      Math.abs(item.x) > 4096 ||
      Math.abs(item.y) > 4096 ||
      positions.has(position) ||
      !item.files ||
      typeof item.files !== 'object'
    )
      throw Error('Invalid region position or layers')
    positions.add(position)
    const region = { ...newRegion(item.x, item.y), hidden: item.hidden === true, cached: item.cached === true }
    if (item.polygons !== undefined) {
      if (!Array.isArray(item.polygons) || item.polygons.length > 32) throw Error('Maximum 32 polygons per region.')
      region.polygons = item.polygons.map((p: unknown) => validateRegionPolygon(p, data.width, data.height))
    }
    for (const layer of mapLayers) {
      const path = item.files[layer]
      if (path === undefined) continue
      if (typeof path !== 'string' || !/^sources\/[\w-]+\.png$/.test(path)) throw Error('Invalid layer path')
      let layerFile = decodedFiles.get(path)
      if (!layerFile) {
        const entry = zip.file(path)
        if (!entry) throw Error('Missing layer')
        layerFile = new File([await reader.read(entry, layerLimit)], layer + '.png', { type: 'image/png' })
        const bitmap = await decodeBoundedRaster(layerFile, layerLimit, 16_000_000)
        const valid = bitmap.width === data.width && bitmap.height === data.height
        bitmap.close()
        if (!valid) throw Error('Mixed region dimensions')
        decodedFiles.set(path, layerFile)
      }
      layerBytes += layerFile.size
      if (layerBytes > maxBytes) throw Error('Layer archive limit')
      region.files[layer] = layerFile
    }
    regions.push(region)
  }
  return { width: data.width, height: data.height, view: readMapView(data.view), regions }
}
export function appendRegionMap(current: RegionMap, incoming: RegionMap, x: number, y: number) {
  if (!current.width) return incoming
  if (current.width !== incoming.width || current.height !== incoming.height)
    throw Error('Region dimensions must match')
  const moved = incoming.regions.map((r) => ({ ...r, x: r.x + x, y: r.y + y }))
  const occupied = new Set(current.regions.filter((r) => r.polygons.length || Object.keys(r.files).length).map((r) => r.x + ',' + r.y))
  if (moved.some((r) => Math.abs(r.x) > 4096 || Math.abs(r.y) > 4096 || occupied.has(r.x + ',' + r.y)))
    throw Error('Append destination overlaps or exceeds map bounds')
  const keys = new Set(moved.map((r) => r.x + ',' + r.y))
  const regions = [...current.regions.filter((r) => !keys.has(r.x + ',' + r.y)), ...moved]
  if (regions.length > 256) throw Error('256 region limit')
  const bytes = regions.reduce((total, region) => total + Object.values(region.files).reduce((n, f) => n + f.size, 0), 0)
  if (bytes > maxBytes) throw Error('Layer archive limit')
  return { ...current, regions }
}
export type RegionExportScale = 1 | 0.5 | 0.25

export function regionExportSize(map: Pick<RegionMap, 'width' | 'height'>, scale: RegionExportScale) {
  return { width: Math.max(1, Math.round(map.width * scale)), height: Math.max(1, Math.round(map.height * scale)) }
}

export async function renderExportLayer(map: RegionMap, region: MapRegion, layer: 'ground' | 'foreground', scale: RegionExportScale) {
  const original = await renderRegion(map, region, layer)
  if (scale === 1) return original
  const { width, height } = regionExportSize(map, scale)
  const scaled = mapCanvas(width, height)
  const ctx = scaled.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(original, 0, 0, width, height)
  return scaled
}

export async function godotRegionMap(map: RegionMap, scale: RegionExportScale = 1) {
  const zip = await mapProjectZip(map)
  const resources: string[] = []
  const shapes: string[] = []
  const nodes: string[] = ['[node name="Map" type="Node2D"]', 'texture_filter = 1', '']
  for (const [i, region] of map.regions.entries()) {
    for (const [z, layer] of (['ground', 'foreground'] as const).entries()) {
      if (!region.files[layer]) continue
      const id = 'r' + i + '_' + layer,
        path = 'rendered/' + id + '.png'
      const canvas = await renderExportLayer(map, region, layer, scale)
      zip.file(path, await (await canvasPng(canvas)).arrayBuffer())
      resources.push('[ext_resource type="Texture2D" path="res://' + path + '" id="' + id + '"]')
      nodes.push(
        '[node name="' + id + '" type="Sprite2D" parent="."]',
        'texture = ExtResource("' + id + '")',
        'centered = false',
        `scale = Vector2(${map.width / canvas.width}, ${map.height / canvas.height})`,
        'z_index = ' + z,
        'position = Vector2(' + region.x * map.width + ', ' + region.y * map.height + ')',
        'visible = ' + String(!region.hidden),
        '',
      )
    }
    for (const [index, polygon] of region.polygons.entries()) {
      const id = `r${i}_${polygon.kind}_${index}`
      const position = `position = Vector2(${region.x * map.width}, ${region.y * map.height})`
      const vertices = 'PackedVector2Array(' + polygon.points.flat().join(', ') + ')'
      if (polygon.kind === 'collision') {
        nodes.push(`[node name="${id}" type="StaticBody2D" parent="."]`, position, '',
          `[node name="Shape" type="CollisionPolygon2D" parent="${id}"]`, 'polygon = ' + vertices,
          'disabled = ' + String(region.hidden), '')
      } else {
        shapes.push([`[sub_resource type="OccluderPolygon2D" id="${id}"]`, 'polygon = ' + vertices, ''].join('\n'))
        nodes.push(`[node name="${id}" type="LightOccluder2D" parent="."]`, position,
          `occluder = SubResource("${id}")`, 'visible = ' + String(!region.hidden), '')
      }
    }
  }
  zip.file(
    'Map.tscn',
    ['[gd_scene load_steps=' + String(resources.length + shapes.length + 1) + ' format=3]', '', ...resources, '', ...shapes, ...nodes].join('\n'),
  )
  zip.file(
    'project.godot',
    'config_version=5\n[application]\nconfig/name="SpriteBook Map"\nrun/main_scene="res://Map.tscn"\n[rendering]\nrenderer/rendering_method="gl_compatibility"\n',
  )
  return zip.generateAsync({ type: 'blob' })
}
