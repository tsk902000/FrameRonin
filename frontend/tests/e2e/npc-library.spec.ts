import { readFile } from 'node:fs/promises'
import { crc32, deflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { defaultGameplay, gridClips, newNpcEntry, switchRole, withGrip, withoutFrameGrip, type NpcEntry } from '../../src/lib/npcLibrary'
import { readNpcEntry, validateNpcEntry } from '../../src/lib/npcLibraryValidate'
import { scanNpcLibrary, zipSource } from '../../src/lib/npcLibraryArchive'
import { drawTen } from '../../src/lib/npcGallery'
import { layoutNpcs, singlePlayer } from '../../src/lib/npcGodotProject'

// ---------- fixtures ----------
function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body) >>> 0)
  return Buffer.concat([length, body, crc])
}

/** RGBA PNG with a coloured body in each 24×32 cell on a transparent background. */
function sheetPng(width: number, height: number, rgb: [number, number, number]): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * (width * 4 + 1) + 1 + x * 4
      const body = x % 24 >= 8 && x % 24 < 16 && y % 32 >= 6 && y % 32 < 28
      raw.set([...rgb, body ? 255 : 0], i)
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

function entry(id: string, displayName: string, overrides: Partial<NpcEntry> = {}): NpcEntry {
  const clips = gridClips(96, 160, 4, ['idle', 'walk', 'run', 'attack', 'hit'], 8)
  const base = newNpcEntry({ id, displayName, role: 'talker', sheet: { width: 96, height: 160 }, clips })
  return { ...base, dialogue: { lines: [`${displayName} greets you.`], voiceLang: 'zh-CN' }, ...overrides }
}

async function libraryZip(): Promise<Buffer> {
  const zip = new JSZip()
  const add = (folder: string, npc: unknown, sprite = true) => {
    zip.file(`Library/${folder}/npc.json`, JSON.stringify(npc))
    if (sprite) zip.file(`Library/${folder}/sprite.png`, sheetPng(96, 160, [200, 80, 60]))
  }
  add('village/hero', entry('hero', 'Hero', { gameplay: defaultGameplay('player'), meta: { displayName: 'Hero', style: 'ink', category: 'hero', tags: ['leader'], description: 'The wandering swordsman.' } }))
  add('village/bandit', entry('bandit', 'Bandit', { gameplay: { ...defaultGameplay('enemy'), hp: 4 } }))
  add('village/companion', entry('companion', 'Companion', { gameplay: { ...defaultGameplay('party'), weaponMode: 'random' } }))
  const broken = entry('not-broken', 'Broken')
  add('village/broken', { ...broken, clips: { ...broken.clips, idle: { ...broken.clips.idle, frames: [{ x: 90, y: 0, w: 24, h: 32 }] } } })
  add('village/ghost', entry('ghost', 'Ghost'), false)
  add('village/twin', entry('twin', 'Twin A'))
  add('forest/twin', entry('twin', 'Twin B'))
  return zip.generateAsync({ type: 'nodebuffer' })
}

async function openStudio(page: Page) {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'NPC plugin', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'NPC library studio' })).toBeVisible()
}

async function importLibrary(page: Page) {
  await page.getByLabel('Import library ZIP').setInputFiles({ name: 'library.zip', mimeType: 'application/zip', buffer: await libraryZip() })
  await expect(page.getByText('Imported 3 of 7 entries.')).toBeVisible()
}

async function decodePixels(page: Page, png: Buffer, points: Array<[number, number]>) {
  return page.evaluate(async ({ data, points }) => {
    const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { width: bitmap.width, height: bitmap.height, pixels: points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)) }
  }, { data: png.toString('base64'), points })
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

// ---------- schema and archive ----------
test('validates frameronin-npc/1 entries strictly and reports every library problem', async () => {
  const good = entry('hero', 'Hero')
  expect(validateNpcEntry(good).issues).toEqual([])
  expect(readNpcEntry(JSON.parse(JSON.stringify(good)))).toEqual(good)
  const bad = { ...good, schema: 'other/1', id: 'Bad ID', extra: true, weapon: { ...withGrip({ id: 'laser', scale: 1, swing: 90, grip: { x: 1, y: 2, angle: 0 }, frames: {} }, 'walk', 4, 1, true, { x: 3 }) },
    gameplay: { ...defaultGameplay('enemy'), attackClip: 'missing', defeat: 'explode' }, clips: { ...good.clips, hit: { fps: 99, loop: 'no', frames: [{ x: 80, y: 0, w: 24, h: 32 }] } } }
  const codes = validateNpcEntry(bad).issues.map(issue => `${issue.code}:${issue.path}`)
  expect(codes).toEqual(expect.arrayContaining(['schema:schema', 'id:id', 'field:$.extra', 'weapon:weapon.id', 'clip:gameplay.attackClip',
    'enum:gameplay.defeat', 'number:clips.hit.fps', 'field:clips.hit.loop', 'region:clips.hit.frames[0]']))
  expect(() => readNpcEntry(bad)).toThrow(/Invalid npc.json/)
  const multiline = { ...good, meta: { ...good.meta, description: 'Line one\nLine two' },
    generation: { source: 'create', prompt: 'Row 1\nRow 2', references: 2, createdAt: '2026-01-01T00:00:00.000Z' } }
  expect(validateNpcEntry(multiline).issues).toEqual([])
  expect(validateNpcEntry({ ...good, dialogue: { lines: ['bad\nline'], voiceLang: 'xx_YY' } }).issues.map(issue => issue.path))
    .toEqual(['dialogue.lines[0]', 'dialogue.voiceLang'])
  const weapon = withGrip({ id: 'iron-sword', scale: 1, swing: 90, grip: { x: 1, y: 2, angle: 0 }, frames: {} }, 'attack', 4, 2, true, { angle: 45 })
  expect(weapon.frames.attack).toEqual([null, null, { x: 1, y: 2, angle: 45 }, null])
  expect(withoutFrameGrip(weapon, 'attack', 2).frames).toEqual({})
  expect(switchRole(defaultGameplay('enemy'), 'party')).toMatchObject({ role: 'party', hp: 6, damage: 1, speed: 2.5 })

  const scanned = await scanNpcLibrary(await zipSource(new Uint8Array(await libraryZip())))
  const byPath = Object.fromEntries(scanned.map(item => [item.path.replace('Library/', ''), item.issues.map(issue => issue.code)]))
  expect(scanned.filter(item => item.record).map(item => item.id).sort()).toEqual(['bandit', 'companion', 'hero'])
  expect(byPath['village/broken/npc.json']).toEqual(expect.arrayContaining(['folder', 'region']))
  expect(byPath['village/ghost/npc.json']).toEqual(['missing-file'])
  expect(byPath['village/twin/npc.json']).toEqual(['duplicate-id'])
  expect(byPath['forest/twin/npc.json']).toEqual(['duplicate-id'])

  const ten = drawTen(['a', 'b'], () => 0.95)
  expect(ten).toHaveLength(10)
  expect(ten.filter(result => result.stars >= 4)).toHaveLength(1)
  expect(new Set(drawTen([...'abcdefghijkl'], () => 0.5).map(result => result.item)).size).toBe(10)
  expect(singlePlayer([{ npc: entry('a', 'A', { gameplay: defaultGameplay('player') }), pack: 'p', sprite: new Blob(), savedAt: 0 },
    { npc: entry('b', 'B', { gameplay: defaultGameplay('player') }), pack: 'p', sprite: new Blob(), savedAt: 0 }]).map(record => record.npc.gameplay.role)).toEqual(['player', 'talker'])
  expect(layoutNpcs(['player', 'enemy', 'enemy', 'merchant'])).toEqual([{ x: 0, z: 4 }, { x: 0, z: -8 }, { x: -3, z: -8 }, { x: 2, z: 0 }])
})

// ---------- create flow ----------
test('creates an NPC with the local agent, keys and slices the sheet, edits role and weapon, and exports a 3D Godot scene', async ({ page }, testInfo) => {
  await openStudio(page)
  await page.getByRole('tab', { name: 'Create NPC' }).click()
  await page.getByLabel('NPC name', { exact: true }).fill('Tea Merchant Lin')
  await page.getByLabel('Character description').fill('Straw hat, wooden backpack of tea bricks')
  await page.getByLabel('Gameplay role').selectOption('merchant')
  const sheet = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 96
    canvas.height = 160
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 96, 160)
    for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++) {
      ctx.fillStyle = ['#c03030', '#3050c0', '#30a0a0', '#a030a0', '#a0a030'][row]
      ctx.fillRect(col * 24 + 8, row * 32 + 6, 8, 22)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
  await page.getByLabel('Reference image 1').setInputFiles({ name: 'front.png', mimeType: 'image/png', buffer: sheet })
  await page.getByRole('button', { name: 'Generate action sheet with local agent' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Image description')).toHaveValue(/Character: Tea Merchant Lin\. Straw hat[\s\S]*Follow the 1 attached reference[\s\S]*exactly 5 rows and 4 columns[\s\S]*Row 4: a melee attack[\s\S]*#00FF00/)
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: sheet }))
  await dialog.getByLabel('Agent', { exact: true }).click()
  await page.getByText('Antigravity', { exact: true }).last().click()
  await dialog.getByLabel('Local connection token').fill('npc-library-fixture-token-1234567890ab')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: /Use in this tool/ }).click()
  await expect(page.getByText('96 × 160 px')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Preview', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Save to library' }).click()

  await expect(page.getByText('Edit Tea Merchant Lin')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open Tea Merchant Lin' })).toBeVisible()
  await page.getByLabel('Dialogue lines (one per line)').fill('Fresh tea from the hills!\nTry the rice cakes.')
  await page.getByLabel('Voice language').selectOption('en-US')
  await page.getByRole('button', { name: 'Add item' }).click()
  await page.getByLabel('Price 3').fill('7')
  await page.getByLabel('Weapon', { exact: true }).selectOption('iron-sword')
  await page.getByRole('img', { name: 'Preview', exact: true }).click({ position: { x: 32 + 10 * 8, y: 18 * 8 } })
  await expect(page.getByLabel('Grip X')).toHaveValue('10.00')
  await expect(page.getByLabel('Grip Y')).toHaveValue('18.00')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Saved to the library')).toBeVisible()

  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Godot 3D project' }).click()
  const file = testInfo.outputPath('npc-3d.zip')
  await (await downloading).saveAs(file)
  const zip = await JSZip.loadAsync(await readFile(file))
  const scene = await zip.file('npcs/tea-merchant-lin/tea-merchant-lin.3d.tscn')!.async('string')
  for (const text of ['type="CharacterBody3D"', 'type="CapsuleShape3D"', 'type="AnimatedSprite3D"', 'billboard = 2', 'alpha_cut = 1', 'texture_filter = 0',
    'id="ShadowMesh"', 'roles/npc_merchant.gd', 'weapons/iron-sword.png', 'weapon_grip = Vector3(-2.0, -10.0, -30.0)',
    '{"name": "Item 3", "price": 7, "heal": 0}', 'dialogue_lines = PackedStringArray("Fresh tea from the hills!", "Try the rice cakes.")', 'voice_lang = "en-US"']) {
    expect(scene).toContain(text)
  }
  expect(await zip.file('project.godot')!.async('string')).toContain('general/text_to_speech=true')
  expect(await zip.file('main.tscn')!.async('string')).toContain('OverviewCamera')
  expect(await zip.file('npc_runtime/npc_hud.gd')!.async('string')).toContain('func open_shop(')
  const npc = readNpcEntry(JSON.parse(await zip.file('npcs/tea-merchant-lin/npc.json')!.async('string')))
  expect(npc.gameplay).toMatchObject({ role: 'merchant', items: [{ name: 'Tea' }, { name: 'Rice cake' }, { name: 'Item 3', price: 7 }] })
  expect(npc.pivot).toEqual({ x: 12, y: 28 })
  expect(npc.clips.attack).toMatchObject({ loop: false, frames: [{ x: 0, y: 96, w: 24, h: 32 }, {}, {}, {}] })
  expect(npc.generation).toMatchObject({ source: 'create', references: 1 })
  const sprite = await decodePixels(page, await zip.file('npcs/tea-merchant-lin/sprite.png')!.async('nodebuffer'), [[0, 0], [10, 10], [10, 110]])
  expect(sprite.pixels).toEqual([[0, 0, 0, 0], [192, 48, 48, 255], [160, 48, 160, 255]])
  const sword = await decodePixels(page, await zip.file('npc_runtime/weapons/iron-sword.png')!.async('nodebuffer'), [[19, 2]])
  expect([sword.width, sword.height, sword.pixels[0][3]]).toEqual([39, 5, 255])

  await page.reload()
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'NPC plugin', exact: true }).click()
  await page.getByRole('button', { name: 'Open Tea Merchant Lin' }).click()
  await expect(page.getByLabel('Dialogue lines (one per line)')).toHaveValue('Fresh tea from the hills!\nTry the rice cakes.')
})

// ---------- library browser ----------
test('imports a library ZIP with per-entry problems, filters cards and exports a 2D Godot project and the library', async ({ page }, testInfo) => {
  await openStudio(page)
  await expect(page.getByText('The library is empty.', { exact: false })).toBeVisible()
  await importLibrary(page)
  await expect(page.getByRole('article', { name: 'Broken', exact: true })).toContainText('Folder does not match <pack>/<id>')
  await expect(page.getByRole('article', { name: 'Broken', exact: true })).toContainText('Frame outside the sprite')
  await expect(page.getByRole('article', { name: 'Ghost', exact: true })).toContainText('Missing texture file')
  await expect(page.getByRole('article', { name: 'Twin B', exact: true })).toContainText('Duplicate NPC ID')
  const openButtons = page.locator('.npc-lib-grid').getByRole('button', { name: /^Open / })
  await expect(openButtons).toHaveCount(3)
  await page.getByLabel('Role filter').selectOption('enemy')
  await expect(openButtons).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Open Bandit' })).toBeVisible()
  await page.getByLabel('Role filter').selectOption('')
  await page.getByLabel('Style filter').selectOption('ink')
  await expect(openButtons).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Open Hero' })).toBeVisible()
  await page.getByLabel('Style filter').selectOption('')
  await page.getByLabel('Search NPCs').fill('LEADER')
  await expect(openButtons).toHaveCount(1)
  await page.getByLabel('Search NPCs').fill('comp')
  await expect(page.getByRole('button', { name: 'Open Companion' })).toBeVisible()
  await expect(openButtons).toHaveCount(1)
  await page.getByLabel('Search NPCs').fill('')
  await page.getByRole('button', { name: 'Select all shown' }).click()
  await page.getByText('2D', { exact: true }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export 3 selected to Godot' }).click()
  const file = testInfo.outputPath('npc-2d.zip')
  await (await downloading).saveAs(file)
  const zip = await JSZip.loadAsync(await readFile(file))
  expect((await zip.file('main.tscn')!.async('string')).match(/instance=ExtResource\("npc_/g)).toHaveLength(3)
  const hero = await zip.file('npcs/hero/hero.2d.tscn')!.async('string')
  for (const text of ['type="CharacterBody2D"', 'motion_mode = 1', 'type="AnimatedSprite2D"', 'texture_filter = 1', 'roles/npc_player.gd', 'coins = 20']) expect(hero).toContain(text)
  const companion = await zip.file('npcs/companion/companion.2d.tscn')!.async('string')
  expect(companion).toContain('weapon_mode = "random"')
  expect(companion.match(/ExtResource\("pool_/g)).toHaveLength(11)
  expect(await zip.file('npcs/bandit/bandit.2d.tscn')!.async('string')).toContain('aggro_radius = 6.0')
  for (const path of ['npc_runtime/npc_body_2d.gd', 'npc_runtime/npc_body_3d.gd', 'npc_runtime/roles/npc_enemy.gd', 'npc_runtime/roles/npc_party.gd',
    'npc_runtime/npc_hud.tscn', 'npc_runtime/weapons/battle-axe.png', 'npcs/hero/hero.frames.tres', 'README.txt']) expect(zip.file(path)).toBeTruthy()

  const libraryDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export library ZIP' }).click()
  const exported = await scanNpcLibrary(await zipSource(new Uint8Array(await readFile(await (await libraryDownload).path()))))
  expect(exported.map(item => [item.path, item.issues.length]).sort()).toEqual([
    ['FrameRonin-NPC-Library/village/bandit/npc.json', 0], ['FrameRonin-NPC-Library/village/companion/npc.json', 0],
    ['FrameRonin-NPC-Library/village/hero/npc.json', 0]])
})

// ---------- gallery ----------
test('draws ten NPCs from the own library with five-star highlight and a spoken voice line', async ({ page }) => {
  await page.addInitScript(() => {
    Math.random = () => 0.05
    const spoken: Array<{ text: string; lang: string }> = []
    Object.assign(window, { __spoken: spoken })
    Object.defineProperty(window, 'speechSynthesis', { configurable: true,
      value: { speak: (utterance: SpeechSynthesisUtterance) => spoken.push({ text: utterance.text, lang: utterance.lang }), cancel: () => undefined } })
  })
  await openStudio(page)
  await importLibrary(page)
  await page.getByRole('tab', { name: 'Gallery' }).click()
  await expect(page.getByRole('img', { name: 'Hero wandering preview' })).toBeVisible()
  await page.getByRole('heading', { name: 'NPC library studio' }).click()
  await page.keyboard.press('m')
  const results = page.getByRole('region', { name: 'Draw results' })
  await expect(results.getByRole('article')).toHaveCount(10)
  await expect(results.locator('.stars-5')).toHaveCount(10)
  await expect(results.getByText('5★ hero')).toHaveCount(10)
  const spoken = await page.evaluate(() => (window as unknown as { __spoken: Array<{ text: string; lang: string }> }).__spoken)
  expect(spoken[0].lang).toBe('zh-CN')
  expect(['Hero greets you.', 'Bandit greets you.', 'Companion greets you.']).toContain(spoken[0].text)
  await page.getByRole('article', { name: 'Bandit', exact: true }).getByRole('button', { name: 'Play voice line' }).click()
  expect((await page.evaluate(() => (window as unknown as { __spoken: Array<{ text: string }> }).__spoken)).at(-1)?.text).toBe('Bandit greets you.')
})

// ---------- Full Action 2000 hand-off ----------
test('registers a Full Action 2000 result with its timed clips into the NPC library', async ({ page }) => {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  await page.getByLabel('Layout', { exact: true }).click()
  await page.getByText('Full Action 2000 (local)', { exact: true }).last().click()
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 37
    canvas.height = 21
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'red'
    ctx.fillRect(11, 3, 9, 8)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  await page.getByLabel('Open result PNG').setInputFiles({ name: 'result.png', mimeType: 'image/png', buffer: png })
  const metadata = { version: 1, image: { width: 37, height: 21 }, pivot: { x: 4, y: 6 }, animations: [{ name: 'special', label: 'Dash', fps: 8, loop: false,
    frames: [{ x: 11, y: 3, width: 9, height: 8, duration: 0.25 }, { x: 1, y: 2, width: 7, height: 6, duration: 0.125 }] }] }
  await page.getByLabel('Import animation-data.json').setInputFiles({ name: 'animation-data.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(metadata)) })
  await page.getByLabel('Library name').fill('Courier')
  await page.getByRole('combobox', { name: 'Role', exact: true }).selectOption('party')
  await page.getByRole('button', { name: 'Register in NPC library' }).click()
  await expect(page.getByText('Saved “Courier” to the NPC library.', { exact: false })).toBeVisible()
  await openStudio(page)
  const card = page.getByRole('article', { name: 'Courier', exact: true })
  await expect(card).toContainText('Party member')
  await expect(card).toContainText('courier')
  await card.getByRole('button', { name: 'Open Courier' }).click()
  await expect(page.getByLabel('Clip', { exact: true })).toHaveValue('special')
  await expect(page.getByLabel('Party weapon')).toHaveValue('assigned')
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download NPC folder ZIP' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await downloading).path()))
  const npc = readNpcEntry(JSON.parse(await zip.file('FrameRonin-NPC-Library/npc2000/courier/npc.json')!.async('string')))
  expect(npc.clips.special).toEqual({ fps: 8, loop: false, frames: [{ x: 11, y: 3, w: 9, h: 8, duration: 0.25 }, { x: 1, y: 2, w: 7, h: 6 }] })
  expect(npc.pivot).toEqual({ x: 4, y: 6 })
  expect(await zip.file('FrameRonin-NPC-Library/npc2000/courier/sprite.png')!.async('nodebuffer')).toEqual(png)
})
