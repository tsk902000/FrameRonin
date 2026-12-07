import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { readRig, worldPoses, type RigPart, type RigProject } from '../../src/lib/rig'
import { createPreset } from '../../src/lib/rigMotions'
import { exportRigGodot, exportRigSpine } from '../../src/lib/skeletalExport'

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAANSURBVBhXY/jPwPAfAAUAAf+mXJtdAAAAAElFTkSuQmCC'
const base = { width: 1, height: 1, pivotX: 0, pivotY: 1, keys: [], rotation: 0, image: PIXEL }

function rig(parts: RigPart[]): RigProject {
  return { version: 2, width: 64, height: 64, duration: 1, parts }
}

test('rig projects keep roles, visibility and scale, and version 1 files still open', () => {
  const v1 = JSON.stringify({ version: 1, width: 64, height: 64, duration: 1, parts: [{ ...base, id: 'a', name: 'arm', parentId: null, x: 1, y: 2 }] })
  expect(readRig(v1)).toMatchObject({ version: 2, parts: [{ id: 'a', x: 1, y: 2 }] })
  expect(readRig(v1).parts[0]).not.toHaveProperty('scaleX')

  const v2 = rig([{ ...base, id: 'a', name: 'blob', parentId: null, x: 1, y: 2, role: 'leftUpperArm', visible: false, scaleX: 2,
    keys: [{ time: 0.5, x: 1, y: 2, rotation: 0, scaleX: 3, scaleY: 0.5 }] }])
  const read = readRig(JSON.stringify(v2))
  expect(read.parts[0]).toMatchObject({ role: 'leftUpperArm', visible: false, scaleX: 2, keys: [{ scaleX: 3, scaleY: 0.5 }] })
  expect(() => readRig(JSON.stringify(rig([{ ...v2.parts[0], role: 'tentacle' as never }])))).toThrow()
  expect(() => readRig(JSON.stringify(rig([{ ...v2.parts[0], scaleX: 0 }])))).toThrow()
})

test('parent scale carries children and the body role drives motion presets', () => {
  const parts: RigPart[] = [
    { ...base, id: 'p', name: 'torso', parentId: null, x: 10, y: 10, scaleX: 2, scaleY: 3 },
    { ...base, id: 'c', name: 'blob', parentId: 'p', x: 4, y: 1, role: 'leftUpperArm' },
  ]
  const child = worldPoses(parts, null).get('c')!
  expect(child).toMatchObject({ x: 18, y: 13, scaleX: 2, scaleY: 3 })
  const walk = createPreset(rig(parts), 'walk')
  const arm = walk.parts.find(part => part.id === 'c')!
  expect(new Set(arm.keys.map(key => Math.round(key.rotation))).size).toBeGreaterThan(1)
})

test('Spine and Godot exports write scale keys and hide invisible parts', async () => {
  const project = rig([
    { ...base, id: 'p', name: 'body', parentId: null, x: 10, y: 20, scaleX: 2, keys: [{ time: 0.5, x: 10, y: 20, rotation: 0, scaleX: 4, scaleY: 1 }] },
    { ...base, id: 'h', name: 'hat', parentId: 'p', x: 0, y: -4, visible: false },
  ])
  const spine = JSON.parse(await (await JSZip.loadAsync(await (await exportRigSpine(project)).arrayBuffer())).file('rig.json')!.async('string'))
  expect(spine.bones[1]).toMatchObject({ name: 'Part_1_body', scaleX: 2 })
  expect(spine.animations.motion.bones.Part_1_body.scale[1]).toEqual({ time: 0.5, x: 2, y: 1 })
  expect(spine.slots.find((slot: { name: string }) => slot.name === 'Part_2_hat')).not.toHaveProperty('attachment')
  expect(spine.slots.find((slot: { name: string }) => slot.name === 'Part_1_body').attachment).toBe('Part_1_body')
  const scene = await (await JSZip.loadAsync(await (await exportRigGodot(project)).arrayBuffer())).file('Rig.tscn')!.async('string')
  expect(scene).toContain('scale = Vector2(2, 1)')
  expect(scene).toContain('visible = false')
  expect(scene).toMatch(/Part_1_body:scale"\)/)
})

test('the Spine lab inspector sets roles, visibility and scale, shows the pose offset and imports stash materials', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto('/tool/skeletalAnimator')
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 8
    c.getContext('2d')!.fillRect(0, 0, 8, 8)
    return c.toDataURL()
  })
  await page.evaluate(url => sessionStorage.setItem('spritebook_stash', JSON.stringify([{ id: 'fixture', url, name: 'stash-leg.png' }])), png)
  await page.reload()
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.getByLabel('Part images').setInputFiles([{ name: 'blob.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') }])

  await page.getByLabel('Body role').selectOption({ label: 'Left upper arm' })
  await page.getByLabel('Scale X', { exact: true }).fill('2')
  const g = page.locator('svg[aria-label="Pose preview"] g[data-rig-part="blob.png"]')
  await expect(g).toHaveAttribute('transform', /scale\(2 1\)/)
  await page.getByLabel('Show part').uncheck()
  await expect(g).toHaveCount(0)
  await page.getByLabel('Show part').check()

  await page.getByRole('slider', { name: 'Timeline time' }).fill('1')
  await page.getByLabel('X', { exact: true }).fill('300')
  await expect(page.getByTestId('spine-pose-readout')).toHaveText('Current pose offset: X 44.0 · Y 0.0 · rotation 0.0°')

  await page.getByText(/^Materials ·/).click()
  await page.getByRole('checkbox', { name: 'stash-leg.png' }).check()
  await button('Import selected (1)').click()
  await expect(button('stash-leg.png')).toBeVisible()

  const pending = page.waitForEvent('download')
  await button('Save project').click()
  const saved = JSON.parse((await readFile(await (await pending).path())).toString())
  expect(saved.version).toBe(2)
  expect(saved.parts[0]).toMatchObject({ role: 'leftUpperArm', scaleX: 2 })
})

// Set SPRITEBOOK_GODOT to a Godot 4 console binary for the headless run.
const GODOT = process.env.SPRITEBOOK_GODOT ?? ''
const GODOT_TIMEOUT_MS = 120_000

function runGodot(args: string[]): Promise<{ code: number; output: string }> {
  return new Promise(resolve => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}
${stderr}` })))
}

test('the Godot rig export keeps setup scale, scale keys and hidden parts in Godot 4', async ({ browserName }, testInfo) => {
  test.skip(browserName !== 'chromium', 'One Godot run is enough')
  test.setTimeout(3 * GODOT_TIMEOUT_MS)
  test.skip(!GODOT || !existsSync(GODOT), 'Set SPRITEBOOK_GODOT to a Godot 4 console binary')
  const project = rig([
    { ...base, id: 'p', name: 'body', parentId: null, x: 10, y: 20, scaleX: 2, keys: [{ time: 0.5, x: 10, y: 20, rotation: 0, scaleX: 4, scaleY: 1 }] },
    { ...base, id: 'h', name: 'hat', parentId: 'p', x: 0, y: -4, visible: false },
  ])
  const zip = await JSZip.loadAsync(await (await exportRigGodot(project)).arrayBuffer())
  const dir = testInfo.outputPath('godot')
  for (const file of Object.values(zip.files)) {
    if (file.dir) continue
    const target = join(dir, file.name)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
  await copyFile('tests/fixtures/godot/sprite_rig_smoke.gd', join(dir, 'sprite_rig_smoke.gd'))
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expect(imported.code, imported.output).toBe(0)
  const smoke = await runGodot(['--headless', '--path', dir, '--script', 'res://sprite_rig_smoke.gd'])
  expect(smoke.output).toContain('SPRITE RIG SMOKE: OK')
  expect(smoke.output).not.toMatch(/SCRIPT ERROR|Parse Error/)
  expect(smoke.code, smoke.output).toBe(0)
})
