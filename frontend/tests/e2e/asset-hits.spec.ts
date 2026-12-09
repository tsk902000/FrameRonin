/**
 * Hit areas of Effect Studio effects: the core outline of each frame, which frames hit, the default per kind of
 * effect, stored results, the Godot, Unity and manifest exports and the result panel.
 */
import { writeFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { importSheet, pick, saved, sheet, unpackUnity, type Rgb, type Shape } from './assetStudioHelpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('spritebook_lang')) localStorage.setItem('spritebook_lang', 'en') })
})

type Point = [number, number]
/** One frame: rectangles [x0, y0, x1, y1, alpha?] on a transparent square. */
type Frame = [number, number, number, number, number?][]
interface FrameHit { active: boolean; shape: Point[] | null }

const LIB = '/src/lib/assetStudio/'

/** Hit area of every frame of an animation drawn from rectangles on `side` px frames. */
function hitsOf(page: Page, frames: Frame[], side = 64): Promise<FrameHit[]> {
  return page.evaluate(async ({ frames, side, lib }) => {
    const { frameHits } = await import(/* @vite-ignore */ lib + 'hits.ts')
    return frameHits(frames.map(rects => {
      const image = new ImageData(side, side)
      for (const [x0, y0, x1, y1, alpha = 255] of rects) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) image.data[(y * side + x) * 4 + 3] = alpha
      return image
    }))
  }, { frames, side, lib: LIB })
}

function bounds(shape: readonly (readonly number[])[]) {
  const xs = shape.map(point => point[0]!), ys = shape.map(point => point[1]!)
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

/** A square core of `size` px in the middle of a 64 px frame. */
function core(size: number): Frame {
  const start = 32 - Math.floor(size / 2)
  return [[start, start, start + size, start + size]]
}

test.describe('hit area of a frame', () => {
  test('empty frames hit nothing', async ({ page }) => {
    await page.goto('/')
    expect(await hitsOf(page, [[], []])).toEqual([{ active: false, shape: null }, { active: false, shape: null }])
  })

  test('a frame of faint glow hits nothing while other frames of the effect have a bright core', async ({ page }) => {
    await page.goto('/')
    const [glow, strong] = await hitsOf(page, [[[8, 8, 56, 56, 100]], core(20)])
    expect(glow).toEqual({ active: false, shape: null })
    expect(strong!.active).toBe(true)
  })

  test('an effect that is glow all through, such as a mist, hits with its glow', async ({ page }) => {
    await page.goto('/')
    // Glow of 784, 2304 and 16 px: 34%, 100% and 1% of the largest.
    const hits = await hitsOf(page, [[[18, 18, 46, 46, 100]], [[8, 8, 56, 56, 100]], [[30, 30, 34, 34, 100]]])
    expect(hits.map(hit => hit.active)).toEqual([true, true, false])
    expect(bounds(hits[1]!.shape!)).toEqual([8, 8, 56, 56])
  })

  test('glow fainter than a quarter of full opacity never hits', async ({ page }) => {
    await page.goto('/')
    expect(await hitsOf(page, [[[8, 8, 56, 56, 60]]])).toEqual([{ active: false, shape: null }])
  })

  test('the hit area is the bright core, not the glow around it', async ({ page }) => {
    await page.goto('/')
    const [hit] = await hitsOf(page, [[[8, 8, 56, 56, 120], [20, 24, 44, 40]]])
    expect(hit!.active).toBe(true)
    expect(bounds(hit!.shape!)).toEqual([20, 24, 44, 40])
  })

  test('a core as opaque as the threshold counts, one just under it does not', async ({ page }) => {
    await page.goto('/')
    const [at, under] = await hitsOf(page, [[[10, 10, 30, 30, 160]], [[10, 10, 30, 30, 159]]])
    expect(at!.active).toBe(true)
    expect(under).toEqual({ active: false, shape: null })
  })

  test('stray sparks around the core are left out of its outline', async ({ page }) => {
    await page.goto('/')
    const [hit] = await hitsOf(page, [[[20, 20, 44, 44], [2, 2, 4, 4], [60, 5, 62, 7], [5, 58, 6, 60]]])
    expect(bounds(hit!.shape!)).toEqual([20, 20, 44, 44])
  })

  test('two strong parts of one frame share one hit area', async ({ page }) => {
    await page.goto('/')
    const [hit] = await hitsOf(page, [[[4, 20, 20, 44], [44, 20, 60, 44]]])
    expect(bounds(hit!.shape!)).toEqual([4, 20, 60, 44])
  })

  test('a crescent slash covers the space it sweeps', async ({ page }) => {
    await page.goto('/')
    const [hit] = await hitsOf(page, [[[8, 8, 56, 14], [8, 8, 14, 40], [50, 8, 56, 40]]])
    expect(bounds(hit!.shape!)).toEqual([8, 8, 56, 40])
  })

  test('frames hit while their core is at least 30% of the strongest one', async ({ page }) => {
    await page.goto('/')
    // Cores of 36, 196, 400, 144 and 100 px: 9%, 49%, 100%, 36% and 25% of the peak.
    const hits = await hitsOf(page, [core(6), core(14), core(20), core(12), core(10)])
    expect(hits.map(hit => hit.active)).toEqual([false, true, true, true, false])
    // Frames too faint to hit still report their outline.
    expect(hits[0]!.shape).not.toBeNull()
  })

  test('a core of exactly 30% of the peak hits', async ({ page }) => {
    await page.goto('/')
    const hits = await hitsOf(page, [[[0, 0, 20, 20]], [[0, 0, 12, 10]]])
    expect(hits.map(hit => hit.active)).toEqual([true, true])
  })

  test('a one-frame effect hits when it has a core', async ({ page }) => {
    await page.goto('/')
    expect((await hitsOf(page, [core(4)])).map(hit => hit.active)).toEqual([true])
  })

  test('every frame of a steady loop hits', async ({ page }) => {
    await page.goto('/')
    expect((await hitsOf(page, [core(20), core(18), core(20), core(22)])).every(hit => hit.active)).toBe(true)
  })

  test('outlines stay inside the frame with 3 to 12 corners, even for a frame filled edge to edge', async ({ page }) => {
    await page.goto('/')
    const hits = await hitsOf(page, [[[0, 0, 64, 64]], core(30), [[0, 30, 64, 34]], [[31, 0, 33, 64]]])
    for (const hit of hits) {
      expect(hit.shape!.length).toBeGreaterThanOrEqual(3)
      expect(hit.shape!.length).toBeLessThanOrEqual(12)
      const [x0, y0, x1, y1] = bounds(hit.shape!)
      expect([x0! >= 0, y0! >= 0, x1! <= 64, y1! <= 64]).toEqual([true, true, true, true])
    }
    expect(bounds(hits[0]!.shape!)).toEqual([0, 0, 64, 64])
  })
})

test.describe('default hit area', () => {
  test('attacks, spells and support effects hit; ambient scenery does not', async ({ page }) => {
    await page.goto('/')
    const defaults = await page.evaluate(async lib => {
      const [{ defaultHit }, { catalog }] = await Promise.all(['hits.ts', 'catalog.ts'].map(name => import(/* @vite-ignore */ lib + name)))
      const byCategory: Record<string, boolean[]> = {}
      for (const entry of catalog('effect')) (byCategory[entry.category] ??= []).push(defaultHit(entry.category))
      return { categories: Object.fromEntries(Object.entries(byCategory).map(([category, values]) => [category, [...new Set(values)]])), custom: defaultHit('custom') }
    }, LIB)
    expect(defaults.categories.ambient).toEqual([false])
    for (const category of ['slash', 'impact', 'fire', 'explosion', 'projectile', 'support', 'dark']) expect(defaults.categories[category]).toEqual([true])
    expect(defaults.custom).toBe(true)
  })

  test('a result saved before hit areas existed opens with the default for each effect; a stored choice is kept', async ({ page }) => {
    await page.goto('/')
    const rows = await page.evaluate(async lib => {
      const { saveRecent, listRecent } = await import(/* @vite-ignore */ lib + 'results.ts')
      const row = (id: string, category: string, slug: string, at: number, extra = {}) => ({
        id, category, names: { en: slug, zh: slug, ja: slug }, slug, frames: 4, loop: false, designs: false, box: [64, 64], at, ...extra,
      })
      await saveRecent({
        id: 'old', kind: 'effect', createdAt: 1, name: 'Old', cell: 64, columns: 4, fps: 12, sheet: new Blob(['x'], { type: 'image/png' }),
        rows: [row('e0101', 'slash', 'slash', 0), row('e1603', 'ambient', 'rain', 4), row('e1401', 'explosion', 'boom', 8, { hit: false }),
          row('e1301', 'support', 'heal', 12, { hit: 'yes' })],
      })
      const [result] = await listRecent('effect')
      return result.rows.map((item: { slug: string; hit?: boolean }) => [item.slug, item.hit])
    }, LIB)
    expect(rows).toEqual([['slash', true], ['rain', false], ['boom', false], ['heal', true]])
  })

  test('weapons and objects have no hit setting', async ({ page }) => {
    await page.goto('/')
    const keys = await page.evaluate(async lib => {
      const { saveRecent, listRecent } = await import(/* @vite-ignore */ lib + 'results.ts')
      const names = { en: 'x', zh: 'x', ja: 'x' }
      await saveRecent({
        id: 'w', kind: 'weapon', createdAt: 1, name: 'W', cell: 64, columns: 1, fps: 6, sheet: new Blob(['x']),
        rows: [{ id: 'w0101', category: 'sword', names, slug: 'sword', frames: 1, loop: false, designs: false, box: [64, 64], at: 0, hit: true }],
      })
      const [result] = await listRecent('weapon')
      return Object.keys(result.rows[0])
    }, LIB)
    expect(keys).not.toContain('hit')
  })
})

interface EffectSpec {
  slug: string
  id?: string
  category?: string
  hit?: boolean
  loop?: boolean
  /** One drawing per frame, in a 64 px cell. */
  frames: Frame[]
}

/** Builds an Effect Studio result of 64 px cells and runs one export: the Godot or Unity package as base64, or manifest.json. */
function exportEffects(page: Page, specs: EffectSpec[], kind: 'godot' | 'unity' | 'manifest') {
  return page.evaluate(async ({ specs, kind, lib }) => {
    const [{ frameRect }, engines, { studioManifest }, { mapShapes, effectHits }] = await Promise.all(
      ['results.ts', 'engines.ts', 'exports.ts', 'shapes.ts'].map(name => import(/* @vite-ignore */ lib + name)))
    const cell = 64, columns = Math.max(...specs.map(spec => spec.frames.length))
    const rows = specs.map((spec, index) => ({
      id: spec.id ?? `c-${spec.slug}`, category: spec.category ?? 'slash', names: { en: spec.slug, zh: spec.slug, ja: spec.slug }, slug: spec.slug,
      frames: spec.frames.length, loop: !!spec.loop, designs: false, box: [cell, cell], at: index * columns, ...(spec.hit === undefined ? {} : { hit: spec.hit }),
    }))
    const result = { id: 'lab', kind: 'effect', createdAt: 0, name: 'Lab', cell, columns, fps: 12, rows, sheet: new File([], 'Lab.png') }
    const canvas = document.createElement('canvas')
    canvas.width = cell * columns
    canvas.height = cell * specs.length
    const ctx = canvas.getContext('2d')!
    rows.forEach((row, index) => specs[index]!.frames.forEach((rects, frame) => {
      const rect = frameRect(result, row, frame)
      for (const [x0, y0, x1, y1, alpha = 255] of rects) {
        ctx.fillStyle = `rgba(255, 200, 80, ${alpha / 255})`
        ctx.fillRect(rect.x + x0, rect.y + y0, x1 - x0, y1 - y0)
      }
    }))
    if (kind === 'manifest') return studioManifest(result, canvas, 'en', { shapes: mapShapes(result, canvas), hits: effectHits(result, canvas) }) as string
    const blob: Blob = await (kind === 'godot' ? engines.godotSpriteFrames : engines.unityStudioPackage)(result, canvas)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let text = ''
    for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
    return btoa(text)
  }, { specs, kind, lib: LIB })
}

function godotPolygons(scene: string): Record<string, Point[]> {
  const found: Record<string, Point[]> = {}
  for (const match of scene.matchAll(/\[node name="(Frame\d+)" type="CollisionPolygon2D" parent="Hitbox"\]\npolygon = PackedVector2Array\(([^)]*)\)\ndisabled = true/g)) {
    const numbers = match[2]!.split(', ').map(Number)
    found[match[1]!] = numbers.flatMap((value, index) => index % 2 ? [] : [[value, numbers[index + 1]!] as Point])
  }
  return found
}

function unityShape(meta: string, sprite: string): Point[] | null {
  const block = meta.split('    - serializedVersion: 2\n').find(part => part.startsWith(`      name: ${sprite}\n`))!
  const shape = block.slice(block.indexOf('physicsShape:'), block.indexOf('tessellationDetail:'))
  if (shape.startsWith('physicsShape: []')) return null
  return [...shape.matchAll(/\{x: ([-\d.]+), y: ([-\d.]+)\}/g)].map(match => [Number(match[1]), Number(match[2])])
}

/** A slash that grows and fades: cores of 6, 20, 24 × 16, 16 and 4 px, so frames 2 to 4 hit. */
const SLASH: EffectSpec = { slug: 'slash', id: 'e0101', category: 'slash', frames: [core(6), core(20), [[20, 24, 44, 40]], core(16), core(4)] }

test.describe('effect exports', () => {
  test('Godot: each effect is a scene whose hit shapes, one per hitting frame, are measured from its middle', async ({ page }) => {
    await page.goto('/')
    const godot = await JSZip.loadAsync(Buffer.from(await exportEffects(page, [SLASH], 'godot'), 'base64'))
    expect(Object.keys(godot.files).sort()).toEqual(['Lab.png', 'Lab.tres', 'Lab_preview.tscn', 'slash.tscn'])
    const scene = await godot.file('slash.tscn')!.async('string')
    expect(scene).toContain('[gd_scene load_steps=3 format=3]')
    expect(scene).toContain('[node name="Slash" type="Node2D"]')
    expect(scene).toContain('autoplay = "slash"')
    expect(scene).toContain('[node name="Hitbox" type="Area2D" parent="."]\nscript = SubResource("hit_script")\nmetadata/active_frames = PackedInt32Array(1, 2, 3)')
    const polygons = godotPolygons(scene)
    expect(Object.keys(polygons)).toEqual(['Frame1', 'Frame2', 'Frame3'])
    expect(bounds(polygons.Frame1!)).toEqual([-10, -10, 10, 10])
    expect(bounds(polygons.Frame2!)).toEqual([-12, -8, 12, 8])
  })

  test('Godot: the hit script is embedded with its quotes escaped, and turns shapes on by frame name', async ({ page }) => {
    await page.goto('/')
    const scene = await (await JSZip.loadAsync(Buffer.from(await exportEffects(page, [SLASH], 'godot'), 'base64'))).file('slash.tscn')!.async('string')
    expect(scene).toContain('[sub_resource type="GDScript" id="hit_script"]\nscript/source = "extends Area2D')
    expect(scene).toContain('get_node(\\"../Sprite\\")')
    expect(scene).toContain('shape.name != \\"Frame%d\\" % sprite.frame')
    expect(scene).toContain('sprite.animation_finished.connect(stop_hitting)')
    // Every quote inside the source is escaped, so the string ends where it should.
    const source = scene.slice(scene.indexOf('script/source = "') + 'script/source = "'.length, scene.indexOf('\n\n[node name='))
    expect(source.endsWith('"')).toBe(true)
    expect(source.slice(0, -1).replace(/\\"/g, '')).not.toContain('"')
  })

  test('Godot: an effect without a hit area, or with no frame that hits, is a plain animated scene', async ({ page }) => {
    await page.goto('/')
    const godot = await JSZip.loadAsync(Buffer.from(await exportEffects(page, [
      { ...SLASH, slug: 'quiet', hit: false }, { slug: 'rain', id: 'e1603', category: 'ambient', loop: true, frames: [core(20), core(20)] },
      { slug: 'empty', frames: [[], []] },
    ], 'godot'), 'base64'))
    for (const name of ['quiet', 'rain', 'empty']) {
      const scene = await godot.file(`${name}.tscn`)!.async('string')
      expect(scene, name).toContain('[gd_scene load_steps=2 format=3]')
      expect(scene, name).not.toContain('Hitbox')
      expect(scene, name).not.toContain('GDScript')
      expect(scene, name).toContain(`autoplay = "${name}"`)
    }
  })

  test('Godot: a weapon’s scene carries no effect hit script', async ({ page }) => {
    await page.goto('/')
    const files = await page.evaluate(async lib => {
      const { godotSpriteFrames } = await import(/* @vite-ignore */ lib + 'engines.ts')
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 64
      canvas.getContext('2d')!.fillRect(8, 8, 48, 48)
      const names = { en: 'Sword', zh: 'Sword', ja: 'Sword' }
      const blob: Blob = await godotSpriteFrames({
        id: 'w', kind: 'weapon', createdAt: 0, name: 'Arms', cell: 64, columns: 1, fps: 6, sheet: new File([], 'a.png'),
        rows: [{ id: 'w0101', category: 'sword', names, slug: 'sword', frames: 1, loop: false, designs: false, box: [64, 64], at: 0 }],
      }, canvas)
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    }, LIB)
    const godot = await JSZip.loadAsync(Buffer.from(files))
    expect(Object.keys(godot.files).sort()).toEqual(['Arms.png', 'Arms.tres', 'Arms_preview.tscn', 'sword.tscn'])
    const scene = await godot.file('sword.tscn')!.async('string')
    expect(scene).not.toContain('GDScript')
    expect(scene).not.toContain('active_frames')
  })

  test('Unity: each frame that hits carries its own hit area as its physics shape; hits.json lists those frames', async ({ page }) => {
    await page.goto('/')
    const unity = unpackUnity(Buffer.from(await exportEffects(page, [SLASH, { ...SLASH, slug: 'quiet', hit: false }], 'unity'), 'base64'))
    const meta = unity.get('Assets/SpriteBook/Lab/Lab.png')!.meta
    expect(unityShape(meta, 'slash_0')).toBeNull()
    expect(bounds(unityShape(meta, 'slash_1')!)).toEqual([-10, -10, 10, 10])
    // Frame 3 is 24 × 16 px: from the middle, y up.
    expect(bounds(unityShape(meta, 'slash_2')!)).toEqual([-12, -8, 12, 8])
    expect(unityShape(meta, 'slash_4')).toBeNull()
    for (let frame = 0; frame < 5; frame++) expect(unityShape(meta, `quiet_${frame}`)).toBeNull()
    const hits = JSON.parse(unity.get('Assets/SpriteBook/Lab/Lab.hits.json')!.asset.toString('utf8'))
    expect(hits).toEqual({ pixelsPerUnit: 64, effects: [{ name: 'slash', activeFrames: [1, 2, 3] }] })
    // The clips are still built from every frame.
    expect(JSON.parse(unity.get('Assets/SpriteBook/Lab/Lab.spritebook.json')!.asset.toString('utf8')).clips.map((clip: { name: string }) => clip.name)).toEqual(['slash', 'quiet'])
  })

  test('Unity: effects without hit areas carry no hits.json', async ({ page }) => {
    await page.goto('/')
    const unity = unpackUnity(Buffer.from(await exportEffects(page, [{ ...SLASH, hit: false }], 'unity'), 'base64'))
    expect([...unity.keys()].some(path => path.endsWith('.hits.json'))).toBe(false)
  })

  test('manifest.json lists every frame of an effect with whether it hits and its outline; no hit area is null', async ({ page }) => {
    await page.goto('/')
    const manifest = JSON.parse(await exportEffects(page, [SLASH, { ...SLASH, slug: 'quiet', hit: false }], 'manifest'))
    const [slash, quiet] = manifest.items
    expect(slash.hit.frames.map((frame: { active: boolean }) => frame.active)).toEqual([false, true, true, true, false])
    expect(bounds(slash.hit.frames[2].polygon)).toEqual([20, 24, 44, 40])
    expect(quiet.hit).toBeNull()
    expect('collision' in slash).toBe(false)
  })
})

/** Opens an Effect Studio result of catalogue effects from a black-screen sheet: one list of shapes per frame, in order. */
async function effectResult(page: Page, pack: string, ids: string[], frames: Omit<Shape, 'column' | 'line'>[][]) {
  await page.goto('/effect-studio')
  await page.getByLabel('Pack name').fill(pack)
  await pick(page, 'Browse all effects', 'Effect catalogue', ids)
  const grid = (await page.getByText(/^Sheet 1 · \d+ rows × \d+ columns$/).innerText()).match(/(\d+) rows × (\d+) columns/)!
  const [lines, columns] = [Number(grid[1]), Number(grid[2])]
  await importSheet(page, 1, await sheet(page, columns, lines, frames.flatMap((shapes, index) =>
    shapes.map(shape => ({ ...shape, column: index % columns, line: Math.floor(index / columns) }))), '#000000'))
  await expect(page.getByRole('heading', { name: `Result · ${pack}` })).toBeVisible()
  return page.locator('section').filter({ has: page.getByRole('heading', { name: `Result · ${pack}` }) })
}

/** A frame on black: a half-bright orange glow and a white core of `size` (share of the cell). */
const burst = (size: number): Omit<Shape, 'column' | 'line'>[] => [
  { colour: [128, 64, 0], width: 0.6, height: 0.6 }, { colour: [255, 255, 255], width: size, height: size },
]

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

const ORANGE_OUTLINE: Rgb = [247, 107, 21]
/** Small explosion (six frames): the core grows to its peak in frames 3–4; frames 2 to 4 are strong enough to hit. */
const EXPLOSION = [burst(0.05), burst(0.18), burst(0.3), burst(0.3), burst(0.12), burst(0.05)]

test.describe('effect result panel', () => {
  test('an explosion lists the frames that hit and outlines them in orange; the switch hides the outline', async ({ page }) => {
    const result = await effectResult(page, 'Boom', ['e1401'], EXPLOSION)
    await expect(result.getByRole('switch', { name: 'Hit area', exact: true })).toBeChecked()
    await expect(result.getByRole('status').filter({ hasText: 'Frames that hit:' })).toHaveText('Frames that hit: 2, 3, 4')
    // Stop the animation on frame 3, the peak.
    const frameIs = (n: number) => result.getByRole('status').filter({ hasText: new RegExp(`^Frame ${n} / 6$`) })
    await result.getByRole('button', { name: 'Pause' }).click()
    for (let tries = 0; tries < 30 && !(await frameIs(3).count()); tries++) {
      await result.getByRole('button', { name: 'Play' }).click()
      await page.waitForTimeout(30)
      await result.getByRole('button', { name: 'Pause' }).click()
    }
    await expect(frameIs(3)).toBeVisible()
    await expect.poll(() => previewPixels(page, ORANGE_OUTLINE)).toBeGreaterThan(20)
    await result.getByRole('switch', { name: 'Show hit area' }).click()
    await expect.poll(() => previewPixels(page, ORANGE_OUTLINE)).toBe(0)
  })

  test('turning the hit area off is kept with the result and reaches the Godot scene', async ({ page }) => {
    const result = await effectResult(page, 'Calm', ['e1401'], EXPLOSION)
    await result.getByRole('switch', { name: 'Hit area', exact: true }).click()
    await expect(result.getByRole('switch', { name: 'Show hit area' })).toHaveCount(0)
    await expect(result.getByRole('status').filter({ hasText: 'Frames that hit:' })).toHaveCount(0)
    await page.waitForTimeout(800)
    await page.reload()
    await page.getByRole('region', { name: 'Recent results' }).getByRole('button', { name: 'Open' }).first().click()
    const reopened = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Result · Calm' }) })
    await expect(reopened.getByRole('switch', { name: 'Hit area', exact: true })).not.toBeChecked()
    const godot = await JSZip.loadAsync(await saved(page, page.getByRole('button', { name: /Godot sprite frames$/ })))
    expect(await godot.file('small_explosion.tscn')!.async('string')).not.toContain('Hitbox')
  })

  test('falling rain is scenery: no hit area until turned on', async ({ page }) => {
    const result = await effectResult(page, 'Weather', ['e1603'], [burst(0.2), burst(0.2), burst(0.2), burst(0.2)])
    await expect(result.getByRole('switch', { name: 'Hit area', exact: true })).not.toBeChecked()
    await result.getByRole('switch', { name: 'Hit area', exact: true }).click()
    await expect(result.getByRole('status').filter({ hasText: 'Frames that hit:' })).toHaveText('Frames that hit: 1, 2, 3, 4')
  })

  test('the Godot scene of a generated explosion has a hit shape for each frame that hits', async ({ page }, testInfo) => {
    await effectResult(page, 'Bang', ['e1401'], EXPLOSION)
    const bytes = await saved(page, page.getByRole('button', { name: /Godot sprite frames$/ }))
    await writeFile(testInfo.outputPath('bang-godot.zip'), bytes)
    const godot = await JSZip.loadAsync(bytes)
    const scene = await godot.file('small_explosion.tscn')!.async('string')
    expect(scene).toContain('metadata/active_frames = PackedInt32Array(1, 2, 3)')
    const polygons = godotPolygons(scene)
    expect(Object.keys(polygons)).toEqual(['Frame1', 'Frame2', 'Frame3'])
    // The peak core, 0.3 of the generated cell, is centred: its outline spans the same distance on each side.
    const [x0, y0, x1, y1] = bounds(polygons.Frame2!)
    expect(Math.abs(x0! + x1!)).toBeLessThanOrEqual(2)
    expect(Math.abs(y0! + y1!)).toBeLessThanOrEqual(2)
    expect(x1! - x0!).toBeGreaterThan(30)
  })

  for (const [lang, recent, open, label] of [['zh', '最近结果', /^打\s?开$/, '命中范围'], ['ja', '最近の結果', /^開く$/, '攻撃範囲']] as const) {
    test(`hit area settings are translated (${lang})`, async ({ page }) => {
      await effectResult(page, 'Lang', ['e1401'], EXPLOSION)
      await page.waitForTimeout(800)
      await page.evaluate(lang => localStorage.setItem('spritebook_lang', lang), lang)
      await page.reload()
      await page.getByRole('region', { name: recent }).getByRole('button', { name: open }).first().click()
      await expect(page.getByRole('switch', { name: label, exact: true })).toBeChecked()
    })
  }
})
