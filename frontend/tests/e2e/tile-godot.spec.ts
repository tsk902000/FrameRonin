import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'

test('exports a painted Godot scene and reusable 47-mask TileSet', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
  await page.getByLabel('Autotiles').selectOption('terrain47')
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Build from texture', exact: true }).click()
  await (await chooser).setFiles({
    name: 'texture.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
  })
  const button = page.getByRole('button', { name: 'Godot 4 ZIP' })
  await expect(button).toBeEnabled()
  const canvas = page.getByLabel('Tile map canvas')
  await canvas.press('Space')
  await canvas.press('ArrowRight')
  await canvas.press('Space')
  const downloading = page.waitForEvent('download')
  await button.click()
  const zip = await JSZip.loadAsync(await readFile(await (await downloading).path()))
  expect(await zip.file('project.godot')!.async('string')).toContain('res://tiles/map.tscn')
  const scene = await zip.file('tiles/map.tscn')!.async('string')
  expect(scene).toContain('PackedByteArray(0,0,0,0,0,0,0,0,2,0,0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0)')
  const set = await zip.file('tiles/tileset.tres')!.async('string')
  expect(set.match(/^\d+:\d+\/0 = 0$/gm)).toHaveLength(47)
  expect(set).toContain('terrain_set_0/mode = 0')
  expect(set).toContain('6:5/0/terrains_peering_bit/top_left_corner = 0')
  expect((await zip.file('tiles/atlas.png')!.async('nodebuffer')).readUInt32BE(16)).toBe(128)
})
