import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { atlasMapping, retile } from '../../src/lib/autotiles'

test('switching a smaller rule atlas back to manual keeps the painted tile loadable', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[accept=".png,image/png"]').setInputFiles({
    name: 'atlas.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
  })
  await page.locator('[data-tile-index="63"]').click()
  await page.getByRole('button', { name: 'Apply rule to current atlas' }).click()
  await page.getByRole('button', { name: 'Manual', exact: true }).click()
  await page.getByLabel('Tile map canvas').press('Space')
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  const saved = await readFile(await (await downloading).path())
  expect(JSON.parse(saved.toString()).cells[0]).toBe(0)
  await page.getByRole('button', { name: 'Apply rule to current atlas' }).click()
  await page.getByLabel('Load project', { exact: true }).setInputFiles({
    name: 'manual-map.json', mimeType: 'application/json', buffer: saved,
  })
  await expect(page.locator('[data-tile-index="15"]')).toBeVisible()
})

test('47-mask rule gates diagonal connections at inside corners', () => {
  const map = atlasMapping('terrain47', 16, 16)
  const seen = new Set<number>()
  for (let raw = 0; raw < 256; raw++) {
    const cells = [128,1,16,8,0,2,64,4,32].map(bit => !bit || (raw & bit) ? 0 : -1)
    const { mask } = map.tiles[retile(cells, 3, 'terrain47')[4]]
    expect(mask & 15).toBe(raw & 15)
    for (const [diagonal, sides] of [[16,3],[32,6],[64,12],[128,9]]) {
      expect(Boolean(mask & diagonal)).toBe(Boolean(raw & diagonal) && (raw & sides) === sides)
    }
    seen.add(mask)
  }
  expect(seen.size).toBe(47)
})

test('builds a wall atlas, retiles neighbors after erase and restores rule on load', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
  await page.getByLabel('Autotiles').selectOption('wall16')
  const texture = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 16
    canvas.getContext('2d')!.fillRect(0, 0, 16, 16)
    return canvas.toDataURL().split(',')[1]
  })
  const choose = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Build from texture', exact: true }).click()
  await (await choose).setFiles({
    name:'texture.png', mimeType:'image/png', buffer: Buffer.from(texture, 'base64'),
  })
  await expect(page.getByRole('button', { name:'Atlas PNG', exact:true })).toBeEnabled()
  const canvas = page.getByLabel('Tile map canvas')
  await canvas.press('Space')
  await canvas.press('ArrowRight')
  await canvas.press('Space')
  const save = async () => {
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name:'Save project' }).click()
    return readFile(await (await download).path())
  }
  const connected = await save()
  expect(JSON.parse(connected.toString()).cells.slice(0,2)).toEqual([2,8])
  await page.getByRole('button', { name:'Erase' }).click()
  await canvas.press('Space')
  expect(JSON.parse((await save()).toString()).cells.slice(0,2)).toEqual([0,-1])
  await page.getByRole('button', { name:'Manual', exact:true }).click()
  await page.getByLabel('Load project', { exact:true }).setInputFiles({ name:'wall.json', mimeType:'application/json', buffer:connected })
  await expect(page.getByRole('button', { name:'Mask mapping JSON' })).toBeEnabled()
  expect(JSON.parse((await save()).toString()).autoRule).toBe('wall16')
})
