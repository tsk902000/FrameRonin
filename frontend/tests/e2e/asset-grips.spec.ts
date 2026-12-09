/**
 * Grips and tips of Weapon Studio weapons: found along each weapon's long axis by view and kind, stored with the
 * result (with grips placed by hand), exported to Godot, Unity and manifest.json, and shown in the result panel.
 */
import { writeFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { GOLD, importSheet, pick, saved, sheet, unpackUnity, type Rgb, type Shape } from './assetStudioHelpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('spritebook_lang')) localStorage.setItem('spritebook_lang', 'en') })
})

type Point = [number, number]
/** Drawing operations on a transparent square: a filled rectangle, a thick line or a disc. */
type Op = ['rect', number, number, number, number] | ['line', number, number, number, number, number] | ['disc', number, number, number]
interface Points { grip: Point; tip: Point | null; outline: Point[] }

const LIB = '/src/lib/assetStudio/'

function pointsOf(page: Page, ops: Op[], view: string, category: string, side = 64): Promise<Points | null> {
  return page.evaluate(async ({ ops, view, category, side, lib }) => {
    const { weaponPoints } = await import(/* @vite-ignore */ lib + 'grips.ts')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = side
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = ctx.strokeStyle = '#000'
    for (const op of ops) {
      if (op[0] === 'rect') ctx.fillRect(op[1], op[2], op[3] - op[1], op[4] - op[2])
      else if (op[0] === 'line') {
        ctx.lineWidth = op[5]
        ctx.beginPath()
        ctx.moveTo(op[1], op[2])
        ctx.lineTo(op[3], op[4])
        ctx.stroke()
      } else {
        ctx.beginPath()
        ctx.arc(op[1], op[2], op[3], 0, Math.PI * 2)
        ctx.fill()
      }
    }
    return weaponPoints(ctx.getImageData(0, 0, side, side), view, category)
  }, { ops, view, category, side, lib: LIB })
}

function near(point: readonly number[] | null | undefined, expected: Point, tolerance: number) {
  expect(point, `expected about ${expected}`).toBeTruthy()
  expect(Math.hypot(point![0]! - expected[0], point![1]! - expected[1]), `${point} vs ${expected}`).toBeLessThanOrEqual(tolerance)
}

/** An upright sword: blade 4–48, guard 48–52, handle 52–62, all centred on x 32. */
const UPRIGHT_SWORD: Op[] = [['rect', 30, 4, 34, 48], ['rect', 22, 48, 42, 52], ['rect', 30, 52, 34, 62]]
/** The same sword lying flat, handle on the left. */
const FLAT_SWORD: Op[] = [['rect', 2, 30, 12, 34], ['rect', 12, 22, 16, 42], ['rect', 16, 30, 60, 34]]
/** A diagonal sword, handle at the lower left: from (10, 54) to (54, 10), with a guard across it near the handle. */
const ICON_SWORD: Op[] = [['line', 10, 54, 54, 10, 4], ['line', 12, 42, 22, 52, 4]]

test.describe('grip and tip of a weapon', () => {
  test('nothing drawn has no grip', async ({ page }) => {
    await page.goto('/')
    expect(await pointsOf(page, [], 'upright', 'sword')).toBeNull()
  })

  test('an upright sword is held just above its pommel and ends at the top of its blade', async ({ page }) => {
    await page.goto('/')
    const points = await pointsOf(page, UPRIGHT_SWORD, 'upright', 'sword')
    // 12% of the 58 px length up from the bottom.
    near(points!.grip, [32, 55], 2)
    near(points!.tip, [32, 4], 1)
  })

  test('a flat sword is held near its left end and ends at the right', async ({ page }) => {
    await page.goto('/')
    const points = await pointsOf(page, FLAT_SWORD, 'flat', 'sword')
    near(points!.grip, [9, 32], 2)
    near(points!.tip, [60, 32], 1)
  })

  test('an inventory icon is held toward its lower left and ends at its upper right', async ({ page }) => {
    await page.goto('/')
    const points = await pointsOf(page, ICON_SWORD, 'icon', 'sword')
    near(points!.grip, [16, 48], 3)
    near(points!.tip, [55, 9], 2)
  })

  test('a spear is held a third of the way up its shaft', async ({ page }) => {
    await page.goto('/')
    const points = await pointsOf(page, [['rect', 31, 2, 33, 62], ['rect', 28, 2, 36, 12]], 'upright', 'polearm')
    near(points!.grip, [32, 44], 2)
    near(points!.tip, [32, 2], 1)
  })

  test('a bow is held at the middle of its stave', async ({ page }) => {
    await page.goto('/')
    const points = await pointsOf(page, [['rect', 30, 4, 34, 60]], 'upright', 'bow')
    near(points!.grip, [32, 32], 2)
  })

  test('a shield is held at its middle and has no tip', async ({ page }) => {
    await page.goto('/')
    const points = await pointsOf(page, [['rect', 14, 6, 50, 58]], 'icon', 'shield')
    expect(points).toMatchObject({ grip: [32, 32], tip: null })
  })

  test('a round weapon of any kind, such as an orb, is held at its middle', async ({ page }) => {
    await page.goto('/')
    const points = await pointsOf(page, [['disc', 30, 34, 14]], 'upright', 'magic')
    expect(points!.tip).toBeNull()
    near(points!.grip, [30, 34], 1)
  })

  test('when the weapon lies across the view’s direction, its thinner end is taken as the handle', async ({ page }) => {
    await page.goto('/')
    // A hammer drawn lying down although the view says upright: a thin handle on the left, a heavy head on the right.
    const points = await pointsOf(page, [['rect', 4, 30, 44, 34], ['rect', 44, 20, 60, 44]], 'upright', 'blunt')
    expect(points!.grip[0]).toBeLessThan(16)
    expect(points!.tip![0]).toBeGreaterThanOrEqual(58)
  })

  test('the thinner end is the handle whichever way round the weapon lies', async ({ page }) => {
    await page.goto('/')
    const points = await pointsOf(page, [['rect', 4, 20, 20, 44], ['rect', 20, 30, 60, 34]], 'upright', 'blunt')
    expect(points!.grip[0]).toBeGreaterThan(48)
    expect(points!.tip![0]).toBeLessThanOrEqual(6)
  })

  test('an axe drawn as an icon is held near the end of its handle, away from its head', async ({ page }) => {
    await page.goto('/')
    const points = await pointsOf(page, [['line', 10, 54, 50, 14, 4], ['rect', 40, 6, 58, 24]], 'icon', 'axe')
    expect(points!.grip[0]).toBeLessThan(24)
    expect(points!.grip[1]).toBeGreaterThan(40)
    expect(points!.tip![1]).toBeLessThan(16)
  })

  test('a single pixel is held where it is and has no tip', async ({ page }) => {
    await page.goto('/')
    expect(await pointsOf(page, [['rect', 20, 30, 21, 31]], 'upright', 'sword')).toMatchObject({ grip: [21, 31], tip: null })
  })

  test('a slightly tilted bar with equal ends is held at its lower end in the upright view', async ({ page }) => {
    await page.goto('/')
    // Neither end is thinner, so the view decides, however weakly the bar leans toward it.
    const points = await pointsOf(page, [['line', 4, 28, 60, 38, 4]], 'upright', 'blunt')
    expect(points!.grip[0]).toBeGreaterThan(48)
    expect(points!.tip![0]).toBeLessThan(8)
  })

  test('a very large weapon sprite is measured without running out of stack', async ({ page }) => {
    await page.goto('/')
    // A 1024 px frame with a blade 80 px wide: hundreds of thousands of pixels.
    const points = await pointsOf(page, [['line', 80, 944, 944, 80, 80]], 'icon', 'greatsword', 1024)
    expect(points!.grip[0]).toBeLessThan(300)
    expect(points!.grip[1]).toBeGreaterThan(724)
    expect(points!.tip![0]).toBeGreaterThan(940)
  })

  test('a spark beside the weapon moves neither the grip nor the tip', async ({ page }) => {
    await page.goto('/')
    const clean = await pointsOf(page, UPRIGHT_SWORD, 'upright', 'sword')
    const sparked = await pointsOf(page, [...UPRIGHT_SWORD, ['rect', 2, 2, 4, 4], ['rect', 58, 60, 60, 62]], 'upright', 'sword')
    expect(sparked!.grip).toEqual(clean!.grip)
    expect(sparked!.tip).toEqual(clean!.tip)
  })

  test('the outline wraps the whole weapon', async ({ page }) => {
    await page.goto('/')
    const { outline } = (await pointsOf(page, UPRIGHT_SWORD, 'upright', 'sword'))!
    const xs = outline.map(point => point[0]), ys = outline.map(point => point[1])
    expect([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]).toEqual([22, 4, 42, 62])
  })

  test('kinds of weapon are held at different shares of their length', async ({ page }) => {
    await page.goto('/')
    const stick: Op[] = [['rect', 31, 2, 33, 62]]
    const heights: Record<string, number> = {}
    for (const category of ['sword', 'dagger', 'polearm', 'bow', 'firearm', 'custom']) heights[category] = (await pointsOf(page, stick, 'upright', category))!.grip[1]
    // Measured up from the bottom (62) of a 60 px stick, in tenths of its length.
    expect(Object.fromEntries(Object.entries(heights).map(([category, y]) => [category, Math.round((62 - y) / 6)]))).toEqual({
      sword: 1, dagger: 2, polearm: 3, bow: 5, firearm: 2, custom: 2,
    })
  })

  test('random weapons get a grip and a tip inside the frame, far apart along the weapon', async ({ page }) => {
    await page.goto('/')
    let seed = 11
    const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    for (let round = 0; round < 20; round++) {
      const angle = random() * Math.PI, length = 30 + random() * 26, width = 2 + Math.round(random() * 4)
      const [dx, dy] = [Math.cos(angle) * length / 2, Math.sin(angle) * length / 2]
      const points = await pointsOf(page, [['line', 32 - dx, 32 - dy, 32 + dx, 32 + dy, width]], 'icon', 'sword')
      const label = `round ${round}: angle ${angle.toFixed(2)}, length ${length.toFixed(1)}`
      for (const value of [...points!.grip, ...points!.tip!]) {
        expect(value, label).toBeGreaterThanOrEqual(0)
        expect(value, label).toBeLessThanOrEqual(64)
      }
      expect(Math.hypot(points!.tip![0] - points!.grip[0], points!.tip![1] - points!.grip[1]), label).toBeGreaterThan(length * 0.7)
    }
  })
})

test.describe('stored weapon results', () => {
  test('a result keeps its view; a missing or unknown view becomes the studio’s first', async ({ page }) => {
    await page.goto('/')
    const views = await page.evaluate(async lib => {
      const { saveRecent, listRecent } = await import(/* @vite-ignore */ lib + 'results.ts')
      const names = { en: 'Sword', zh: 'Sword', ja: 'Sword' }
      const result = (id: string, view?: unknown) => ({
        id, kind: 'weapon', createdAt: id.length, name: id, cell: 64, columns: 1, fps: 6, sheet: new Blob(['x']), ...(view === undefined ? {} : { view }),
        rows: [{ id: 'w0101', category: 'sword', names, slug: 'sword', frames: 1, loop: false, designs: false, box: [64, 64], at: 0 }],
      })
      for (const item of [result('flat', 'flat'), result('none'), result('odd', 'sideways'), result('effect-view', 'left')]) await saveRecent(item)
      return Object.fromEntries((await listRecent('weapon')).map((item: { name: string; view: string }) => [item.name, item.view]))
    }, LIB)
    expect(views).toEqual({ flat: 'flat', none: 'icon', odd: 'icon', 'effect-view': 'icon' })
  })

  test('grips placed by hand are kept per design; broken ones are dropped', async ({ page }) => {
    await page.goto('/')
    const grips = await page.evaluate(async lib => {
      const { saveRecent, listRecent } = await import(/* @vite-ignore */ lib + 'results.ts')
      const row = (slug: string, at: number, frames: number, grips: unknown) => ({
        id: `c-${slug}`, category: 'sword', names: { en: slug, zh: slug, ja: slug }, slug, frames, loop: false, designs: frames > 1, box: [64, 64], at, grips,
      })
      await saveRecent({
        id: 'r', kind: 'weapon', createdAt: 1, name: 'R', cell: 64, columns: 4, fps: 6, sheet: new Blob(['x']),
        rows: [row('kept', 0, 2, [[10, 50], null]), row('short', 4, 2, [[10, 50]]), row('outside', 8, 1, [[70, 10]]), row('floats', 12, 1, [[1.5, 2]]),
          row('mixed', 16, 3, [[0, 0], 'x', [64, 64]])],
      })
      const [result] = await listRecent('weapon')
      return Object.fromEntries(result.rows.map((item: { slug: string; grips?: unknown }) => [item.slug, item.grips ?? null]))
    }, LIB)
    expect(grips).toEqual({ kept: [[10, 50], null], short: null, outside: null, floats: null, mixed: [[0, 0], null, [64, 64]] })
  })
})

interface WeaponSpec {
  slug: string
  category?: string
  /** One drawing per design, in a 64 px cell. */
  designs: Op[][]
  grips?: (Point | null)[]
}

/** Builds a Weapon Studio result of 64 px cells (upright view) and runs one export. */
function exportWeapons(page: Page, specs: WeaponSpec[], kind: 'godot' | 'unity' | 'manifest', view = 'upright') {
  return page.evaluate(async ({ specs, kind, view, lib }) => {
    const [{ frameRect }, engines, { studioManifest }, { weaponGrips }] = await Promise.all(
      ['results.ts', 'engines.ts', 'exports.ts', 'shapes.ts'].map(name => import(/* @vite-ignore */ lib + name)))
    const cell = 64, columns = Math.max(...specs.map(spec => spec.designs.length))
    const rows = specs.map((spec, index) => ({
      id: `c-${spec.slug}`, category: spec.category ?? 'sword', names: { en: spec.slug, zh: spec.slug, ja: spec.slug }, slug: spec.slug,
      frames: spec.designs.length, loop: false, designs: spec.designs.length > 1, box: [cell, cell], at: index * columns, ...(spec.grips ? { grips: spec.grips } : {}),
    }))
    const result = { id: 'lab', kind: 'weapon', createdAt: 0, name: 'Arms', cell, columns, fps: 6, view, rows, sheet: new File([], 'Arms.png') }
    const canvas = document.createElement('canvas')
    canvas.width = cell * columns
    canvas.height = cell * specs.length
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = ctx.strokeStyle = '#8a8f99'
    rows.forEach((row, index) => specs[index]!.designs.forEach((ops, frame) => {
      const rect = frameRect(result, row, frame)
      for (const op of ops) {
        if (op[0] === 'rect') ctx.fillRect(rect.x + op[1], rect.y + op[2], op[3] - op[1], op[4] - op[2])
        else if (op[0] === 'disc') { ctx.beginPath(); ctx.arc(rect.x + op[1], rect.y + op[2], op[3], 0, Math.PI * 2); ctx.fill() }
        else { ctx.lineWidth = op[5]; ctx.beginPath(); ctx.moveTo(rect.x + op[1], rect.y + op[2]); ctx.lineTo(rect.x + op[3], rect.y + op[4]); ctx.stroke() }
      }
    }))
    if (kind === 'manifest') return studioManifest(result, canvas, 'en', { grips: weaponGrips(result, canvas) }) as string
    const blob: Blob = await (kind === 'godot' ? engines.godotSpriteFrames : engines.unityStudioPackage)(result, canvas)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let text = ''
    for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
    return btoa(text)
  }, { specs, kind, view, lib: LIB })
}

function vector(scene: string, pattern: RegExp): Point {
  const match = scene.match(pattern)!
  return [Number(match[1]), Number(match[2])]
}

function spriteBlock(meta: string, sprite: string): string {
  return meta.split('    - serializedVersion: 2\n').find(part => part.startsWith(`      name: ${sprite}\n`))!
}

test.describe('weapon exports', () => {
  test('Godot: each weapon is a scene held at its grip, with a Tip marker and a hitbox around it', async ({ page }) => {
    await page.goto('/')
    const godot = await JSZip.loadAsync(Buffer.from(await exportWeapons(page, [{ slug: 'iron_sword', designs: [UPRIGHT_SWORD] }], 'godot'), 'base64'))
    expect(Object.keys(godot.files).sort()).toEqual(['Arms.png', 'Arms.tres', 'Arms_preview.tscn', 'iron_sword.tscn'])
    const scene = await godot.file('iron_sword.tscn')!.async('string')
    expect(scene).toContain('[node name="IronSword" type="Node2D"]')
    const offset = vector(scene, /offset = Vector2\((-?\d+), (-?\d+)\)/)
    near([-offset[0], -offset[1]], [32, 55], 2)
    // The tip is straight up from the grip, at the top of the blade.
    const tip = vector(scene, /\[node name="Tip" type="Marker2D" parent="\."\]\nposition = Vector2\((-?\d+), (-?\d+)\)/)
    near(tip, [32 + offset[0], 4 + offset[1]], 1)
    expect(scene).toContain('[node name="Hitbox" type="Area2D" parent="."]')
    const polygon = scene.match(/polygon = PackedVector2Array\(([^)]*)\)/)![1]!.split(', ').map(Number)
    const ys = polygon.filter((_, index) => index % 2 === 1)
    expect(Math.min(...ys)).toBe(4 + offset[1])
    expect(Math.max(...ys)).toBe(62 + offset[1])
  })

  test('Godot: each design of a weapon gets its own scene showing that design', async ({ page }) => {
    await page.goto('/')
    const godot = await JSZip.loadAsync(Buffer.from(await exportWeapons(page, [{ slug: 'blade', designs: [UPRIGHT_SWORD, FLAT_SWORD] }], 'godot'), 'base64'))
    expect(Object.keys(godot.files).filter(name => name.startsWith('blade')).sort()).toEqual(['blade_1.tscn', 'blade_2.tscn'])
    const [first, second] = await Promise.all(['blade_1.tscn', 'blade_2.tscn'].map(name => godot.file(name)!.async('string')))
    expect(first).toContain('[node name="Blade1" type="Node2D"]')
    expect(first).not.toContain('frame = ')
    expect(second).toContain('[node name="Blade2" type="Node2D"]')
    expect(second).toContain('frame = 1')
  })

  test('Godot: design scenes are renamed when another weapon already has their name', async ({ page }) => {
    await page.goto('/')
    const godot = await JSZip.loadAsync(Buffer.from(await exportWeapons(page, [
      { slug: 'blade', designs: [UPRIGHT_SWORD, FLAT_SWORD] }, { slug: 'blade_1', designs: [UPRIGHT_SWORD] },
    ], 'godot'), 'base64'))
    expect(Object.keys(godot.files).filter(name => name.startsWith('blade')).sort()).toEqual(['blade_1.tscn', 'blade_design1.tscn', 'blade_design2.tscn'])
    expect(await godot.file('blade_1.tscn')!.async('string')).not.toContain('frame = ')
    expect(await godot.file('blade_design2.tscn')!.async('string')).toContain('frame = 1')
  })

  test('Godot: a shield has no Tip marker, and a grip placed by hand moves the origin', async ({ page }) => {
    await page.goto('/')
    const godot = await JSZip.loadAsync(Buffer.from(await exportWeapons(page, [
      { slug: 'buckler', category: 'shield', designs: [[['disc', 32, 32, 20]]] },
      { slug: 'placed', designs: [UPRIGHT_SWORD], grips: [[20, 40]] },
    ], 'godot'), 'base64'))
    const shield = await godot.file('buckler.tscn')!.async('string')
    expect(shield).not.toContain('Tip')
    expect(shield).toContain('offset = Vector2(-32, -32)')
    expect(await godot.file('placed.tscn')!.async('string')).toContain('offset = Vector2(-20, -40)')
  })

  test('Unity: weapon sprites pivot on their grip and carry their outline; grips.json gives grip and tip', async ({ page }) => {
    await page.goto('/')
    const unity = unpackUnity(Buffer.from(await exportWeapons(page, [
      { slug: 'iron_sword', designs: [UPRIGHT_SWORD] }, { slug: 'placed', designs: [UPRIGHT_SWORD], grips: [[16, 48]] },
    ], 'unity'), 'base64'))
    const meta = unity.get('Assets/SpriteBook/Arms/Arms.png')!.meta
    const sword = spriteBlock(meta, 'iron_sword_0')
    expect(sword).toContain('      alignment: 9\n')
    const [px, py] = vector(sword, /pivot: \{x: ([\d.]+), y: ([\d.]+)\}/)
    near([px * 64, (1 - py) * 64], [32, 55], 2)
    expect(sword).toMatch(/physicsShape:\n {6}- - \{x/)
    // A grip placed at (16, 48) of a 64 px sprite: a quarter across, a quarter up.
    expect(spriteBlock(meta, 'placed_0')).toContain('pivot: {x: 0.25, y: 0.25}')
    const grips = JSON.parse(unity.get('Assets/SpriteBook/Arms/Arms.grips.json')!.asset.toString('utf8'))
    expect(grips.pixelsPerUnit).toBe(64)
    expect(grips.weapons.map((item: { sprite: string; placed: boolean }) => [item.sprite, item.placed])).toEqual([['iron_sword_0', false], ['placed_0', true]])
    // From the grip to the tip, y up: straight up the blade.
    const [tx, ty] = grips.weapons[0].tip
    expect(Math.abs(tx)).toBeLessThanOrEqual(1)
    expect(ty).toBeGreaterThan(45)
  })

  test('Unity: effects keep the sheet’s pivot and get no grips', async ({ page }) => {
    await page.goto('/')
    const meta = await page.evaluate(async lib => {
      const { unityStudioPackage } = await import(/* @vite-ignore */ lib + 'engines.ts')
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 64
      canvas.getContext('2d')!.fillRect(8, 8, 48, 48)
      const names = { en: 'Fire', zh: 'Fire', ja: 'Fire' }
      const blob: Blob = await unityStudioPackage({
        id: 'e', kind: 'effect', createdAt: 0, name: 'Fx', cell: 64, columns: 1, fps: 12, sheet: new File([], 'a.png'),
        rows: [{ id: 'e0301', category: 'fire', names, slug: 'fire', frames: 1, loop: true, designs: false, box: [64, 64], at: 0, hit: true }],
      }, canvas)
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    }, LIB)
    const unity = unpackUnity(Buffer.from(meta))
    expect(spriteBlock(unity.get('Assets/SpriteBook/Fx/Fx.png')!.meta, 'fire_0')).toContain('      alignment: 0\n')
    expect([...unity.keys()].some(path => path.endsWith('.grips.json'))).toBe(false)
  })

  test('manifest.json gives each design its grip, tip and outline', async ({ page }) => {
    await page.goto('/')
    const manifest = JSON.parse(await exportWeapons(page, [
      { slug: 'blade', designs: [UPRIGHT_SWORD, []] }, { slug: 'buckler', category: 'shield', designs: [[['disc', 32, 32, 20]]], grips: [[30, 30]] },
    ], 'manifest'))
    const [blade, buckler] = manifest.items
    near(blade.grips[0].grip, [32, 55], 2)
    near(blade.grips[0].tip, [32, 4], 1)
    expect(blade.grips[0].placed).toBe(false)
    expect(blade.grips[0].outline.length).toBeGreaterThanOrEqual(4)
    // An empty design has nothing to hold.
    expect(blade.grips[1]).toBeNull()
    expect(buckler.grips[0]).toMatchObject({ grip: [30, 30], tip: null, placed: true })
  })
})

/** Opens a Weapon Studio result of one catalogue weapon drawn from centred blocks. */
async function weaponResult(page: Page, pack: string, id: string, shapes: Omit<Shape, 'column' | 'line'>[]) {
  await page.goto('/weapon-studio')
  await page.getByLabel('Pack name').fill(pack)
  await pick(page, 'Browse all weapons', 'Weapon catalogue', [id])
  await importSheet(page, 1, await sheet(page, 1, 1, shapes.map(shape => ({ ...shape, column: 0, line: 0 }))))
  await expect(page.getByRole('heading', { name: `Result · ${pack}` })).toBeVisible()
  return page.locator('section').filter({ has: page.getByRole('heading', { name: `Result · ${pack}` }) })
}

/** An upright sword of centred blocks: blade above, guard, handle below. */
const SWORD_BLOCKS: Omit<Shape, 'column' | 'line'>[] = [
  { colour: GOLD, width: 0.06, height: 0.6, dy: -0.12 }, { colour: GOLD, width: 0.3, height: 0.04, dy: 0.2 }, { colour: GOLD, width: 0.06, height: 0.16, dy: 0.3 },
]

function previewPixels(page: Page, colour: Rgb, tolerance = 30) {
  return page.locator('.as-stage canvas').evaluate((canvas: HTMLCanvasElement, { colour, tolerance }) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    let count = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! > 150 && Math.abs(data[i]! - colour[0]) + Math.abs(data[i + 1]! - colour[1]) + Math.abs(data[i + 2]! - colour[2]) < tolerance) count++
    }
    return count
  }, { colour, tolerance })
}

const RING: Rgb = [214, 51, 43], TIP: Rgb = [62, 99, 221]

test.describe('weapon result panel', () => {
  test('the grip and tip are marked on the preview and the switch hides them', async ({ page }) => {
    const result = await weaponResult(page, 'Marks', 'w0101', SWORD_BLOCKS)
    await expect(result.getByRole('status').filter({ hasText: /^Grip found at \d+, \d+$/ })).toBeVisible()
    await expect.poll(() => previewPixels(page, TIP)).toBeGreaterThan(20)
    await expect.poll(() => previewPixels(page, RING, 90)).toBeGreaterThan(5)
    await result.getByRole('switch', { name: 'Show grip and tip' }).click()
    await expect.poll(() => previewPixels(page, TIP)).toBe(0)
    await expect.poll(() => previewPixels(page, RING, 90)).toBe(0)
  })

  test('the detected grip sits low on an upright sword', async ({ page }) => {
    const result = await weaponResult(page, 'Low', 'w0101', SWORD_BLOCKS)
    const text = await result.getByRole('status').filter({ hasText: /^Grip found at/ }).innerText()
    const [, x, y] = text.match(/(\d+), (\d+)/)!.map(Number)
    // A 64 px cell: the grip is near the middle across and in the lower part.
    expect(Math.abs(x! - 32)).toBeLessThanOrEqual(3)
    expect(y!).toBeGreaterThan(40)
  })

  test('a click on the preview places the grip; it is kept, exported, and can go back to the detected one', async ({ page }, testInfo) => {
    const result = await weaponResult(page, 'Placed', 'w0101', SWORD_BLOCKS)
    const canvas = page.locator('.as-stage canvas')
    const box = (await canvas.boundingBox())!
    await canvas.click({ position: { x: box.width * 0.25, y: box.height * 0.75 } })
    await expect(result.getByRole('status').filter({ hasText: /^Grip placed at 16, 48$/ })).toBeVisible()
    await page.waitForTimeout(800)
    await page.reload()
    await page.getByRole('region', { name: 'Recent results' }).getByRole('button', { name: 'Open' }).first().click()
    const reopened = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Result · Placed' }) })
    await expect(reopened.getByRole('status').filter({ hasText: 'Grip placed at 16, 48' })).toBeVisible()
    const bytes = await saved(page, page.getByRole('button', { name: /Godot sprite frames$/ }))
    await writeFile(testInfo.outputPath('placed-godot.zip'), bytes)
    expect(await (await JSZip.loadAsync(bytes)).file('iron_longsword.tscn')!.async('string')).toContain('offset = Vector2(-16, -48)')
    await reopened.getByRole('button', { name: 'Use the detected grip' }).click()
    await expect(reopened.getByRole('status').filter({ hasText: /^Grip found at/ })).toBeVisible()
    await expect(reopened.getByRole('button', { name: 'Use the detected grip' })).toHaveCount(0)
  })

  test('objects have no grip settings', async ({ page }) => {
    await page.goto('/object-studio')
    await page.getByLabel('Pack name').fill('Props')
    await pick(page, 'Browse all objects', 'Object catalogue', ['o0203'])
    await importSheet(page, 1, await sheet(page, 1, 1, [{ column: 0, line: 0, colour: GOLD, width: 0.5, height: 0.6 }]))
    await expect(page.getByRole('heading', { name: 'Result · Props' })).toBeVisible()
    await expect(page.getByRole('switch', { name: 'Show grip and tip' })).toHaveCount(0)
  })

  for (const [lang, recent, open, label] of [['zh', '最近结果', /^打\s?开$/, '显示握点与尖端'], ['ja', '最近の結果', /^開く$/, '持ち手と先端を表示']] as const) {
    test(`grip settings are translated (${lang})`, async ({ page }) => {
      await weaponResult(page, 'Lang', 'w0101', SWORD_BLOCKS)
      await page.waitForTimeout(800)
      await page.evaluate(lang => localStorage.setItem('spritebook_lang', lang), lang)
      await page.reload()
      await page.getByRole('region', { name: recent }).getByRole('button', { name: open }).first().click()
      await expect(page.getByRole('switch', { name: label, exact: true })).toBeChecked()
    })
  }
})
