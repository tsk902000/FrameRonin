/**
 * Collision of Object Studio map objects: the footprint taken from a drawing, RPG Maker passage flags, the default
 * collision of each kind of object, stored results, every engine export and the result panel.
 */
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { BLUE, GREEN, importSheet, pick, saved, sheet, unpackUnity, type Rgb, type Shape } from './assetStudioHelpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('spritebook_lang')) localStorage.setItem('spritebook_lang', 'en') })
})

type Point = [number, number]
type Collision = 'solid' | 'base' | 'trigger' | 'none'
type Layer = 'behind' | 'sorted' | 'front'
interface Blocking { collision: Collision; layer: Layer }
/** Opaque rectangles [x0, y0, x1, y1, alpha?] and discs [cx, cy, r] on a transparent frame. */
interface Drawing { rects?: [number, number, number, number, number?][]; discs?: [number, number, number][] }

const SOLID: Blocking = { collision: 'solid', layer: 'sorted' }
const BASE: Blocking = { collision: 'base', layer: 'sorted' }
const BARK: Rgb = [110, 70, 30]
/** A 2×3 tree on 32 px tiles: a crown on a trunk 12 px wide whose foot is on row 92, centred on the tile seam. */
const TREE: Drawing = { rects: [[8, 4, 56, 70], [26, 70, 38, 93]] }

/** Footprint and tile flags of a frame, plus how much of the drawing the shape covers. */
function measure(page: Page, width: number, height: number, drawing: Drawing, tiles: Point, blocking: Blocking) {
  return page.evaluate(async ({ width, height, drawing, tiles, blocking }) => {
    const { footprint, tileFlags } = await import(/* @vite-ignore */ '/src/lib/assetStudio/' + 'collision.ts')
    const frame = new ImageData(width, height)
    for (const [x0, y0, x1, y1, alpha = 255] of drawing.rects ?? []) {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) frame.data[(y * width + x) * 4 + 3] = alpha
    }
    for (const [cx, cy, r] of drawing.discs ?? []) {
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) frame.data[(y * width + x) * 4 + 3] = 255
      }
    }
    const shape: [number, number][] | null = footprint(frame, tiles, blocking.collision)
    const inside = (x: number, y: number) => {
      let hit = false
      for (let i = 0, j = shape!.length - 1; i < shape!.length; j = i++) {
        const [xi, yi] = shape![i]!, [xj, yj] = shape![j]!
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit
      }
      return hit
    }
    let opaque = 0, covered = 0
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (frame.data[(y * width + x) * 4 + 3]! < 128) continue
      opaque++
      if (shape && inside(x + 0.5, y + 0.5)) covered++
    }
    return { shape, flags: tileFlags(frame, tiles, blocking, shape) as number[][], coverage: opaque ? covered / opaque : 0 }
  }, { width, height, drawing, tiles, blocking })
}

function bounds(shape: readonly Point[]) {
  const xs = shape.map(point => point[0]), ys = shape.map(point => point[1])
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
}

function area(shape: readonly Point[]) {
  return Math.abs(shape.reduce((sum, [x, y], index) => {
    const [nx, ny] = shape[(index + 1) % shape.length]!
    return sum + x * ny - nx * y
  }, 0)) / 2
}

/** Every turn along the outline goes the same way (collinear corners allowed). */
function convex(shape: readonly Point[]) {
  const turns = shape.map((point, index) => {
    const [ax, ay] = shape[(index + shape.length - 1) % shape.length]!, [cx, cy] = shape[(index + 1) % shape.length]!
    return Math.sign((point[0] - ax) * (cy - ay) - (point[1] - ay) * (cx - ax))
  }).filter(Boolean)
  return turns.every(turn => turn === turns[0])
}

function sorted(shape: readonly (readonly number[])[]) {
  return [...shape].map(point => [...point]).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!)
}

test.describe('footprint from a drawing', () => {
  test('nothing drawn has no shape, and an object without collision never has one', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 32, 32, {}, [1, 1], SOLID)).shape).toBeNull()
    expect((await measure(page, 32, 32, { rects: [[4, 4, 28, 28]] }, [1, 1], { collision: 'none', layer: 'sorted' })).shape).toBeNull()
  })

  test('a single pixel becomes a one-pixel square on its edges', async ({ page }) => {
    await page.goto('/')
    const { shape } = await measure(page, 32, 32, { rects: [[3, 4, 4, 5]] }, [1, 1], SOLID)
    expect(sorted(shape!)).toEqual([[3, 4], [3, 5], [4, 4], [4, 5]])
  })

  test('a solid rectangle is outlined exactly on its pixel edges', async ({ page }) => {
    await page.goto('/')
    const { shape, coverage } = await measure(page, 32, 32, { rects: [[5, 8, 15, 20]] }, [1, 1], SOLID)
    expect(sorted(shape!)).toEqual([[5, 8], [5, 20], [15, 8], [15, 20]])
    expect(coverage).toBe(1)
  })

  test('a round body gets a convex outline of at most twelve corners that covers it', async ({ page }) => {
    await page.goto('/')
    const { shape, coverage } = await measure(page, 32, 32, { discs: [[16, 16, 12]] }, [1, 1], SOLID)
    expect(shape!.length).toBeGreaterThanOrEqual(8)
    expect(shape!.length).toBeLessThanOrEqual(12)
    expect(convex(shape!)).toBe(true)
    expect(coverage).toBeGreaterThanOrEqual(0.97)
    // Not much bigger than the disc either (π·12² ≈ 452).
    expect(area(shape!)).toBeLessThan(452 * 1.1)
  })

  test('a faint glow around a body is not part of it', async ({ page }) => {
    await page.goto('/')
    const { shape } = await measure(page, 32, 32, { rects: [[4, 4, 28, 28, 60], [10, 10, 22, 22]] }, [1, 1], SOLID)
    expect(bounds(shape!)).toEqual({ x0: 10, x1: 22, y0: 10, y1: 22 })
  })

  test('a small speck away from the body is left out', async ({ page }) => {
    await page.goto('/')
    const { shape } = await measure(page, 32, 32, { rects: [[4, 4, 20, 28], [26, 2, 28, 4]] }, [1, 1], SOLID)
    expect(bounds(shape!)).toEqual({ x0: 4, x1: 20, y0: 4, y1: 28 })
  })

  test('large separate parts, such as table legs, share one outline', async ({ page }) => {
    await page.goto('/')
    const { shape } = await measure(page, 32, 32, { rects: [[4, 10, 10, 30], [22, 10, 28, 30]] }, [1, 1], SOLID)
    expect(bounds(shape!)).toEqual({ x0: 4, x1: 28, y0: 10, y1: 30 })
  })

  test('when every piece is a speck, they are all kept', async ({ page }) => {
    await page.goto('/')
    const { shape } = await measure(page, 32, 32, { rects: [[2, 2, 3, 3], [20, 5, 21, 6], [10, 25, 11, 26]] }, [1, 1], SOLID)
    expect(bounds(shape!)).toEqual({ x0: 2, x1: 21, y0: 2, y1: 26 })
  })

  test('a trigger takes the same whole outline as a solid object', async ({ page }) => {
    await page.goto('/')
    const drawing: Drawing = { rects: [[4, 4, 20, 28], [26, 2, 28, 4]], discs: [[16, 20, 6]] }
    const solid = await measure(page, 32, 32, drawing, [1, 1], SOLID)
    const trigger = await measure(page, 32, 32, drawing, [1, 1], { collision: 'trigger', layer: 'sorted' })
    expect(trigger.shape).toEqual(solid.shape)
  })

  test('a tree blocks at its trunk only, half a tile deep', async ({ page }) => {
    await page.goto('/')
    const { shape } = await measure(page, 64, 96, TREE, [2, 3], BASE)
    expect(bounds(shape!)).toEqual({ x0: 26, x1: 38, y0: 77, y1: 93 })
  })

  test('a pebble lying lower than the trunk does not become the base', async ({ page }) => {
    await page.goto('/')
    const { shape } = await measure(page, 64, 96, { rects: [...TREE.rects!, [50, 93, 53, 96]] }, [2, 3], BASE)
    expect(bounds(shape!)).toEqual({ x0: 26, x1: 38, y0: 77, y1: 93 })
  })

  test('branches hanging beside the trunk that do not reach the ground stay out of the base', async ({ page }) => {
    await page.goto('/')
    const { shape } = await measure(page, 64, 96, { rects: [[8, 4, 56, 60], [28, 60, 36, 93], [10, 60, 14, 85], [50, 60, 54, 88]] }, [2, 3], BASE)
    expect(bounds(shape!)).toEqual({ x0: 28, x1: 36, y0: 77, y1: 93 })
  })

  test('an object with a wide flat bottom, such as a wardrobe, blocks its whole width', async ({ page }) => {
    await page.goto('/')
    const { shape } = await measure(page, 32, 64, { rects: [[2, 4, 30, 63]] }, [1, 2], BASE)
    expect(bounds(shape!)).toEqual({ x0: 2, x1: 30, y0: 47, y1: 63 })
  })

  test('very small tiles still get a base at least three rows deep', async ({ page }) => {
    await page.goto('/')
    const { shape } = await measure(page, 4, 4, { rects: [[0, 0, 4, 4]] }, [1, 1], BASE)
    expect(bounds(shape!)).toEqual({ x0: 0, x1: 4, y0: 1, y1: 4 })
  })

  test('random blobs always get a convex outline of 3 to 12 corners inside the frame that covers the body', async ({ page }) => {
    await page.goto('/')
    let seed = 7
    const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    for (let round = 0; round < 24; round++) {
      // Overlapping discs around the middle: one connected body of a new shape each round.
      const discs: [number, number, number][] = Array.from({ length: 1 + Math.floor(random() * 4) }, () =>
        [24 + Math.round((random() - 0.5) * 12), 24 + Math.round((random() - 0.5) * 12), 6 + Math.round(random() * 8)])
      for (const blocking of [SOLID, BASE]) {
        const { shape, coverage } = await measure(page, 48, 48, { discs }, [1, 1], blocking)
        const label = `round ${round} ${blocking.collision} ${JSON.stringify(discs)}`
        expect(shape!.length, label).toBeGreaterThanOrEqual(3)
        expect(shape!.length, label).toBeLessThanOrEqual(12)
        expect(convex(shape!), label).toBe(true)
        expect(area(shape!), label).toBeGreaterThan(0)
        const box = bounds(shape!)
        expect([box.x0 >= 0, box.y0 >= 0, box.x1 <= 48, box.y1 <= 48], label).toEqual([true, true, true, true])
        if (blocking === SOLID) expect(coverage, label).toBeGreaterThanOrEqual(0.95)
        else expect(box.y1 - box.y0, label).toBeLessThanOrEqual(24)
      }
    }
  })
})

test.describe('RPG Maker passage flags', () => {
  test('a one-tile solid object blocks its tile', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 32, 32, { rects: [[4, 4, 28, 30]] }, [1, 1], SOLID)).flags).toEqual([[15]])
  })

  test('a trunk on the seam of two tiles blocks both, and the crown above is drawn over characters', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 64, 96, TREE, [2, 3], BASE)).flags).toEqual([[16, 16], [16, 16], [15, 15]])
  })

  test('a trunk inside one tile blocks only that tile, and the tile beside it on the ground stays passable', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 64, 96, { rects: [[8, 4, 56, 70], [10, 70, 20, 93]] }, [2, 3], BASE)).flags).toEqual([[16, 16], [16, 16], [15, 0]])
  })

  test('a footprint on the corner of four tiles blocks all four', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 64, 64, { rects: [[26, 26, 38, 38]] }, [2, 2], SOLID)).flags).toEqual([[15, 15], [15, 15]])
  })

  test('a sliver reaching into the next tile does not block it', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 64, 32, { rects: [[4, 4, 34, 30]] }, [2, 1], SOLID)).flags).toEqual([[15, 0]])
  })

  test('a trigger never blocks; its top is still drawn over characters behind it', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 64, 96, TREE, [2, 3], { collision: 'trigger', layer: 'sorted' })).flags).toEqual([[16, 16], [16, 16], [0, 0]])
  })

  test('a rug is passable everywhere; a chandelier is drawn over characters only where it is drawn', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 96, 64, { rects: [[2, 10, 94, 60]] }, [3, 2], { collision: 'none', layer: 'behind' })).flags).toEqual([[0, 0, 0], [0, 0, 0]])
    expect((await measure(page, 64, 64, { rects: [[0, 0, 64, 30]] }, [2, 2], { collision: 'none', layer: 'front' })).flags).toEqual([[16, 16], [0, 0]])
  })

  test('a tall flower without collision is passable at its foot and drawn over characters above it', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 32, 64, { rects: [[8, 4, 24, 62]] }, [1, 2], { collision: 'none', layer: 'sorted' })).flags).toEqual([[16], [0]])
  })

  test('an empty frame gives a passable tile for every tile of the object', async ({ page }) => {
    await page.goto('/')
    expect((await measure(page, 128, 128, {}, [4, 4], SOLID)).flags).toEqual(Array.from({ length: 4 }, () => [0, 0, 0, 0]))
  })
})

test.describe('default collision', () => {
  test('every catalogue map object gets a valid default, and every override names a real map object', async ({ page }) => {
    await page.goto('/')
    const report = await page.evaluate(async () => {
      const [{ catalog }, { COLLISIONS, LAYERS, COLLISION_BY_ID, LAYER_BY_ID, defaultBlocking }] = await Promise.all(
        ['catalog.ts', 'collision.ts'].map(name => import(/* @vite-ignore */ '/src/lib/assetStudio/' + name)))
      const entries: { id: string; category: string; tiles?: [number, number] }[] = catalog('object')
      const mapped = new Set(entries.filter(entry => entry.tiles).map(entry => entry.id))
      const invalid = entries.filter(entry => entry.tiles).flatMap(entry => {
        const blocking = defaultBlocking(entry, 'topdown')
        return COLLISIONS.includes(blocking.collision) && LAYERS.includes(blocking.layer) ? [] : [entry.id]
      })
      const unknown = [...COLLISION_BY_ID.keys(), ...LAYER_BY_ID.keys()].filter((id: string) => !mapped.has(id))
      return { invalid, unknown, mapped: mapped.size }
    })
    expect(report.invalid).toEqual([])
    expect(report.unknown).toEqual([])
    expect(report.mapped).toBeGreaterThan(150)
  })

  test('each kind of object starts with the collision a top-down game expects', async ({ page }) => {
    await page.goto('/')
    const ids = ['o0117', 'o0811', 'o1301', 'o1002', 'o0203', 'o0905', 'o0901', 'o1402', 'o1112', 'o1115', 'o1017', 'o0113', 'o0816', 'o0803', 'o1213', 'o1201']
    const defaults = await page.evaluate(async ids => {
      const [{ catalogEntry }, { defaultBlocking }] = await Promise.all(['catalog.ts', 'collision.ts'].map(name => import(/* @vite-ignore */ '/src/lib/assetStudio/' + name)))
      return Object.fromEntries(ids.map(id => {
        const { collision, layer } = defaultBlocking(catalogEntry('object', id), 'topdown')
        return [id, `${collision}/${layer}`]
      }))
    }, ids)
    expect(defaults).toEqual({
      o0117: 'none/behind', // patterned rug
      o0811: 'none/front', // chandelier
      o1301: 'trigger/sorted', // wooden door
      o1002: 'base/sorted', // young tree
      o0203: 'solid/sorted', // wooden barrel
      o0905: 'solid/sorted', // rose bush
      o0901: 'none/sorted', // red tulips
      o1402: 'trigger/behind', // pressure plate
      o1112: 'none/front', // stalactite
      o1115: 'solid/sorted', // cliff face
      o1017: 'solid/sorted', // tree stump
      o0113: 'base/sorted', // wardrobe
      o0816: 'base/sorted', // street lamp
      o0803: 'none/behind', // wall torch
      o1213: 'solid/sorted', // gravestone
      o1201: 'base/sorted', // knight statue
    })
  })

  test('seen from the side, objects that block at their base become scenery; solid objects and triggers stay', async ({ page }) => {
    await page.goto('/')
    const side = await page.evaluate(async () => {
      const [{ catalogEntry }, { defaultBlocking }] = await Promise.all(['catalog.ts', 'collision.ts'].map(name => import(/* @vite-ignore */ '/src/lib/assetStudio/' + name)))
      return ['o1002', 'o0203', 'o1301', 'o0117'].map(id => defaultBlocking(catalogEntry('object', id), 'side'))
    })
    expect(side).toEqual([
      { collision: 'none', layer: 'sorted' }, { collision: 'solid', layer: 'sorted' }, { collision: 'trigger', layer: 'sorted' }, { collision: 'none', layer: 'behind' },
    ])
  })

  test('objects of your own block at their base when twice as tall as wide, otherwise whole', async ({ page }) => {
    await page.goto('/')
    const own = await page.evaluate(async () => {
      const { defaultBlocking } = await import(/* @vite-ignore */ '/src/lib/assetStudio/' + 'collision.ts')
      return [[1, 3], [1, 2], [2, 3], [2, 1], [3, 3], undefined].map(tiles => defaultBlocking({ id: 'c-12345678', category: 'custom', tiles }, 'topdown').collision)
    })
    expect(own).toEqual(['base', 'base', 'solid', 'solid', 'solid', 'solid'])
  })

  test('stored settings are kept, and missing or unknown ones fall back one by one', async ({ page }) => {
    await page.goto('/')
    const read = await page.evaluate(async () => {
      const { readBlocking } = await import(/* @vite-ignore */ '/src/lib/assetStudio/' + 'collision.ts')
      const tree = { id: 'o1002', category: 'tree', tiles: [2, 3] }, rug = { id: 'o0117', category: 'furniture', tiles: [3, 2] }
      const barrel = { id: 'o0203', category: 'container', tiles: [1, 1] }
      return [
        readBlocking(undefined, tree), readBlocking({ collision: 'trigger', layer: 'front' }, tree), readBlocking({ collision: 'wall', layer: 3 }, rug),
        readBlocking({ layer: 'front' }, barrel), readBlocking('solid', barrel), readBlocking(null, rug),
      ]
    })
    expect(read).toEqual([
      { collision: 'base', layer: 'sorted' }, { collision: 'trigger', layer: 'front' }, { collision: 'none', layer: 'behind' },
      { collision: 'solid', layer: 'front' }, { collision: 'solid', layer: 'sorted' }, { collision: 'none', layer: 'behind' },
    ])
  })

  test('a result saved before collision existed opens with default collision; broken settings are repaired', async ({ page }) => {
    await page.goto('/')
    const rows = await page.evaluate(async () => {
      const { saveRecent, listRecent } = await import(/* @vite-ignore */ '/src/lib/assetStudio/' + 'results.ts')
      const names = (en: string) => ({ en, zh: en, ja: en })
      await saveRecent({
        id: 'old', kind: 'object', createdAt: 1, name: 'Old', cell: 96, columns: 3, fps: 6, sheet: new Blob(['x'], { type: 'image/png' }),
        rows: [
          { id: 'o1002', category: 'tree', names: names('Young tree'), slug: 'young_tree', frames: 1, loop: false, designs: false, box: [64, 96], tiles: [2, 3], at: 0 },
          { id: 'o0117', category: 'furniture', names: names('Patterned rug'), slug: 'patterned_rug', frames: 1, loop: false, designs: false, box: [96, 64], tiles: [3, 2], at: 1, blocking: { collision: 'wall', layer: 'front' } },
          { id: 'o0301', category: 'potion', names: names('Health potion'), slug: 'health_potion', frames: 1, loop: false, designs: false, box: [32, 32], at: 2 },
        ],
      })
      const [result] = await listRecent('object')
      return result.rows.map((row: { slug: string; blocking?: object }) => [row.slug, row.blocking ?? null])
    })
    expect(rows).toEqual([
      ['young_tree', { collision: 'base', layer: 'sorted' }], ['patterned_rug', { collision: 'none', layer: 'front' }], ['health_potion', null],
    ])
  })
})

interface ObjectSpec {
  slug: string
  id?: string
  category?: string
  /** Size in tiles; null for an item icon. */
  tiles: Point | null
  frames?: number
  loop?: boolean
  blocking?: Blocking
  /** Opaque rectangles in the sprite box of every frame. */
  rects: [number, number, number, number][]
}
type ExportKind = 'godot' | 'unity' | 'tiles' | 'manifest'

/** Builds an Object Studio result from drawn rectangles (32 px tiles) and runs one export; text comes back as is, files as base64. */
function exportObjects(page: Page, specs: ObjectSpec[], kind: ExportKind) {
  return page.evaluate(async ({ specs, kind }) => {
    const [{ frameRect }, engines, { studioManifest }, { mapShapes }] = await Promise.all(
      ['results.ts', 'engines.ts', 'exports.ts', 'shapes.ts'].map(name => import(/* @vite-ignore */ '/src/lib/assetStudio/' + name)))
    const unit = 32, columns = 16
    const cell = unit * Math.max(1, ...specs.map(spec => Math.max(...(spec.tiles ?? [1, 1]))))
    let at = 0
    const rows = specs.map(spec => {
      const frames = spec.frames ?? 1
      if (at % columns + frames > columns) at += columns - at % columns
      const row = {
        id: spec.id ?? `c-${spec.slug}`, category: spec.category ?? 'custom', names: { en: spec.slug, zh: spec.slug, ja: spec.slug }, slug: spec.slug,
        frames, loop: !!spec.loop, designs: false, box: spec.tiles ? [spec.tiles[0] * unit, spec.tiles[1] * unit] : [unit, unit], at,
        ...(spec.tiles ? { tiles: spec.tiles } : {}), ...(spec.blocking ? { blocking: spec.blocking } : {}),
      }
      at += frames
      return row
    })
    const result = { id: 'lab', kind: 'object', createdAt: 0, name: 'Lab', cell, columns, fps: 6, rows, sheet: new File([], 'Lab.png') }
    const canvas = document.createElement('canvas')
    canvas.width = cell * columns
    canvas.height = cell * Math.ceil(at / columns)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#7a4a20'
    rows.forEach((row, index) => {
      for (let frame = 0; frame < row.frames; frame++) {
        const rect = frameRect(result, row, frame)
        for (const [x0, y0, x1, y1] of specs[index]!.rects) ctx.fillRect(rect.x + x0, rect.y + y0, x1 - x0, y1 - y0)
      }
    })
    if (kind === 'manifest') return studioManifest(result, canvas, 'en', { shapes: mapShapes(result, canvas) }) as string
    const build = { godot: engines.godotSpriteFrames, unity: engines.unityStudioPackage, tiles: engines.rpgMakerTilesets }[kind]
    const bytes = new Uint8Array(await (await build(result, canvas) as Blob).arrayBuffer())
    let text = ''
    for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
    return btoa(text)
  }, { specs, kind })
}

async function exportZip(page: Page, specs: ObjectSpec[], kind: 'godot' | 'tiles') {
  return JSZip.loadAsync(Buffer.from(await exportObjects(page, specs, kind), 'base64'))
}

/** The polygon of a Godot scene, as points. */
function godotPolygon(scene: string): Point[] {
  const numbers = scene.match(/polygon = PackedVector2Array\(([^)]*)\)/)![1]!.split(', ').map(Number)
  return numbers.flatMap((value, index) => index % 2 ? [] : [[value, numbers[index + 1]!] as Point])
}

/** The physics shape of one sprite in a Unity texture .meta (its lines up to tessellationDetail), or null when it has none. */
function unityShape(meta: string, sprite: string): Point[] | null {
  const block = meta.split('    - serializedVersion: 2\n').find(part => part.startsWith(`      name: ${sprite}\n`))!
  const shape = block.slice(block.indexOf('physicsShape:'), block.indexOf('tessellationDetail:'))
  if (shape.startsWith('physicsShape: []')) return null
  return [...shape.matchAll(/\{x: ([-\d.]+), y: ([-\d.]+)\}/g)].map(match => [Number(match[1]), Number(match[2])])
}

const BARREL: ObjectSpec = { slug: 'barrel', id: 'o0203', category: 'container', tiles: [1, 1], rects: [[4, 2, 28, 32]] }
const FULL_TREE: ObjectSpec = { slug: 'tree', id: 'o1002', category: 'tree', tiles: [2, 3], rects: [[8, 4, 56, 70], [26, 70, 38, 96]] }

test.describe('engine exports', () => {
  test('Godot: a body, an area or a plain node by collision, the z index by layer, and the polygon measured from the base', async ({ page }) => {
    await page.goto('/')
    const godot = await exportZip(page, [
      FULL_TREE, BARREL,
      { slug: 'rug', id: 'o0117', category: 'furniture', tiles: [3, 2], rects: [[2, 10, 94, 62]] },
      { slug: 'lamp', id: 'o0811', category: 'light', tiles: [2, 2], rects: [[4, 0, 60, 40]] },
      { slug: 'trap', id: 'o1403', category: 'dungeon', tiles: [1, 1], frames: 2, rects: [[2, 20, 30, 32]] },
      { slug: 'fire', id: 'o0120', category: 'furniture', tiles: [2, 2], frames: 4, loop: true, rects: [[4, 8, 60, 64]] },
    ], 'godot')
    const scene = (name: string) => godot.file(`${name}.tscn`)!.async('string')
    const barrel = await scene('barrel')
    expect(barrel).toContain('[node name="Barrel" type="StaticBody2D"]')
    expect(barrel).toContain('offset = Vector2(-16, -32)')
    expect(sorted(godotPolygon(barrel))).toEqual([[-12, -30], [-12, 0], [12, -30], [12, 0]])
    expect(barrel).not.toContain('z_index')
    expect(barrel).not.toContain('autoplay')
    const tree = await scene('tree')
    expect(tree).toContain('type="StaticBody2D"')
    expect(sorted(godotPolygon(tree))).toEqual([[-6, -16], [-6, 0], [6, -16], [6, 0]])
    const rug = await scene('rug')
    expect(rug).toContain('[node name="Rug" type="Node2D"]')
    expect(rug).toContain('z_index = -1')
    expect(rug).not.toContain('Collision')
    const lamp = await scene('lamp')
    expect(lamp).toContain('z_index = 1')
    expect(lamp).not.toContain('Collision')
    const trap = await scene('trap')
    expect(trap).toContain('[node name="Trap" type="Area2D"]')
    expect(trap).toContain('z_index = -1')
    expect(trap).toContain('metadata/collision = "trigger"')
    expect(sorted(godotPolygon(trap))).toEqual([[-14, -12], [-14, 0], [14, -12], [14, 0]])
    expect(await scene('fire')).toContain('autoplay = "fire"')
    for (const name of ['barrel', 'tree', 'rug', 'lamp', 'trap', 'fire']) expect(await scene(name)).toContain('[ext_resource type="SpriteFrames" path="Lab.tres" id="frames"]')
  })

  test('Godot: the preview stands every map object on one Y-sorted floor, a tile apart', async ({ page }) => {
    await page.goto('/')
    const godot = await exportZip(page, [BARREL, FULL_TREE, { ...BARREL, slug: 'barrel_two', id: 'o0205', category: 'container' }], 'godot')
    const preview = await godot.file('Lab_preview.tscn')!.async('string')
    expect(preview).toContain('[gd_scene load_steps=4 format=3]')
    expect(preview).toContain('y_sort_enabled = true')
    // 32 px apart, standing one tile below the tallest object (96 px).
    expect([...preview.matchAll(/position = Vector2\((\d+), (\d+)\)/g)].map(match => [Number(match[1]), Number(match[2])])).toEqual([[48, 128], [128, 128], [208, 128]])
  })

  test('Godot: node names stay unique when export names differ only in underscores', async ({ page }) => {
    await page.goto('/')
    const godot = await exportZip(page, [{ ...BARREL, slug: 'a_b' }, { ...BARREL, slug: 'a__b' }, { ...BARREL, slug: 'a_b_c' }], 'godot')
    expect(await godot.file('a_b.tscn')!.async('string')).toContain('[node name="AB" ')
    expect(await godot.file('a__b.tscn')!.async('string')).toContain('[node name="AB2" ')
    expect(await godot.file('a_b_c.tscn')!.async('string')).toContain('[node name="ABC" ')
    const preview = await godot.file('Lab_preview.tscn')!.async('string')
    expect([...preview.matchAll(/\[node name="(\w+)" parent/g)].map(match => match[1])).toEqual(['AB', 'AB2', 'ABC'])
  })

  test('Godot: a result of item icons only keeps the animated preview and has no object scenes', async ({ page }) => {
    await page.goto('/')
    const godot = await exportZip(page, [{ slug: 'potion', tiles: null, rects: [[8, 4, 24, 30]] }, { slug: 'bread', tiles: null, rects: [[4, 10, 28, 26]] }], 'godot')
    expect(Object.keys(godot.files).sort()).toEqual(['Lab.png', 'Lab.tres', 'Lab_preview.tscn'])
    const preview = await godot.file('Lab_preview.tscn')!.async('string')
    expect(preview).toContain('type="AnimatedSprite2D"')
    expect(preview).not.toContain('instance=')
  })

  test('Unity: the footprint is each sprite’s physics shape, from the sprite’s middle with y up, shared by every state', async ({ page }) => {
    await page.goto('/')
    const unity = unpackUnity(Buffer.from(await exportObjects(page, [
      { slug: 'crate', id: 'o0205', category: 'container', tiles: [1, 1], rects: [[0, 0, 32, 32]] },
      { slug: 'chest', id: 'o0201', category: 'container', tiles: [1, 1], frames: 2, rects: [[2, 8, 30, 32]] },
      { slug: 'rug', id: 'o0117', category: 'furniture', tiles: [3, 2], rects: [[2, 10, 94, 62]] },
      { slug: 'door', id: 'o1301', category: 'structure', tiles: [1, 2], frames: 2, rects: [[2, 2, 30, 64]] },
      { slug: 'potion', tiles: null, rects: [[8, 4, 24, 30]] },
    ], 'unity'), 'base64'))
    const meta = unity.get('Assets/SpriteBook/Lab/Lab.png')!.meta
    expect(sorted(unityShape(meta, 'crate_0')!)).toEqual([[-16, -16], [-16, 16], [16, -16], [16, 16]])
    expect(unityShape(meta, 'chest_1')).toEqual(unityShape(meta, 'chest_0'))
    expect(sorted(unityShape(meta, 'chest_0')!)).toEqual([[-14, -16], [-14, 8], [14, -16], [14, 8]])
    expect(unityShape(meta, 'rug_0')).toBeNull()
    expect(unityShape(meta, 'potion_0')).toBeNull()
    expect(meta).toMatch(/physicsShape:\n {6}- - \{x: [-\d]+, y: [-\d]+\}\n {8}- \{x/)
    const collision = JSON.parse(unity.get('Assets/SpriteBook/Lab/Lab.collision.json')!.asset.toString('utf8'))
    expect(collision.pixelsPerUnit).toBe(32)
    expect(collision.objects.map((item: { name: string; collision: string; isTrigger: boolean; sortingOrder: number }) => [item.name, item.collision, item.isTrigger, item.sortingOrder])).toEqual([
      ['crate', 'solid', false, 0], ['chest', 'solid', false, 0], ['rug', 'none', false, -1], ['door', 'trigger', true, 0],
    ])
    expect(collision.objects[3].sprites).toEqual(['door_0', 'door_1'])
  })

  test('Unity: weapons get no collision file; their physics shape is their outline (see the grip tests)', async ({ page }) => {
    await page.goto('/')
    const bytes = await page.evaluate(async () => {
      const { unityStudioPackage } = await import(/* @vite-ignore */ '/src/lib/assetStudio/' + 'engines.ts')
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 64
      canvas.getContext('2d')!.fillRect(8, 8, 48, 48)
      const names = { en: 'Sword', zh: 'Sword', ja: 'Sword' }
      const result = {
        id: 'w', kind: 'weapon', createdAt: 0, name: 'Arms', cell: 64, columns: 1, fps: 6, sheet: new File([], 'a.png'),
        rows: [{ id: 'w0101', category: 'sword', names, slug: 'sword', frames: 1, loop: false, designs: false, box: [64, 64], at: 0 }],
      }
      const blob: Blob = await unityStudioPackage(result, canvas)
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    })
    const unity = unpackUnity(Buffer.from(bytes))
    expect([...unity.keys()].sort()).toEqual(['Assets/SpriteBook/Arms/Arms.grips.json', 'Assets/SpriteBook/Arms/Arms.png'])
    expect(unity.get('Assets/SpriteBook/Arms/Arms.png')!.meta).toMatch(/name: sword_0\n[\s\S]*?physicsShape:\n {6}- - \{x/)
  })

  test('RPG Maker: sheet B’s right half starts at tile id 128, and objects that spill onto sheet C start at 256', async ({ page }) => {
    await page.goto('/')
    const barrels = Array.from({ length: 9 }, (_, index): ObjectSpec => ({ ...BARREL, slug: `barrel_${index}` }))
    const row = JSON.parse(await (await exportZip(page, barrels, 'tiles')).file('tiles.json')!.async('string'))
    // Tile 0 stays empty, so the barrels take x 1 to 9; x 8 and 9 are the first two tiles of the right half.
    expect(row.placements.map((item: { x: number }) => item.x)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(Object.keys(row.passage).map(Number).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 128, 129])
    expect(Object.values(row.passage)).toEqual(Array(9).fill(15))

    // Sixteen 4×4 objects: three on the first shelf of sheet B (after the empty tile), four on each of the next three,
    // and the last one on sheet C, whose first tile is id 256.
    const blocks = Array.from({ length: 16 }, (_, index): ObjectSpec => ({ slug: `block_${index}`, tiles: [4, 4], rects: [[0, 0, 128, 128]] }))
    const tiles = await exportZip(page, blocks, 'tiles')
    const layout = JSON.parse(await tiles.file('tiles.json')!.async('string'))
    expect(layout.placements.map((item: { sheet: string }) => item.sheet).join('')).toBe('BBBBBBBBBBBBBBBC')
    expect(layout.placements[15]).toMatchObject({ x: 0, y: 0, collision: 'solid', layer: 'sorted', flags: Array(4).fill([15, 15, 15, 15]) })
    expect([layout.passage[256], layout.passage[256 + 3], layout.passage[256 + 3 * 8 + 3], layout.passage[1], layout.passage[128 + 4]]).toEqual([15, 15, 15, 15, 15])
    expect(Object.keys(tiles.files).filter(name => !name.endsWith('/')).sort()).toEqual(['README.txt', 'img/tilesets/Lab_B.png', 'img/tilesets/Lab_C.png', 'tiles.json'])
  })

  test('manifest.json gives map objects their collision and leaves item icons without one', async ({ page }) => {
    await page.goto('/')
    const manifest = JSON.parse(await exportObjects(page, [
      BARREL, { slug: 'rug', id: 'o0117', category: 'furniture', tiles: [3, 2], rects: [[2, 10, 94, 62]] }, { slug: 'potion', tiles: null, rects: [[8, 4, 24, 30]] },
    ], 'manifest'))
    const [barrel, rug, potion] = manifest.items
    expect(barrel.collision).toEqual({ mode: 'solid', layer: 'sorted', polygon: expect.any(Array), tileFlags: [[15]] })
    expect(sorted(barrel.collision.polygon)).toEqual([[4, 2], [4, 32], [28, 2], [28, 32]])
    expect(rug.collision).toEqual({ mode: 'none', layer: 'behind', polygon: null, tileFlags: [[0, 0, 0], [0, 0, 0]] })
    expect('collision' in potion).toBe(false)
  })
})

/** Opens an Object Studio result from catalogue ids, drawing each sheet cell (in reading order) with the given shapes. */
async function objectResult(page: Page, pack: string, ids: string[], cells: Omit<Shape, 'column' | 'line'>[][]) {
  await page.goto('/object-studio')
  await page.getByLabel('Pack name').fill(pack)
  await pick(page, 'Browse all objects', 'Object catalogue', ids)
  const grid = (await page.getByText(/^Sheet 1 · \d+ rows × \d+ columns$/).innerText()).match(/(\d+) rows × (\d+) columns/)!
  const [lines, columns] = [Number(grid[1]), Number(grid[2])]
  await importSheet(page, 1, await sheet(page, columns, lines, cells.flatMap((shapes, index) =>
    shapes.map(shape => ({ ...shape, column: index % columns, line: Math.floor(index / columns) })))))
  await expect(page.getByRole('heading', { name: `Result · ${pack}` })).toBeVisible()
  return page.locator('section').filter({ has: page.getByRole('heading', { name: `Result · ${pack}` }) })
}

/** Pixels of the result preview close to a colour. */
function previewPixels(page: Page, colour: Rgb) {
  return page.locator('.as-stage canvas').evaluate((canvas: HTMLCanvasElement, colour) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    let count = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! > 200 && Math.abs(data[i]! - colour[0]) + Math.abs(data[i + 1]! - colour[1]) + Math.abs(data[i + 2]! - colour[2]) < 30) count++
    }
    return count
  }, colour)
}

const RED_OUTLINE: Rgb = [229, 72, 77], TEAL_OUTLINE: Rgb = [18, 165, 148]
const TREE_CELL = [{ colour: GREEN, width: 0.5, height: 0.55, dy: -0.125 }, { colour: BARK, width: 0.1, height: 0.3, dy: 0.3 }]

test.describe('result panel', () => {
  test('the outline is red where an object blocks and teal where it triggers, and the switch hides it', async ({ page }) => {
    // A tree and a spike trap (a trigger with two states).
    const result = await objectResult(page, 'Outline', ['o1002', 'o1403'], [TREE_CELL, [{ colour: BLUE, width: 0.6, height: 0.3 }], [{ colour: BLUE, width: 0.6, height: 0.4 }]])
    await expect.poll(() => previewPixels(page, RED_OUTLINE)).toBeGreaterThan(20)
    expect(await previewPixels(page, TEAL_OUTLINE)).toBe(0)
    await result.getByRole('switch', { name: 'Show collision' }).click()
    await expect.poll(() => previewPixels(page, RED_OUTLINE)).toBe(0)
    await result.getByRole('switch', { name: 'Show collision' }).click()
    await page.locator('.as-thumb[data-entry="spike_trap"]').click()
    await expect(result.getByLabel('Collision', { exact: true }).locator('..').locator('..')).toContainText('Trigger: reports overlaps, never blocks')
    await expect.poll(() => previewPixels(page, TEAL_OUTLINE)).toBeGreaterThan(20)
    expect(await previewPixels(page, RED_OUTLINE)).toBe(0)
    // Without collision there is nothing to outline.
    await result.getByLabel('Collision', { exact: true }).click()
    await page.locator('.ant-select-item-option').filter({ hasText: 'None: walk through' }).click()
    await expect.poll(() => previewPixels(page, TEAL_OUTLINE)).toBe(0)
  })

  test('item icons have no collision settings, map objects do', async ({ page }) => {
    const result = await objectResult(page, 'Icons', ['o0301', 'o0203'], [[{ colour: BLUE, width: 0.3, height: 0.5 }], [{ colour: BARK, width: 0.5, height: 0.6 }]])
    await expect(result.getByLabel('Collision', { exact: true })).toHaveCount(0)
    await page.locator('.as-thumb[data-entry="wooden_barrel"]').click()
    await expect(result.getByLabel('Collision', { exact: true })).toHaveCount(1)
    await expect(result.getByLabel('Drawn', { exact: true })).toHaveCount(1)
  })

  test('weapons have no collision settings', async ({ page }) => {
    await page.goto('/weapon-studio')
    await page.getByLabel('Pack name').fill('Arms')
    await pick(page, 'Browse all weapons', 'Weapon catalogue', ['w0101'])
    await importSheet(page, 1, await sheet(page, 1, 1, [{ column: 0, line: 0, colour: BLUE, width: 0.2, height: 0.8 }]))
    await expect(page.getByRole('heading', { name: 'Result · Arms' })).toBeVisible()
    await expect(page.getByLabel('Collision', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('switch', { name: 'Show collision' })).toHaveCount(0)
  })

  test('a changed layer is kept with the result and reaches the Godot scene', async ({ page }) => {
    const result = await objectResult(page, 'Layers', ['o1002'], [TREE_CELL])
    await result.getByLabel('Drawn', { exact: true }).click()
    await page.locator('.ant-select-item-option').filter({ hasText: 'Over characters (hanging things)' }).click()
    await page.waitForTimeout(800)
    await page.reload()
    await page.getByRole('region', { name: 'Recent results' }).getByRole('button', { name: 'Open' }).first().click()
    const reopened = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Result · Layers' }) })
    await expect(reopened.getByLabel('Drawn', { exact: true }).locator('..').locator('..')).toContainText('Over characters (hanging things)')
    const godot = await JSZip.loadAsync(await saved(page, page.getByRole('button', { name: /Godot sprite frames$/ })))
    expect(await godot.file('young_tree.tscn')!.async('string')).toContain('z_index = 1')
  })

  for (const [lang, recent, open, collision, base] of [
    // antd spaces out a two-character Chinese button label ("打 开").
    ['zh', '最近结果', /^打\s?开$/, '碰撞', '底座实体：可走到上半部分后面'], ['ja', '最近の結果', /^開く$/, '当たり判定', '足元だけ固体：上部の後ろを通れる'],
  ] as const) {
    test(`collision settings are translated (${lang})`, async ({ page }) => {
      await objectResult(page, 'Lang', ['o1002'], [TREE_CELL])
      await page.waitForTimeout(800)
      await page.evaluate(lang => localStorage.setItem('spritebook_lang', lang), lang)
      await page.reload()
      await page.getByRole('region', { name: recent }).getByRole('button', { name: open }).first().click()
      await expect(page.getByLabel(collision, { exact: true })).toBeVisible()
      await expect(page.getByLabel(collision, { exact: true }).locator('..').locator('..')).toContainText(base)
    })
  }
})
