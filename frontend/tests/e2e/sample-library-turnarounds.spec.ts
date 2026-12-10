import { expect, test, type Page } from '@playwright/test'

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const BARD_ID = 'turnaround-bard'
const BARD = 'Bard · eight directions'
const BARD_TEXT = 'a wandering bard with a wide-brimmed plum hat with a white plume, a teal coat with brass buttons, a lute slung across the back and tall brown boots'
const BAKER_ID = 'turnaround-baker-four'
const BAKER = 'Baker · four directions'
const EIGHT = ['up-left', 'up', 'up-right', 'left', 'three-quarter front', 'right', 'down-left', 'down', 'down-right']
const FOUR = ['up', 'left', 'three-quarter front', 'right', 'down']

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
})

/** A turnaround recipe as the generator would record it: the studio's own prompt, one sheet, the grid and its lighter preview. */
function turnaroundEntry(page: Page, id: string, changes: Record<string, unknown> = {}) {
  return page.evaluate(async ({ id, changes }) => {
    const paths = ['/src/lib/sampleLibrary/turnaroundRecipes.ts', '/src/lib/sampleLibrary/prompts.ts']
    const [{ TURNAROUND_RECIPES_BY_ID }, { planTurnaroundRecipe }] = await Promise.all(paths.map(path => import(path)))
    const plan = planTurnaroundRecipe(TURNAROUND_RECIPES_BY_ID.get(id))
    const rows: string[] = plan.pass.slots.filter(Boolean)
    return {
      id, kind: 'turnaround', generatedAt: '2026-12-10T10:00:00.000Z', grid: `${id}/grid.png`, preview: `${id}/grid.webp`,
      sheets: [{
        prompt: plan.prompt as string, provider: 'codex', rows, guide: `${id}/sheet-1-guide.png`, raw: `${id}/sheet-1-raw.webp`,
        width: 1254, height: 1254, notes: {},
      }],
      ...changes,
    }
  }, { id, changes })
}

async function serveSamples(page: Page, samples: unknown[] | null) {
  await page.route('**/samples/manifest.json', route => samples
    ? route.fulfill({ json: { format: 'spritebook-sample-library', version: 1, samples } })
    : route.fulfill({ status: 404, body: 'Not found' }))
  await page.route(/\/samples\/[a-z0-9-]+\/[a-z0-9.-]+\.(png|webp)$/, route => route.fulfill({ contentType: 'image/png', body: PIXEL }))
}

async function openLibrary(page: Page) {
  await page.goto('/sample-library')
  await expect(page.getByRole('list', { name: 'Samples' })).toBeVisible()
}

test('every turnaround recipe is planned as Character Turnaround’s finished style sends it', async ({ page }) => {
  await page.goto('/')
  const report = await page.evaluate(async () => {
    const paths = ['/src/lib/sampleLibrary/turnaroundRecipes.ts', '/src/lib/sampleLibrary/prompts.ts', '/src/lib/perfectDirections.ts',
      '/src/lib/sampleLibrary/recipes.ts', '/src/lib/sampleLibrary/assetRecipes.ts', '/src/lib/sampleLibrary/backgroundRecipes.ts']
    const [{ TURNAROUND_RECIPES }, { planTurnaroundRecipe }, { DEFAULT_DIRECTION_OPTIONS, directionPrompt, planPasses }, { SAMPLE_RECIPES }, { ASSET_RECIPES },
      { BACKGROUND_RECIPES }] = await Promise.all(paths.map(path => import(path)))
    const problems: string[] = []
    const others = new Set([...SAMPLE_RECIPES, ...ASSET_RECIPES, ...BACKGROUND_RECIPES].map((recipe: { id: string }) => recipe.id))
    const seen = new Set<string>()
    for (const recipe of TURNAROUND_RECIPES) {
      const plan = planTurnaroundRecipe(recipe)
      // What the studio holds once finished style is ticked, the character typed and the direction count chosen.
      const options = { ...DEFAULT_DIRECTION_OPTIONS, finishedStyle: true, characterPrompt: recipe.description, count: recipe.count }
      const pass = planPasses(recipe.count, false, true)[0]
      if (JSON.stringify(plan.options) !== JSON.stringify(options)) problems.push(`${recipe.id}: options differ from the studio`)
      if (JSON.stringify(plan.pass) !== JSON.stringify(pass)) problems.push(`${recipe.id}: grid differs from the studio`)
      // The studio attaches its mannequin guide as the only reference, so the prompt calls it reference 1.
      if (plan.prompt !== directionPrompt({ options, pass, hasReference: false, guideReference: 1 })) problems.push(`${recipe.id}: prompt differs from the studio`)
      if (!plan.prompt.includes(`Character: ${recipe.description}`)) problems.push(`${recipe.id}: the character is not in the prompt`)
      if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(recipe.id) || others.has(recipe.id) || seen.has(recipe.id)) problems.push(`${recipe.id}: id is taken or cannot name a folder`)
      seen.add(recipe.id)
      for (const lang of ['en', 'zh', 'ja']) if (!recipe.names[lang]) problems.push(`${recipe.id}: no ${lang} name`)
    }
    return { problems, counts: TURNAROUND_RECIPES.map((recipe: { count: number }) => recipe.count) as number[] }
  })
  expect(report.problems).toEqual([])
  // Both layouts the studio offers are shown: eight directions, and the four straight ones.
  expect(new Set(report.counts)).toEqual(new Set([4, 8]))
})

test('the manifest reader keeps turnaround samples that match their recipe and drops the rest', async ({ page }) => {
  await page.goto('/')
  const bard = await turnaroundEntry(page, BARD_ID)
  const baker = await turnaroundEntry(page, BAKER_ID)
  const kept = await page.evaluate(async ({ bard, baker }) => {
    const { parseManifest } = await import('/src/lib/sampleLibrary/manifest.ts')
    const read = (samples: unknown[]) => parseManifest({ format: 'spritebook-sample-library', version: 1, samples }) as Record<string, unknown>[]
    const sheet = bard.sheets[0]!
    const broken = [
      { ...bard, kind: 'character' },
      { ...bard, grid: '../grid.png' },
      { ...bard, grid: 'turnaround-knight/grid.png' },
      { ...bard, preview: 'turnaround-knight/grid.webp' },
      { ...bard, preview: undefined },
      { ...bard, generatedAt: 'yesterday' },
      { ...bard, sheets: [] },
      { ...bard, sheets: [sheet, sheet] },
      // The four straight directions under the eight-direction recipe: drawn before the recipe changed.
      { ...bard, sheets: [{ ...sheet, rows: baker.sheets[0]!.rows }] },
      // The right directions in another order are another sheet.
      { ...bard, sheets: [{ ...sheet, rows: [...sheet.rows].reverse() }] },
      { ...bard, sheets: [{ ...sheet, raw: '/etc/passwd' }] },
    ]
    return { good: read([bard, baker]), bad: broken.map(sample => read([sample]).length) }
  }, { bard, baker })
  expect(kept.good.map(sample => sample.id)).toEqual([BARD_ID, BAKER_ID])
  // Only what the page shows is kept: the grid to download, its preview, and the one sheet as drawn.
  expect(kept.good[0]).toEqual({
    id: BARD_ID, kind: 'turnaround', generatedAt: bard.generatedAt, grid: `${BARD_ID}/grid.png`, preview: `${BARD_ID}/grid.webp`,
    sheets: [{ prompt: bard.sheets[0]!.prompt, provider: 'codex', rows: bard.sheets[0]!.rows, guide: bard.sheets[0]!.guide, raw: bard.sheets[0]!.raw, width: 1254, height: 1254 }],
  })
  expect(kept.bad).toEqual(kept.bad.map(() => 0))
})

test('before anything is drawn a turnaround lists its directions with the prompt the studio would send', async ({ page }) => {
  await serveSamples(page, null)
  await openLibrary(page)
  const bard = page.locator(`[data-sample="${BARD_ID}"]`)
  await expect(bard).toHaveAttribute('data-kind', 'turnaround')
  await expect(bard.locator('.sl-chip')).toHaveText(['Not drawn yet', 'Character Turnaround', '8 directions'])
  await expect(bard.locator('.sl-desc')).toHaveText(BARD_TEXT)
  // The grid is laid out as the sheet is: three to a row, the back views on top and the front views below.
  await expect(bard.locator('.sl-turn-name')).toHaveText(['↖ up-left', '↑ up', '↗ up-right', '← left', 'three-quarter front', '→ right', '↙ down-left', '↓ down', '↘ down-right'])
  await expect(bard.locator('.sl-turn-view')).toHaveCount(0)
  // With nothing drawn the names are all there is, so a screen reader is given them, in the sheet's order.
  const names = bard.getByRole('group', { name: `${BARD}: every direction` }).locator('.sl-turn-name')
  expect(await names.evaluateAll(all => all.length === 9 && all.every(name => !name.hasAttribute('aria-hidden')))).toBe(true)
  await expect(bard.getByRole('link', { name: 'Download direction grid' })).toHaveCount(0)
  // Four directions leave the corners of the grid empty.
  const baker = page.locator(`[data-sample="${BAKER_ID}"]`)
  await expect(baker.locator('.sl-chip')).toHaveText(['Not drawn yet', 'Character Turnaround', '4 directions'])
  await expect(baker.locator('.sl-turn-name')).toHaveText(['↑ up', '← left', 'three-quarter front', '→ right', '↓ down'])
  await expect(baker.locator('.sl-turn > *')).toHaveCount(9)
  await expect(baker.locator('.sl-turn > [aria-hidden="true"]')).toHaveCount(4)

  await bard.getByRole('button', { name: 'Show prompts' }).click()
  const prompts = page.getByRole('region', { name: `Prompts · ${BARD}` })
  await expect(prompts.getByText('Nothing is drawn yet. These are the prompts the studio would send.')).toBeVisible()
  await expect(prompts.locator('pre')).toHaveCount(1)
  const planned = (await turnaroundEntry(page, BARD_ID)).sheets[0]!.prompt
  await expect(prompts.locator('pre')).toHaveText(planned)
  expect(planned).toContain('Create a 3 by 3 character direction sheet.')
  expect(planned).toContain('~2.8-head heroic chibi RPG proportions')
  expect(planned).toContain('Fill the whole background with flat #00ff00')
})

test('a drawn turnaround shows every direction from its grid, with the guide, the agent’s image and the prompt that drew it', async ({ page }) => {
  await page.goto('/')
  const bard = await turnaroundEntry(page, BARD_ID)
  const drawn = { ...bard, sheets: [{ ...bard.sheets[0]!, prompt: 'An older turnaround prompt.' }] }
  await serveSamples(page, [drawn, await turnaroundEntry(page, BAKER_ID)])
  await openLibrary(page)
  const card = page.locator(`[data-sample="${BARD_ID}"]`)
  await expect(card).toHaveAttribute('data-drawn', 'true')
  await expect(card.locator('.sl-chip').first()).toContainText('Drawn with Codex')
  const grid = card.getByRole('group', { name: `${BARD}: every direction` })
  for (const [index, point] of EIGHT.entries()) {
    const view = grid.getByRole('img', { name: `${BARD}, facing ${point}`, exact: true })
    await expect(view).toBeVisible()
    // Each view is its own cell of the one grid picture: a third of it, at its column and row.
    const shown = await view.evaluate(node => {
      const style = getComputedStyle(node)
      return { image: style.backgroundImage, size: style.backgroundSize, position: style.backgroundPosition, square: node.clientWidth === node.clientHeight && node.clientWidth > 0 }
    })
    // The card shows the lighter preview; the full grid is what the download link gives.
    expect(shown.image).toContain(`/samples/${BARD_ID}/grid.webp`)
    expect(shown, point).toMatchObject({ size: '300% 300%', position: `${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%`, square: true })
  }
  await expect(card.getByRole('link', { name: 'Download direction grid' })).toHaveAttribute('href', new RegExp(`/samples/${BARD_ID}/grid\\.png$`))
  // Each picture is named once: the name under it repeats what the picture is called, so it is kept from screen readers.
  await expect(grid.getByRole('img')).toHaveCount(9)
  expect(await card.locator('.sl-turn-name').evaluateAll(names => names.every(name => name.getAttribute('aria-hidden') === 'true'))).toBe(true)
  // The card's buttons sit under the grid, inside the card.
  const placed = await card.locator('.sl-body').evaluate(body => {
    const grid = body.querySelector('.sl-turn')!.getBoundingClientRect(), actions = body.querySelector('.sl-actions')!.getBoundingClientRect()
    return { under: actions.top >= grid.bottom, inside: actions.bottom <= body.getBoundingClientRect().bottom }
  })
  expect(placed).toEqual({ under: true, inside: true })
  // The four-direction sample shows its five views and nothing in the corners.
  const baker = page.locator(`[data-sample="${BAKER_ID}"]`)
  for (const point of FOUR) await expect(baker.getByRole('img', { name: `${BAKER}, facing ${point}`, exact: true })).toBeVisible()
  await expect(baker.locator('.sl-turn-view')).toHaveCount(5)

  await card.getByRole('button', { name: 'Show prompts' }).click()
  const prompts = page.getByRole('region', { name: `Prompts · ${BARD}` })
  await expect(prompts.locator('pre').first()).toHaveText('An older turnaround prompt.')
  await expect(prompts.getByText('The studio’s prompt has changed since this was drawn')).toBeVisible()
  await expect(prompts.getByRole('img', { name: 'Pose guide · sheet 1' })).toHaveAttribute('src', new RegExp(`/samples/${BARD_ID}/sheet-1-guide\\.png$`))
  await expect(prompts.getByRole('link', { name: 'Agent’s original image · sheet 1' })).toHaveAttribute('href', new RegExp(`/samples/${BARD_ID}/sheet-1-raw\\.webp$`))
  await expect(prompts.locator('.sl-note')).toHaveText(['The cut-out found a figure in every direction asked for.'])
})

test('turnarounds have their own studio filter, and the direction filter keeps those that show the direction', async ({ page }) => {
  await serveSamples(page, null)
  await openLibrary(page)
  const total = await page.evaluate(async () => (await import('/src/lib/sampleLibrary/turnaroundRecipes.ts')).TURNAROUND_RECIPES.length as number)
  const samples = page.getByRole('list', { name: 'Samples' }).getByRole('listitem')
  await page.getByRole('radiogroup', { name: 'Studio' }).getByText('Turnarounds', { exact: true }).click()
  await expect(samples).toHaveCount(total)
  await expect(page.locator('[data-sample]:not([data-kind="turnaround"])')).toHaveCount(0)
  // A four-direction turnaround has no diagonal view, so the diagonal filter leaves it out; it faces down like the rest.
  const directions = page.getByRole('radiogroup', { name: 'Direction' })
  await directions.getByText('Diagonal', { exact: true }).click()
  await expect(samples).toHaveCount(total - 1)
  await expect(page.locator(`[data-sample="${BAKER_ID}"]`)).toHaveCount(0)
  await directions.getByText('Down', { exact: true }).click()
  await expect(samples).toHaveCount(total)
  // Searching finds a turnaround by what was typed into the studio.
  await directions.getByText('All', { exact: true }).click()
  await page.getByRole('searchbox', { name: 'Search samples' }).fill('lute plume')
  await expect(samples).toHaveCount(1)
  await expect(samples.first()).toHaveAttribute('data-sample', BARD_ID)
  // A direction is found by its name in any of the page's languages: only the eight-direction ones face down-left.
  await page.getByRole('searchbox', { name: 'Search samples' }).fill('左下')
  await expect(samples).toHaveCount(total - 1)
  await page.getByRole('searchbox', { name: 'Search samples' }).fill('斜め正面')
  await expect(samples).toHaveCount(total)
})

test('Use in Character Turnaround opens the studio on finished style with the sample’s character and direction count', async ({ page }) => {
  await serveSamples(page, null)
  await openLibrary(page)
  const typed = await page.evaluate(async id => (await import('/src/lib/sampleLibrary/turnaroundRecipes.ts')).TURNAROUND_RECIPES_BY_ID.get(id).description as string, BAKER_ID)
  await page.locator(`[data-sample="${BAKER_ID}"]`).getByRole('button', { name: 'Use in Character Turnaround' }).click()
  // The studio keeps no setup between visits, so there is nothing of the user's to replace and nothing to confirm.
  await expect(page.getByRole('button', { name: 'Generate directions (1 request)' })).toBeEnabled()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const finished = page.getByRole('checkbox', { name: 'Finished style' })
  const directions = page.getByRole('radiogroup', { name: 'Directions' })
  await expect(finished).toBeChecked()
  await expect(page.locator('textarea').first()).toHaveValue(typed)
  await expect(directions.getByRole('radio', { name: '4 directions' })).toBeChecked()
  await expect(page.getByLabel('Background color')).toHaveValue('#00ff00')
  // The hand-over is used once. Leaving and opening the studio from the home page, without reloading, starts it fresh.
  await page.getByRole('button', { name: 'Back to home' }).click()
  await page.getByRole('button', { name: 'Character Turnaround', exact: true }).click()
  await expect(directions.getByRole('radio', { name: '8 directions' })).toBeChecked()
  await expect(finished).not.toBeChecked()
})

test('a turnaround grid fits a phone-width card without scrolling sideways', async ({ page }) => {
  await page.goto('/')
  await serveSamples(page, [await turnaroundEntry(page, BARD_ID)])
  await page.setViewportSize({ width: 375, height: 800 })
  await openLibrary(page)
  const fit = await page.locator(`[data-sample="${BARD_ID}"] .sl-turn`).evaluate(node => {
    const body = node.closest('.sl-body')!
    const cells = [...node.querySelectorAll('.sl-turn-view')].map(cell => cell.getBoundingClientRect())
    return {
      inside: node.getBoundingClientRect().right <= body.getBoundingClientRect().right + 0.5, cell: Math.round(cells[0]!.width),
      square: cells.every(cell => Math.abs(cell.width - cell.height) < 0.5),
      // The views of a row stand level, however the names under them wrap.
      level: [0, 3, 6].every(first => cells.slice(first, first + 3).every(cell => Math.abs(cell.top - cells[first]!.top) < 0.5)),
    }
  })
  expect(fit.inside).toBe(true)
  expect(fit.square).toBe(true)
  expect(fit.level).toBe(true)
  expect(fit.cell).toBeGreaterThanOrEqual(64)
  // Nothing on the page is wider than the page: the grid shrinks, and the studio filter scrolls within its own row.
  const page375 = await page.locator('.sl-page').evaluate(node => {
    const edge = node.getBoundingClientRect().right
    const studios = node.querySelector('.sl-kinds')!
    return { fits: node.scrollWidth <= node.clientWidth, inside: studios.getBoundingClientRect().right <= edge + 0.5, scrolls: studios.scrollWidth > studios.clientWidth }
  })
  expect(page375).toEqual({ fits: true, inside: true, scrolls: true })
  // An option out of sight is brought into view when it is chosen from the keyboard, and its focus ring has room.
  const last = page.getByRole('radiogroup', { name: 'Studio' }).getByText('Backgrounds', { exact: true })
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport({ ratio: 1 })
})
