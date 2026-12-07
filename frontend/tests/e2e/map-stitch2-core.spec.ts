import { expect, test, type Locator, type Page } from '@playwright/test'

/** A small map: green ground with a red block, drawn in the page. */
async function seedPng(page: Page, width = 400, height = 200): Promise<Buffer> {
  const data = await page.evaluate(([w, h]) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#3c8d3c'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#c0392b'
    ctx.fillRect(Math.round(w * 0.6), Math.round(h * 0.2), Math.round(w * 0.25), Math.round(h * 0.4))
    return canvas.toDataURL('image/png').split(',')[1]
  }, [width, height] as const)
  return Buffer.from(data, 'base64')
}

async function solidPng(page: Page, width: number, height: number, colour: string): Promise<Buffer> {
  const data = await page.evaluate(([w, h, fill]) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, w, h)
    return canvas.toDataURL('image/png').split(',')[1]
  }, [width, height, colour] as const)
  return Buffer.from(data, 'base64')
}

interface CacheDump { savedAt: number; paths: string[]; keys: string[]; regions: Record<string, unknown[]>; layers: Record<string, Record<string, unknown>>; zoom: unknown }

/** The stored cache entry, read straight from IndexedDB (null when there is none). Never creates the database. */
async function cacheDump(page: Page): Promise<CacheDump | null> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase | null>(resolve => {
      const request = indexedDB.open('spritebook-map-stitch2-cache')
      request.onupgradeneeded = () => request.transaction?.abort()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
    })
    if (!db) return null
    try {
      const tx = db.transaction(['meta', 'files'], 'readonly')
      const get = <T,>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error) })
      const meta = await get(tx.objectStore('meta').get('current')) as { savedAt: number; paths: string[]; state: Record<string, unknown> } | undefined
      const keys = (await get(tx.objectStore('files').getAllKeys())).map(String).sort()
      if (!meta) return keys.length ? { savedAt: 0, paths: [], keys, regions: {}, layers: {}, zoom: null } : null
      const state = meta.state
      return {
        savedAt: meta.savedAt, paths: [...meta.paths].sort(), keys, regions: state.tileRegions as Record<string, unknown[]>,
        layers: state.tileLayers as Record<string, Record<string, unknown>>, zoom: state.zoom,
      }
    } finally {
      db.close()
    }
  })
}

async function start(page: Page, path: string) {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.goto(path)
}

async function uploadSource(page: Page, buffer: Buffer) {
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer })
  await expect(page.locator('[data-tile-key="0,0"] img')).toHaveAttribute('src', /^blob:/)
}

async function drawRectangle(page: Page, overlay: Locator) {
  const box = (await overlay.boundingBox())!
  await page.mouse.click(box.x + 0.1 * box.width, box.y + 0.1 * box.height)
  await page.mouse.click(box.x + 0.4 * box.width, box.y + 0.5 * box.height)
}

async function centrePixel(page: Page): Promise<number[]> {
  return page.evaluate(async () => {
    const img = document.querySelector<HTMLImageElement>('[data-tile-key="0,0"] img')!
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return Array.from(ctx.getImageData(2, 2, 1, 1).data)
  })
}

test('entry 58 and the SpriteBook Pro card open Map Stitch 2.0, which switches to 1.0 and back without closing the map', async ({ page }) => {
  await start(page, '/tool/mapStitch2')
  const routes = await page.evaluate(async () => {
    const paths = ['/src/config/featureDestinations.ts', '/src/components/roninProEntries.ts', '/src/components/periodicHomeData.ts']
    const destinations: typeof import('../../src/config/featureDestinations') = await import(paths[0])
    const ronin: typeof import('../../src/components/roninProEntries') = await import(paths[1])
    const periodic: typeof import('../../src/components/periodicHomeData') = await import(paths[2])
    return { d58: destinations.destinations[58], card: ronin.RONIN_FEATURE_NAVIGATION.mapStitch2, options: periodic.MODULE_OPTIONS[21]?.map(option => option.destination) }
  })
  expect(routes.d58).toEqual({ mode: 'mapStitch2' })
  expect(routes.card).toEqual({ mode: 'mapStitch2' })
  // The region-layer editor keeps its own entry next to both stitch versions.
  expect(routes.options).toEqual([{ mode: 'mapStitch' }, { mode: 'mapStitch2' }, { mode: 'mapLayers' }])

  await expect(page.getByRole('heading', { name: 'Map Stitch 2.0' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Custom generation' })).toBeVisible()
  await uploadSource(page, await seedPng(page))
  const centre = page.locator('[data-tile-key="0,0"] img')
  const src = await centre.getAttribute('src')
  await page.getByRole('button', { name: 'Back to 1.0' }).click()
  await expect(page).toHaveURL(/\/tool\/mapStitch$/)
  await expect(page.getByRole('heading', { name: '地图拼接', exact: true })).toBeVisible()
  await expect(centre).toHaveAttribute('src', src!)
  await expect(page.getByRole('button', { name: 'Fit map' })).toHaveCount(0)
  await expect(page.getByTestId('map-stitch-cache-button')).toHaveCount(0)
  await page.getByRole('button', { name: 'Switch to 2.0' }).click()
  await expect(page).toHaveURL(/\/tool\/mapStitch2$/)
  await expect(page.getByRole('heading', { name: 'Map Stitch 2.0' })).toBeVisible()
  await expect(centre).toHaveAttribute('src', src!)
  // The layer editor still opens from the stitch editor.
  await page.getByRole('button', { name: 'Copy to layer editor' }).click()
  await expect(page.getByLabel('Map description')).toBeVisible()
})

test('Map Stitch 2.0 caches the whole stitch in IndexedDB, restores it after a reload and clears it on request', async ({ page }) => {
  test.setTimeout(90_000)
  await start(page, '/tool/mapStitch2')
  await expect.poll(() => cacheDump(page)).toBeNull()
  await uploadSource(page, await seedPng(page))
  const panel = page.getByRole('complementary', { name: 'Layers' })
  const centre = page.locator('[data-tile-key="0,0"]')
  await centre.click()
  await panel.getByRole('button', { name: 'Draw regions' }).click()
  await drawRectangle(page, page.getByLabel('Regions 0,0'))
  await expect(panel.getByText('1 regions')).toBeVisible()
  await panel.getByRole('button', { name: 'Finish drawing' }).click()

  // Outside drawing mode the regions stay visible (read-only) until hidden from the toolbar.
  const regions = page.getByLabel('Regions 0,0')
  await expect(regions.locator('polygon[data-region-kind="collision"]')).toHaveCount(1)
  await expect(centre.getByRole('button', { name: '扩展' })).toBeVisible()
  await page.getByRole('button', { name: 'Hide regions' }).click()
  await expect(regions).toHaveCount(0)
  await page.getByRole('button', { name: 'Show regions' }).click()
  await expect(regions).toHaveCount(1)

  await panel.getByText('Surface', { exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await centre.getByRole('button', { name: 'Upload Surface' }).click()
  await (await chooser).setFiles({ name: 'surface.png', mimeType: 'image/png', buffer: await solidPng(page, 400, 200, '#0000ff') })
  await expect.poll(() => centrePixel(page)).toEqual([0, 0, 255, 255])

  await expect.poll(async () => (await cacheDump(page))?.paths.length ?? 0, { timeout: 15_000 }).toBe(2)
  const first = (await cacheDump(page))!
  expect(first.keys).toEqual(first.paths)
  expect(first.regions['0,0']).toHaveLength(1)
  expect(Object.keys(first.layers['0,0'])).toEqual(['surface'])
  await page.getByTestId('map-stitch-cache-button').click()
  await expect(page.getByTestId('map-stitch-cache-status')).toHaveText('Cached.')
  await expect(page.getByTestId('map-stitch-cache-usage')).toContainText('2 files')
  await page.getByTestId('map-stitch-cache-button').click()

  await page.reload()
  await expect(page.getByText(/Restored the cached map saved at/)).toBeVisible()
  await expect(page.locator('[data-tile-key="0,0"] img')).toHaveAttribute('src', /^blob:/)
  await expect(page.getByLabel('Regions 0,0').locator('polygon')).toHaveCount(1)
  // The active layer (surface) is restored with the map.
  await expect.poll(() => centrePixel(page)).toEqual([0, 0, 255, 255])

  // Restored files keep their cache paths: a later change rewrites only the manifest.
  const box = (await page.locator('.map-stitch-workspace').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -300)
  await expect.poll(async () => (await cacheDump(page))?.zoom ?? first.zoom, { timeout: 15_000 }).not.toEqual(first.zoom)
  const second = (await cacheDump(page))!
  expect(second.keys).toEqual(first.keys)
  expect(second.savedAt).toBeGreaterThan(first.savedAt)

  await page.getByTestId('map-stitch-cache-button').click()
  await page.getByRole('button', { name: 'Clear local cache' }).click()
  await expect(page.getByText('Local cache cleared. Automatic caching is paused.')).toBeVisible()
  await expect(page.getByTestId('map-stitch-cache-status')).toHaveText('Automatic caching is paused.')
  expect(await cacheDump(page)).toBeNull()
  // Clearing keeps the canvas.
  await expect(page.locator('[data-tile-key="0,0"] img')).toHaveAttribute('src', /^blob:/)

  await page.reload()
  await expect(page.getByRole('heading', { name: '导入地图图片' })).toBeVisible()
  await expect(page.getByTestId('map-stitch-cache-button')).toHaveText('Cache paused')
  await page.getByTestId('map-stitch-cache-button').click()
  await page.getByRole('checkbox', { name: 'Cache the current map automatically' }).check()
  await page.getByTestId('map-stitch-cache-button').click()
  await uploadSource(page, await seedPng(page))
  await expect.poll(async () => (await cacheDump(page))?.paths.length ?? 0, { timeout: 15_000 }).toBe(1)

  // "Clear all images" empties the workspace, and the cache forgets the map too.
  await page.getByRole('button', { name: 'Clear all images' }).click()
  await page.locator('.ant-modal-confirm').getByRole('button', { name: 'Clear all' }).click()
  await expect(page.getByRole('heading', { name: '导入地图图片' })).toBeVisible()
  await expect.poll(() => cacheDump(page), { timeout: 15_000 }).toBeNull()
})

test('Map Stitch 2.0 remembers view, layer prompts and the queue prompt per browser, without the connection token', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook.mapStitch2.cacheEnabled', 'false'))
  await start(page, '/tool/mapStitch2')
  await page.getByLabel('Map view').selectOption('sideScroll')
  await uploadSource(page, await seedPng(page))
  const panel = page.getByRole('complementary', { name: 'Layers' })
  await panel.getByText('Layer prompts').click()
  await panel.getByLabel('Do not extract').fill('rocks only')
  await page.getByRole('button', { name: '自动扩图' }).click()
  const queue = page.getByRole('dialog', { name: '自动扩图' })
  await queue.getByLabel('地图提示词').fill('Remembered coastline')
  await queue.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Connect local image agent' }).click()
  const generator = page.getByRole('dialog', { name: 'Generate with an agent' })
  await generator.getByLabel('Local connection token').fill('secret-prefs-token')
  await generator.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(generator.getByText('Codex detected locally.')).toBeVisible()
  await generator.getByRole('button', { name: 'Close', exact: true }).click()

  await expect.poll(() => page.evaluate(() => localStorage.getItem('spritebook.mapStitch2.settings') ?? '')).toContain('Remembered coastline')
  const stored = JSON.parse((await page.evaluate(() => localStorage.getItem('spritebook.mapStitch2.settings')))!)
  expect(stored).toMatchObject({ scope: 'map-stitch-settings', view: 'sideScroll', queuePrompt: 'Remembered coastline' })
  expect(stored.layerPrompts.exclude).toBe('rocks only')
  expect(JSON.stringify(stored)).not.toContain('secret-prefs-token')

  await page.reload()
  await expect(page.getByLabel('Map view')).toHaveValue('sideScroll')
  await uploadSource(page, await seedPng(page))
  await panel.getByText('Layer prompts').click()
  await expect(panel.getByLabel('Do not extract')).toHaveValue('rocks only')
  await page.getByRole('button', { name: '自动扩图' }).click()
  await expect(queue.getByLabel('地图提示词')).toHaveValue('Remembered coastline')
  await queue.getByRole('button', { name: 'Close', exact: true }).click()

  // 1.0 keeps its defaults: the remembered preferences belong to 2.0.
  await page.goto('/tool/mapStitch')
  await expect(page.getByLabel('Map view')).toHaveValue('topdown')
})
