import JSZip from 'jszip'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAQCAYAAACm53kpAAAAfklEQVR4nGNgoAF4stvpPy3MHVFgNBCpAMgORDtV6f/Y8IjQD1IICjlsmBhDhrR+mOY5/qpYMSFDhrr+AXfAQOvHm3yISUZDXT/YgHILKTiGaUIWI+SAoawfwwBYiJLrgKGmf8BjYKD1D3ghNND6cTYgiG1QDHX9o2AUjEAAABF7ATrjYC5jAAAAAElFTkSuQmCC',
  'base64',
)

test('explicit map queue keeps successful tiles and resumes with overlap and previous image', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  const requests: string[] = []
  let finishFirst!: () => void
  const firstResponse = new Promise<void>(resolve => { finishFirst = resolve })
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true, antigravity: true, claude: true } }))
  await page.route('**/api/image-agents/generate-with-reference', async route => {
    requests.push(route.request().postDataBuffer()!.toString('latin1'))
    expect(await route.request().headerValue('X-FrameRonin-Image-Agent-Token')).toBe('fixture-map-token')
    if (requests.length === 1) await firstResponse
    if (requests.length === 2) await route.fulfill({ status: 503, json: { detail: 'temporary failure' } })
    else await route.fulfill({ contentType: 'image/png', body: png })
  })
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
  await page.getByLabel('Map view').selectOption('sideScroll')
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: png })
  await page.getByRole('button', { name: '自动扩图' }).click()
  await page.getByRole('button', { name: '连接本地生成代理' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('fixture-map-token')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(dialog.getByText('Codex detected locally.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: '自动扩图' }).click()
  await dialog.getByLabel('地图提示词').fill('A mossy road')
  expect(requests).toHaveLength(0)
  await dialog.getByRole('button', { name: '开始生成 2 块' }).click()
  await expect.poll(() => requests.length).toBe(1)
  await dialog.getByRole('button', { name: '停止队列' }).click()
  await expect(dialog.getByRole('button', { name: '等待当前图块' })).toBeDisabled()
  await page.keyboard.press('b')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: /开始生成/ })).toHaveCount(0)
  finishFirst()
  await expect(dialog.getByRole('status')).toHaveText('已停止，已完成 1 块。')
  expect(requests).toHaveLength(1)
  await expect(page.locator('.map-stitch-neighbor-uploaded')).toHaveCount(1)
  await dialog.getByRole('button', { name: '开始生成 1 块' }).click()
  await expect(dialog.getByRole('status')).toContainText('temporary failure')
  await expect(page.locator('.map-stitch-neighbor-uploaded')).toHaveCount(1)
  await dialog.getByRole('button', { name: '开始生成 1 块' }).click()
  await expect(page.locator('.map-stitch-neighbor-uploaded')).toHaveCount(2)
  expect(requests).toHaveLength(3)
  expect(requests.every(body => body.includes('side-scrolling camera'))).toBe(true)
  expect(requests[0]).toContain('filename="seed.png"')
  for (const body of requests.slice(1)) {
    expect(body).toContain('filename="tile_0.85,0.png"')
    expect(body).toContain('overlap_template.png')
  }
})


test('stitch and region projects reopen together with their views and original artwork', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
  await page.getByLabel('Map view').selectOption('angled45')
  await page.getByRole('button', { name: 'Generate map image' }).click()
  const generator = page.getByRole('dialog')
  await expect(generator.getByLabel('Image description')).toHaveValue(/45° oblique/)
  await generator.getByRole('button', { name: 'Close', exact: true }).click()
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: png })
  await page.getByRole('button', { name: 'Copy to layer editor' }).click()
  await expect(page.getByLabel('Map view')).toHaveValue('angled45')
  await expect(page.getByText('64 × 16 px')).toBeVisible()
  await page.getByRole('checkbox', { name: 'Hide region' }).check()
  await page.getByRole('button', { name: 'Return to stitching' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '保存拼接状态' }).click()
  const saved = await readFile((await (await download).path())!)
  const state = await JSZip.loadAsync(saved)
  const regions = await JSZip.loadAsync(await state.file('region-project.zip')!.async('uint8array'))
  const ground = await regions.file('sources/0-ground.png')!.async('base64')
  const pixelsMatch = await page.evaluate(async ([original, copy]) => {
    async function pixels(data: string) {
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data
    }
    const [a, b] = await Promise.all([pixels(original), pixels(copy)])
    return a.length === b.length && a.every((value, i) => value === b[i])
  }, [png.toString('base64'), ground])
  expect(pixelsMatch).toBe(true)
  await page.getByLabel('Map view').selectOption('sideScroll')
  await page.locator('input[type=file]').last().setInputFiles({ name: 'map.zip', mimeType: 'application/zip', buffer: saved })
  await expect(page.getByLabel('Map view')).toHaveValue('angled45')
  await page.getByRole('button', { name: 'Resume layer copy' }).click()
  await expect(page.getByRole('checkbox', { name: 'Hide region' })).toBeChecked()
})
