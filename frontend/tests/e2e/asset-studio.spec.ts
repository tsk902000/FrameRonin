import { writeFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test } from '@playwright/test'
import { BLUE, GOLD, GREEN, RED, importSheet, near, pick, pixels, saved, sheet, sprites, unpackUnity, type Rgb, type Shape } from './assetStudioHelpers'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
})

test('Weapon Studio cuts catalogue and custom weapons out of an imported sheet and exports them', async ({ page }) => {
  await page.goto('/weapon-studio')
  await expect(page.getByRole('heading', { name: 'Weapon Studio', exact: true })).toBeVisible()
  await page.getByLabel('Pack name').fill('Test pack')
  await pick(page, 'Browse all weapons', 'Weapon catalogue', ['w0101', 'w0201', 'w0301'])
  await page.getByRole('textbox', { name: 'Add your own weapon' }).fill('Moon blade')
  await page.locator('.as-own').getByRole('button').click()
  await expect(page.getByText('4 weapons · 4 sprites')).toBeVisible()
  await expect(page.getByText('4 cells in 1 sheets')).toBeVisible()
  await expect(page.getByText('Sheet 1 · 2 rows × 2 columns')).toBeVisible()

  // A tall blade, a wide blade, a small square and a large square, one per cell.
  await importSheet(page, 1, await sheet(page, 2, 2, [
    { column: 0, line: 0, colour: BLUE, width: 0.2, height: 0.8 }, { column: 1, line: 0, colour: GOLD, width: 0.8, height: 0.3 },
    { column: 0, line: 1, colour: GREEN, width: 0.3, height: 0.3 }, { column: 1, line: 1, colour: RED, width: 0.7, height: 0.7 },
  ]))
  await expect(page.getByRole('heading', { name: 'Result · Test pack' })).toBeVisible()
  await expect(page.locator('.as-thumb')).toHaveCount(4)

  // Four weapons fill a 2×2 sheet in the order picked; each fills its 64 px cell (62 px with the one-pixel margin), centred.
  const found = await sprites(page, await saved(page, page.getByRole('button', { name: /Download PNG$/ })), 64)
  expect([found.width, found.height]).toEqual([128, 128])
  const [tall, wide, small, large] = found.rows.flat()
  expect(tall!.y1 - tall!.y0).toBe(62)
  expect(Math.abs(tall!.x1 - tall!.x0 - 16)).toBeLessThanOrEqual(1)
  expect(Math.abs(tall!.x0 + tall!.x1 - 64)).toBeLessThanOrEqual(1)
  expect(wide!.x1 - wide!.x0).toBe(62)
  expect(Math.abs(wide!.y0 + wide!.y1 - 64)).toBeLessThanOrEqual(1)
  expect([small!.x1 - small!.x0, small!.y1 - small!.y0, large!.x1 - large!.x0, large!.y1 - large!.y0]).toEqual([62, 62, 62, 62])
  near(tall!.colour, BLUE, 6)
  near(wide!.colour, GOLD, 6)
  near(small!.colour, GREEN, 6)
  near(large!.colour, RED, 6)

  const zip = await JSZip.loadAsync(await saved(page, page.getByRole('button', { name: /Download sprites ZIP$/ })))
  expect(Object.keys(zip.files).filter(name => !name.endsWith('/')).sort()).toEqual([
    'README.txt', 'manifest.json', 'sheet.png', 'weapons/iron_dagger.png', 'weapons/iron_greatsword.png', 'weapons/iron_longsword.png', 'weapons/moon_blade.png',
  ])
  const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'))
  expect(manifest).toMatchObject({ format: 'spritebook-asset-studio', kind: 'weapon', name: 'Test pack', cell: 64 })
  expect(manifest.items.map((item: { name: string }) => item.name)).toEqual(['iron_longsword', 'iron_greatsword', 'iron_dagger', 'moon_blade'])
  expect(manifest.items[3]).toMatchObject({ label: 'Moon blade', category: 'custom', frames: 1 })
  expect(manifest.items[3].rects[0]).toMatchObject({ x: 64, y: 64, w: 64, h: 64 })

  // A new cell size cleans the finished sheet again from its image (nothing is generated) and rebuilds the result.
  await page.getByText('Advanced settings', { exact: true }).click()
  await page.getByLabel('Cell size').click()
  await page.locator('.ant-select-item-option[title="32×32"]').click()
  await expect(page.getByText(/Sheet 64×64 · 32 px cells/)).toBeVisible()
  await expect(page.locator('.ca-job[data-job="1"]')).toHaveAttribute('data-status', 'done')
  const smaller = await sprites(page, await saved(page, page.getByRole('button', { name: /Download PNG$/ })), 32)
  expect(smaller.rows.flat().map(sprite => sprite && Math.max(sprite.x1 - sprite.x0, sprite.y1 - sprite.y0))).toEqual([30, 30, 30, 30])

  // Both results are kept and reopen after a reload.
  await page.reload()
  const recent = page.getByRole('region', { name: 'Recent results' })
  await expect(recent.getByText('Test pack')).toHaveCount(2)
  await recent.getByRole('button', { name: 'Open' }).first().click()
  await expect(page.getByRole('heading', { name: 'Result · Test pack' })).toBeVisible()
})

test('the local agent draws a weapon sheet from the layout guide, and weapons can keep their relative sizes', async ({ page }) => {
  await page.goto('/weapon-studio')
  await pick(page, 'Browse all weapons', 'Weapon catalogue', ['w0101', 'w0201', 'w0301'])
  await page.getByLabel('Theme and palette').fill('dark fantasy, worn steel')
  await page.getByText('Advanced settings', { exact: true }).click()
  await page.getByLabel('Keep weapons to scale with each other').check()

  const bodies: string[] = []
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    bodies.push(route.request().postDataBuffer()!.toString('latin1'))
    await route.fulfill({ contentType: 'image/png', body: await sheet(page, 2, 2, [
      { column: 0, line: 0, colour: BLUE, width: 0.2, height: 0.6 }, { column: 1, line: 0, colour: GOLD, width: 0.25, height: 0.8 },
      { column: 0, line: 1, colour: GREEN, width: 0.15, height: 0.4 },
    ]) })
  })
  await page.getByLabel('Local connection token').fill('fixture-token')
  await page.getByRole('button', { name: 'Generate weapons (3)' }).click()
  await expect(page.getByRole('heading', { name: 'Result · dark fantasy, worn steel' })).toBeVisible()

  expect(bodies).toHaveLength(1)
  const body = bodies[0]!
  expect(body).toContain('filename="layout-guide-2x2.png"')
  expect(body).toContain('exactly 2 columns and 2 rows of equal square cells')
  expect(body).toContain('Theme for everything on the sheet: dark fantasy, worn steel.')
  expect(body).toContain('Reference 1 is a layout guide')
  expect(body).toContain('Iron longsword [medium]')
  expect(body).toContain('Iron dagger [small]')
  expect(body).toContain('leave column 2 empty')
  expect(body).toContain('magenta (#ff00ff)')

  // Medium, large and small weapons span 62%, 80% and 45% of the 64 px cell (less the one-pixel margin).
  const found = await sprites(page, await saved(page, page.getByRole('button', { name: /Download PNG$/ })), 64)
  expect(found.rows.flat().map(sprite => sprite && sprite.y1 - sprite.y0)).toEqual([38, 49, 27, null])

  // RPG Maker MZ icons use one scale for the sheet, so the dagger stays the smallest and the greatsword the largest.
  const icons = await sprites(page, await saved(page, page.getByRole('button', { name: /RPG Maker MZ icons$/ })), 32)
  const [medium, large, small] = icons.rows[0]!.slice(0, 3).map(sprite => sprite!.y1 - sprite!.y0)
  expect(large).toBeLessThanOrEqual(32)
  expect(small!).toBeLessThan(medium!)
  expect(medium!).toBeLessThan(large!)
  // The dagger is 27 px against the greatsword's 49 px in the result; the icons keep that ratio.
  expect(small! / large!).toBeLessThan(0.65)
})

test('Object Studio sizes map objects in tiles, stands them on the bottom edge and keeps states as frames', async ({ page }, testInfo) => {
  await page.goto('/object-studio')
  await page.getByLabel('Pack name').fill('Village')
  // A chair (1×1 tile), a young tree (2×3 tiles), a potion (item icon) and a chest with a closed and an open state.
  await pick(page, 'Browse all objects', 'Object catalogue', ['o0101', 'o1002', 'o0301', 'o0201'])
  await expect(page.getByText('4 objects · 5 sprites')).toBeVisible()
  await expect(page.getByText('Sheet 1 · 2 rows × 3 columns')).toBeVisible()

  await importSheet(page, 1, await sheet(page, 3, 2, [
    { column: 0, line: 0, colour: [150, 90, 40], width: 0.5, height: 0.5 }, { column: 1, line: 0, colour: GREEN, width: 0.5, height: 0.8 },
    { column: 2, line: 0, colour: RED, width: 0.3, height: 0.4 },
    { column: 0, line: 1, colour: GOLD, width: 0.6, height: 0.45 }, { column: 1, line: 1, colour: BLUE, width: 0.6, height: 0.6 },
  ]))
  await expect(page.getByRole('heading', { name: 'Result · Village' })).toBeVisible()

  // 32 px tiles and a 2×3 tree make 96 px cells. Five sprites fill a 3×2 sheet; the chest's two states stay side by side.
  const found = await sprites(page, await saved(page, page.getByRole('button', { name: /Download PNG$/ })), 96)
  expect([found.width, found.height]).toEqual([288, 192])
  const [chair, tree, potion] = found.rows[0]!, [closed, open, spare] = found.rows[1]!
  if (!chair || !tree || !potion || !closed || !open) throw new Error('a sprite is missing from the sheet')
  expect(spare).toBeNull()
  for (const sprite of [chair, tree, potion, closed, open]) expect(Math.abs(sprite.x0 + sprite.x1 - 96)).toBeLessThanOrEqual(1)
  for (const sprite of [chair, tree, potion, open]) expect(sprite.y1).toBe(95)
  expect([chair.x1 - chair.x0, chair.y1 - chair.y0]).toEqual([30, 30])
  expect(tree.y1 - tree.y0).toBe(94)
  expect(tree.x1 - tree.x0).toBeGreaterThan(55)
  expect(tree.x1 - tree.x0).toBeLessThanOrEqual(62)
  expect(potion.y1 - potion.y0).toBe(30)
  // The chest's states share one scale and keep their places: the lower closed lid stays lower than the open one,
  // and the closed chest sits as far above the cell's bottom as it was drawn (it is centred in its generated cell).
  expect([closed.x1 - closed.x0, closed.y1 - closed.y0, closed.y1]).toEqual([30, 23, 91])
  expect([open.x1 - open.x0, open.y1 - open.y0]).toEqual([30, 30])

  // The ZIP cuts every object to its own size: the tree 64×96, the chest's two states side by side.
  const zip = await JSZip.loadAsync(await saved(page, page.getByRole('button', { name: /Download sprites ZIP$/ })))
  const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'))
  expect(manifest.items.map((item: { name: string; tiles: number[] | null; size: object; frames: number }) => [item.name, item.tiles, item.size, item.frames])).toEqual([
    ['wooden_chair', [1, 1], { w: 32, h: 32 }, 1], ['young_tree', [2, 3], { w: 64, h: 96 }, 1], ['health_potion', null, { w: 32, h: 32 }, 1],
    ['treasure_chest', [1, 1], { w: 32, h: 32 }, 2],
  ])
  const chest = await sprites(page, Buffer.from(await zip.file('objects/treasure_chest.png')!.async('uint8array')), 32)
  expect([chest.width, chest.height, chest.rows[0]!.filter(Boolean).length]).toEqual([64, 32, 2])
  const cutTree = await sprites(page, Buffer.from(await zip.file('objects/young_tree.png')!.async('uint8array')), 96)
  expect([cutTree.width, cutTree.height]).toEqual([64, 96])

  // Godot: one animation per object, each frame a region of the sheet cut to the object's size.
  const godotBytes = await saved(page, page.getByRole('button', { name: /Godot sprite frames$/ }))
  await writeFile(testInfo.outputPath('object-godot.zip'), godotBytes)
  const godot = await JSZip.loadAsync(godotBytes)
  // Map objects also get a scene each; the potion is an item icon and has none.
  expect(Object.keys(godot.files).sort()).toEqual(['Village.png', 'Village.tres', 'Village_preview.tscn', 'treasure_chest.tscn', 'wooden_chair.tscn', 'young_tree.tscn'])
  const frames = await godot.file('Village.tres')!.async('string')
  expect(frames).toContain('[gd_resource type="SpriteFrames" load_steps=7 format=3]')
  expect(frames).toContain('[ext_resource type="Texture2D" path="Village.png" id="sheet"]')
  expect(frames).toContain('region = Rect2(112, 0, 64, 96)')
  expect(frames).toContain('region = Rect2(32, 160, 32, 32)')
  expect(frames).toContain('region = Rect2(128, 160, 32, 32)')
  for (const name of ['wooden_chair', 'young_tree', 'health_potion', 'treasure_chest']) expect(frames).toContain(`"name": &"${name}"`)
  expect(await godot.file('Village_preview.tscn')!.async('string')).toContain('[node name="WoodenChair" parent="." instance=ExtResource("1")]')

  // Unity: every object is a named sprite with its feet at the pivot and one unit per 32 px tile; no clips are built.
  const unity = unpackUnity(await saved(page, page.getByRole('button', { name: /Unity package$/ })))
  expect([...unity.keys()]).toEqual(['Assets/SpriteBook/Village/Village.png', 'Assets/SpriteBook/Village/Village.collision.json'])
  const meta = unity.get('Assets/SpriteBook/Village/Village.png')!.meta
  expect(meta).toContain('spritePixelsToUnits: 32')
  expect(meta).toMatch(/name: young_tree_0\n\s+rect:\n\s+serializedVersion: 2\n\s+x: 112\n\s+y: 96\n\s+width: 64\n\s+height: 96\n\s+alignment: 7/)
  expect(meta).toContain('name: treasure_chest_1')

  // RPG Maker MZ: the potion becomes the only 32 px icon; the map objects go to a 48 px tileset that leaves tile 0 empty.
  const icons = await sprites(page, await saved(page, page.getByRole('button', { name: /RPG Maker MZ icons$/ })), 32)
  expect([icons.width, icons.height, icons.rows[0]!.filter(Boolean).length]).toEqual([512, 32, 1])
  expect(icons.rows[0]![0]).not.toBeNull()
  const tilesets = await JSZip.loadAsync(await saved(page, page.getByRole('button', { name: /RPG Maker MZ tileset$/ })))
  expect(Object.keys(tilesets.files).filter(name => !name.endsWith('/')).sort()).toEqual(['README.txt', 'img/tilesets/Village_B.png', 'tiles.json'])
  const layout = JSON.parse(await tilesets.file('tiles.json')!.async('string'))
  expect(layout.tile).toBe(48)
  expect(layout.placements.map(({ name, frame, sheet, x, y, width, height }: Record<string, unknown>) => ({ name, frame, sheet, x, y, width, height }))).toEqual([
    { name: 'wooden_chair', frame: 0, sheet: 'B', x: 1, y: 0, width: 1, height: 1 }, { name: 'young_tree', frame: 0, sheet: 'B', x: 2, y: 0, width: 2, height: 3 },
    { name: 'treasure_chest', frame: 0, sheet: 'B', x: 4, y: 0, width: 1, height: 1 }, { name: 'treasure_chest', frame: 1, sheet: 'B', x: 5, y: 0, width: 1, height: 1 },
  ])
  const tiles = await sprites(page, Buffer.from(await tilesets.file('img/tilesets/Village_B.png')!.async('uint8array')), 48)
  expect([tiles.width, tiles.height]).toEqual([768, 768])
  expect(tiles.rows[0]!.slice(0, 7).map(Boolean)).toEqual([false, true, true, true, true, true, false])
  // The tree is three tiles tall; the chair beside it is one.
  expect([tiles.rows[2]![2], tiles.rows[1]![1]].map(Boolean)).toEqual([true, false])
})

test('map objects carry a collision taken from their drawing into every engine', async ({ page }, testInfo) => {
  await page.goto('/object-studio')
  await page.getByLabel('Pack name').fill('Yard')
  // A young tree (blocks at its trunk), a barrel (blocks whole), a rug (flat, under characters), a chandelier
  // (hangs over characters) and a door (a trigger).
  await pick(page, 'Browse all objects', 'Object catalogue', ['o1002', 'o0203', 'o0117', 'o0811', 'o1301'])
  await expect(page.getByText('Sheet 1 · 2 rows × 3 columns')).toBeVisible()
  const BARK: Rgb = [110, 70, 30]
  await importSheet(page, 1, await sheet(page, 3, 2, [
    // The tree: a wide crown on a narrow trunk that reaches the ground.
    { column: 0, line: 0, colour: GREEN, width: 0.5, height: 0.55, dy: -0.125 }, { column: 0, line: 0, colour: BARK, width: 0.1, height: 0.3, dy: 0.3 },
    { column: 1, line: 0, colour: BARK, width: 0.5, height: 0.6 }, { column: 2, line: 0, colour: RED, width: 0.8, height: 0.5 },
    { column: 0, line: 1, colour: GOLD, width: 0.7, height: 0.5 }, { column: 1, line: 1, colour: BLUE, width: 0.4, height: 0.8 },
  ]))
  await expect(page.getByRole('heading', { name: 'Result · Yard' })).toBeVisible()

  // Each object starts with the collision its kind calls for, and the panel says so.
  const result = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Result · Yard' }) })
  await expect(result.getByLabel('Collision', { exact: true }).locator('..').locator('..')).toContainText('Solid base: walk behind the top')
  await expect(result.getByLabel('Drawn', { exact: true }).locator('..').locator('..')).toContainText('Sorted with characters by its base')

  const zip = await JSZip.loadAsync(await saved(page, page.getByRole('button', { name: /Download sprites ZIP$/ })))
  const items: { name: string; size: { w: number; h: number }; collision: { mode: string; layer: string; polygon: number[][] | null; tileFlags: number[][] } }[] =
    JSON.parse(await zip.file('manifest.json')!.async('string')).items
  const byName = new Map(items.map(item => [item.name, item]))
  expect(items.map(item => [item.name, item.collision.mode, item.collision.layer])).toEqual([
    ['young_tree', 'base', 'sorted'], ['wooden_barrel', 'solid', 'sorted'], ['patterned_rug', 'none', 'behind'], ['chandelier', 'none', 'front'],
    ['wooden_door', 'trigger', 'sorted'],
  ])
  // The tree blocks only at its trunk: a narrow shape on the ground in the middle, half a tile deep. Both bottom
  // tiles hold half the trunk, so both block; the crown is drawn over characters walking behind it.
  const tree = byName.get('young_tree')!.collision
  const xs = tree.polygon!.map(point => point[0]!), ys = tree.polygon!.map(point => point[1]!)
  expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThanOrEqual(6)
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(16)
  expect(Math.abs(Math.max(...xs) + Math.min(...xs) - 64)).toBeLessThanOrEqual(2)
  expect(Math.max(...ys)).toBeGreaterThanOrEqual(94)
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(17)
  expect(tree.tileFlags).toEqual([[16, 16], [16, 16], [15, 15]])
  // The barrel blocks with its whole outline; the rug lies under characters, the chandelier hangs over them, and the
  // door only reports who steps into it, while its top is drawn over characters behind it.
  const barrel = byName.get('wooden_barrel')!.collision
  expect(barrel.tileFlags).toEqual([[15]])
  expect(barrel.polygon).toHaveLength(4)
  expect(byName.get('patterned_rug')!.collision).toMatchObject({ polygon: null, tileFlags: [[0, 0, 0], [0, 0, 0]] })
  expect(byName.get('chandelier')!.collision).toMatchObject({ polygon: null, tileFlags: [[16, 16], [16, 16]] })
  expect(byName.get('wooden_door')!.collision.tileFlags).toEqual([[16], [0]])
  expect(byName.get('wooden_door')!.collision.polygon!.length).toBeGreaterThanOrEqual(4)

  // Godot: one scene per object with its origin at the middle of its base; bodies and areas carry the polygon.
  const godotBytes = await saved(page, page.getByRole('button', { name: /Godot sprite frames$/ }))
  await writeFile(testInfo.outputPath('yard-godot.zip'), godotBytes)
  const godot = await JSZip.loadAsync(godotBytes)
  const treeScene = await godot.file('young_tree.tscn')!.async('string')
  expect(treeScene).toContain('[node name="YoungTree" type="StaticBody2D"]')
  expect(treeScene).toContain('offset = Vector2(-32, -96)')
  expect(treeScene).toContain('[node name="Collision" type="CollisionPolygon2D" parent="."]')
  const local = treeScene.match(/polygon = PackedVector2Array\(([^)]*)\)/)![1]!.split(', ').map(Number)
  expect(local.filter((_, index) => index % 2 === 1).every(y => y <= 0 && y >= -17)).toBe(true)
  const rug = await godot.file('patterned_rug.tscn')!.async('string')
  expect(rug).toContain('type="Node2D"')
  expect(rug).toContain('z_index = -1')
  expect(rug).not.toContain('CollisionPolygon2D')
  expect(await godot.file('chandelier.tscn')!.async('string')).toContain('z_index = 1')
  const door = await godot.file('wooden_door.tscn')!.async('string')
  expect(door).toContain('[node name="WoodenDoor" type="Area2D"]')
  expect(door).toContain('CollisionPolygon2D')
  const preview = await godot.file('Yard_preview.tscn')!.async('string')
  expect(preview).toContain('y_sort_enabled = true')
  expect(preview.match(/instance=ExtResource/g)).toHaveLength(5)

  // Unity: the footprint becomes each sprite's physics shape, measured from the sprite's middle with y up; the rug
  // and the chandelier have none. collision.json marks the door as a trigger.
  const unity = unpackUnity(await saved(page, page.getByRole('button', { name: /Unity package$/ })))
  const meta = unity.get('Assets/SpriteBook/Yard/Yard.png')!.meta
  const treeShape = meta.match(/name: young_tree_0\n[\s\S]*?physicsShape:\n((?:\s+- (?:- )?\{x: [-\d.]+, y: [-\d.]+\}\n)+)/)
  expect(treeShape).not.toBeNull()
  const unityYs = [...treeShape![1]!.matchAll(/y: ([-\d.]+)/g)].map(match => Number(match[1]))
  expect(Math.min(...unityYs)).toBeLessThanOrEqual(-46)
  expect(Math.max(...unityYs)).toBeLessThanOrEqual(-30)
  expect(meta).toMatch(/name: patterned_rug_0\n[\s\S]*?physicsShape: \[\]/)
  const collision = JSON.parse(unity.get('Assets/SpriteBook/Yard/Yard.collision.json')!.asset.toString('utf8'))
  expect(collision.objects.find((item: { name: string }) => item.name === 'wooden_door')).toMatchObject({ isTrigger: true, sortingOrder: 0 })
  expect(collision.objects.find((item: { name: string }) => item.name === 'chandelier')).toMatchObject({ collision: 'none', sortingOrder: 1 })

  // RPG Maker MZ: tiles.json gives each tile's passage, and `passage` maps tile ids to it. Sheet B keeps tile 0
  // empty, so the tree takes columns 1–2: its trunk on ids 17 and 18 of the third row, its crown on 1, 2, 9 and 10.
  // The barrel follows on id 3.
  const tilesets = await JSZip.loadAsync(await saved(page, page.getByRole('button', { name: /RPG Maker MZ tileset$/ })))
  const passage = JSON.parse(await tilesets.file('tiles.json')!.async('string')).passage
  expect([1, 2, 9, 10, 17, 18, 3].map(id => passage[id])).toEqual([16, 16, 16, 16, 15, 15, 15])
  expect(await tilesets.file('README.txt')!.async('string')).toContain('data/Tilesets.json')

  // Changing an object's collision is kept with the result and reaches the exports.
  await page.locator('.as-thumb[data-entry="wooden_barrel"]').click()
  await result.getByLabel('Collision', { exact: true }).click()
  await page.locator('.ant-select-item-option').filter({ hasText: 'Trigger: reports overlaps, never blocks' }).click()
  await page.waitForTimeout(800)
  await page.reload()
  await page.getByRole('region', { name: 'Recent results' }).getByRole('button', { name: 'Open' }).first().click()
  await page.locator('.as-thumb[data-entry="wooden_barrel"]').click()
  await expect(result.getByLabel('Collision', { exact: true }).locator('..').locator('..')).toContainText('Trigger: reports overlaps, never blocks')
  const again = await JSZip.loadAsync(await saved(page, page.getByRole('button', { name: /Download sprites ZIP$/ })))
  const barrelAgain = JSON.parse(await again.file('manifest.json')!.async('string')).items.find((item: { name: string }) => item.name === 'wooden_barrel')
  expect(barrelAgain.collision).toMatchObject({ mode: 'trigger', tileFlags: [[0]] })
})

test('Effect Studio turns a black screen into soft transparency and draws dark effects on a colour screen', async ({ page }) => {
  await page.goto('/effect-studio')
  await page.getByLabel('Pack name').fill('Spell pack')
  // Burning flame glows (black screen); Shadow burst is dark (colour screen). Each has eight frames.
  await pick(page, 'Browse all effects', 'Effect catalogue', ['e0301', 'e1001'])
  await expect(page.getByText('2 effects · 16 frames')).toBeVisible()
  await expect(page.locator('.ca-job[data-job="1"]').getByText('Black screen')).toBeVisible()
  await expect(page.locator('.ca-job[data-job="2"]').getByText('Colour screen')).toBeVisible()
  await expect(page.getByText('Sheet 1 · 3 rows × 3 columns')).toBeVisible()

  const cellsOf = (shapes: (column: number, line: number) => Shape[]) =>
    Array.from({ length: 8 }, (_, frame) => shapes(frame % 3, Math.floor(frame / 3))).flat()
  // A half-bright orange glow around a white core, on black, with white lines drawn between the cells as some models do.
  await importSheet(page, 1, await sheet(page, 3, 3, cellsOf((column, line) => [
    { column, line, colour: [128, 64, 0], width: 0.6, height: 0.6 }, { column, line, colour: [255, 255, 255], width: 0.3, height: 0.3 },
  ]), '#000000', 120, true))
  await importSheet(page, 2, await sheet(page, 3, 3, cellsOf((column, line) => [{ column, line, colour: [30, 20, 40], width: 0.5, height: 0.5 }])))
  await expect(page.getByRole('heading', { name: 'Result · Spell pack' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: /^Frame \d \/ 8$/ })).toBeVisible()

  // Two rows of eight 128 px frames. Frame 6 came from the second line of the generated sheet.
  const png = await saved(page, page.getByRole('button', { name: /Download PNG$/ }))
  const found = await sprites(page, png, 128)
  expect([found.width, found.height]).toEqual([1024, 256])
  expect(found.rows.map(row => row.filter(Boolean).length)).toEqual([8, 8])
  const frame = 5 * 128
  const [core, glow, screen, shadow, key, ...edges] = await pixels(page, png, [
    [frame + 64, 64], [frame + 34, 64], [frame + 6, 6], [frame + 64, 128 + 64], [frame + 6, 128 + 6],
    [frame, 64], [frame + 1, 64], [frame + 127, 64], [frame + 64, 0], [frame + 64, 1], [frame + 64, 127],
  ])
  // The drawn dividers are gone: nothing is left along the edges of a frame.
  expect(edges.map(pixel => pixel[3])).toEqual([0, 0, 0, 0, 0, 0])
  near(core!, [255, 255, 255, 255], 2)
  // The glow keeps its hue at full strength and takes its brightness as alpha.
  near(glow!, [255, 128, 0], 6)
  expect(glow![3]).toBeGreaterThan(110)
  expect(glow![3]).toBeLessThan(135)
  expect(screen![3]).toBe(0)
  expect(shadow![3]).toBeGreaterThan(200)
  expect(Math.max(shadow![0]!, shadow![1]!, shadow![2]!)).toBeLessThan(80)
  expect(key![3]).toBe(0)

  // Godot: the looping flame and the one-shot burst are animations at the result's 12 FPS.
  const godot = await JSZip.loadAsync(await saved(page, page.getByRole('button', { name: /Godot sprite frames$/ })))
  const frames = await godot.file('Spell_pack.tres')!.async('string')
  expect(frames).toContain('load_steps=18 ')
  expect(frames).toMatch(/"loop": true,\n"name": &"burning_flame",\n"speed": 12\.0/)
  expect(frames).toMatch(/"loop": false,\n"name": &"shadow_burst",\n"speed": 12\.0/)
  expect(frames).toContain('region = Rect2(896, 128, 128, 128)')

  // Unity: centred sprites plus the clip list and the editor script that builds the clips on import, and the frames
  // in which each effect hits.
  const unity = unpackUnity(await saved(page, page.getByRole('button', { name: /Unity package$/ })))
  expect([...unity.keys()].sort()).toEqual([
    'Assets/SpriteBook/Editor/SpriteBookAnimationBuilder.cs', 'Assets/SpriteBook/Spell_pack/Spell_pack.hits.json', 'Assets/SpriteBook/Spell_pack/Spell_pack.png',
    'Assets/SpriteBook/Spell_pack/Spell_pack.spritebook.json',
  ])
  expect(JSON.parse(unity.get('Assets/SpriteBook/Spell_pack/Spell_pack.spritebook.json')!.asset.toString('utf8'))).toEqual({
    texture: 'Spell_pack.png', fps: 12, clips: [{ name: 'burning_flame', frames: 8, loop: true }, { name: 'shadow_burst', frames: 8, loop: false }],
  })
  const meta = unity.get('Assets/SpriteBook/Spell_pack/Spell_pack.png')!.meta
  expect(meta).toContain('spritePixelsToUnits: 128')
  expect(meta).toMatch(/name: shadow_burst_7\n\s+rect:\n\s+serializedVersion: 2\n\s+x: 896\n\s+y: 0\n\s+width: 128\n\s+height: 128\n\s+alignment: 0\n\s+pivot: \{x: 0\.5, y: 0\.5\}/)

  // RPG Maker MZ: each effect on its own sheet of 192 px cells, five per row.
  const animations = await JSZip.loadAsync(await saved(page, page.getByRole('button', { name: /RPG Maker MZ animations$/ })))
  expect(Object.keys(animations.files).filter(name => !name.endsWith('/')).sort()).toEqual(['img/animations/burning_flame.png', 'img/animations/shadow_burst.png'])
  const flame = await sprites(page, Buffer.from(await animations.file('img/animations/burning_flame.png')!.async('uint8array')), 192)
  expect([flame.width, flame.height, flame.rows.map(row => row.filter(Boolean).length)]).toEqual([960, 384, [5, 3]])
})

test('a sheet without a flat background or with an undrawn cell is reported on its batch', async ({ page }) => {
  await page.goto('/weapon-studio')
  await pick(page, 'Browse all weapons', 'Weapon catalogue', ['w0101', 'w0201', 'w0301', 'w1210'])
  const job = page.locator('.ca-job[data-job="1"]')

  const noisy = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 240
    const ctx = canvas.getContext('2d')!
    for (let y = 0; y < 240; y += 8) for (let x = 0; x < 240; x += 8) {
      ctx.fillStyle = `rgb(${(x * 7 + y * 3) % 256}, ${(x * 2 + y * 9) % 256}, ${(x * 5 + y * 5) % 256})`
      ctx.fillRect(x, y, 8, 8)
    }
    return canvas.toDataURL('image/png').split(',')[1]!
  }), 'base64')
  await importSheet(page, 1, noisy)
  await expect(job).toHaveAttribute('data-status', 'failed')
  await expect(job.getByRole('alert')).toContainText('No flat background colour was found')

  // The fourth cell is left empty: the sheet is still used, and the batch names what is missing.
  await importSheet(page, 1, await sheet(page, 2, 2, [
    { column: 0, line: 0, colour: BLUE, width: 0.3, height: 0.7 }, { column: 1, line: 0, colour: GOLD, width: 0.3, height: 0.7 },
    { column: 0, line: 1, colour: GREEN, width: 0.3, height: 0.7 },
  ]))
  await expect(job).toHaveAttribute('data-status', 'done')
  await expect(job.locator('[data-batch-missing]')).toHaveText('Not drawn: Crystal shield')
  await expect(page.getByRole('heading', { name: 'Result · Weapon Studio' })).toBeVisible()
})

test('catalogues are well formed, and selections are planned and described as the studios promise', async ({ page }) => {
  await page.goto('/')
  const report = await page.evaluate(async () => {
    const base = '/src/lib/assetStudio/'
    const [{ catalog, catalogEntry }, { CATEGORIES }, { planBatches }, { resolveRows, customEntry, addCustom }, { batchPrompt }, { processSheet, batchLayout },
      { defaultBlocking, footprint, tileFlags }] = await Promise.all(
      ['catalog.ts', 'types.ts', 'plan.ts', 'selection.ts', 'prompt.ts', 'process.ts', 'collision.ts'].map(name => import(/* @vite-ignore */ base + name)))
    const problems: string[] = []
    const counts: Record<string, number> = {}
    for (const kind of ['weapon', 'object', 'effect'] as const) {
      const entries = catalog(kind)
      counts[kind] = entries.length
      const ids = new Set<string>(), slugs = new Set<string>()
      for (const entry of entries) {
        if (!new RegExp(`^${kind[0]}\\d{4}$`).test(entry.id) || ids.has(entry.id)) problems.push(`id ${entry.id}`)
        if (!/^[a-z0-9_]+$/.test(entry.slug) || slugs.has(entry.slug)) problems.push(`slug ${entry.id} ${entry.slug}`)
        if (CATEGORIES[kind].indexOf(entry.category) + 1 !== Number(entry.id.slice(1, 3))) problems.push(`category ${entry.id}`)
        if (!entry.names.en.trim() || !entry.names.zh.trim() || !entry.names.ja.trim() || entry.prompt.trim().length < 20) problems.push(`text ${entry.id}`)
        if (kind === 'weapon' && (![1, 2, 3, 4].includes(entry.size) || entry.frames !== 1)) problems.push(`weapon ${entry.id}`)
        if (kind === 'object' && ((entry.tiles && entry.tiles.some((n: number) => n < 1 || n > 4)) || entry.frames < 1 || entry.frames > 6)) problems.push(`object ${entry.id}`)
        if (kind === 'effect' && (entry.frames < 2 || entry.frames > 12)) problems.push(`effect ${entry.id}`)
        ids.add(entry.id)
        slugs.add(entry.slug)
      }
      for (const category of CATEGORIES[kind]) if (!entries.some((entry: { category: string }) => entry.category === category)) problems.push(`empty ${category}`)
    }

    const choose = (kind: string, ids: string[]) => ids.map(id => ({ id, frames: catalogEntry(kind, id).frames }))
    // Ten single weapons at nine per sheet: a full 3×3 sheet and one more.
    const weapons = resolveRows('weapon', choose('weapon', catalog('weapon').slice(0, 10).map((entry: { id: string }) => entry.id)))
    const weaponPlans = planBatches('weapon', weapons, 9).map((plan: { columns: number; lines: number; cells: unknown[] }) => [plan.columns, plan.lines, plan.cells.length])
    // Three glowing effects and a dark one at two per sheet: the dark one gets its own colour-screen sheet.
    const effects = resolveRows('effect', choose('effect', ['e0101', 'e0301', 'e1001', 'e0102']))
    const effectPlans = planBatches('effect', effects, 2)
    // Two designs of one weapon, and a custom entry whose name has no ASCII letters.
    const designs = resolveRows('weapon', [{ id: 'w0101', frames: 2 }])
    const own = customEntry('object', '月光宝箱', '', { tiles: [9, 0] })
    const settings = { theme: '', background: '#ff00ff', backgroundName: 'magenta', view: 'upright', relative: false, guide: false }
    const prompts = {
      designs: batchPrompt('weapon', planBatches('weapon', designs, 9)[0], settings, true),
      effect: batchPrompt('effect', effectPlans[0], { ...settings, view: 'left' }, false),
      dark: batchPrompt('effect', effectPlans[2], { ...settings, view: 'right' }, false),
      object: batchPrompt('object', planBatches('object', resolveRows('object', choose('object', ['o0201', 'o1002', 'o0301'])), 9)[0], { ...settings, view: 'side' }, false),
    }

    // The model kept the count but drew four weapons in one line instead of the 2×2 grid: they are taken in order.
    const plan = planBatches('weapon', resolveRows('weapon', choose('weapon', ['w0101', 'w0201', 'w0301', 'w1210'])), 9)[0]
    const canvas = document.createElement('canvas')
    canvas.width = 480
    canvas.height = 120
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff00ff'
    ctx.fillRect(0, 0, 480, 120)
    ;['#2850c8', '#dca028', '#289646', '#c83228'].forEach((colour, index) => { ctx.fillStyle = colour; ctx.fillRect(index * 120 + 45, 20, 30, 80) })
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!), 'image/png'))
    const processed = await processSheet('weapon', new File([blob], 'line.png', { type: 'image/png' }), plan, batchLayout('weapon', plan, 64, false), '#ff00ff')
    // One cell is left empty and a weapon has a small part drawn away from it. The parts are not mistaken for four
    // weapons in reading order: the first three cells keep their weapons and the fourth is reported as not drawn.
    ctx.fillStyle = '#ff00ff'
    canvas.width = canvas.height = 240
    ctx.fillRect(0, 0, 240, 240)
    ;[[30, 20], [150, 20], [30, 140]].forEach(([x, y], index) => { ctx.fillStyle = ['#2850c8', '#dca028', '#289646'][index]!; ctx.fillRect(x!, y!, 40, 80) })
    ctx.fillStyle = '#2850c8'
    ctx.fillRect(95, 30, 8, 8)
    const partBlob = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!), 'image/png'))
    const detached = await processSheet('weapon', new File([partBlob], 'part.png', { type: 'image/png' }), plan, batchLayout('weapon', plan, 64, false), '#ff00ff')
    // A bow: a thick blue stave and a thin string that the model drew as a dark shade of the magenta screen. The
    // clean-up takes such shades for screen spill; the string is put back, as a neutral dark line.
    const bowPlan = planBatches('weapon', resolveRows('weapon', choose('weapon', ['w0701'])), 9)[0]
    canvas.width = canvas.height = 320
    ctx.fillStyle = '#ff00ff'
    ctx.fillRect(0, 0, 320, 320)
    ctx.fillStyle = '#2850c8'
    ctx.fillRect(40, 30, 24, 260)
    ctx.fillRect(40, 266, 250, 24)
    ctx.strokeStyle = '#420048'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(64, 34)
    ctx.lineTo(288, 268)
    ctx.stroke()
    const bowBlob = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!), 'image/png'))
    const bow = await processSheet('weapon', new File([bowBlob], 'bow.png', { type: 'image/png' }), bowPlan, batchLayout('weapon', bowPlan, 64, false), '#ff00ff')
    const bowBitmap = await createImageBitmap(bow.file)
    canvas.width = canvas.height = 64
    ctx.clearRect(0, 0, 64, 64)
    ctx.drawImage(bowBitmap, 0, 0)
    // Along the string's middle third, count the output columns that hold a dark, colourless pixel off the stave.
    const cut = ctx.getImageData(0, 0, 64, 64).data
    let string = 0
    for (let x = 24; x < 44; x++) {
      for (let y = 8; y < 50; y++) {
        const i = (y * 64 + x) * 4
        if (cut[i + 3]! > 200 && Math.max(cut[i]!, cut[i + 1]!, cut[i + 2]!) < 90 && Math.abs(cut[i]! - cut[i + 2]!) < 12) { string++; break }
      }
    }
    // A 2×3 tree at 32 px tiles: a crown on a trunk whose foot is on row 92, and a pebble lying lower, at the right.
    // The pebble is a speck, so the base is still the trunk, half a tile deep.
    const frame = new ImageData(64, 96)
    const paint = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) frame.data[(y * 64 + x) * 4 + 3] = 255
    }
    paint(8, 4, 56, 70)
    paint(26, 70, 38, 93)
    paint(50, 93, 53, 96)
    const trunk = footprint(frame, [2, 3], 'base')
    const blocking = {
      tree: tileFlags(frame, [2, 3], { collision: 'base', layer: 'sorted' }, trunk),
      side: defaultBlocking({ id: 'o1002', category: 'tree', tiles: [2, 3] }, 'side'),
      tall: defaultBlocking({ id: 'c-1', category: 'custom', tiles: [1, 3] }, 'topdown'),
      wide: defaultBlocking({ id: 'c-2', category: 'custom', tiles: [2, 1] }, 'topdown'),
      empty: footprint(new ImageData(32, 32), [1, 1], 'solid'),
    }
    return {
      trunk, blocking,
      problems, counts, weaponPlans, prompts, detached: detached.report.missing, string,
      effectPlans: effectPlans.map((item: { screen: string; rows: { id: string }[] }) => [item.screen, item.rows.map(row => row.id).join('+')]),
      own: { slug: own.slug, tiles: own.tiles, prompt: own.prompt }, full: addCustom('weapon', Array(120).fill({ id: 'x', frames: 1 }), own),
      line: { missing: processed.report.missing.length, aspect: processed.report.aspect },
    }
  })

  expect(report.problems).toEqual([])
  const trunkXs = report.trunk.map((point: number[]) => point[0]), trunkYs = report.trunk.map((point: number[]) => point[1])
  expect([Math.min(...trunkXs), Math.max(...trunkXs), Math.min(...trunkYs), Math.max(...trunkYs)]).toEqual([26, 38, 77, 93])
  expect(report.blocking).toEqual({
    tree: [[16, 16], [16, 16], [15, 15]], side: { collision: 'none', layer: 'sorted' }, tall: { collision: 'base', layer: 'sorted' },
    wide: { collision: 'solid', layer: 'sorted' }, empty: null,
  })
  expect(report.counts.weapon).toBeGreaterThanOrEqual(140)
  expect(report.counts.object).toBeGreaterThanOrEqual(280)
  expect(report.counts.effect).toBeGreaterThanOrEqual(120)
  expect(report.weaponPlans).toEqual([[3, 3, 9], [1, 1, 1]])
  expect(report.effectPlans).toEqual([['black', 'e0101+e0301'], ['black', 'e0102'], ['key', 'e1001']])
  expect(report.own.slug).toMatch(/^custom_[0-9a-f]{8}$/)
  expect(report.own).toMatchObject({ tiles: [4, 1], prompt: '月光宝箱' })
  expect(report.full).toBeNull()
  expect(report.line).toEqual({ missing: 0, aspect: true })
  expect(report.detached).toEqual([{ row: 3, frame: 0 }])
  // The string crosses 20 output columns there; most of them keep it.
  expect(report.string).toBeGreaterThanOrEqual(14)

  expect(report.prompts.designs).toContain('Iron longsword, designs 1–2 of 2, each clearly different')
  expect(report.prompts.designs).toContain('Draw every weapon upright')
  expect(report.prompts.designs).toContain('Reference 1 shows the art style')
  expect(report.prompts.designs).not.toContain('layout guide')
  // A six-frame and an eight-frame effect wrap into a 4-column grid; each animation starts on its own row.
  expect(report.prompts.effect).toContain('exactly 4 columns and 4 rows')
  expect(report.prompts.effect).toContain('Row 1: columns 1–4 — Sword slash arc, frames 1–4 of 6 in time order')
  expect(report.prompts.effect).toContain('Row 2: columns 1–2 — Sword slash arc (continued), frames 5–6 of 6; leave columns 3–4 empty.')
  expect(report.prompts.effect).toContain('a seamless loop')
  // Told to start “from nothing” and end “faded out”, the model drew a burst’s first and last frames as one speck,
  // which the clean-up reads as a frame left empty.
  expect(report.prompts.effect).toMatch(/Sword slash arc, frames 1–4 of 6 in time order: [^\n]*; plays once, from a small but clear first frame to a thin fading trace in the last/)
  expect(report.prompts.effect).toContain('Every listed frame holds a drawing that can be seen at a glance, the first and the last included: never a lone dot or speck.')
  expect(report.prompts.effect).not.toContain('starting from nothing')
  expect(report.prompts.effect).toContain('move toward the left')
  expect(report.prompts.effect).toContain('flat pure black (#000000)')
  expect(report.prompts.dark).toContain('uniform magenta (#ff00ff)')
  expect(report.prompts.dark).toContain('move toward the right')
  expect(report.prompts.object).toContain('Young tree [2×3 tiles]')
  expect(report.prompts.object).toContain('Health potion [item icon]')
  // A chest's closed and open frames are states of one object, not animation frames.
  expect(report.prompts.object).toContain('Treasure chest [1×1 tiles], the same object in 2 states, one per cell in the order given')
  expect(report.prompts.object).toContain('identical size, position, angle and colours')
  // Effects have their own style: no outlines or rim light, which belong to solid sprites.
  expect(report.prompts.effect).toContain('No outlines')
  expect(report.prompts.effect).not.toContain('selective outline')
  expect(report.prompts.designs).toContain('selective outline')
  expect(report.prompts.object).toContain('seen straight from the side')
})

test('the home page and the operation guide open the three studios', async ({ page }) => {
  await page.goto('/')
  const start = page.getByRole('region', { name: 'Start here' })
  await expect(start.getByRole('heading', { name: 'Weapons, objects, effects and backgrounds' })).toBeVisible()
  await start.getByRole('button', { name: 'Object Studio' }).click()
  await expect(page).toHaveURL(/\/object-studio$/)
  await expect(page.getByRole('heading', { name: 'Object Studio', exact: true })).toBeVisible()
  await page.goBack()

  const group = page.getByRole('button', { name: /^Weapons, objects, effects & backgrounds/ })
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  // The three studios of this spec, and Background Studio beside them.
  await expect(page.locator('#home-group-assets .home-tile')).toHaveCount(4)
  await page.locator('#home-group-assets').getByRole('button', { name: 'Effect Studio', exact: true }).click()
  await expect(page).toHaveURL(/\/effect-studio$/)
  await expect(page.getByRole('heading', { name: 'Effect Studio', exact: true })).toBeVisible()

  await page.goto('/')
  await page.getByRole('button', { name: 'Operation guide', exact: true }).click()
  const guide = page.getByRole('dialog', { name: 'Operation guide' })
  await guide.getByRole('searchbox').fill('Weapon, Object and Effect')
  await guide.getByText('Weapon, Object and Effect Studios', { exact: true }).click()
  await guide.getByRole('button', { name: 'Weapon Studio', exact: true }).click()
  await expect(page).toHaveURL(/\/weapon-studio$/)
})
