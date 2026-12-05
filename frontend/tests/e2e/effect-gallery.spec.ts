import { expect, test, type Page } from '@playwright/test'
import gifenc from 'gifenc'

function fixtureGif() {
  const gif = gifenc.GIFEncoder()
  for (const fill of [0, 1]) gif.writeFrame(new Uint8Array(64).fill(fill), 8, 8, { palette: [[255, 80, 0], [0, 120, 255]], delay: 60 })
  gif.finish()
  return Buffer.from(gif.bytes())
}

async function sheetPng(page: Page) {
  return Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 8
    const g = canvas.getContext('2d')!
    g.fillStyle = 'red'
    g.fillRect(0, 0, 8, 8)
    g.fillStyle = 'blue'
    g.fillRect(8, 0, 8, 8)
    return canvas.toDataURL().split(',')[1]
  }), 'base64')
}

async function openLibrary(page: Page) {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Effects', exact: true }).click()
  return page.getByRole('region', { name: 'Publisher effects' })
}

test('effect cards play or pause together, switch styles and keep a customization draft', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  const gif = fixtureGif()
  await page.route('https://frameronin.com/effects/**', async route => {
    const url = route.request().url()
    if (url.endsWith('-sequence.png')) return route.fulfill({ contentType: 'image/png', body: await sheetPng(page) })
    if (url.endsWith('.gif')) return route.fulfill({ contentType: 'image/gif', body: gif })
    return route.abort()
  })
  let library = await openLibrary(page)
  const cards = library.getByRole('list', { name: 'Effect cards' }).getByRole('listitem')
  await expect(cards).toHaveCount(87)
  await library.getByLabel('Element', { exact: true }).selectOption('雷电')
  await expect(cards).toHaveCount(23)
  await library.getByLabel('Element', { exact: true }).selectOption('')

  await library.locator('[data-effect-card="火球凝聚发射 V22"]').click()
  const pick = library.getByLabel(/^Effect \(\d+\)$/)
  await expect(pick).toHaveValue('火球凝聚发射 V22')
  const styles = library.getByRole('group', { name: 'Styles' })
  await expect(styles.getByRole('button')).toHaveText(['V7', 'V22'])
  await styles.getByRole('button', { name: 'V7' }).click()
  await expect(pick).toHaveValue('火球凝聚发射 V7')

  const firstCard = library.locator('[data-effect-card="火焰命中"]')
  await expect(firstCard).toHaveAttribute('data-playing', 'true')
  await library.getByRole('button', { name: 'Pause all GIFs (show still frames)' }).click()
  await expect(firstCard).toHaveAttribute('data-playing', 'false')
  await expect(firstCard.locator('canvas')).toBeVisible()
  await expect(firstCard.locator('img')).toBeHidden()
  await library.getByRole('button', { name: 'Play all GIFs' }).click()
  await expect(firstCard.locator('img')).toBeVisible()

  await firstCard.click()
  await library.getByRole('button', { name: 'Load publisher sample' }).click()
  await expect(library.getByRole('heading', { name: /^Source sample/ })).toBeVisible()
  await expect(library.getByTestId('effect-draft-bar')).toHaveCount(0)
  const swatches = library.getByRole('group', { name: 'Colour presets' })
  await swatches.getByRole('button', { name: /Ice blue/ }).click()
  const color = library.getByLabel('Color', { exact: true })
  await expect(color).toHaveValue('ice blue with white-cyan highlights')
  await swatches.getByRole('button', { name: /Random variation/ }).click()
  await expect(color).toHaveValue(/^random palette variation/)
  await library.getByLabel('Additional instructions', { exact: true }).fill('softer glow')

  await page.reload()
  library = await openLibrary(page)
  await library.getByRole('button', { name: 'Load publisher sample' }).click()
  const draftBar = library.getByTestId('effect-draft-bar')
  await expect(draftBar).toBeVisible()
  await expect(library.getByLabel('Color', { exact: true })).toHaveValue('')
  await draftBar.getByRole('button', { name: 'Continue draft' }).click()
  await expect(library.getByLabel('Color', { exact: true })).toHaveValue(/^random palette variation/)
  await expect(library.getByLabel('Additional instructions', { exact: true })).toHaveValue('softer glow')
  await draftBar.getByRole('button', { name: 'Clear custom draft' }).click()
  await expect(draftBar).toHaveCount(0)
  await page.reload()
  library = await openLibrary(page)
  await library.getByRole('button', { name: 'Load publisher sample' }).click()
  await expect(library.getByRole('heading', { name: /^Source sample/ })).toBeVisible()
  await expect(library.getByTestId('effect-draft-bar')).toHaveCount(0)
})

test('cards that first appear while paused still load a still frame', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  const gif = fixtureGif()
  await page.route('https://frameronin.com/effects/**', route => route.request().url().endsWith('.gif')
    ? route.fulfill({ contentType: 'image/gif', body: gif }) : route.abort())
  const library = await openLibrary(page)
  await library.getByRole('button', { name: 'Pause all GIFs (show still frames)' }).click()
  // Filtering rebuilds the list while paused: its lazy thumbnails must still load and draw their first frame.
  await library.getByLabel('Element', { exact: true }).selectOption('雷电')
  const card = library.getByRole('list', { name: 'Effect cards' }).locator('[data-effect-card]').first()
  await expect(card).toHaveAttribute('data-playing', 'false')
  await expect(card.locator('canvas')).toHaveAttribute('data-poster-ready', 'true')
  await expect(card.locator('img')).toBeHidden()
  const size = await card.locator('canvas').evaluate(canvas => [(canvas as HTMLCanvasElement).width, (canvas as HTMLCanvasElement).height])
  expect(size).toEqual([8, 8])
})

test('cards toggle favourites that persist, and the detail preview pauses and plays', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  const gif = fixtureGif()
  await page.route('https://frameronin.com/effects/**', route => route.request().url().endsWith('.gif')
    ? route.fulfill({ contentType: 'image/gif', body: gif }) : route.abort())
  let library = await openLibrary(page)
  const cards = library.getByRole('list', { name: 'Effect cards' }).getByRole('listitem')
  await library.getByLabel('Favorites', { exact: true }).check()
  await expect(cards).toHaveCount(0)
  await expect(library.getByText('No favorites match yet. Use the heart on a card to add one.')).toBeVisible()
  await library.getByLabel('Favorites', { exact: true }).uncheck()

  const heart = library.getByRole('button', { name: 'Add 火焰命中 to favorites' })
  await heart.click()
  const added = library.getByRole('button', { name: 'Remove 火焰命中 from favorites' })
  await expect(added).toHaveAttribute('aria-pressed', 'true')
  // The card heart and the detail row's Favorite button share one list.
  await library.locator('[data-effect-card="火焰命中"]').click()
  await expect(library.getByRole('button', { name: 'Favorite', exact: true })).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => localStorage.getItem('frameronin-official-effect-favorites'))).toBe('["火焰命中"]')

  await page.reload()
  library = await openLibrary(page)
  await library.getByLabel('Favorites', { exact: true }).check()
  await expect(cards).toHaveCount(1)
  await expect(cards.first().locator('[data-effect-card="火焰命中"]')).toBeVisible()
  await library.getByRole('button', { name: 'Remove 火焰命中 from favorites' }).click()
  await expect(cards).toHaveCount(0)
  await library.getByLabel('Favorites', { exact: true }).uncheck()

  await library.locator('[data-effect-card="火焰命中"]').click()
  await library.getByRole('button', { name: 'Preview sample' }).click()
  const preview = library.getByTestId('effect-detail-preview')
  await expect(preview).toHaveAttribute('data-playing', 'true')
  await expect(preview.locator('img')).toBeVisible()
  await library.getByRole('button', { name: 'Pause detail preview' }).click()
  await expect(preview).toHaveAttribute('data-playing', 'false')
  await expect(preview.locator('img')).toBeHidden()
  await expect(preview.locator('canvas')).toHaveAttribute('data-poster-ready', 'true')
  await expect(preview.locator('canvas')).toBeVisible()
  await library.getByRole('button', { name: 'Play detail preview' }).click()
  await expect(preview.locator('img')).toBeVisible()
})

test('unreadable favourite storage still opens the library', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('frameronin_lang', 'en')
    localStorage.setItem('frameronin-official-effect-favorites', '{not json')
  })
  await page.route('https://frameronin.com/effects/**', route => route.abort())
  const library = await openLibrary(page)
  await expect(library.getByRole('list', { name: 'Effect cards' }).getByRole('listitem')).toHaveCount(87)
  await expect(library.getByRole('button', { name: 'Add 火焰命中 to favorites' })).toHaveAttribute('aria-pressed', 'false')
})
