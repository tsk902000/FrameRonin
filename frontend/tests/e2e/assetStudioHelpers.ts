/** Helpers shared by the Weapon, Object and Effect Studio specs: fake generated sheets, downloads and engine packages. */
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { expect, type Locator, type Page } from '@playwright/test'

export type Rgb = [number, number, number]
/** A coloured block in one grid cell, centred (or moved down by `dy`), sized as a share of the cell. */
export interface Shape { column: number; line: number; colour: Rgb; width: number; height: number; dy?: number }

export const BLUE: Rgb = [40, 90, 200], GOLD: Rgb = [220, 160, 40], GREEN: Rgb = [40, 150, 70], RED: Rgb = [200, 50, 40]

/** A fake generated sheet: a flat screen colour with the listed blocks, and optionally white dividers between the cells. */
export async function sheet(page: Page, columns: number, lines: number, shapes: Shape[], screen = '#ff00ff', cell = 120, dividers = false) {
  return Buffer.from(await page.evaluate(({ columns, lines, shapes, screen, cell, dividers }) => {
    const canvas = document.createElement('canvas')
    canvas.width = columns * cell
    canvas.height = lines * cell
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = screen
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    for (const shape of shapes) {
      const w = Math.round(shape.width * cell), h = Math.round(shape.height * cell)
      ctx.fillStyle = `rgb(${shape.colour.join(',')})`
      ctx.fillRect(shape.column * cell + Math.round((cell - w) / 2), shape.line * cell + Math.round((cell - h) / 2 + (shape.dy ?? 0) * cell), w, h)
    }
    if (dividers) {
      ctx.fillStyle = '#ffffff'
      for (let column = 1; column < columns; column++) ctx.fillRect(column * cell - 2, 0, 4, canvas.height)
      for (let line = 1; line < lines; line++) ctx.fillRect(0, line * cell - 2, canvas.width, 4)
    }
    return canvas.toDataURL('image/png').split(',')[1]!
  }, { columns, lines, shapes, screen, cell, dividers }), 'base64')
}

export interface Sprite { x0: number; y0: number; x1: number; y1: number; colour: number[] }

/** Size of a result sheet and, per cell, the bounds (inside the cell) and mean colour of its opaque pixels. */
export function sprites(page: Page, png: Buffer, cell: number) {
  return page.evaluate(async ({ b64, cell }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const { data, width, height } = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    const rows: (Sprite | null)[][] = []
    for (let top = 0; top < height; top += cell) {
      const row: (Sprite | null)[] = []
      for (let left = 0; left < width; left += cell) {
        let x0 = cell, y0 = cell, x1 = -1, y1 = -1, count = 0
        const sum = [0, 0, 0]
        for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
          const i = ((top + y) * width + left + x) * 4
          if (data[i + 3]! < 128) continue
          count++
          for (let k = 0; k < 3; k++) sum[k]! += data[i + k]!
          x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
        }
        row.push(count ? { x0, y0, x1: x1 + 1, y1: y1 + 1, colour: sum.map(value => Math.round(value / count)) } : null)
      }
      rows.push(row)
    }
    return { width, height, rows }
  }, { b64: png.toString('base64'), cell })
}

/** RGBA of the listed pixels of a PNG. */
export function pixels(page: Page, png: Buffer, points: [number, number][]) {
  return page.evaluate(async ({ b64, points }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data])
  }, { b64: png.toString('base64'), points })
}

export function near(actual: readonly number[], expected: readonly number[], tolerance: number) {
  expected.forEach((value, index) => expect(Math.abs(actual[index]! - value), `channel ${index} of ${actual}`).toBeLessThanOrEqual(tolerance))
}

export async function saved(page: Page, button: Locator) {
  const saving = page.waitForEvent('download')
  await button.click()
  return readFile((await (await saving).path())!)
}

/** Files of a .unitypackage (a gzipped tar of GUID folders) by their Assets path. */
export function unpackUnity(bytes: Buffer) {
  const tar = gunzipSync(bytes)
  const members = new Map<string, Buffer>()
  for (let offset = 0; offset + 512 <= tar.length;) {
    const name = tar.subarray(offset, offset + 100).toString('utf8').replace(/\0.*$/s, '')
    if (!name) break
    const size = parseInt(tar.subarray(offset + 124, offset + 136).toString('utf8').replace(/\0.*$/s, '').trim(), 8)
    members.set(name, tar.subarray(offset + 512, offset + 512 + size))
    offset += 512 + Math.ceil(size / 512) * 512
  }
  const files = new Map<string, { asset: Buffer; meta: string }>()
  for (const [name, data] of members) {
    if (!name.endsWith('/pathname')) continue
    const folder = name.slice(0, -'pathname'.length)
    files.set(data.toString('utf8'), { asset: members.get(folder + 'asset')!, meta: members.get(folder + 'asset.meta')!.toString('utf8') })
  }
  return files
}

/** Ticks catalogue entries by id in the studio's drawer, then closes it. */
export async function pick(page: Page, browse: string, title: string, ids: string[]) {
  await page.getByRole('button', { name: browse }).click()
  const drawer = page.locator('.ant-drawer').filter({ hasText: title })
  for (const id of ids) await drawer.locator(`[data-entry-id="${id}"] .ca-toggle`).click()
  await drawer.getByRole('button', { name: 'Close' }).click()
}

export function importSheet(page: Page, job: number, buffer: Buffer) {
  return page.locator(`.ca-job[data-job="${job}"]`).getByLabel(`Import PNG for sheet ${job}`).setInputFiles({ name: `sheet-${job}.png`, mimeType: 'image/png', buffer })
}
