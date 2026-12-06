import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { expect, test, type Page } from '@playwright/test'
import { defaultGameplay, gridClips, guessClipMap, newNpcEntry, npcClipName, switchRole, withGrip, withoutFrameGrip, type NpcEntry } from '../../src/lib/npcLibrary'
import { readNpcEntry, validateNpcEntry } from '../../src/lib/npcLibraryValidate'
import { scanNpcLibrary, skipExisting, zipSource } from '../../src/lib/npcLibraryArchive'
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
  add('village/hero', entry('hero', 'Hero', { gameplay: defaultGameplay('player'), clipMap: { idle: 'walk' }, meta: { displayName: 'Hero', style: 'ink', category: 'hero', tags: ['leader'], description: 'The wandering swordsman.' } }))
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
  const skipped = skipExisting(scanned, new Set(['hero']))
  expect(skipped.find(item => item.id === 'hero')).toMatchObject({ record: null, issues: [{ code: 'exists', detail: 'hero' }] })
  expect(skipped.filter(item => item.record).map(item => item.id).sort()).toEqual(['bandit', 'companion'])

  const ten = drawTen(['a', 'b'], () => 0.95)
  expect(ten).toHaveLength(10)
  expect(ten.filter(result => result.stars >= 4)).toHaveLength(1)
  expect(new Set(drawTen([...'abcdefghijkl'], () => 0.5).map(result => result.item)).size).toBe(10)
  expect(singlePlayer([{ npc: entry('a', 'A', { gameplay: defaultGameplay('player') }), pack: 'p', sprite: new Blob(), savedAt: 0 },
    { npc: entry('b', 'B', { gameplay: defaultGameplay('player') }), pack: 'p', sprite: new Blob(), savedAt: 0 }]).map(record => record.npc.gameplay.role)).toEqual(['player', 'talker'])
  expect(layoutNpcs(['player', 'enemy', 'enemy', 'merchant'])).toEqual([{ x: 0, z: 4 }, { x: 0, z: -8 }, { x: -3, z: -8 }, { x: 2, z: 0 }])
})

test('rejects prototype keys, maps clips to gameplay actions and keeps hostile entries from aborting a scan', async () => {
  const good = entry('hero', 'Hero')
  const proto = { ...good, weapon: { id: 'iron-sword', scale: 1, swing: 90, grip: { x: 1, y: 2, angle: 0 }, frames: { toString: [], constructor: [] } },
    gameplay: { ...defaultGameplay('enemy'), attackClip: 'constructor' } }
  expect(validateNpcEntry(proto).issues.map(issue => `${issue.code}:${issue.path}`))
    .toEqual(expect.arrayContaining(['clip:weapon.frames.toString', 'clip:weapon.frames.constructor', 'clip:gameplay.attackClip']))

  const mapped = { ...good, clips: { stand: good.clips.idle, dash: good.clips.run }, clipMap: { idle: 'stand', run: 'dash' } }
  expect(validateNpcEntry(mapped).issues).toEqual([])
  expect(readNpcEntry(JSON.parse(JSON.stringify(mapped)))).toEqual(mapped)
  expect(validateNpcEntry({ ...mapped, clipMap: { jump: 'stand', walk: 'missing' } }).issues.map(issue => `${issue.code}:${issue.path}`))
    .toEqual(['field:clipMap.jump', 'clip:clipMap.walk'])
  expect(npcClipName('奔跑 · 朝左', 'clip_1')).toBe('奔跑_朝左')
  expect(npcClipName(' · ', 'clip_2')).toBe('clip_2')
  expect(guessClipMap(['待机', '攻击', '奔跑_朝下', '奔跑_朝左', '行走_朝下', '行走_朝左', '受伤', '站立_朝下']))
    .toEqual({ idle: '待机', walk: '行走_朝左', run: '奔跑_朝左', attack: '攻击', hit: '受伤' })
  expect(guessClipMap(['idle', 'walk_east', 'Run_West', 'white', 'row_1'])).toEqual({ walk: 'walk_east', run: 'Run_West' })

  const hostile = new JSZip()
  const put = (id: string, npc: unknown, sprite: Buffer) => {
    hostile.file(`Lib/p/${id}/npc.json`, JSON.stringify(npc))
    hostile.file(`Lib/p/${id}/sprite.png`, sprite, { compression: 'DEFLATE' })
  }
  put('ok', entry('ok', 'Ok'), sheetPng(96, 160, [1, 2, 3]))
  put('corrupt', entry('corrupt', 'Corrupt'), Buffer.alloc(4096, 7))
  put('huge', entry('huge', 'Huge'), Buffer.alloc(33 * 1024 * 1024))
  put('proto', { ...entry('proto', 'Proto'), weapon: proto.weapon }, sheetPng(96, 160, [1, 2, 3]))
  const bytes = await hostile.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  // Break the deflate stream of corrupt/sprite.png right after its local file header.
  const name = bytes.indexOf('Lib/p/corrupt/sprite.png')
  const data = name + bytes.readUInt16LE(name - 4) + bytes.readUInt16LE(name - 2)
  bytes.fill(0xff, data, data + 8)
  const scanned = await scanNpcLibrary(await zipSource(new Uint8Array(bytes)))
  expect(Object.fromEntries(scanned.map(item => [item.id, item.issues.map(issue => issue.code)])))
    .toEqual({ ok: [], corrupt: ['png'], huge: ['size'], proto: ['clip', 'clip'] })
  expect(scanned.filter(item => item.record).map(item => item.id)).toEqual(['ok'])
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
  // An unsaved generated sheet and the form survive a look at the other tabs.
  await page.getByRole('tab', { name: 'Library', exact: true }).click()
  await page.getByRole('tab', { name: 'Gallery', exact: true }).click()
  await page.getByRole('tab', { name: 'Create NPC', exact: true }).click()
  await expect(page.getByText('96 × 160 px')).toBeVisible()
  await expect(page.getByLabel('NPC name', { exact: true })).toHaveValue('Tea Merchant Lin')
  await expect(page.getByRole('img', { name: 'Preview', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Save to library' }).click()

  await expect(page.getByText('Edit Tea Merchant Lin')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open Tea Merchant Lin' })).toBeVisible()
  // Saving starts the next NPC from an empty form; the open editor stays put.
  await page.getByRole('tab', { name: 'Create NPC', exact: true }).click()
  await expect(page.getByLabel('NPC name', { exact: true })).toHaveValue('')
  await expect(page.getByText('96 × 160 px')).toHaveCount(0)
  await page.getByRole('tab', { name: 'Library', exact: true }).click()
  await expect(page.getByText('Edit Tea Merchant Lin')).toBeVisible()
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

  await page.goto('/') // refresh keeps the open tool, so start again from home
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
  for (const text of ['type="CharacterBody2D"', 'motion_mode = 1', 'type="AnimatedSprite2D"', 'texture_filter = 1', 'roles/npc_player.gd', 'coins = 20', 'clip_map = {"idle": "walk"}']) expect(hero).toContain(text)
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

  // Re-importing keeps the NPCs already in the library unless replacing is chosen.
  const reimport = async () => page.getByLabel('Import library ZIP').setInputFiles({ name: 'library.zip', mimeType: 'application/zip', buffer: await libraryZip() })
  await reimport()
  await expect(page.getByText('Imported 0 of 7 entries.')).toBeVisible()
  await expect(page.locator('.npc-lib-card.has-issues').filter({ hasText: 'Already in your library (skipped)' })).toHaveCount(3)
  await page.getByText('Replace NPCs already in the library').click()
  await reimport()
  await expect(page.getByText('Imported 3 of 7 entries.')).toBeVisible()
  await expect(openButtons).toHaveCount(3)
})

// ---------- exported levels in Godot (set FRAMERONIN_GODOT to a Godot 4 console binary) ----------
const GODOT = process.env.FRAMERONIN_GODOT ?? ''
const GODOT_TIMEOUT_MS = 120_000

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

async function extractZip(zip: JSZip, dir: string): Promise<void> {
  for (const file of Object.values(zip.files)) {
    if (file.dir) continue
    const target = join(dir, file.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
}

test('runs the exported 2D and 3D demo levels headless with one HUD that resets on reload', async ({ page }, testInfo) => {
  test.skip(!GODOT || !existsSync(GODOT), 'Set FRAMERONIN_GODOT to a Godot 4 console binary')
  test.setTimeout(6 * GODOT_TIMEOUT_MS)
  await openStudio(page)
  await importLibrary(page)
  await page.getByRole('button', { name: 'Select all shown' }).click()
  for (const dimension of ['2D', '3D']) {
    await page.getByText(dimension, { exact: true }).click()
    const downloading = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export 3 selected to Godot' }).click()
    const dir = testInfo.outputPath(`godot-${dimension}`)
    await extractZip(await JSZip.loadAsync(await readFile(await (await downloading).path())), dir)
    await copyFile('tests/fixtures/godot/npc_hud_smoke.gd', join(dir, 'npc_hud_smoke.gd'))
    const imported = await runGodot(['--headless', '--path', dir, '--import'])
    expect(imported.code, imported.output).toBe(0)
    const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://npc_hud_smoke.gd'])
    expect(smoke.output, `${dimension}: ${smoke.output}`).toContain('NPC HUD smoke: OK')
    expect(smoke.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
    expect(smoke.code, smoke.output).toBe(0)
  }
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
    frames: [{ x: 11, y: 3, width: 9, height: 8, duration: 0.25 }, { x: 1, y: 2, width: 7, height: 6, duration: 0.125 }] },
  { name: '奔跑 · 朝左', label: 'Run left', fps: 8, loop: true, frames: [{ x: 1, y: 2, width: 7, height: 6, duration: 0.125 }] }] }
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
  await expect(page.getByLabel('Clip for Run')).toHaveValue('奔跑_朝左')
  const godot = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Godot 2D project' }).click()
  const project = await JSZip.loadAsync(await readFile(await (await godot).path()))
  expect(await project.file('npcs/courier/courier.2d.tscn')!.async('string')).toContain('clip_map = {"run": "奔跑_朝左"}')
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download NPC folder ZIP' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await downloading).path()))
  const npc = readNpcEntry(JSON.parse(await zip.file('FrameRonin-NPC-Library/npc2000/courier/npc.json')!.async('string')))
  expect(Object.keys(npc.clips)).toEqual(['special', '奔跑_朝左'])
  expect(npc.clipMap).toEqual({ run: '奔跑_朝左' })
  expect(npc.clips.special).toEqual({ fps: 8, loop: false, frames: [{ x: 11, y: 3, w: 9, h: 8, duration: 0.25 }, { x: 1, y: 2, w: 7, h: 6 }] })
  expect(npc.pivot).toEqual({ x: 4, y: 6 })
  expect(await zip.file('FrameRonin-NPC-Library/npc2000/courier/sprite.png')!.async('nodebuffer')).toEqual(png)
})

// ---------- HD-2D Character Sheets hand-off (Godot export panel without a preview) ----------
test('registers a standard HD-2D Character Sheets result with its rows mapped to gameplay actions', async ({ page }) => {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Character Sheets', exact: true }).click()
  const select = async (label: string, option: string) => {
    await page.getByLabel(label, { exact: true }).click()
    await page.getByText(option, { exact: true }).last().click()
  }
  await select('Layout', 'Multiple actions')
  await select('Facing', 'East')
  await page.getByLabel('Frames per row').fill('2')
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#3050c0'
    for (let row = 0; row < 4; row++) for (let column = 0; column < 2; column++) ctx.fillRect(column * 8 + 2, row * 8 + 1, 4, 7)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
  const chooseFile = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Choose reference image/ }).click()
  await (await chooseFile).setFiles({ name: 'hero.png', mimeType: 'image/png', buffer: png })
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate-with-reference', route => route.fulfill({ contentType: 'image/png', body: png }))
  await page.getByRole('button', { name: 'Generate sheet', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Generate sheet' })
  await select('Agent', 'Antigravity')
  await dialog.getByLabel('Local connection token').fill('npc-library-fixture-token-1234567890ab')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: /Use in this tool/ }).click()
  await expect(dialog).toBeHidden()

  await page.getByLabel('Library name').fill('Sheet Guard')
  await page.getByRole('combobox', { name: 'Role', exact: true }).selectOption('enemy')
  await page.getByRole('button', { name: 'Register in NPC library' }).click()
  await expect(page.getByText('Saved “Sheet Guard” to the NPC library.', { exact: false })).toBeVisible()
  await openStudio(page)
  const card = page.getByRole('article', { name: 'Sheet Guard', exact: true })
  await expect(card).toContainText('Enemy')
  await card.getByRole('button', { name: 'Open Sheet Guard' }).click()
  await expect(page.getByLabel('Clip', { exact: true })).toHaveValue('idle_east')
  for (const [action, clip] of [['Idle', 'idle_east'], ['Walk', 'walk_east'], ['Run', 'run_east'], ['Attack', 'attack_east'], ['Hit', '']]) {
    await expect(page.getByLabel(`Clip for ${action}`)).toHaveValue(clip)
  }
  await expect(page.getByText('Fix these problems before saving')).toHaveCount(0)
})

// ---------- large libraries ----------
test('pages a large library 48 cards at a time and returns to the first page when filters change', async ({ page }) => {
  const zip = new JSZip()
  const sprite = sheetPng(96, 160, [90, 120, 200])
  for (let n = 1; n <= 50; n++) {
    const id = `villager-${String(n).padStart(2, '0')}`
    zip.file(`Library/town/${id}/npc.json`, JSON.stringify(entry(id, `Villager ${n}`)))
    zip.file(`Library/town/${id}/sprite.png`, sprite)
  }
  await openStudio(page)
  await page.getByLabel('Import library ZIP').setInputFiles({ name: 'town.zip', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }) })
  await expect(page.getByText('Imported 50 of 50 entries.')).toBeVisible()
  const openButtons = page.locator('.npc-lib-grid').getByRole('button', { name: /^Open / })
  await expect(openButtons).toHaveCount(48)
  await page.getByRole('navigation', { name: 'Library', exact: true }).getByTitle('2', { exact: true }).click()
  await expect(openButtons).toHaveCount(2)
  await page.getByLabel('Search NPCs').fill('villager')
  await expect(openButtons).toHaveCount(48)
})

// ---------- publisher Lite inspector ----------
test('inspects a local Lite project ZIP and exports one sheet row as a playable project', async ({ page }) => {
  await openStudio(page)
  await page.getByRole('tab', { name: 'Publisher Lite plugin', exact: true }).click()
  const lite = new JSZip()
  lite.file('Lite/project.godot', 'config_version=5\n[application]\nconfig/name="Lite Fixture"\nconfig/features=PackedStringArray("4.5", "GL Compatibility")\n')
  lite.file('Lite/addons/npc_library_tool/plugin.cfg', '[plugin]\nname="NPC Library Tool"\nversion="1.2"\n')
  lite.file('Lite/rpgmaker.tscn', '[gd_scene format=3]\n')
  lite.file('Lite/characters/rpgmaker/hero/sprite.png', sheetPng(72, 128, [10, 20, 30]))
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open local ZIP', exact: true }).click()
  await (await chooser).setFiles({ name: 'lite.zip', mimeType: 'application/zip', buffer: await lite.generateAsync({ type: 'nodebuffer' }) })
  await expect(page.getByText('Lite Fixture · Godot 4.5 · NPC plugin 1.2')).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: 'Columns' })).toHaveValue('3')
  await expect(page.getByRole('spinbutton', { name: 'Rows' })).toHaveValue('4')
  await expect(page.getByRole('img', { name: 'Animated sprite preview' })).toBeVisible()
  await page.getByRole('spinbutton', { name: 'Animation row' }).fill('2')
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export playable Godot project' }).click()
  const zip = await JSZip.loadAsync(await readFile(await (await downloading).path()))
  expect(await zip.file('Preview.tscn')!.async('string')).toContain('region = Rect2(0, 32, 24, 32)')
})

test('opens a standalone publisher add-on without a demo project', async ({ page }) => {
  const zip = new JSZip()
  zip.file('addons/npc_plus/plugin.cfg', '[plugin]\nname="Fixture NPC Plus"\nversion="2.0"\n')
  zip.file('addons/npc_plus/actors/merchant.png', sheetPng(48, 64, [22, 33, 44]))
  await openStudio(page)
  await page.getByRole('tab', { name: 'Publisher Lite plugin', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open local ZIP' }).click()
  await (await chooser).setFiles({ name: 'npc-plus.zip', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }) })
  await expect(page.getByText('Fixture NPC Plus · Godot — · NPC plugin 2.0')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Animated sprite preview' })).toBeVisible()
})
