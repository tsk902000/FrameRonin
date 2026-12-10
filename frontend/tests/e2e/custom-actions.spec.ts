import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import JSZip from 'jszip'
import { expect, test, type Download, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
})

/** A fake generated sheet: flat green background with one coloured body per used cell. */
async function sheet(page: Page, columns: number, frames: number[], cell = 100) {
  return Buffer.from(await page.evaluate(({ columns, frames, cell }) => {
    const canvas = document.createElement('canvas')
    canvas.width = columns * cell
    canvas.height = frames.length * cell
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    frames.forEach((count, row) => {
      for (let col = 0; col < count; col++) {
        ctx.fillStyle = `rgb(${120 + row * 40}, ${30 + col * 10}, 40)`
        ctx.fillRect(col * cell + cell * 0.3, row * cell + cell * 0.25, cell * 0.4, cell * 0.65)
      }
    })
    return canvas.toDataURL('image/png').split(',')[1]
  }, { columns, frames, cell }), 'base64')
}

/**
 * A generated sheet in the wrapped layout a job asks for: line `i` holds `count` frames of action `action`, starting
 * at frame `start`. Each frame is coloured by its action and frame so the assembled atlas shows where it landed.
 */
async function wrappedSheet(page: Page, columns: number, lines: { action: number; start: number; count: number }[], cell = 100) {
  return Buffer.from(await page.evaluate(({ columns, lines, cell }) => {
    const canvas = document.createElement('canvas')
    canvas.width = columns * cell
    canvas.height = lines.length * cell
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    lines.forEach((line, row) => {
      for (let k = 0; k < line.count; k++) {
        ctx.fillStyle = `rgb(${120 + line.action * 40}, ${30 + (line.start + k) * 10}, 40)`
        ctx.fillRect(k * cell + cell * 0.3, row * cell + cell * 0.25, cell * 0.4, cell * 0.65)
      }
    })
    return canvas.toDataURL('image/png').split(',')[1]
  }, { columns, lines, cell }), 'base64')
}

const catalogue = (page: Page) => page.locator('.ant-drawer').filter({ hasText: 'Action selection' })

/** Opens the action catalogue drawer (tiles and favourites); the steps beside it stay usable. */
async function browse(page: Page) {
  await page.getByRole('button', { name: 'Browse all actions' }).click()
  await expect(catalogue(page).locator('.ca-grid')).toBeVisible()
}

async function closeBrowse(page: Page) {
  await catalogue(page).getByRole('button', { name: 'Close' }).click()
  await expect(catalogue(page).locator('.ca-grid')).toBeHidden()
}

async function unzip(download: Promise<Download>) {
  return JSZip.loadAsync(await readFile((await (await download).path())!))
}

async function pixels(page: Page, png: Buffer, points: [number, number][]) {
  return page.evaluate(async ({ data, points }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { size: [bitmap.width, bitmap.height], values: points.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)) }
  }, { data: png.toString('base64'), points })
}

async function opaqueCount(page: Page, png: Buffer, rect: [number, number, number, number]) {
  return page.evaluate(async ({ data, rect }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const image = ctx.getImageData(...rect).data
    let count = 0
    for (let i = 3; i < image.length; i += 4) if (image[i]) count++
    return count
  }, { data: png.toString('base64'), rect })
}

function blur(page: Page) {
  return page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
}

function download(page: Page, button: string) {
  return Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]).then(([file]) => file)
}

async function readManifest(zip: JSZip) {
  return JSON.parse(await zip.file('actions.json')!.async('text'))
}

/** Every file that actions.json points at must exist in the same archive. */
async function expectManifestFiles(zip: JSZip) {
  const manifest = await readManifest(zip)
  const paths: string[] = [manifest.image.file, ...manifest.layers, ...Object.values<string>(manifest.weapons ?? {}),
    ...(manifest.maxPlusOne ? [manifest.maxPlusOne.file] : [])]
  for (const path of paths) expect(zip.file(path), path).not.toBeNull()
  return manifest
}

/** Reads every stored recent result straight from IndexedDB, optionally patching each record first. */
function recentRecords(page: Page, patch?: Record<string, unknown>) {
  return page.evaluate(patch => new Promise<{ name: string; fps: number }[]>((resolve, reject) => {
    const request = indexedDB.open('spritebook-custom-actions', 1)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('results', patch ? 'readwrite' : 'readonly')
      const store = tx.objectStore('results')
      const all = store.getAll()
      all.onsuccess = () => { if (patch) all.result.forEach(item => store.put({ ...item, ...patch })) }
      tx.oncomplete = () => { db.close(); resolve(all.result.map(item => ({ name: item.name, fps: item.fps }))) }
      tx.onerror = () => reject(tx.error)
    }
  }), patch)
}

test('catalogue search, per-action frames, Max+1 coverage, favourites and selection JSON', async ({ page }) => {
  await page.goto('/api-image/custom')
  await expect(page.getByRole('heading', { name: 'One Image Custom' })).toBeVisible()
  await browse(page)
  await expect(page.locator('.ca-tile')).toHaveCount(116)
  await page.getByText('Bow', { exact: true }).first().click()
  await expect(page.locator('.ca-tile')).toHaveCount(7)
  await page.getByText('All', { exact: true }).first().click()
  await page.getByLabel('Search actions').fill('slash')
  await expect(page.getByRole('button', { name: 'Sword slash', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Idle · down', exact: true })).toHaveCount(0)
  await page.getByLabel('Search actions').fill('')
  for (const name of ['Idle · down', 'Sword slash', 'Sword thrust']) await page.getByRole('button', { name, exact: true }).click()
  await page.getByLabel('Frames for Sword slash').fill('4')
  await page.getByLabel('Frames for Sword slash').blur()
  const status = page.getByRole('status').filter({ hasText: 'actions selected' })
  await expect(status).toHaveText('3 actions selected · 15 frames')
  await page.getByLabel('Include One Image Max+1 (384×832 basic set)').check()
  await expect(status).toHaveText('2 actions selected · 9 frames')
  await expect(page.getByRole('button', { name: 'Idle · down', exact: true })).toBeDisabled()
  await page.getByLabel('Include One Image Max+1 (384×832 basic set)').uncheck()

  await page.getByLabel('Favorite name').fill('Swordsman')
  await page.getByRole('button', { name: 'Save selection as favorite' }).click()
  const exported = await download(page, 'Export selection JSON')
  const json = JSON.parse(await readFile((await exported.path())!, 'utf8'))
  expect(json).toMatchObject({ format: 'spritebook-custom-action-selection', version: 1 })
  expect(json.choices.map((choice: { id: string; frames: number }) => [choice.id, choice.frames])).toEqual([['a001', 6], ['a102', 4], ['a104', 5]])

  await page.reload()
  await expect(status).toHaveText('0 actions selected · 0 frames')
  await browse(page)
  await page.getByRole('button', { name: /^Swordsman · 3 actions$/ }).click()
  await expect(status).toHaveText('3 actions selected · 15 frames')
  await page.getByRole('button', { name: 'Clear selection' }).click()
  const withUnknown = { ...json, choices: [...json.choices.slice(1), { id: 'a999', frames: 3 }] }
  await page.getByLabel('Import action JSON').setInputFiles({ name: 'selection.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(withUnknown)) })
  await expect(page.getByText('Imported 2 actions; skipped 1 unknown actions.')).toBeVisible()
  await expect(status).toHaveText('2 actions selected · 9 frames')
  await page.getByLabel('Import action JSON').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"other"}') })
  await expect(page.getByText('Choose an action selection JSON exported by SpriteBook.')).toBeVisible()

  await page.evaluate(() => localStorage.setItem('spritebook-custom-action-favorites', JSON.stringify(Array.from({ length: 50 }, (_, i) =>
    ({ id: 'f' + i, name: 'Set ' + i, createdAt: i, choices: [{ id: 'a001', frames: 6 }] })))))
  await page.reload()
  await browse(page)
  await page.getByRole('button', { name: 'Sword slash', exact: true }).click()
  await page.getByLabel('Favorite name').fill('Fifty-one')
  await page.getByRole('button', { name: 'Save selection as favorite' }).click()
  await expect(page.getByText('You can keep up to 50 favorites. Delete one first.')).toBeVisible()
  await page.getByRole('button', { name: 'Delete favorite Set 0' }).click()
  await page.getByRole('button', { name: 'Save selection as favorite' }).click()
  await expect(page.getByRole('button', { name: /^Fifty-one · 1 actions$/ })).toBeVisible()

  const ids = await page.locator('.ca-tile').evaluateAll(tiles => tiles.map(tile => (tile as HTMLElement).dataset.actionId!))
  expect(ids).toHaveLength(116)
  const many = { format: 'spritebook-custom-action-selection', version: 1, choices: ids.slice(0, 70).map(id => ({ id })) }
  await page.getByLabel('Import action JSON').setInputFiles({ name: 'many.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(many)) })
  await expect(page.getByText('Imported 64 actions.')).toBeVisible()
  await expect(page.getByText('A task can hold up to 64 actions, so the last 6 in catalogue order were left out.')).toBeVisible()
  await expect(status).toHaveText(/^64 actions selected · \d+ frames$/)
  await page.evaluate(choices => localStorage.setItem('spritebook-custom-action-favorites',
    JSON.stringify([{ id: 'big', name: 'Big', createdAt: 1, choices }])), many.choices)
  await page.reload()
  await browse(page)
  await page.getByRole('button', { name: /^Big · 64 actions$/ }).click()
  await expect(status).toHaveText(/^64 actions selected · \d+ frames$/)
})

test('local agent generates a combined sheet, composites weapon layers and exports Godot projects', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await page.goto('/api-image/custom')
  await browse(page)
  for (const name of ['Idle · down', 'Sword slash', 'Draw and shoot']) await page.getByRole('button', { name, exact: true }).click()
  await closeBrowse(page)
  // A line break in the description must not reach the result name or Godot's config/name.
  await page.getByLabel('Character description').fill('red-haired\nswordswoman')
  await blur(page)
  await page.keyboard.press('w')
  await expect(page.getByRole('switch', { name: 'Weapon mode (W)' })).toBeChecked()
  await page.getByText('Advanced settings', { exact: true }).click()
  await page.getByLabel('Actions per batch').fill('2')
  await page.getByLabel('Actions per batch').blur()
  await expect(page.getByText('18 frames in 2 batches')).toBeVisible()

  const bodies: string[] = []
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    const body = route.request().postDataBuffer()!.toString('latin1')
    bodies.push(body)
    // Two 6-frame actions wrap into a 4×4 grid; one 6-frame action into 3×2. The model answers in that layout.
    const image = body.includes('4 columns and 4 rows')
      ? await wrappedSheet(page, 4, [{ action: 0, start: 0, count: 4 }, { action: 0, start: 4, count: 2 }, { action: 1, start: 0, count: 4 }, { action: 1, start: 4, count: 2 }])
      : await wrappedSheet(page, 3, [{ action: 2, start: 0, count: 3 }, { action: 2, start: 3, count: 3 }])
    await route.fulfill({ contentType: 'image/png', body: image })
  })
  await page.getByLabel('Local connection token').fill('fixture-token')
  await page.getByRole('button', { name: 'Generate 3 actions in 2 batches' }).click()
  await expect(page.getByRole('heading', { name: 'Result · red-haired swordswoman' })).toBeVisible()
  expect(await page.locator('#ca-result').textContent()).toBe('Result · red-haired swordswoman')
  expect(bodies).toHaveLength(2)
  expect(bodies[0]).toContain('filename="pose-guide-4x4.png"')
  expect(bodies[0]).toContain('A long action continues on the next row')
  expect(bodies[0]).toContain('Draw every frame with empty hands')
  expect(bodies[0]).toContain('Row 2 ')
  expect(bodies[1]).toContain('Draw and shoot')

  await expect(page.getByTestId('ca-weapon-label')).toHaveText('No weapon')
  // A weapon change made with the keyboard redraws the composite, so it drops a hand edit of the old one.
  await page.getByRole('button', { name: 'Edit image' }).click()
  const editor = page.getByRole('dialog', { name: 'Edit generated result' })
  await expect(editor.getByTestId('fine-editor-canvas')).toBeVisible()
  await editor.getByRole('button', { name: 'Save to result' }).click()
  await expect(editor).toBeHidden()
  await expect(page.getByText('Composite edited')).toBeVisible()
  await blur(page)
  await page.keyboard.press(']')
  await expect(page.getByTestId('ca-weapon-label')).toHaveText('Plain · Wood · Sword · SWD-WN1')
  await expect(page.getByText('Composite edited')).toHaveCount(0)
  await page.keyboard.press('[')
  await expect(page.getByTestId('ca-weapon-label')).toHaveText('No weapon')
  await page.getByLabel('Action', { exact: true }).click()
  await page.locator('.ant-select-item-option[title="Sword slash"]').click()
  await expect(page.getByTestId('ca-weapon-label')).toHaveText('Plain · Iron · Sword · SWD-IN1')
  await page.getByLabel('Element', { exact: true }).click()
  await page.locator('.ant-select-item-option[title="Fire"]').click()
  await expect(page.getByTestId('ca-weapon-label')).toHaveText('Fire · Iron · Sword · SWD-IF1')

  const sequence = await unzip(download(page, 'Download PNG sequence'))
  for (const name of ['composite.png', 'layers/character_back.png', 'layers/weapon.png', 'layers/character_front.png', 'actions/01-idle_down.png', 'actions/02-sword_slash.png', 'actions/03-draw_and_shoot.png', 'actions.json', 'weapons.json'])
    expect(sequence.file(name), name).not.toBeNull()
  const manifest = await expectManifestFiles(sequence)
  expect(manifest).toMatchObject({ cell: 96, pivot: { x: 48, y: 88 }, image: { width: 576, height: 288 } })
  expect(manifest.layers).toEqual(['layers/character_back.png', 'layers/weapon.png', 'layers/character_front.png'])
  expect(manifest.actions.map((action: { name: string; weapon: string | null }) => [action.name, action.weapon]))
    .toEqual([['idle_down', null], ['sword_slash', 'sword-iron-fire-1'], ['draw_and_shoot', 'bow-iron-none-1']])
  const back = await sequence.file('layers/character_back.png')!.async('nodebuffer')
  const keyed = await pixels(page, back, [[2, 2], [48, 50], [96 + 48, 96 + 50]])
  expect(keyed.size).toEqual([576, 288])
  expect(keyed.values[0][3]).toBe(0)
  expect(keyed.values[1]).toEqual([120, 30, 40, 255])
  expect(keyed.values[2][0]).toBe(160)
  const weapon = await sequence.file('layers/weapon.png')!.async('nodebuffer')
  expect(await opaqueCount(page, weapon, [0, 0, 576, 96])).toBe(0)
  expect(await opaqueCount(page, weapon, [0, 96, 576, 96])).toBeGreaterThan(200)
  expect(await opaqueCount(page, weapon, [0, 192, 576, 96])).toBeGreaterThan(100)
  const row = await pixels(page, await sequence.file('actions/02-sword_slash.png')!.async('nodebuffer'), [[0, 0]])
  expect(row.size).toEqual([576, 96])

  const layeredDownload = download(page, 'Download Godot layered project')
  const layered = await unzip(layeredDownload)
  const project = await layered.file('project.godot')!.async('text')
  expect(project).toContain('config/name="SpriteBook red-haired swordswoman"')
  expect(project).not.toMatch(/^config\/name=.*\\n/m)
  expect(project).toContain('run/main_scene="res://preview.tscn"')
  const layeredManifest = await expectManifestFiles(layered)
  expect(layeredManifest.layers).toEqual(['layers/character_back.png', 'layers/character_front.png'])
  expect(layeredManifest.weapons).toMatchObject({ 'sword-iron-fire-1': 'weapons/sword-iron-fire-1.png', 'bow-iron-none-1': 'weapons/bow-iron-none-1.png' })
  expect(project).toMatch(/skill_1=\{[\s\S]*?"physical_keycode":74/)
  expect(project).toMatch(/sprint=\{[\s\S]*?"physical_keycode":4194325/)
  const scene = await layered.file('character.tscn')!.async('text')
  expect(scene.match(/type="AnimatedSprite2D"/g)).toHaveLength(3)
  expect(scene).toContain('[node name="Weapon" type="AnimatedSprite2D" parent="."]')
  expect(await layered.file('frames/character_back.tres')!.async('text')).toContain('"name": &"sword_slash"')
  expect(layered.file('weapons/sword-iron-fire-1.png')).not.toBeNull()
  expect(layered.file('weapons/bow-iron-none-1.png')).not.toBeNull()
  const data = await layered.file('game_data.gd')!.async('text')
  expect(data).toContain('const ACTION_WEAPON := {"sword_slash":"sword","draw_and_shoot":"bow"}')
  expect(data).toMatch(/const SKILLS := \[\["Skills","sword_slash","Sword slash","left"\]/)
  expect(await layered.file('controls.tscn')!.async('text')).toContain('type="CharacterBody2D"')

  const compositeDownload = download(page, 'Download Godot composite project')
  const composite = await unzip(compositeDownload)
  expect(await composite.file('project.godot')!.async('text')).toContain('run/main_scene="res://controls.tscn"')
  expect(composite.file('character.png')).not.toBeNull()
  expect((await expectManifestFiles(composite)).layers).toEqual([])
  expect(await composite.file('game_data.gd')!.async('text')).toContain('"idle_down":["Skills","idle_down","down"]')
  const outDir = process.env.CUSTOM_ACTIONS_GODOT_OUT
  if (outDir) {
    await mkdir(outDir, { recursive: true })
    await copyFile((await (await layeredDownload).path())!, join(outDir, 'layered.zip'))
    await copyFile((await (await compositeDownload).path())!, join(outDir, 'composite.zip'))
  }
  await page.locator('.ca-player').screenshot({ path: testInfo.outputPath('player.png') })

  const solid = async (width: number, height: number) => Buffer.from(await page.evaluate(({ width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, width, height)
    return canvas.toDataURL('image/png').split(',')[1]
  }, { width, height }), 'base64')
  await page.getByLabel('Import edited PNG').setInputFiles({ name: 'small.png', mimeType: 'image/png', buffer: await solid(10, 10) })
  await expect(page.getByText('Keep the original canvas size (576×288).')).toBeVisible()
  await page.getByLabel('Import edited PNG').setInputFiles({ name: 'edited.png', mimeType: 'image/png', buffer: await solid(576, 288) })
  await expect(page.getByRole('button', { name: /Download character layer · 576×288/ })).toBeVisible()
  const edited = await unzip(download(page, 'Download PNG sequence'))
  const editedBack = await pixels(page, await edited.file('layers/character_back.png')!.async('nodebuffer'), [[2, 2]])
  expect(editedBack.values[0]).toEqual([255, 0, 0, 255])
  await page.getByRole('button', { name: 'Save to recent results' }).click()
  await expect(page.getByText('Saved to recent results')).toBeVisible()

  // Later edits are saved without pressing the button.
  await page.getByLabel('FPS', { exact: true }).fill('12')
  await blur(page)
  await expect.poll(async () => (await recentRecords(page)).map(item => item.fps)).toEqual([12])
  // Results stored before names were cleaned may still hold a line break.
  await recentRecords(page, { name: 'red-haired\nswordswoman' })

  await page.reload()
  await expect(page.getByRole('button', { name: 'Open', exact: true })).toHaveCount(1)
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Result · red-haired swordswoman' })).toBeVisible()
  expect(await page.locator('#ca-result').textContent()).toBe('Result · red-haired swordswoman')
  const reopened = await unzip(download(page, 'Download PNG sequence'))
  expect((await pixels(page, await reopened.file('layers/character_back.png')!.async('nodebuffer'), [[2, 2]])).values[0]).toEqual([255, 0, 0, 255])
  const reopenedManifest = await readManifest(reopened)
  expect(reopenedManifest.actions[1].weapon).toBe('sword-iron-fire-1')
  expect(reopenedManifest.fps).toBe(12)
  const reopenedGodot = await unzip(download(page, 'Download Godot composite project'))
  expect(await reopenedGodot.file('project.godot')!.async('text')).toContain('config/name="SpriteBook red-haired swordswoman"')
})

test('dialog generation, imported Max+1 sheet and automatic reference compression', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/api-image/custom')
  await browse(page)
  await page.getByRole('button', { name: 'Sword thrust', exact: true }).click()
  await closeBrowse(page)
  await page.getByLabel('Include One Image Max+1 (384×832 basic set)').check()
  const noise = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 700
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(700, 700)
    let seed = 12345
    for (let i = 0; i < image.data.length; i++) {
      seed = (seed * 1103515245 + 12345) >>> 0
      image.data[i] = i % 4 === 3 ? 255 : seed >>> 24
    }
    ctx.putImageData(image, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
  expect(noise.length).toBeGreaterThan(300 * 1024)
  await page.getByLabel('Appearance reference').setInputFiles({ name: 'hero.png', mimeType: 'image/png', buffer: noise })
  await expect(page.getByText(/Reference compressed to \d+ KB/)).toBeVisible()

  const max = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 832
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 384, 832)
    ctx.fillStyle = '#3050a0'
    for (let y = 0; y < 13; y++) for (let x = 0; x < 6; x++) ctx.fillRect(x * 64 + 24, y * 64 + 16, 16, 44)
    return canvas.toDataURL('image/png').split(',')[1]
  }), 'base64')
  await page.getByLabel('Import Max+1 PNG').setInputFiles({ name: 'max.png', mimeType: 'image/png', buffer: max })
  await expect(page.locator('.ca-job[data-status="done"]')).toHaveCount(1)

  await page.locator('.ca-job[data-job="1"]').getByRole('button', { name: 'Generate', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Image description')).toHaveValue(/Sword thrust: lunges forward/)
  // Five frames wrap into a 3×2 grid; the imported sheet below still draws them on one line, and the clean-up keeps all five.
  await expect(dialog.getByText(/pose-guide-3x2\.png/)).toBeVisible()
  await expect(dialog.getByText(/hero-compressed\.(webp|jpg)/)).toBeVisible()
  await dialog.getByRole('tab', { name: /desktop/i }).click()
  await dialog.locator('input[type=file]').setInputFiles({ name: 'thrust.png', mimeType: 'image/png', buffer: await sheet(page, 5, [5]) })
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('heading', { name: /^Result · / })).toBeVisible()
  await page.getByLabel('Action', { exact: true }).click()
  await expect(page.locator('.ant-select-item-option[title="Max+1 · 待机"]')).toBeVisible()
  await page.keyboard.press('Escape')

  const maxDownload = download(page, 'Download Godot composite project')
  const composite = await unzip(maxDownload)
  if (process.env.CUSTOM_ACTIONS_GODOT_OUT) await copyFile((await (await maxDownload).path())!, join(process.env.CUSTOM_ACTIONS_GODOT_OUT, 'composite-max.zip'))
  expect(composite.file('max-plus-one/character.tscn')).not.toBeNull()
  expect((await expectManifestFiles(composite)).maxPlusOne.file).toBe('max-plus-one/character.png')
  const data = await composite.file('game_data.gd')!.async('text')
  expect(data).toContain('"walk_left":["Max","行走 · 朝左","left"]')
  expect(data).toContain('["Skills","sword_thrust","Sword thrust","left"]')
  expect(await composite.file('controls.tscn')!.async('text')).toContain('[node name="Max" parent="Player" instance=ExtResource("3_max")]')
  await expect(page.getByRole('button', { name: 'Download Godot layered project' })).toBeDisabled()
})

test('API catalogue link, deep links and the home card open the local tools', async ({ page }) => {
  await page.goto('/api-image')
  await page.getByRole('button', { name: 'Character Studio', exact: true }).click()
  await expect(page).toHaveURL(/\/api-image\/custom$/)
  await expect(page.getByRole('heading', { name: 'One Image Custom' })).toBeVisible()
  await page.getByRole('button', { name: 'API generation', exact: true }).click()
  await expect(page).toHaveURL(/\/api-image$/)
  await page.getByRole('button', { name: 'Weapon config', exact: true }).click()
  await expect(page).toHaveURL(/\/api-image\/simple\/test$/)
  await expect(page.getByRole('heading', { name: 'Sprite Equipment' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'API generation' })).toBeVisible()
  await page.goto('/api-image/simple/test')
  await expect(page.getByRole('heading', { name: 'Sprite Equipment' })).toBeVisible()
  await page.goto('/?tool=api-image&preset=custom')
  await expect(page.getByRole('heading', { name: 'One Image Custom' })).toBeVisible()
  await page.goto('/')
  await page.getByRole('button', { name: 'Character Studio', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'One Image Custom' })).toBeVisible()
})
