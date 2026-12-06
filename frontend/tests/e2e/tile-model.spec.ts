import { expect, test } from '@playwright/test'
import {
  addSource, appendTiles, clearProxy, copyTileSource, identityTileSet, maxTileCount, normalizedLayer, pasteTileSource, removeSource,
  replaceSource, setProxy, sourceLayer, updateTileLayer, usedTileCount, type TileSetModel,
} from '../../src/lib/tileDefinitions'
import { buildFaceCells, companionNotches, notchColumns, notchProps } from '../../src/lib/tileFaces'
import { dedupeCells, parseSyncRegions, placeCells, sliceTilePixels } from '../../src/lib/tileImageImport'
import { parseStoredSources, parseTileSetModel, storedTileSet } from '../../src/lib/tileSetFile'
import {
  applyShiftRecipe, hostedShiftRecipe, invertShiftRecipe, isCyclicStep, parseShiftRecipe, shiftImage, tile15Recipe, type RgbaImage,
} from '../../src/lib/tileShift'

const SIZE = { tileWidth: 16, tileHeight: 16 }
const META = { id: 'src-a', name: 'a.png', width: 32, height: 32 }

function base(): TileSetModel {
  return identityTileSet(META, SIZE)
}

test('identity tile sets, appending, layer edits and copy/paste stay immutable and within limits', () => {
  const model = base()
  expect(model.columns).toBe(2)
  expect(model.tiles.map(tile => tile.layers[0].cell)).toEqual([0, 1, 2, 3])
  const appended = appendTiles(model, [{ layers: [sourceLayer('src-a', 1)] }], SIZE)
  if (typeof appended === 'string') throw new Error(appended)
  expect(appended.first).toBe(4)
  expect(appended.model.tiles).toHaveLength(6)
  expect(appended.model.tiles[5].layers).toEqual([])
  expect(usedTileCount(appended.model)).toBe(5)
  expect(model.tiles).toHaveLength(4)
  expect(appendTiles(model, Array.from({ length: maxTileCount(2, SIZE) }, () => ({ layers: [] })), SIZE)).toBe('tileLimit')

  const turned = updateTileLayer(model, 0, 0, { rotation: 90, flipX: true, cutoff: { up: 99, right: -3, down: 2.4, left: 0 } }, SIZE)
  expect(turned.tiles[0].layers[0]).toMatchObject({ rotation: 90, flipX: true, cutoff: { up: 15, right: 0, down: 2, left: 0 } })
  expect(model.tiles[0].layers[0].rotation).toBe(0)
  expect(normalizedLayer({ ...sourceLayer('src-a', 0), rotation: 270 }, { tileWidth: 32, tileHeight: 16 }).rotation).toBe(0)
  expect(normalizedLayer({ ...sourceLayer('src-a', 0), rotation: 180 }, { tileWidth: 32, tileHeight: 16 }).rotation).toBe(180)

  const clip = copyTileSource(turned, 0)!
  const pasted = pasteTileSource(turned, 3, { layers: [...clip.layers, sourceLayer('missing', 0)] }, SIZE)
  expect(pasted.tiles[3]).toEqual(turned.tiles[0])
})

test('proxies never chain and sources cannot be removed while used', () => {
  const model = base()
  expect(setProxy(model, 1, 1)).toBe('proxySelf')
  const once = setProxy(model, 3, 0)
  if (typeof once === 'string') throw new Error(once)
  expect(once.proxies).toEqual({ 3: 0 })
  expect(setProxy(once, 2, 3)).toBe('proxyChain')
  expect(setProxy(once, 0, 1)).toBe('proxyChain')
  expect(clearProxy(once, 3).proxies).toEqual({})

  expect(removeSource(model, 'src-a')).toBe('sourceInUse')
  const extra = addSource(model, { id: 'src-b', name: 'b.png', width: 16, height: 16 })
  if (typeof extra === 'string') throw new Error(extra)
  expect(removeSource(extra, 'src-b')).toMatchObject({ sources: [META] })
  const shrunk = replaceSource(model, { ...META, width: 16, height: 16 }, SIZE)
  expect(shrunk.tiles.map(tile => tile.layers.length)).toEqual([1, 0, 0, 0])
})

test('stored tile sets round-trip and malformed definitions are rejected', () => {
  const proxied = setProxy(updateTileLayer(base(), 1, 0, { rotation: 270, flipY: true, cutoff: { up: 1, right: 2, down: 3, left: 4 } }, SIZE), 2, 1)
  if (typeof proxied === 'string') throw new Error(proxied)
  const stored = JSON.parse(JSON.stringify(storedTileSet(proxied, new Map([['src-a', 'AAAA']]))))
  expect(parseStoredSources(stored, 100)).toEqual([{ id: 'src-a', name: 'a.png', png: 'AAAA' }])
  expect(parseTileSetModel(stored, [META], SIZE)).toEqual(proxied)

  const bad = (patch: (value: typeof stored) => void) => {
    const copy = JSON.parse(JSON.stringify(stored))
    patch(copy)
    return () => parseTileSetModel(copy, [META], SIZE)
  }
  expect(bad(value => { value.tiles[0].layers[0].cell = 4 })).toThrow()
  expect(bad(value => { value.tiles[0].layers[0].rotation = 45 })).toThrow()
  expect(bad(value => { value.tiles[0].layers[0].source = 'other' })).toThrow()
  expect(bad(value => { value.tiles[0].layers[0].cutoff.up = 16 })).toThrow()
  expect(bad(value => { value.proxies = { 2: 1, 1: 0 } })).toThrow()
  expect(bad(value => { value.tiles.pop() })).toThrow()
  expect(() => parseTileSetModel(stored, [META], { tileWidth: 32, tileHeight: 16 })).toThrow()
  expect(() => parseStoredSources({ sources: [{ id: '../x', png: 'AAAA' }] }, 100)).toThrow()
  expect(() => parseStoredSources({ sources: [{ id: 'a', png: 'AAAA' }, { id: 'a', png: 'AAAA' }] }, 100)).toThrow()
  expect(() => parseStoredSources({ sources: [{ id: 'a', png: 'AAAAAAAA' }] }, 4)).toThrow()
})

function image(width: number, height: number, paint: (x: number, y: number) => number[]): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(paint(x, y), (y * width + x) * 4)
  return { width, height, data }
}

test('image cells deduplicate against existing tiles, blank cells stay empty and placement clips to the map', () => {
  const tile = { tileWidth: 2, tileHeight: 2 }
  const atlas = image(4, 2, x => x < 2 ? [255, 0, 0, 255] : [0, 255, 0, 255])
  const incoming = image(8, 2, x => x < 2 ? [0, 255, 0, 255] : x < 4 ? [0, 0, 255, 255] : x < 6 ? [0, 0, 0, 0] : [0, 0, 255, 255])
  const existing = sliceTilePixels(atlas, tile)
  const sliced = sliceTilePixels(incoming, tile)
  expect(sliced[2]).toBeNull()
  expect(dedupeCells(existing, sliced, 2)).toEqual({ cells: [1, 2, -1, 2], added: [1] })

  const layer = [5, 5, 5, 5, 5, 5]
  expect(placeCells(layer, { columns: 3, rows: 2 }, { x: 1, y: 1, columns: 4, rows: 1 }, [1, -1, 2, 3])).toEqual([5, 5, 5, 5, 1, 5])
  expect(placeCells(layer, { columns: 3, rows: 2 }, { x: 1, y: 1, columns: 4, rows: 1 }, [1, -1, 2, 3], true)).toEqual([5, 5, 5, 5, 1, -1])
  const map = { columns: 3, rows: 2 }
  const region = { id: 'sync-1', name: 'r', layer: 'l1', source: 's1', x: 1, y: 1, columns: 2, rows: 1 }
  expect(parseSyncRegions([region], new Set(['l1']), new Set(['s1']), map)).toEqual([region])
  expect(() => parseSyncRegions([{ ...region, layer: 'gone' }], new Set(['l1']), new Set(['s1']), map)).toThrow()
  // A region left outside a shrunk map is dropped so the project still opens; malformed ones still fail.
  expect(parseSyncRegions([{ ...region, x: 3 }, region], new Set(['l1']), new Set(['s1']), map)).toEqual([region])
  expect(parseSyncRegions([{ ...region, y: 2 }], new Set(['l1']), new Set(['s1']), map)).toEqual([])
  expect(() => parseSyncRegions([{ ...region, x: -1 }], new Set(['l1']), new Set(['s1']), map)).toThrow()
})

test('faces hang below southern edges with end pieces and the chosen height, stopping at raised cells', () => {
  const source = [
    -1, -1, -1, -1, -1,
    -1, 0, 0, 0, -1,
    -1, -1, -1, -1, -1,
    -1, -1, -1, -1, -1,
    -1, 7, -1, -1, -1,
  ]
  const piece = [10, 11, 12, 20, 21, 22, 30, 31, 32]
  const faces = buildFaceCells(source, { columns: 5, rows: 5, piece, height: 3, solid: cell => cell >= 0 })
  expect(faces.slice(0, 10)).toEqual(Array(10).fill(-1))
  expect(faces.slice(10, 15)).toEqual([-1, 10, 11, 12, -1])
  expect(faces.slice(15, 20)).toEqual([-1, 20, 21, 22, -1])
  expect(faces.slice(20, 25)).toEqual([-1, -1, 31, 32, -1])
  const single = buildFaceCells([0, -1], { columns: 1, rows: 2, piece, height: 1, solid: cell => cell >= 0 })
  expect(single).toEqual([-1, 31])
})

test('notches are set into the middle of face runs in turn, and a themed face piece finds its own notches', () => {
  expect([1, 2, 3, 5, 6, 10, 14].map(notchColumns)).toEqual([[], [], [1], [2], [3], [3, 7], [3, 7, 11]])
  // A 10-wide plateau edge and a lone raised cell on row 0 of a 12 × 4 map.
  const source = Array.from({ length: 48 }, (_, index) => index < 10 || index === 11 ? 0 : -1)
  const piece = [10, 11, 12, 20, 21, 22, 30, 31, 32]
  const cave = [40, 41, 42], stairs = [50, 51, 52]
  const faces = buildFaceCells(source, { columns: 12, rows: 4, piece, height: 3, solid: cell => cell >= 0, notches: [cave, stairs] })
  expect(faces.slice(12, 24)).toEqual([10, 11, 11, 40, 11, 11, 11, 50, 11, 12, -1, 11])
  expect(faces.slice(24, 36)).toEqual([20, 21, 21, 41, 21, 21, 21, 51, 21, 22, -1, 21])
  expect(faces.slice(36, 48)).toEqual([30, 31, 31, 42, 31, 31, 31, 52, 31, 32, -1, 31])
  // A notch tile of -1 keeps the face tile; at height 1 only the notch's bottom tile is used.
  const low = buildFaceCells(source, { columns: 12, rows: 4, piece, height: 1, solid: cell => cell >= 0, notches: [[40, 41, -1]] })
  expect(low.slice(12, 24)).toEqual([30, 31, 31, 31, 31, 31, 31, 31, 31, 32, -1, 31])
  expect(buildFaceCells(source, { columns: 12, rows: 4, piece, height: 2, solid: cell => cell >= 0, notches: [[40, 41, 42]] }).slice(12, 24))
    .toEqual([10, 11, 11, 40, 11, 11, 11, 40, 11, 12, -1, 11])

  const props = [
    { id: 'face', name: 'Cliff face', columns: 3, rows: 3, tiles: [100, 101, 102, 103, 104, 105, 106, 107, 108] },
    { id: 'other', name: 'Other', columns: 1, rows: 3, tiles: [1, 2, 3] },
    { id: 'cave', name: 'Cave notch', columns: 1, rows: 3, tiles: [109, 110, 111] },
    { id: 'up', name: 'Uphill notch', columns: 1, rows: 3, tiles: [112, 113, 114] },
    { id: 'wall', name: 'Wall face', columns: 3, rows: 3, tiles: [115, 116, 117, 118, 119, 120, 121, 122, 123] },
  ]
  expect(notchProps(props).map(prop => prop.id)).toEqual(['other', 'cave', 'up'])
  expect(companionNotches(props[0].tiles, props).map(prop => prop.id)).toEqual(['cave', 'up'])
  expect(companionNotches(props[4].tiles, props)).toEqual([])
  expect(companionNotches(undefined, props)).toEqual([])
})

const at = (picture: RgbaImage, x: number, y: number) => Array.from(picture.data.subarray((y * picture.width + x) * 4, (y * picture.width + x) * 4 + 4))

test('Tile15 recipes cut left and bottom like the hosted tool, cyclically or growing the sheet, and the inverse restores every pixel', () => {
  const sheet = image(8, 4, (x, y) => [x * 30, y * 60, 7, 255])
  const left = shiftImage(sheet, { axis: 'x', amount: 2, band: 4 })
  expect([left.width, left.height]).toEqual([8, 4])
  expect(at(left, 0, 0)).toEqual([60, 0, 7, 255])
  expect(at(left, 6, 3)).toEqual([0, 180, 7, 255])
  // The bottom cut moves content down and splices the bottom strip onto the top.
  const down = shiftImage(sheet, { axis: 'y', amount: 1, band: 8 })
  expect(at(down, 0, 0)).toEqual([0, 180, 7, 255])
  expect(at(down, 0, 1)).toEqual([0, 0, 7, 255])
  expect(isCyclicStep({ axis: 'x', amount: 2, band: 4 }, sheet)).toBe(true)
  expect(isCyclicStep({ axis: 'x', amount: 2, band: 1 }, sheet)).toBe(false)

  // Cut & splice of a band grows the sheet by the cut and clears the strip's old place.
  const banded = shiftImage(sheet, { axis: 'x', amount: 2, band: 1 })
  expect([banded.width, banded.height]).toEqual([10, 4])
  expect([at(banded, 0, 0), at(banded, 2, 0), at(banded, 8, 0), at(banded, 9, 0)])
    .toEqual([[0, 0, 0, 0], [60, 0, 7, 255], [0, 0, 7, 255], [30, 0, 7, 255]])
  expect([at(banded, 0, 1), at(banded, 8, 1)]).toEqual([[0, 60, 7, 255], [0, 0, 0, 0]])
  const bottom = shiftImage(sheet, { axis: 'y', amount: 1, band: 2 })
  expect([bottom.width, bottom.height]).toEqual([8, 5])
  expect([at(bottom, 0, 0), at(bottom, 0, 1), at(bottom, 0, 4)]).toEqual([[0, 180, 7, 255], [0, 0, 7, 255], [0, 0, 0, 0]])
  expect([at(bottom, 2, 0), at(bottom, 2, 1), at(bottom, 2, 4)]).toEqual([[0, 0, 0, 0], [60, 0, 7, 255], [60, 180, 7, 255]])

  const recipe = tile15Recipe(8, 4, 4, 2)
  expect(recipe.steps).toEqual([{ axis: 'x', amount: 2, band: 4 }, { axis: 'y', amount: 1, band: 8 }])
  const converted = applyShiftRecipe(sheet, recipe)
  expect(at(converted, 0, 0)).toEqual([60, 180, 7, 255])
  const restored = applyShiftRecipe(converted, parseShiftRecipe(JSON.parse(JSON.stringify(invertShiftRecipe(recipe)))))
  expect(Array.from(restored.data)).toEqual(Array.from(sheet.data))
  const custom = { ...recipe, mode: 'custom' as const, steps: [{ axis: 'x' as const, amount: 3, band: 2 }, { axis: 'y' as const, amount: 1, band: 5 }] }
  const spliced = applyShiftRecipe(sheet, custom)
  expect([spliced.width, spliced.height]).toEqual([11, 5])
  const inverse = invertShiftRecipe(custom)
  expect([inverse.width, inverse.height]).toEqual([11, 5])
  expect(Array.from(applyShiftRecipe(spliced, inverse).data)).toEqual(Array.from(sheet.data))

  // Hosted v4.0 recipes do not store the sheet size: the one that converts to the given sheet is used.
  const hosted = { version: '4.0', cutLeft: 3, cutLeftHeight: 2, cutBottom: 1, cutBottomWidth: 5 }
  expect(hostedShiftRecipe(hosted, spliced, { tileWidth: 4, tileHeight: 2 })).toMatchObject({ width: 8, height: 4, steps: custom.steps })
  expect(hostedShiftRecipe({ version: '4.0', cutLeft: 2, cutLeftHeight: 4, cutBottom: 1, cutBottomWidth: 8 }, converted, { tileWidth: 4, tileHeight: 2 }).steps)
    .toEqual(recipe.steps)
  expect(() => hostedShiftRecipe({ version: '4.0', cutLeft: -1 }, sheet, { tileWidth: 4, tileHeight: 2 })).toThrow()

  expect(() => applyShiftRecipe(image(4, 4, () => [0, 0, 0, 0]), recipe)).toThrow()
  expect(() => parseShiftRecipe({ ...recipe, steps: [{ axis: 'z', amount: 1, band: 1 }] })).toThrow()
  expect(() => parseShiftRecipe({ ...recipe, steps: [{ axis: 'x', amount: 9, band: 1 }] })).toThrow()
  expect(() => parseShiftRecipe({ ...recipe, steps: [{ axis: 'x', amount: -5, band: 1 }] })).toThrow()
  expect(() => parseShiftRecipe({ ...recipe, format: 'other' })).toThrow()
})
