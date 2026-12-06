import JSZip from 'jszip'
import { mapPixelSize, type TileMapShape } from '../tileIsometric'
import { declaredTiles, exportLayers, slicedTiles, terrainKeys, type TileExportInput } from './shared'
import {
  checkTemplate, parseTemplate, renderTemplate, TemplateError, type RenderLimits, type TemplateData, type TemplateNode, type TemplateSchema,
} from './template'

/**
 * Custom tile export formats: a JSON file (original to FrameRonin) listing output files whose paths and text are
 * templates over the map, its layers, rows, cells, tiles and terrain sets, plus image outputs (the atlas, or one
 * PNG per tile). Formats are validated on import and rendered without running any code from them.
 */
export const TILE_EXPORT_FORMAT_ID = 'frameronin-tile-export'
export const TILE_EXPORT_FORMAT_VERSION = 1
export const TILE_EXPORT_FORMAT_MAX_BYTES = 64 * 1024
const MAX_FILES = 32
const MAX_OUTPUTS = 4096
const MAX_TEXT_CHARS = 32 * 1024 * 1024
const MAX_PATH = 180
const NAME_LIMIT = 60
const SEGMENT = /^[A-Za-z0-9_\-. ]+$/
const SHAPES: readonly TileMapShape[] = ['orthogonal', 'isometric']

export class ExportFormatError extends Error {}

type EachList = 'tiles' | 'layers'

export interface ExportFormatFile {
  path: TemplateNode[]
  each?: EachList
  text?: TemplateNode[]
  image?: 'atlas' | 'tile'
}

export interface ExportFormat {
  name: string
  shapes: readonly TileMapShape[]
  files: readonly ExportFormatFile[]
}

const CELL: TemplateSchema = { fields: ['x', 'y', 'tile', 'gid', 'empty'] }
const LAYER: TemplateSchema = { fields: ['id', 'name', 'visible', 'background', 'uid'], lists: { rows: { fields: ['y'], lists: { cells: CELL } }, cells: CELL } }
const TILE: TemplateSchema = { fields: ['id', 'gid', 'column', 'row', 'px', 'py', 'width', 'height', 'terrain', 'uid'] }
const RELATION: TemplateSchema = { fields: ['kind', 'base', 'border', 'offset', 'fill', 'full'] }
const ROOT: TemplateSchema = {
  fields: ['project'],
  objects: {
    map: { fields: ['columns', 'rows', 'tileWidth', 'tileHeight', 'pixelWidth', 'pixelHeight', 'shape'] },
    atlas: { fields: ['file', 'width', 'height', 'columns', 'rows', 'tileCount'] },
  },
  lists: { layers: LAYER, tiles: TILE, relations: RELATION },
}
const EACH_SCHEMA: Record<EachList, TemplateSchema> = { tiles: TILE, layers: LAYER }

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function template(source: string, where: string, scopes: readonly TemplateSchema[]): TemplateNode[] {
  try {
    const nodes = parseTemplate(source)
    checkTemplate(nodes, scopes)
    return nodes
  } catch (error) {
    throw new ExportFormatError(`${where}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

function checkFileFields(value: Record<string, unknown>, where: string) {
  const { path, text, image, each } = value
  if (typeof path !== 'string' || !path.trim() || path.length > MAX_PATH) throw new ExportFormatError(`${where}: "path" must be a text of 1 to ${MAX_PATH} characters.`)
  if (each !== undefined && each !== 'tiles' && each !== 'layers') throw new ExportFormatError(`${where}: "each" must be "tiles" or "layers".`)
  if ((text === undefined) === (image === undefined)) throw new ExportFormatError(`${where}: give exactly one of "text" or "image".`)
  if (image !== undefined && image !== 'atlas' && image !== 'tile') throw new ExportFormatError(`${where}: "image" must be "atlas" or "tile".`)
  if (image === 'tile' && each !== 'tiles') throw new ExportFormatError(`${where}: a "tile" image needs "each": "tiles".`)
  if (text !== undefined && typeof text !== 'string') throw new ExportFormatError(`${where}: "text" must be a template text.`)
  if (each && !path.includes('{{')) throw new ExportFormatError(`${where}: a file repeated for each item needs a {{value}} in its path.`)
}

function parseFile(value: unknown, index: number): ExportFormatFile {
  const where = `File ${index + 1}`
  if (!isObject(value)) throw new ExportFormatError(`${where} must be an object with "path" and "text" or "image".`)
  checkFileFields(value, where)
  const each = value.each as EachList | undefined
  const scopes = each ? [ROOT, EACH_SCHEMA[each]] : [ROOT]
  return {
    path: template(value.path as string, `${where} path`, scopes), ...(each ? { each } : {}),
    ...(typeof value.text === 'string' ? { text: template(value.text, `${where} text`, scopes) } : { image: value.image as 'atlas' | 'tile' }),
  }
}

/** Validate a format file's text; throws an ExportFormatError that says what to fix. */
export function parseExportFormat(source: string): ExportFormat {
  if (source.length > TILE_EXPORT_FORMAT_MAX_BYTES) throw new ExportFormatError(`The format file is larger than ${TILE_EXPORT_FORMAT_MAX_BYTES / 1024} KB.`)
  let value: unknown
  try {
    value = JSON.parse(source)
  } catch {
    throw new ExportFormatError('The format file is not valid JSON.')
  }
  if (!isObject(value) || value.format !== TILE_EXPORT_FORMAT_ID) throw new ExportFormatError(`Missing "format": "${TILE_EXPORT_FORMAT_ID}".`)
  if (value.version !== TILE_EXPORT_FORMAT_VERSION) throw new ExportFormatError(`Unsupported "version": use ${TILE_EXPORT_FORMAT_VERSION}.`)
  const name = typeof value.name === 'string' ? value.name.trim().slice(0, NAME_LIMIT) : ''
  if (!name) throw new ExportFormatError('Missing "name".')
  const shapes = value.shapes ?? SHAPES
  if (!Array.isArray(shapes) || !shapes.length || !shapes.every(shape => SHAPES.includes(shape))) {
    throw new ExportFormatError('"shapes" must list "orthogonal" and/or "isometric".')
  }
  if (!Array.isArray(value.files) || !value.files.length || value.files.length > MAX_FILES) {
    throw new ExportFormatError(`Missing "files": list 1 to ${MAX_FILES} output files.`)
  }
  return { name, shapes: [...new Set(shapes as TileMapShape[])], files: value.files.map(parseFile) }
}

/** A rendered output path: relative, no "..", only letters, digits, "_", "-", "." and spaces per segment. */
function safePath(path: string): string {
  const trimmed = path.trim()
  const segments = trimmed.split('/')
  if (!trimmed || trimmed.length > MAX_PATH || segments.some(segment => !SEGMENT.test(segment) || segment === '.' || segment === '..' || segment !== segment.trim())) {
    throw new ExportFormatError(`The output path "${trimmed.slice(0, 80)}" is not allowed.`)
  }
  return trimmed
}

function guidMaker(): RenderLimits['guid'] {
  const named = new Map<string, string>()
  const fresh = () => crypto.randomUUID().replaceAll('-', '')
  return key => {
    if (key === undefined) return fresh()
    const known = named.get(key) ?? fresh()
    named.set(key, known)
    return known
  }
}

function layerData(input: TileExportInput, guid: RenderLimits['guid']): TemplateData[] {
  const { columns, rows } = input.grid
  return exportLayers(input).map((layer, id) => {
    const cells = layer.cells.map((tile, index) => ({ x: index % columns, y: Math.floor(index / columns), tile, gid: tile < 0 ? 0 : tile + 1, empty: tile < 0 }))
    const rowData = Array.from({ length: rows }, (_, y) => ({ y, cells: cells.slice(y * columns, (y + 1) * columns) }))
    return { id, name: layer.name, visible: layer.visible, background: !!layer.background, uid: guid(`layer-${id}`), cells, rows: rowData }
  })
}

/** Everything a template can read about the map being exported. */
export function exportData(input: TileExportInput, guid: RenderLimits['guid']): TemplateData {
  const { grid, layout } = input
  const size = mapPixelSize(grid, input.shape)
  const terrains = terrainKeys(input)
  const tiles = declaredTiles(input).map(id => ({
    id, gid: id + 1, column: id % layout.columns, row: Math.floor(id / layout.columns), px: (id % layout.columns) * grid.tileWidth,
    py: Math.floor(id / layout.columns) * grid.tileHeight, width: grid.tileWidth, height: grid.tileHeight,
    terrain: terrains.get(id)?.relation?.base ?? '', uid: guid(`tile-${id}`),
  }))
  return {
    project: 'tile-map',
    map: { columns: grid.columns, rows: grid.rows, tileWidth: grid.tileWidth, tileHeight: grid.tileHeight, pixelWidth: size.width, pixelHeight: size.height, shape: input.shape },
    atlas: { file: 'atlas.png', width: layout.columns * grid.tileWidth, height: layout.rows * grid.tileHeight, columns: layout.columns, rows: layout.rows, tileCount: layout.columns * layout.rows },
    layers: layerData(input, guid), tiles,
    relations: (input.relations ?? []).map(({ kind, base, border, offset, fill, full }) => ({ kind, base, border, offset, fill, full })),
  }
}

interface RenderState {
  input: TileExportInput
  limits: RenderLimits
  zip: JSZip
  used: Set<string>
}

async function writeFile(file: ExportFormatFile, root: TemplateData, state: RenderState) {
  const items = file.each ? root[file.each] as readonly TemplateData[] : [undefined]
  const { input, limits } = state
  const images = file.image === 'tile' ? await slicedTiles(input.atlas, input.grid, input.layout, declaredTiles(input)) : undefined
  for (const [index, item] of items.entries()) {
    const data = item ? { ...root, ...item, index, number: index + 1, first: index === 0, last: index === items.length - 1 } : root
    const path = safePath(renderTemplate(file.path, data, limits))
    if (state.used.has(path.toLowerCase())) throw new ExportFormatError(`Two outputs are both named "${path}".`)
    if (state.used.size >= MAX_OUTPUTS) throw new ExportFormatError(`A format can write at most ${MAX_OUTPUTS} files.`)
    state.used.add(path.toLowerCase())
    const image = file.image === 'atlas' ? input.atlas : images?.get(Number(item?.id))
    if (!file.text && !image) throw new ExportFormatError('A tile image is missing.')
    state.zip.file(path, file.text ? renderTemplate(file.text, data, limits) : image!)
  }
}

/** Render a custom format into a ZIP of its output files. */
export async function customExport(format: ExportFormat, input: TileExportInput): Promise<Blob> {
  if (!format.shapes.includes(input.shape)) throw new ExportFormatError(`"${format.name}" does not support ${input.shape} maps.`)
  const limits: RenderLimits = { budget: { remaining: MAX_TEXT_CHARS }, guid: guidMaker() }
  const state: RenderState = { input, limits, zip: new JSZip(), used: new Set() }
  const root = exportData(input, limits.guid)
  try {
    for (const file of format.files) await writeFile(file, root, state)
  } catch (error) {
    if (error instanceof TemplateError) throw new ExportFormatError(error.message)
    throw error
  }
  return state.zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}

/** An example format to start from: CSV layers, a JSON tile list, the atlas and one PNG per tile. */
export const EXAMPLE_EXPORT_FORMAT = JSON.stringify({
  format: TILE_EXPORT_FORMAT_ID,
  version: TILE_EXPORT_FORMAT_VERSION,
  name: 'CSV layers and tile list',
  shapes: ['orthogonal', 'isometric'],
  files: [
    { path: '{{project}}.csv', text: '{{#layers}}# {{name|csv}}\n{{#rows}}{{#cells}}{{tile}}{{^last}},{{/last}}{{/cells}}\n{{/rows}}{{/layers}}' },
    {
      path: 'tiles.json',
      text: '{"tileWidth": {{map.tileWidth}}, "tileHeight": {{map.tileHeight}}, "tiles": [{{#tiles}}{"id": {{id}}, "terrain": "{{terrain|json}}", "uid": "{{uid}}"}{{^last}}, {{/last}}{{/tiles}}]}\n',
    },
    { path: '{{atlas.file}}', image: 'atlas' },
    { path: 'tiles/tile_{{id}}.png', image: 'tile', each: 'tiles' },
  ],
}, null, 2)
