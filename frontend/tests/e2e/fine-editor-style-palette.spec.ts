import { expect, test, type Page } from '@playwright/test'
import {
  STYLE_PALETTES, matchPixels, nearestPaletteHex, paletteColors, sanitizeMemory, stylePalette, withEdit, withoutEdits,
} from '../../src/lib/fineEditor/stylePalettes'

type Px = [number, number, number, number]

const EXPECTED: Record<string, [count: number, first: string, last: string, author: string]> = {
  'endesga-32': [32, '#be4a2f', '#c28569', 'ENDESGA'],
  'sweetie-16': [16, '#1a1c2c', '#333c57', 'GrafxKid'],
  'pico-8': [16, '#000000', '#ffccaa', 'Lexaloffle'],
  'nintendo-gameboy-bgb': [4, '#081820', '#e0f8d0', 'bgb emulator (default palette)'],
  'ice-cream-gb': [4, '#7c3f58', '#fff6d3', 'Kerrie Lake'],
  ink: [5, '#1f1f29', '#eaf0d8', 'AprilSundae'],
}

function hexPx(hex: string): Px {
  const v = parseInt(hex.slice(1), 16)
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255, 255]
}

test('the six style palettes carry their published colours and Lospec attribution', () => {
  expect(STYLE_PALETTES.map((p) => p.id)).toEqual(Object.keys(EXPECTED))
  for (const palette of STYLE_PALETTES) {
    const [count, first, last, author] = EXPECTED[palette.id]!
    expect(palette.colors).toHaveLength(count)
    expect(palette.colors[0]).toBe(first)
    expect(palette.colors[count - 1]).toBe(last)
    expect(new Set(palette.colors).size).toBe(count)
    expect(palette.author).toBe(author)
    expect(palette.source).toBe(`https://lospec.com/palette-list/${palette.id}`)
    for (const lang of ['zh', 'en', 'ja'] as const) expect(palette.style[lang]).toBeTruthy()
  }
})

test('OKLab matching picks the perceptually nearest colour, keeps alpha and leaves transparent pixels alone', () => {
  // RGB distance would pick black for #757575; perceptually it is closer to white.
  expect(nearestPaletteHex(0x75, 0x75, 0x75, ['#000000', '#ffffff'])).toBe('#ffffff')
  expect(nearestPaletteHex(255, 160, 0, stylePalette('pico-8').colors)).toBe('#ffa300')
  const input = new Uint8ClampedArray([255, 0, 0, 128, 12, 34, 56, 0, 250, 250, 250, 255])
  const out = matchPixels(input, ['#000000', '#ff004d', '#fff1e8'])
  expect([...out]).toEqual([255, 0, 77, 128, 12, 34, 56, 0, 255, 241, 232, 255])
  expect([...input]).toEqual([255, 0, 0, 128, 12, 34, 56, 0, 250, 250, 250, 255])
  expect(() => matchPixels(input, [])).toThrow('ERR_PALETTE_INVALID')
  expect(() => matchPixels(input, ['#12345'])).toThrow('ERR_PALETTE_INVALID')
})

test('remembered swatch edits are validated and updated immutably', () => {
  const memory = sanitizeMemory({ selected: 'nope', edits: { 'pico-8': ['#000000'], ink: ['#000000', '#111111', '#222222', '#333333', '#444444'], other: [] } })
  expect(memory.selected).toBe('endesga-32')
  expect(Object.keys(memory.edits)).toEqual(['ink'])
  const edited = withEdit(memory, 'pico-8', 8, '#FF0001')
  expect(paletteColors(edited, 'pico-8')[8]).toBe('#ff0001')
  expect(paletteColors(memory, 'pico-8')[8]).toBe('#ff004d')
  expect(withEdit(edited, 'pico-8', 99, '#000000')).toBe(edited)
  expect(withEdit(edited, 'pico-8', 0, 'red')).toBe(edited)
  expect(paletteColors(withoutEdits(edited, 'pico-8'), 'pico-8')).toEqual(stylePalette('pico-8').colors)
})

test.describe('fine editor style palette', () => {
  test.use({ viewport: { width: 1400, height: 1600 } })

  async function openFineEditor(page: Page) {
    await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
    await page.goto('/')
    await page.locator('.migration-notice-secondary').click()
    await page.getByText('Quick & detailed processing', { exact: true }).first().click()
    await page.getByText('Fine Edit', { exact: true }).first().click()
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = c.height = 16
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#ff0000'
      ctx.fillRect(0, 0, 8, 12)
      ctx.fillStyle = '#0000ff'
      ctx.fillRect(8, 0, 8, 12)
      return c.toDataURL().split(',')[1]!
    })
    await page.locator('input[type=file][accept*=".png"]').first().setInputFiles({ name: 'pixel.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
    await expect(page.getByTestId('fine-editor-layers')).toBeVisible()
  }

  const read = (page: Page, testId: string, x: number, y: number) => page.getByTestId(testId).evaluate(
    (c: HTMLCanvasElement, [px, py]) => [...c.getContext('2d')!.getImageData(px!, py!, 1, 1).data] as Px, [x, y])

  test('choose PICO-8, edit a swatch, preview and apply as one undo step', async ({ page }) => {
    await openFineEditor(page)
    await page.getByRole('button', { name: 'Style palette', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Style palette' })
    await dialog.getByText('PICO-8', { exact: true }).click()
    await expect(dialog.getByRole('link', { name: 'Source: Lospec' })).toHaveAttribute('href', 'https://lospec.com/palette-list/pico-8')
    await expect(dialog.getByRole('group', { name: 'Palette colours' }).locator('input[type=color]')).toHaveCount(16)
    await expect.poll(() => read(page, 'style-palette-preview', 1, 1)).toEqual(hexPx('#ff004d'))
    await expect(dialog.getByTestId('style-palette-status')).toHaveText('Preview updated')

    await dialog.getByLabel('Palette colour 9', { exact: true }).fill('#ff0001')
    await expect(dialog.getByText('Edited', { exact: true })).toBeVisible()
    await expect.poll(() => read(page, 'style-palette-preview', 1, 1)).toEqual([255, 0, 1, 255])
    const edited = withEdit(sanitizeMemory(null), 'pico-8', 8, '#ff0001')
    const blue = hexPx(nearestPaletteHex(0, 0, 255, paletteColors(edited, 'pico-8')))
    expect(await read(page, 'style-palette-preview', 9, 1)).toEqual(blue)
    expect(await read(page, 'style-palette-preview', 1, 13)).toEqual([0, 0, 0, 0])

    await dialog.getByRole('button', { name: 'Apply to current layer' }).click()
    await expect(dialog).toBeHidden()
    await expect.poll(() => read(page, 'fine-editor-canvas', 1, 1)).toEqual([255, 0, 1, 255])
    expect(await read(page, 'fine-editor-canvas', 9, 1)).toEqual(blue)
    expect(await read(page, 'fine-editor-canvas', 1, 13)).toEqual([0, 0, 0, 0])
    await page.getByRole('button', { name: 'undo Undo', exact: true }).click()
    await expect.poll(() => read(page, 'fine-editor-canvas', 1, 1)).toEqual([255, 0, 0, 255])
    expect(await read(page, 'fine-editor-canvas', 9, 1)).toEqual([0, 0, 255, 255])
    expect(await page.evaluate(() => localStorage.getItem('frameronin-fine-style-palettes'))).toContain('#ff0001')
  })

  test('remembered edits reopen with the tool and can be restored', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('frameronin-fine-style-palettes', JSON.stringify({
      selected: 'ink', edits: { ink: ['#000000', '#413a42', '#596070', '#96a2b3', '#eaf0d8'], 'pico-8': ['bad'] },
    })))
    await openFineEditor(page)
    await page.getByRole('button', { name: 'Style palette', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Style palette' })
    await expect(dialog.getByRole('radio', { name: /^Ink/ })).toBeChecked()
    await expect(dialog.getByLabel('Palette colour 1', { exact: true })).toHaveValue('#000000')
    await dialog.getByRole('button', { name: 'Restore original colours' }).click()
    await expect(dialog.getByLabel('Palette colour 1', { exact: true })).toHaveValue('#1f1f29')
    await expect(dialog.getByText('Edited', { exact: true })).toHaveCount(0)
    await dialog.getByText('Nintendo Gameboy (bgb)', { exact: true }).click()
    await expect(dialog.getByRole('group', { name: 'Palette colours' }).locator('input[type=color]')).toHaveCount(4)
    await expect.poll(() => read(page, 'style-palette-preview', 1, 1)).toEqual(
      hexPx(nearestPaletteHex(255, 0, 0, stylePalette('nintendo-gameboy-bgb').colors)))
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toBeHidden()
    expect(await read(page, 'fine-editor-canvas', 1, 1)).toEqual([255, 0, 0, 255])
  })
})
