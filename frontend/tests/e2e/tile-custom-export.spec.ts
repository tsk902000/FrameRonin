import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { EXAMPLE_EXPORT_FORMAT, parseExportFormat } from '../../src/lib/tileExport/custom'
import { checkTemplate, parseTemplate, renderTemplate } from '../../src/lib/tileExport/template'

const format = (files: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({ format: 'frameronin-tile-export', version: 1, name: 'Test', files, ...extra })

test('format files are validated with messages that say what to fix', () => {
  expect(parseExportFormat(EXAMPLE_EXPORT_FORMAT).files).toHaveLength(4)
  expect(() => parseExportFormat('{')).toThrow('not valid JSON')
  expect(() => parseExportFormat(JSON.stringify({ version: 1, name: 'x', files: [] }))).toThrow('Missing "format"')
  expect(() => parseExportFormat(format([]))).toThrow('Missing "files"')
  expect(() => parseExportFormat(format([{ path: 'a.txt', text: '{{#layers}}{{nope}}{{/layers}}' }]))).toThrow('File 1 text: Line 1: unknown value {{nope}} here')
  expect(() => parseExportFormat(format([{ path: 'a.txt', text: 'x\n{{#layers}}' }]))).toThrow('Line 2: {{#layers}} is never closed')
  expect(() => parseExportFormat(format([{ path: 'a.txt', text: '{{#rows}}{{/rows}}' }]))).toThrow('unknown section')
  expect(() => parseExportFormat(format([{ path: 't.png', image: 'tile' }]))).toThrow('needs "each": "tiles"')
  expect(() => parseExportFormat(format([{ path: 'same.png', image: 'atlas', each: 'tiles' }]))).toThrow('needs a {{value}} in its path')
  expect(() => parseExportFormat(format([{ path: 'a.txt', text: '{{x|eval}}' }]))).toThrow('unknown filter')
  expect(() => parseExportFormat(format([{ path: 'a.txt', text: 'x' }], { shapes: ['hex'] }))).toThrow('"shapes"')
})

test('templates loop with first/last, escape per filter and call the GUID source without running template code', () => {
  const nodes = parseTemplate('{{#items}}<i n="{{name|xml}}">{{name|csv}}</i>{{^last}};{{/last}}{{/items}}|{{guid:a}}={{guid:a}}|{{?flag}}on{{/flag}}{{^flag}}off{{/flag}}|{{name|json}}')
  checkTemplate(nodes, [{ fields: ['flag', 'name'], lists: { items: { fields: ['name'] } } }])
  const named = new Map<string, string>()
  const guid = (key?: string) => key ? named.get(key) ?? (named.set(key, `g-${key}-${named.size}`), named.get(key)!) : 'fresh'
  const text = renderTemplate(nodes, { name: 'a"b\n', flag: false, items: [{ name: '<x>' }, { name: 'y,z' }] }, { budget: { remaining: 1000 }, guid })
  expect(text).toBe('<i n="&lt;x&gt;"><x></i>;<i n="y,z">"y,z"</i>|g-a-0=g-a-0|off|a\\"b\\n')
  expect(() => renderTemplate(parseTemplate('{{#items}}{{name}}{{/items}}'), { items: [{ name: 'x'.repeat(50) }] },
    { budget: { remaining: 10 }, guid })).toThrow('size limit')
})

async function openEditor(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Tile Map Editor', { exact: true }).click()
}

test('adds a custom format, exports text, the atlas and per-tile images, keeps it after reload and rejects broken ones', async ({ page }) => {
  await openEditor(page)
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ;['#ff0000', '#00ff00', '#0000ff', '#ffff00'].forEach((fill, i) => { ctx.fillStyle = fill; ctx.fillRect((i % 2) * 16, Math.floor(i / 2) * 16, 16, 16) })
    return canvas.toDataURL().split(',')[1]
  })
  await page.locator('input[accept=".png,image/png"]').setInputFiles({ name: 'tiles.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })
  await page.getByLabel('Map columns').fill('3')
  await page.getByLabel('Map rows').fill('2')
  const palette = page.getByRole('group', { name: 'Tile palette' })
  const canvas = page.getByLabel('Tile map canvas')
  await palette.getByRole('button', { name: 'Tile 2', exact: true }).click()
  await canvas.press('Space')
  await palette.getByRole('button', { name: 'Tile 4', exact: true }).click()
  for (const key of ['ArrowRight', 'ArrowDown', 'Space']) await canvas.press(key)

  const formats = page.getByRole('group', { name: 'Custom export formats' })
  await formats.getByLabel('Add export format').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from(format([{ path: 'x.txt', text: '{{#tiles}}' }])) })
  await expect(page.getByText('This format file cannot be used: File 1 text: Line 1: {{#tiles}} is never closed')).toBeVisible()
  await formats.getByLabel('Add export format').setInputFiles({ name: 'csv.json', mimeType: 'application/json', buffer: Buffer.from(EXAMPLE_EXPORT_FORMAT) })
  await expect(page.getByText('Added the format “CSV layers and tile list”.')).toBeVisible()

  const pending = page.waitForEvent('download')
  await formats.getByRole('button', { name: 'Export CSV layers and tile list' }).click()
  const download = await pending
  expect(download.suggestedFilename()).toBe('CSV-layers-and-tile-list.zip')
  const zip = await JSZip.loadAsync(await readFile(await download.path()))
  expect(Object.keys(zip.files).filter(name => !zip.files[name].dir).sort())
    .toEqual(['atlas.png', 'tile-map.csv', 'tiles.json', 'tiles/tile_0.png', 'tiles/tile_1.png', 'tiles/tile_2.png', 'tiles/tile_3.png'])
  expect(await zip.file('tile-map.csv')!.async('string')).toBe('# Layer 1\n1,-1,-1\n-1,3,-1\n')
  const tiles = JSON.parse(await zip.file('tiles.json')!.async('string'))
  expect(tiles).toMatchObject({ tileWidth: 16, tileHeight: 16, tiles: [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }] })
  expect(tiles.tiles[0].uid).toMatch(/^[0-9a-f]{32}$/)

  // A path that leaves the export folder is refused when the format renders it.
  await formats.getByLabel('Add export format').setInputFiles({ name: 'escape.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'frameronin-tile-export', version: 1, name: 'Escape', files: [{ path: '../{{project}}.txt', text: 'x' }] })) })
  await formats.getByRole('button', { name: 'Export Escape' }).click()
  await expect(page.getByText('The export failed: The output path "../tile-map.txt" is not allowed.')).toBeVisible()

  await page.reload()
  const reloaded = page.getByRole('group', { name: 'Custom export formats' })
  await expect(reloaded.getByRole('button', { name: 'Export CSV layers and tile list' })).toBeVisible()
  await reloaded.getByRole('button', { name: 'Remove format CSV layers and tile list' }).click()
  await reloaded.getByRole('button', { name: 'Remove format Escape' }).click()
  await expect(page.getByText('No custom formats yet.', { exact: false })).toBeVisible()
})
