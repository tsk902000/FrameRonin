import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { generateWorld } from '../../src/lib/godotWorld'

test('places reproducible dry flat sites at the selected sea level and scale', () => {
  for (const side of [65, 129] as const) {
    const settings = { seed: 'Marsh', water: 65, side, siteCount: 8 }
    const world = generateWorld(settings)
    expect(world.sites).toEqual(generateWorld(settings).sites)
    expect(world.sites).toHaveLength(8)
    const step = world.terrain.span / (side - 1)
    for (const site of world.sites) {
      expect(site.y).toBeGreaterThan(world.seaLevel)
      for (let i = 0; i < world.terrain.heights.length; i++) {
        if (Math.hypot(i % side - site.gridX, Math.floor(i / side) - site.gridZ) * step <= site.radius) {
          expect(world.terrain.heights[i] * world.terrain.relief).toBeCloseTo(site.y, 4)
        }
      }
    }
  }
})

test('downloads a runnable world and hands the exact heightfield to the sculpting editor', async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terrain plugin', exact: true }).click()
  await page.getByLabel('Seed', { exact: true }).fill('Rain coast')
  await page.getByLabel('Biome').selectOption('alpine')
  await page.getByLabel('Preview layer').selectOption('height')
  const downloading = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export Godot 4 world' }).click()
  const file = testInfo.outputPath('world.zip')
  await (await downloading).saveAs(file)
  const zip = await JSZip.loadAsync(await readFile(file))
  expect(await zip.file('project.godot')!.async('string')).toContain('res://overview.tscn')
  expect(await zip.file('world/world.tscn')!.async('string')).toContain('HeightMapShape3D')
  expect((await zip.file('world/terrain.glb')!.async('nodebuffer')).toString('ascii', 0, 4)).toBe('glTF')
  const project = JSON.parse(await zip.file('world/terrain.project.json')!.async('string'))
  expect(project.seed).toBe('Rain coast')
  expect(project.surface).toBe('alpine')
  await page.getByRole('button', { name: 'Edit this terrain' }).click()
  const saving = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save project' }).click()
  expect(JSON.parse(await readFile((await (await saving).path())!, 'utf8'))).toEqual(project)
})
