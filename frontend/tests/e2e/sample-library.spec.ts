import { expect, test, type Page } from '@playwright/test'

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
})

/** The knight as the generator would record it, with the prompts the studio writes today unless `prompt` replaces one. */
async function knightEntry(page: Page, sheetPrompt?: string) {
  const prompts = await page.evaluate(async () => {
    const recipes = '/src/lib/sampleLibrary/recipes.ts', planning = '/src/lib/sampleLibrary/prompts.ts'
    const { SAMPLE_RECIPES_BY_ID } = await import(recipes)
    const { planRecipe } = await import(planning)
    const plan = planRecipe(SAMPLE_RECIPES_BY_ID.get('knight-movement'))
    return { reference: plan.referencePrompt, sheets: plan.prompts as string[] }
  })
  const rows = ['a001', 'a002', 'a003', 'a004', 'a005', 'a006']
  return {
    id: 'knight-movement', kind: 'character', generatedAt: '2026-12-09T10:00:00.000Z', cell: 96, fps: 8,
    rows: rows.map(id => ({ id, frames: 6 })), atlas: 'knight-movement/atlas.png',
    reference: { prompt: prompts.reference, provider: 'codex', image: 'knight-movement/reference.webp' },
    sheets: prompts.sheets.map((prompt, index) => ({
      prompt: index === 0 && sheetPrompt ? sheetPrompt : prompt, provider: 'codex', rows: rows.slice(index * 2, index * 2 + 2),
      guide: `knight-movement/sheet-${index + 1}-guide.png`, raw: `knight-movement/sheet-${index + 1}-raw.webp`, width: 1536, height: 1024,
      notes: index === 2
        ? { missing: [], short: [{ id: 'a006', found: 5, expected: 6 }], mirrored: ['a005'], aspect: false }
        : { missing: [], short: [], mirrored: [], aspect: false },
    })),
  }
}

/** How many recipes the library lists; the page must already be on the app. */
function recipeCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const paths = ['/src/lib/sampleLibrary/recipes.ts', '/src/lib/sampleLibrary/assetRecipes.ts', '/src/lib/sampleLibrary/backgroundRecipes.ts',
      '/src/lib/sampleLibrary/turnaroundRecipes.ts']
    const [{ SAMPLE_RECIPES }, { ASSET_RECIPES }, { BACKGROUND_RECIPES }, { TURNAROUND_RECIPES }] = await Promise.all(paths.map(path => import(path)))
    return SAMPLE_RECIPES.length + ASSET_RECIPES.length + BACKGROUND_RECIPES.length + TURNAROUND_RECIPES.length as number
  })
}

async function serveSamples(page: Page, samples: unknown[] | null) {
  await page.route('**/samples/manifest.json', route => samples
    ? route.fulfill({ json: { format: 'spritebook-sample-library', version: 1, samples } })
    : route.fulfill({ status: 404, body: 'Not found' }))
  await page.route(/\/samples\/[a-z0-9-]+\/[a-z0-9.-]+\.(png|webp)$/, route => route.fulfill({ contentType: 'image/png', body: PIXEL }))
}

test('the manifest reader keeps valid samples and drops malformed or unsafe ones', async ({ page }) => {
  await page.goto('/')
  const good = await knightEntry(page)
  const read = await page.evaluate(async good => {
    const path = '/src/lib/sampleLibrary/manifest.ts'
    const { parseManifest } = await import(path)
    const manifest = (samples: unknown[]) => ({ format: 'spritebook-sample-library', version: 1, samples })
    const ids = (value: unknown) => parseManifest(value).map((sample: { id: string }) => sample.id)
    return {
      good: ids(manifest([good])),
      wrongFormat: ids({ format: 'something-else', version: 1, samples: [good] }),
      notAnObject: ids('<!doctype html>'),
      unknownRecipe: ids(manifest([{ ...good, id: 'no-such-recipe' }])),
      escapingPath: ids(manifest([{ ...good, atlas: '../secret/atlas.png' }])),
      remotePath: ids(manifest([{ ...good, reference: { ...good.reference, image: 'https://example.com/x.png' } }])),
      unknownAction: ids(manifest([{ ...good, rows: [{ id: 'zzz', frames: 6 }] }])),
      badCell: ids(manifest([{ ...good, cell: 0 }])),
      // A cell far larger than the studio draws would not fit the page.
      hugeCell: ids(manifest([{ ...good, cell: 512 }])),
      newerVersion: ids({ format: 'spritebook-sample-library', version: 2, samples: [good] }),
      escapingSheet: ids(manifest([{ ...good, sheets: good.sheets.map(sheet => ({ ...sheet, raw: 'knight-movement/../x.webp' })) }])),
      // The sample must be its recipe as it stands: every action once, in the recipe's order.
      otherOrder: ids(manifest([{ ...good, rows: [...good.rows].reverse() }])),
      fewerActions: ids(manifest([{ ...good, rows: good.rows.slice(0, 4) }])),
      sheetMissing: ids(manifest([{ ...good, sheets: good.sheets.slice(0, 2) }])),
      sheetTwice: ids(manifest([{ ...good, sheets: [...good.sheets, good.sheets[0]] }])),
      // Notes are a courtesy: unreadable ones are left out, the sample stays.
      badNotes: parseManifest(manifest([{ ...good, sheets: good.sheets.map(sheet => ({ ...sheet, notes: 'none' })) }]))
        .map((sample: { sheets: { notes: unknown }[] }) => sample.sheets[2].notes),
      mixed: ids(manifest([{ ...good, sheets: 'none' }, good, good])),
    }
  }, good)
  expect(read).toEqual({
    good: ['knight-movement'], wrongFormat: [], notAnObject: [], unknownRecipe: [], escapingPath: [], remotePath: [],
    unknownAction: [], badCell: [], hugeCell: [], newerVersion: [], escapingSheet: [], otherOrder: [], fewerActions: [],
    sheetMissing: [], sheetTwice: [], badNotes: [{ missing: [], short: [], mirrored: [], aspect: false }], mixed: ['knight-movement'],
  })
})

test('a manifest that cannot be read says so and offers a retry, instead of listing everything as not drawn', async ({ page }) => {
  await page.goto('/')
  const entry = await knightEntry(page)
  let broken = true
  await page.route('**/samples/manifest.json', route => broken
    ? route.fulfill({ status: 500, contentType: 'text/plain', body: 'Server error' })
    : route.fulfill({ json: { format: 'spritebook-sample-library', version: 1, samples: [entry] } }))
  await page.route(/\/samples\/[a-z0-9-]+\/[a-z0-9.-]+\.(png|webp)$/, route => route.fulfill({ contentType: 'image/png', body: PIXEL }))
  await page.goto('/sample-library')
  await expect(page.getByText('The sample list could not be loaded.')).toBeVisible()
  await expect(page.getByText(/of \d+ drawn/)).toHaveCount(0)
  broken = false
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText('The sample list could not be loaded.')).toHaveCount(0)
  await expect(page.getByText(`1 of ${await recipeCount(page)} drawn`)).toBeVisible()

  // A truncated manifest is a failure too, not an empty library.
  await page.unroute('**/samples/manifest.json')
  await page.route('**/samples/manifest.json', route => route.fulfill({ contentType: 'application/json', body: '{"format":"spritebook-sample-lib' }))
  await page.reload()
  await expect(page.getByText('The sample list could not be loaded.')).toBeVisible()
})

test('every recipe is planned with Character Studio’s own prompts and batches', async ({ page }) => {
  await page.goto('/')
  const report = await page.evaluate(async () => {
    const paths = ['/src/lib/sampleLibrary/recipes.ts', '/src/lib/sampleLibrary/prompts.ts', '/src/lib/customActions/catalog.ts',
      '/src/lib/customActions/jobs.ts', '/src/lib/customActions/selection.ts']
    const [{ SAMPLE_RECIPES }, { planRecipe }, { CATALOG_BY_ID }, { planJobs, jobPrompt }, { normalizeSelection }] = await Promise.all(paths.map(path => import(path)))
    const problems: string[] = []
    const directions = new Set<string>()
    for (const recipe of SAMPLE_RECIPES) {
      const plan = planRecipe(recipe)
      const choices = recipe.actions.map((id: string) => ({ id, frames: CATALOG_BY_ID.get(id)?.frames ?? 0 }))
      // The studio keeps a selection in catalogue order, so a recipe in another order would not reproduce its batches.
      if (JSON.stringify(normalizeSelection(choices)) !== JSON.stringify(choices)) problems.push(`${recipe.id}: actions are not in catalogue order`)
      const expected = planJobs(choices, 2, false).map((job: unknown) => jobPrompt(job, plan.settings, true))
      if (JSON.stringify(plan.prompts) !== JSON.stringify(expected)) problems.push(`${recipe.id}: prompts differ from the studio`)
      if (!plan.referencePrompt.includes(recipe.description)) problems.push(`${recipe.id}: reference prompt lacks the description`)
      for (const id of recipe.actions) directions.add(CATALOG_BY_ID.get(id).facingText ? 'diagonal' : CATALOG_BY_ID.get(id).facing)
    }
    const ids = SAMPLE_RECIPES.map((recipe: { id: string }) => recipe.id)
    return { problems, unique: new Set(ids).size === ids.length, count: ids.length, directions: [...directions].sort() }
  })
  expect(report.problems).toEqual([])
  expect(report.unique).toBe(true)
  expect(report.count).toBeGreaterThanOrEqual(10)
  expect(report.directions).toEqual(['diagonal', 'down', 'left', 'up'])
})

test('the character samples show most kinds of movement: the kinds no sample draws are listed here', async ({ page }) => {
  await page.goto('/')
  const undrawn = await page.evaluate(async () => {
    const [{ SAMPLE_RECIPES }, { CATALOG, CATALOG_BY_ID }] = await Promise.all(['/src/lib/sampleLibrary/recipes.ts', '/src/lib/customActions/catalog.ts'].map(path => import(/* @vite-ignore */ path)))
    const drawn = new Set(SAMPLE_RECIPES.flatMap((recipe: { actions: string[] }) => recipe.actions.map(id => CATALOG_BY_ID.get(id).motion as string)))
    return [...new Set((CATALOG as { motion: string }[]).map(action => action.motion))].filter(motion => !drawn.has(motion)).sort()
  })
  // Emotes, resting, thrown weapons and the sword and spear moves between a slash and a thrust each have a sample.
  // A new sample that draws one of these kinds takes it off this list.
  expect(undrawn).toEqual(['doubleStab', 'smash'])
})

test('before anything is drawn the library still lists every recipe with the prompts the studio would send', async ({ page }) => {
  await serveSamples(page, null)
  await page.goto('/sample-library')
  await expect(page.getByRole('heading', { name: 'Sample library', exact: true })).toBeVisible()
  const samples = page.getByRole('list', { name: 'Samples' }).getByRole('listitem')
  await expect(samples).toHaveCount(await recipeCount(page))
  const knight = page.locator('[data-sample="knight-movement"]')
  await expect(knight.getByRole('heading', { name: 'Knight · idle and walk, three directions' })).toBeVisible()
  await expect(knight.getByText('Not drawn yet')).toBeVisible()
  await expect(knight.getByText('a young knight in polished steel plate armour', { exact: false })).toBeVisible()
  await knight.getByRole('button', { name: 'Show prompts' }).click()
  const prompts = page.getByRole('region', { name: 'Prompts · Knight · idle and walk, three directions' })
  await expect(prompts.getByText('Create one character reference sheet', { exact: false })).toBeVisible()
  await expect(prompts.getByText('Row 1 — Idle · down: standing idle with gentle breathing', { exact: false })).toBeVisible()
  await expect(prompts.getByRole('heading', { name: 'Sheet 3 · Walk · left, Walk · up' })).toBeVisible()
})

test('a drawn sample shows its reference, animated actions, the agent’s sheets, clean-up notes and the prompts', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  const entry = await knightEntry(page, 'An earlier wording of the sheet prompt.')
  await serveSamples(page, [entry])
  await page.goto('/sample-library')
  const knight = page.locator('[data-sample="knight-movement"]')
  await expect(knight.getByRole('img', { name: 'Appearance reference · Knight · idle and walk, three directions' })).toBeVisible()
  await expect(knight.getByText('Codex', { exact: true })).toBeVisible()
  await expect(knight.getByText('Not drawn yet')).toHaveCount(0)

  // Each action plays from its own row of the atlas: Walk · left is row 5 of 6, six frames at 8 FPS.
  const walkLeft = knight.getByRole('img', { name: 'Walk · left', exact: true })
  await expect(walkLeft).toHaveAttribute('data-row', '4')
  await expect(walkLeft).toHaveAttribute('data-frames', '6')
  await expect(walkLeft).toHaveCSS('animation-duration', '0.75s')
  await expect(walkLeft).toHaveCSS('animation-play-state', 'running')
  await page.getByRole('button', { name: 'Pause animations' }).click()
  await expect(walkLeft).toHaveCSS('animation-play-state', 'paused')

  await knight.getByRole('button', { name: 'Show prompts' }).click()
  const prompts = page.getByRole('region', { name: 'Prompts · Knight · idle and walk, three directions' })
  await expect(prompts.getByRole('img', { name: 'Pose guide · sheet 1' })).toBeVisible()
  await expect(prompts.getByRole('link', { name: 'Agent’s original image · sheet 1' })).toHaveAttribute('href', /\/samples\/knight-movement\/sheet-1-raw\.webp$/)
  await expect(prompts.getByText('An earlier wording of the sheet prompt.')).toBeVisible()
  // Sheet 1 was drawn from an older prompt, the others from today's.
  await expect(prompts.getByText('The studio’s prompt has changed since this was drawn')).toHaveCount(1)
  await expect(prompts.getByText('Walk · left: the model drew it facing right; the clean-up turned it to face left.')).toBeVisible()
  await expect(prompts.getByText('Walk · up: 5 of 6 frames drawn.')).toBeVisible()
  await prompts.getByRole('button', { name: 'Copy prompt of sheet 1' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('An earlier wording of the sheet prompt.')

  // Samples that are not drawn stay listed after the drawn ones.
  await expect(page.getByRole('list', { name: 'Samples' }).getByRole('listitem').first()).toHaveAttribute('data-sample', 'knight-movement')
  await expect(page.getByRole('list', { name: 'Samples' }).getByRole('listitem')).toHaveCount(await recipeCount(page))
})

test('direction and search filters narrow the list', async ({ page }) => {
  await serveSamples(page, null)
  await page.goto('/sample-library')
  const samples = page.getByRole('list', { name: 'Samples' }).getByRole('listitem')
  // Turnarounds face directions too (their own spec covers them); these are the characters in motion.
  await page.getByRole('radiogroup', { name: 'Studio' }).getByText('Characters', { exact: true }).click()
  await page.getByRole('radiogroup', { name: 'Direction' }).getByText('Diagonal', { exact: true }).click()
  await expect(samples).toHaveCount(3)
  await expect(samples.first()).toHaveAttribute('data-sample', 'scout-running')
  await expect(samples.nth(1)).toHaveAttribute('data-sample', 'squire-diagonal')
  await expect(samples.last()).toHaveAttribute('data-sample', 'bard-eight-directions')
  // A row turned away from the viewer shows the up-left arrow, not the down-left one.
  await expect(samples.nth(1).locator('.sl-action-meta')).toHaveText([/^↙ Diagonal/, /^↖ Diagonal/, /^↙ Diagonal/, /^↖ Diagonal/])
  await page.getByRole('radiogroup', { name: 'Direction' }).getByText('All', { exact: true }).click()
  // The search runs over every studio's samples; the studio filter keeps it to the characters.
  await page.getByRole('searchbox', { name: 'Search samples' }).fill('heal')
  await expect(samples).toHaveCount(1)
  await expect(samples.first()).toHaveAttribute('data-sample', 'cleric-staff')
  await page.getByRole('searchbox', { name: 'Search samples' }).fill('nothing like this')
  await expect(page.getByText('No sample matches.')).toBeVisible()
})

test('Use in Character Studio hands over the description, the actions, the caster switch and the reference', async ({ page }) => {
  await page.goto('/')
  const entry = await knightEntry(page)
  await serveSamples(page, [entry])
  await page.goto('/sample-library')
  await page.locator('[data-sample="knight-movement"]').getByRole('button', { name: 'Use in Character Studio' }).click()
  await expect(page).toHaveURL(/\/tool\/customActions$/)
  await expect(page.getByRole('textbox', { name: 'Character description' })).toHaveValue(/^a young knight in polished steel plate armour/)
  await expect(page.getByRole('status').filter({ hasText: 'actions selected' })).toHaveText('6 actions selected · 36 frames')
  await expect(page.getByText('knight-movement-reference', { exact: false })).toBeVisible()
  await expect(page.getByRole('switch', { name: 'No weapons — cast spells instead' })).not.toBeChecked()

  // A caster recipe that is not drawn hands over without a reference.
  await page.goBack()
  await page.locator('[data-sample="fire-mage-spells"]').getByRole('button', { name: 'Use in Character Studio' }).click()
  await expect(page.getByRole('textbox', { name: 'Character description' })).toHaveValue(/^a fire mage in a deep red robe/)
  await expect(page.getByRole('switch', { name: 'No weapons — cast spells instead' })).toBeChecked()
  await expect(page.getByRole('status').filter({ hasText: 'actions selected' })).toHaveText('4 actions selected · 24 frames')
  await expect(page.getByText('knight-movement-reference', { exact: false })).toHaveCount(0)
})

test('a setup the user made in Character Studio is replaced only after they agree', async ({ page }) => {
  await serveSamples(page, null)
  await page.goto('/tool/customActions')
  const description = page.getByRole('textbox', { name: 'Character description' })
  await description.fill('my own hero in a patched coat')
  await page.getByRole('button', { name: 'See sample characters' }).click()
  const useKnight = page.locator('[data-sample="knight-movement"]').getByRole('button', { name: 'Use in Character Studio' })

  await useKnight.click()
  const question = page.getByRole('dialog', { name: 'Replace the setup in Character Studio?' })
  await question.getByRole('button', { name: 'Keep mine' }).click()
  await expect(question).toHaveCount(0)
  await expect(page).toHaveURL(/\/sample-library$/)
  await page.goBack()
  await expect(description).toHaveValue('my own hero in a patched coat')

  await page.goForward()
  await useKnight.click()
  await question.getByRole('button', { name: 'Replace' }).click()
  await expect(page).toHaveURL(/\/tool\/customActions$/)
  await expect(description).toHaveValue(/^a young knight in polished steel plate armour/)

  // A setup that came from a sample is swapped for another sample without asking.
  await page.getByRole('button', { name: 'See sample characters' }).click()
  await page.locator('[data-sample="ranger-bow"]').getByRole('button', { name: 'Use in Character Studio' }).click()
  await expect(page).toHaveURL(/\/tool\/customActions$/)
  await expect(page.getByRole('status').filter({ hasText: 'actions selected' })).toHaveText(/^4 actions selected/)

  // Once its actions are changed, the sample's setup is the user's own again.
  await page.getByRole('button', { name: 'Browse all actions' }).click()
  const drawer = page.locator('.ant-drawer').filter({ hasText: 'Action selection' })
  await drawer.locator('[data-action-id="a504"] .ca-toggle').click()
  await drawer.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'actions selected' })).toHaveText(/^3 actions selected/)
  await page.getByRole('button', { name: 'See sample characters' }).click()
  await useKnight.click()
  await expect(question).toBeVisible()
})

test('the home page and Character Studio both lead to the library', async ({ page }) => {
  await serveSamples(page, null)
  await page.goto('/')
  await page.locator('#home-group-characters').getByRole('button', { name: 'Sample library', exact: true }).first().click()
  await expect(page).toHaveURL(/\/sample-library$/)
  await page.getByRole('button', { name: 'Back to home' }).click()
  await page.getByRole('region', { name: 'Start here' }).getByRole('button', { name: 'Open Character Studio' }).click()
  await page.getByRole('button', { name: 'See sample characters' }).click()
  await expect(page.getByRole('heading', { name: 'Sample library', exact: true })).toBeVisible()
})

/** A character recipe as the generator would record it, two actions to a sheet, with the prompts the studio writes today. */
async function recipeEntry(page: Page, id: string) {
  const plan = await page.evaluate(async id => {
    const recipes = '/src/lib/sampleLibrary/recipes.ts', planning = '/src/lib/sampleLibrary/prompts.ts'
    const { SAMPLE_RECIPES_BY_ID } = await import(recipes)
    const { planRecipe } = await import(planning)
    const recipe = SAMPLE_RECIPES_BY_ID.get(id)
    const planned = planRecipe(recipe)
    return { rows: recipe.actions as string[], reference: planned.referencePrompt as string, sheets: planned.prompts as string[] }
  }, id)
  return {
    id, kind: 'character', generatedAt: '2026-12-10T06:00:00.000Z', cell: 96, fps: 8,
    rows: plan.rows.map(row => ({ id: row, frames: 6 })), atlas: `${id}/atlas.png`,
    reference: { prompt: plan.reference, provider: 'codex', image: `${id}/reference.webp` },
    sheets: plan.sheets.map((prompt, index) => ({
      prompt, provider: 'codex', rows: plan.rows.slice(index * 2, index * 2 + 2), guide: `${id}/sheet-${index + 1}-guide.png`, raw: `${id}/sheet-${index + 1}-raw.webp`,
      width: 1024, height: 1024, notes: { missing: [], short: [], mirrored: [], aspect: false },
    })),
  }
}

test('rows drawn from all five views make a wheel of eight directions: the right-hand ones are the left-hand rows mirrored', async ({ page }) => {
  await page.goto('/')
  // Directions were only ever shown as separate rows, so nothing showed one character facing every way.
  const wheels = await page.evaluate(async () => {
    const path = '/src/lib/sampleLibrary/view.ts'
    const { compasses } = await import(path)
    const catalog = '/src/lib/customActions/catalog.ts'
    const { CATALOG_BY_ID, viewOf } = await import(catalog)
    const drawn = [...CATALOG_BY_ID.values()].filter(action => ['idle', 'walk', 'run'].includes(action.motion)).map(action => `${action.motion}/${viewOf(action)}`)
    const brief = (ids: string[]) => (compasses(ids.map(id => ({ id, frames: 6 }))) as { motion: string; cells: { point: string; row: number; mirror: boolean }[] }[])
      .map(wheel => `${wheel.motion}: ${wheel.cells.map(cell => `${cell.point}=${cell.row}${cell.mirror ? 'm' : ''}`).join(' ')}`)
    return {
      bard: brief(['a001', 'a002', 'a003', 'a004', 'a005', 'a006', 'a029', 'a030', 'a031', 'm214']),
      scout: brief(['a007', 'a008', 'a009', 'm212', 'm213', 'm214']),
      knight: brief(['a001', 'a002', 'a003', 'a004', 'a005', 'a006']),
      squire: brief(['a029', 'a030', 'a031', 'm214']),
      unknown: brief(['a007', 'not-an-action', 'a008', 'a009', 'm212', 'm213']),
      drawn: drawn.length, distinct: new Set(drawn).size,
    }
  })
  // The catalogue draws each of these motions once in each of the five views, so a wheel never has two rows to choose between.
  expect([wheels.drawn, wheels.distinct]).toEqual([15, 15])
  // Read row by row as a three-by-three wheel with its middle left out; `m` marks a row played mirrored.
  expect(wheels.bard).toEqual([
    'idle: upLeft=7 up=2 upRight=7m left=1 right=1m downLeft=6 down=0 downRight=6m',
    'walk: upLeft=9 up=5 upRight=9m left=4 right=4m downLeft=8 down=3 downRight=8m',
  ])
  // The scout runs five ways and walks only one: a motion missing a view makes no wheel.
  expect(wheels.scout).toEqual(['run: upLeft=4 up=2 upRight=4m left=1 right=1m downLeft=3 down=0 downRight=3m'])
  expect(wheels.knight).toEqual([])
  expect(wheels.squire).toEqual([])
  // A row the catalogue no longer knows keeps its place in the atlas: the rows after it are not renumbered.
  expect(wheels.unknown).toEqual(['run: upLeft=5 up=3 upRight=5m left=2 right=2m downLeft=4 down=0 downRight=4m'])
})

test('the library shows an eight-direction character on its wheels, and one drawn three ways without', async ({ page }) => {
  await page.goto('/')
  const [bard, knight] = [await recipeEntry(page, 'bard-eight-directions'), await knightEntry(page)]
  await serveSamples(page, [bard, knight])
  await page.goto('/sample-library')
  const card = page.locator('[data-sample="bard-eight-directions"]')
  await expect(card.getByRole('heading', { name: 'Bard · idle and walk, eight directions' })).toBeVisible()
  await expect(card.locator('.sl-chip', { hasText: 'Eight directions' })).toBeVisible()
  const wheels = card.getByRole('group', { name: /^Eight directions · / })
  await expect(wheels).toHaveCount(2)
  const walk = card.getByRole('group', { name: 'Eight directions · Walk' })
  await expect(walk.getByRole('img')).toHaveCount(8)
  // Said once for the wheels together.
  await expect(card.getByText('Right-hand directions play the left-hand rows mirrored, as a game does.')).toHaveCount(1)
  await expect(walk).toHaveAccessibleDescription('Right-hand directions play the left-hand rows mirrored, as a game does.')
  // Walk up-left is the atlas's last row; each right-hand point plays its left-hand twin's row turned over.
  const facing = (point: string) => walk.getByRole('img', { name: `Walk, facing ${point}`, exact: true })
  const points: Record<string, [row: number, mirrored: boolean]> = {
    'up-left': [9, false], up: [5, false], 'up-right': [9, true], left: [4, false], right: [4, true], 'down-left': [8, false], down: [3, false], 'down-right': [8, true],
  }
  for (const [point, [row, mirrored]] of Object.entries(points)) {
    await expect(facing(point)).toHaveAttribute('data-row', String(row))
    expect(await facing(point).evaluate(node => getComputedStyle(node).transform)).toBe(mirrored ? 'matrix(-1, 0, 0, 1, 0, 0)' : 'none')
  }
  const upRight = facing('up-right')
  expect(await upRight.evaluate(node => getComputedStyle(node).animationName)).toBe('sl-strip')
  // The wheel reads as a compass: up-left sits above left, which sits above down-left, and the right-hand column mirrors them.
  const box = async (point: string) => (await facing(point).boundingBox())!
  const [nw, w, sw, ne, e] = [await box('up-left'), await box('left'), await box('down-left'), await box('up-right'), await box('right')]
  expect(nw.y).toBeLessThan(w.y)
  expect(w.y).toBeLessThan(sw.y)
  expect(nw.x).toBeLessThan(ne.x)
  expect(Math.abs(ne.y - nw.y)).toBeLessThan(1)
  expect(Math.abs(e.y - w.y)).toBeLessThan(1)
  // Every row still plays on its own strip below the wheels, under its own name.
  await expect(card.getByRole('img', { name: 'Walk · down-left' })).toHaveAttribute('data-row', '8')
  // A wheel pauses with the rest of the page.
  await page.getByRole('button', { name: 'Pause animations' }).click()
  expect(await upRight.evaluate(node => getComputedStyle(node).animationPlayState)).toBe('paused')

  const plain = page.locator('[data-sample="knight-movement"]')
  await expect(plain.getByRole('img', { name: 'Walk · left' })).toBeVisible()
  await expect(plain.getByRole('group', { name: /^Eight directions/ })).toHaveCount(0)
  await expect(plain.locator('.sl-chip', { hasText: 'Eight directions' })).toHaveCount(0)
  // Not drawn yet, a recipe that asks for all five views says so, and shows its pose mannequins row by row with no wheel.
  const undrawn = page.locator('[data-sample="scout-running"]')
  await expect(undrawn.locator('.sl-chip', { hasText: 'Eight directions' })).toBeVisible()
  await expect(undrawn.getByRole('group', { name: /^Eight directions/ })).toHaveCount(0)
})

test('a wheel shrinks to a phone-width card whatever its cell size, and only as far as it must', async ({ page }) => {
  await page.goto('/')
  const bard = await recipeEntry(page, 'bard-eight-directions')
  const card = page.locator('[data-sample="bard-eight-directions"]')
  const wheel = card.getByRole('group', { name: 'Eight directions · Walk' })
  // The studio cuts cells of 64, 96 or 128 pixels; a wheel is three of them across and eight pixels of padding each side.
  for (const cell of [64, 96, 128]) {
    const full = cell * 3 + 16
    await serveSamples(page, [{ ...bard, cell }])
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.goto('/sample-library')
    await expect(wheel).toBeVisible()
    expect((await wheel.boundingBox())!.width, `${cell}-pixel cells on a desktop`).toBeCloseTo(full, 0)

    await page.setViewportSize({ width: 375, height: 800 })
    const wheels = card.locator('.sl-compasses')
    // The two pixels of padding either side of the wheels are not room for them.
    const room = await wheels.evaluate(node => node.clientWidth - 4)
    const width = (await wheel.boundingBox())!.width
    expect(width, `${cell}-pixel cells on a phone`).toBeLessThanOrEqual(room + 0.5)
    expect(width, `${cell}-pixel cells on a phone`).toBeGreaterThan(Math.min(full, room) - 3)
    expect(await wheels.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
  }
})
