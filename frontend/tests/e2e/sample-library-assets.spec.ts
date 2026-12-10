import { expect, test, type Page } from '@playwright/test'

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const ARMOURY = 'Armoury · inventory icons'
const ARMOURY_THEME = 'well-kept steel with dark leather grips and brass fittings'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
})

/** A weapon, object or effect recipe as the generator would record it: the studio's own prompts, sheets and grid. */
function assetEntry(page: Page, id: string, firstSheetNotes?: unknown) {
  return page.evaluate(async ({ id, firstSheetNotes }) => {
    const paths = ['/src/lib/sampleLibrary/assetRecipes.ts', '/src/lib/sampleLibrary/prompts.ts', '/src/lib/assetStudio/plan.ts', '/src/lib/assetStudio/results.ts']
    const [{ ASSET_RECIPES_BY_ID }, { planAssetRecipe }, { sheetGrid, outputCell }, { DEFAULT_FPS }] = await Promise.all(paths.map(path => import(path)))
    const recipe = ASSET_RECIPES_BY_ID.get(id)
    const plan = planAssetRecipe(recipe)
    const grid = sheetGrid(recipe.kind, plan.rows)
    return {
      id, kind: recipe.kind as string, generatedAt: '2026-12-10T10:00:00.000Z', cell: outputCell(recipe.kind, plan.rows, plan.unit) as number,
      columns: grid.columns as number, fps: DEFAULT_FPS[recipe.kind] as number,
      rows: plan.rows.map((row: { id: string; frames: number }, index: number) => ({ id: row.id, frames: row.frames, at: grid.starts[index] as number })),
      sheet: `${id}/sheet.png`,
      sheets: plan.plans.map((batch: { rows: { id: string }[] }, index: number) => ({
        prompt: plan.prompts[index] as string, provider: 'codex', rows: batch.rows.map(row => row.id),
        guide: `${id}/sheet-${index + 1}-guide.png`, raw: `${id}/sheet-${index + 1}-raw.webp`, width: 1024, height: 1024,
        notes: index === 0 && firstSheetNotes ? firstSheetNotes : { missing: [], aspect: false, screen: false },
      })),
    }
  }, { id, firstSheetNotes })
}

/** How many recipes the library lists, by where they come from; the page must already be on the app. */
function recipeCounts(page: Page): Promise<{ characters: number; turnarounds: number; eightWay: number; assets: number; backgrounds: number }> {
  return page.evaluate(async () => {
    const paths = ['/src/lib/sampleLibrary/recipes.ts', '/src/lib/sampleLibrary/assetRecipes.ts', '/src/lib/sampleLibrary/backgroundRecipes.ts',
      '/src/lib/sampleLibrary/turnaroundRecipes.ts']
    const [{ SAMPLE_RECIPES }, { ASSET_RECIPES }, { BACKGROUND_RECIPES }, { TURNAROUND_RECIPES }] = await Promise.all(paths.map(path => import(path)))
    return {
      characters: SAMPLE_RECIPES.length as number, turnarounds: TURNAROUND_RECIPES.length as number,
      eightWay: TURNAROUND_RECIPES.filter((recipe: { count: number }) => recipe.count === 8).length as number,
      assets: ASSET_RECIPES.length as number, backgrounds: BACKGROUND_RECIPES.length as number,
    }
  })
}

async function serveSamples(page: Page, samples: unknown[] | null) {
  await page.route('**/samples/manifest.json', route => samples
    ? route.fulfill({ json: { format: 'spritebook-sample-library', version: 1, samples } })
    : route.fulfill({ status: 404, body: 'Not found' }))
  await page.route(/\/samples\/[a-z0-9-]+\/[a-z0-9.-]+\.(png|webp)$/, route => route.fulfill({ contentType: 'image/png', body: PIXEL }))
}

test('every asset recipe is planned with its studio’s own entries, batches and prompts', async ({ page }) => {
  await page.goto('/')
  const report = await page.evaluate(async () => {
    const paths = ['/src/lib/sampleLibrary/assetRecipes.ts', '/src/lib/sampleLibrary/prompts.ts', '/src/lib/sampleLibrary/recipes.ts',
      '/src/lib/assetStudio/selection.ts', '/src/lib/assetStudio/plan.ts', '/src/lib/assetStudio/prompt.ts', '/src/lib/assetStudio/settings.ts',
      '/src/lib/customActions/reference.ts']
    const [{ ASSET_RECIPES }, { planAssetRecipe }, { SAMPLE_RECIPES }, { addChoices, resolveRows }, { planBatches }, { batchPrompt },
      { DEFAULT_BACKGROUND, DEFAULT_BATCH, DEFAULT_UNIT, VIEWS }, { parseBackground }] = await Promise.all(paths.map(path => import(path)))
    // What the studio makes of the background it starts with, which the planner must not drift from.
    const studioBackground = parseBackground(DEFAULT_BACKGROUND.input)
    const problems: string[] = []
    const screens = new Set<string>()
    for (const recipe of ASSET_RECIPES) {
      const plan = planAssetRecipe(recipe)
      // What the studio holds after the same entries are picked from its catalogue, in the same order.
      const rows = resolveRows(recipe.kind, addChoices(recipe.kind, [], recipe.entries).choices)
      if (rows.length !== recipe.entries.length) problems.push(`${recipe.id}: an entry is not in the catalogue`)
      const expected = planBatches(recipe.kind, rows, DEFAULT_BATCH[recipe.kind]).map((batch: unknown) => batchPrompt(recipe.kind, batch, plan.settings, false))
      if (JSON.stringify(plan.prompts) !== JSON.stringify(expected)) problems.push(`${recipe.id}: prompts differ from the studio`)
      if (plan.unit !== DEFAULT_UNIT[recipe.kind]) problems.push(`${recipe.id}: not the studio’s default size`)
      if (!VIEWS[recipe.kind].includes(plan.settings.view)) problems.push(`${recipe.id}: unknown view`)
      if (!plan.settings.guide) problems.push(`${recipe.id}: the layout guide is off`)
      if (plan.settings.background !== studioBackground.hex || plan.settings.backgroundName !== studioBackground.name) problems.push(`${recipe.id}: not the studio’s background`)
      if (recipe.theme && !plan.prompts.every((prompt: string) => prompt.includes(`Theme for everything on the sheet: ${recipe.theme}.`))) problems.push(`${recipe.id}: theme missing`)
      for (const batch of plan.plans) if (recipe.kind === 'effect') screens.add(batch.screen)
    }
    const ids = [...SAMPLE_RECIPES, ...ASSET_RECIPES].map((recipe: { id: string }) => recipe.id)
    const unknown = (() => { try { planAssetRecipe({ ...ASSET_RECIPES[0], entries: ['w0101', 'w9999'] }); return 'planned' } catch (error) { return String(error) } })()
    return {
      problems, unique: new Set(ids).size === ids.length, kinds: [...new Set(ASSET_RECIPES.map((recipe: { kind: string }) => recipe.kind))].sort(),
      screens: [...screens].sort(), unknown,
    }
  })
  expect(report.problems).toEqual([])
  expect(report.unique).toBe(true)
  expect(report.kinds).toEqual(['effect', 'object', 'weapon'])
  // Glowing effects are drawn on black and dark ones on the key colour; the samples show both.
  expect(report.screens).toEqual(['black', 'key'])
  expect(report.unknown).toContain('w9999')
})

test('the manifest reader keeps asset samples that match their recipe and drops the rest', async ({ page }) => {
  await page.goto('/')
  const weapons = await assetEntry(page, 'weapons-armoury-icons')
  const effects = await assetEntry(page, 'effects-elemental')
  const read = await page.evaluate(async ({ weapons, effects }) => {
    const path = '/src/lib/sampleLibrary/manifest.ts'
    const { parseManifest } = await import(path)
    const manifest = (samples: unknown[]) => ({ format: 'spritebook-sample-library', version: 1, samples })
    const ids = (value: unknown) => parseManifest(manifest([value])).map((sample: { id: string }) => sample.id)
    const sheet = weapons.sheets[0]!
    const swapped = [weapons.rows[1], weapons.rows[0], ...weapons.rows.slice(2)]
    const badNotes = parseManifest(manifest([{ ...weapons, sheets: [{ ...sheet, notes: { missing: [{ id: 'w0101', frame: 0 }, { id: 'nope', frame: 0 }], aspect: 'yes' } }] }]))
    return {
      good: ids(weapons), both: parseManifest(manifest([weapons, effects])).map((sample: { kind: string }) => sample.kind),
      wrongKind: ids({ ...weapons, kind: 'object' }),
      otherOrder: ids({ ...weapons, rows: swapped }),
      unknownEntry: ids({ ...weapons, rows: [{ ...weapons.rows[0], id: 'w9999' }, ...weapons.rows.slice(1)] }),
      // An entry's frames stay on one line of the sheet; one that would run past the last column cannot be shown.
      wrapped: ids({ ...effects, rows: [{ ...effects.rows[0], at: effects.columns - 1 }, ...effects.rows.slice(1)] }),
      escapingSheet: ids({ ...weapons, sheet: '../secrets.png' }),
      otherFolder: ids({ ...weapons, sheets: [{ ...sheet, raw: 'knight-movement/sheet-1-raw.webp' }] }),
      sheetMissing: ids({ ...weapons, sheets: [] }),
      entryTwice: ids({ ...weapons, sheets: [sheet, sheet] }),
      hugeColumns: ids({ ...weapons, columns: 4096 }),
      badNotes: badNotes.length === 1 ? badNotes[0].sheets[0].notes : null,
      // Values that would reach a style or a link: each one alone must drop the sample.
      hostile: Object.entries({
        negativeAt: { rows: [{ ...weapons.rows[0], at: -1 }, ...weapons.rows.slice(1)] },
        fractionalAt: { rows: [{ ...weapons.rows[0], at: 0.5 }, ...weapons.rows.slice(1)] },
        sharedCell: { rows: [weapons.rows[0], { ...weapons.rows[1], at: weapons.rows[0].at }, ...weapons.rows.slice(2)] },
        noFrames: { rows: [{ ...weapons.rows[0], frames: 0 }, ...weapons.rows.slice(1)] },
        rowNotAnObject: { rows: ['w0101', ...weapons.rows.slice(1)] },
        zeroCell: { cell: 0 },
        hugeCell: { cell: 4096 },
        textCell: { cell: '64px' },
        zeroFps: { fps: 0 },
        vectorSheet: { sheet: 'weapons-armoury-icons/sheet.svg' },
        remoteSheet: { sheet: 'https://example.com/sheet.png' },
        dataGuide: { sheets: [{ ...sheet, guide: 'data:image/png;base64,AAAA' }] },
        quotedRaw: { sheets: [{ ...sheet, raw: 'weapons-armoury-icons/a").png' }] },
        sheetNotAnObject: { sheets: ['sheet-1'] },
        unknownProvider: { sheets: [{ ...sheet, provider: 'someone' }] },
        promptNotText: { sheets: [{ ...sheet, prompt: 12 }] },
        notADate: { generatedAt: 'yesterday' },
        looseDate: { generatedAt: '1' },
      }).filter(([, change]) => ids({ ...weapons, ...change }).length > 0).map(([name]) => name),
    }
  }, { weapons, effects })
  expect(read).toEqual({
    good: ['weapons-armoury-icons'], both: ['weapon', 'effect'], wrongKind: [], otherOrder: [], unknownEntry: [], wrapped: [], escapingSheet: [], otherFolder: [],
    sheetMissing: [], entryTwice: [], hugeColumns: [],
    // Notes are a courtesy: what cannot be read is left out, and the sample stays.
    badNotes: { missing: [], aspect: false, screen: false },
    hostile: [],
  })
})

test('before anything is drawn the library lists every studio’s recipes with the prompts the studio would send', async ({ page }) => {
  await serveSamples(page, null)
  await page.goto('/sample-library')
  const counts = await recipeCounts(page)
  const total = counts.characters + counts.turnarounds + counts.assets + counts.backgrounds
  await expect(page.getByRole('list', { name: 'Samples' }).getByRole('listitem')).toHaveCount(total)
  await expect(page.getByText(`0 of ${total} drawn`)).toBeVisible()

  const armoury = page.locator('[data-sample="weapons-armoury-icons"]')
  await expect(armoury.getByRole('heading', { name: ARMOURY })).toBeVisible()
  await expect(armoury.getByText('Not drawn yet')).toBeVisible()
  await expect(armoury.getByText('Weapon Studio', { exact: true })).toBeVisible()
  await expect(armoury.getByText('Inventory icon (diagonal)', { exact: true })).toBeVisible()
  await expect(armoury.getByText(ARMOURY_THEME, { exact: false })).toBeVisible()
  await expect(armoury.getByText('Halberd', { exact: true })).toBeVisible()

  await armoury.getByRole('button', { name: 'Show prompts' }).click()
  const prompts = page.getByRole('region', { name: `Prompts · ${ARMOURY}` })
  await expect(prompts.getByText('You are a senior pixel artist making production-ready weapon sprites', { exact: false })).toBeVisible()
  await expect(prompts.getByText(`Theme for everything on the sheet: ${ARMOURY_THEME}.`, { exact: false })).toBeVisible()
  await expect(prompts.getByRole('heading', { name: 'Sheet 1 · Iron longsword, Iron dagger, Steel battle axe, Iron mace, War hammer, Iron spear, Halberd, Longbow, Oak wizard staff' })).toBeVisible()
  // Asset studios draw no appearance reference first.
  await expect(prompts.getByRole('heading', { name: 'Appearance reference' })).toHaveCount(0)

  // A recipe with no theme says so instead of showing an empty line, and one kept to scale is marked.
  const elemental = page.locator('[data-sample="weapons-elemental-upright"]')
  await expect(elemental.getByText('No theme: every entry is drawn from its own description.')).toBeVisible()
  await expect(elemental.getByText('Upright, to hold', { exact: true })).toBeVisible()
  await expect(elemental.getByText('Kept to scale', { exact: true })).toBeVisible()
})

test('a drawn effect sample plays every effect from its sheet and shows the layout guide, the agent’s image and the clean-up notes', async ({ page }) => {
  await page.goto('/')
  const entry = await assetEntry(page, 'effects-light-and-dark', { missing: [{ id: 'e1301', frame: 7 }], aspect: true, screen: true })
  await serveSamples(page, [entry])
  await page.goto('/sample-library')
  const sample = page.locator('[data-sample="effects-light-and-dark"]')
  await expect(sample).toHaveAttribute('data-drawn', 'true')
  await expect(sample.getByText('Codex', { exact: true })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Samples' }).getByRole('listitem').first()).toHaveAttribute('data-sample', 'effects-light-and-dark')

  // Every effect has its own line of the sheet, eight cells wide: Radiant burst is the second, six frames at 12 FPS.
  const radiant = sample.getByRole('img', { name: 'Radiant burst', exact: true })
  await expect(radiant).toHaveAttribute('data-at', '8')
  await expect(radiant).toHaveAttribute('data-frames', '6')
  await expect(radiant).toHaveCSS('animation-duration', '0.5s')
  await expect(radiant).toHaveCSS('animation-play-state', 'running')
  await expect(sample.getByRole('img', { name: 'Dark bolt', exact: true })).toHaveAttribute('data-at', '24')
  // A dark effect is shown on a light ground and a glowing one on a dark ground, so both can be seen.
  await expect(sample.locator('[data-entry="e1007"]')).toHaveAttribute('data-ground', 'light')
  await expect(sample.locator('[data-entry="e0903"]')).toHaveAttribute('data-ground', 'dark')
  await page.getByRole('button', { name: 'Pause animations' }).click()
  await expect(radiant).toHaveCSS('animation-play-state', 'paused')
  await expect(sample.getByRole('link', { name: 'Download sprite sheet' })).toHaveAttribute('href', /\/samples\/effects-light-and-dark\/sheet\.png$/)

  await sample.getByRole('button', { name: 'Show prompts' }).click()
  const prompts = page.getByRole('region', { name: 'Prompts · Healing light and shadow · glowing and dark effects' })
  await expect(prompts.getByRole('img', { name: 'Layout guide · sheet 1' })).toBeVisible()
  await expect(prompts.getByRole('link', { name: 'Agent’s original image · sheet 2' })).toHaveAttribute('href', /\/samples\/effects-light-and-dark\/sheet-2-raw\.webp$/)
  await expect(prompts.getByText('Layout guide sent with the prompt').first()).toBeVisible()
  await expect(prompts.getByText('Heal burst: frame 8 was left empty.')).toBeVisible()
  await expect(prompts.getByText('The image’s proportions differ from the grid’s, so frames may be misaligned.')).toBeVisible()
  await expect(prompts.getByText('The background was not black, so the glow may look washed out.')).toBeVisible()
  await expect(prompts.getByText('The clean-up found a drawing in every cell.')).toHaveCount(1)
  await expect(prompts.getByText('flat pure black (#000000)', { exact: false })).toBeVisible()
  await expect(prompts.getByText('The studio’s prompt has changed since this was drawn')).toHaveCount(0)
})

test('a drawn weapon sample shows each weapon still, at a whole-number scale', async ({ page }) => {
  await page.goto('/')
  await serveSamples(page, [await assetEntry(page, 'weapons-armoury-icons', { missing: [{ id: 'w0604', frame: 0 }], aspect: false, screen: false })])
  await page.goto('/sample-library')
  const sample = page.locator('[data-sample="weapons-armoury-icons"]')
  // Nine weapons fill a 3 × 3 sheet of 64-pixel cells, shown at twice their size: the halberd is the seventh.
  const halberd = sample.getByRole('img', { name: 'Halberd', exact: true })
  await expect(halberd).toHaveAttribute('data-at', '6')
  await expect(halberd).toHaveAttribute('data-frames', '1')
  await expect(halberd).toHaveCSS('width', '128px')
  await expect(halberd).toHaveCSS('background-position', '0px -256px')
  await sample.getByRole('button', { name: 'Show prompts' }).click()
  await expect(page.getByText('Halberd: the model left its cell empty.')).toBeVisible()
})

test('the studio filter narrows the list to one studio, and directions apply to characters and their turnarounds only', async ({ page }) => {
  await serveSamples(page, null)
  await page.goto('/sample-library')
  const counts = await recipeCounts(page)
  const samples = page.getByRole('list', { name: 'Samples' }).getByRole('listitem')
  const studio = page.getByRole('radiogroup', { name: 'Studio' })
  await studio.getByText('Effects', { exact: true }).click()
  await expect(samples).toHaveCount(2)
  await expect(samples.first()).toHaveAttribute('data-sample', 'effects-elemental')
  await expect(page.getByRole('radiogroup', { name: 'Direction' })).toHaveCount(0)
  await studio.getByText('Characters', { exact: true }).click()
  await expect(samples).toHaveCount(counts.characters)
  await studio.getByText('All', { exact: true }).click()
  await page.getByRole('radiogroup', { name: 'Direction' }).getByText('Diagonal', { exact: true }).click()
  // Only characters are drawn in three-quarter view: the scout runs that way, the squire and the bard stand and walk,
  // and every eight-direction turnaround shows its four diagonal views. No weapon, object, effect or background is left.
  await expect(samples).toHaveCount(3 + counts.eightWay)
  await expect(samples.first()).toHaveAttribute('data-sample', 'scout-running')
  await expect(samples.nth(1)).toHaveAttribute('data-sample', 'squire-diagonal')
  await expect(samples.nth(2)).toHaveAttribute('data-sample', 'bard-eight-directions')
  await expect(page.locator('[data-sample][data-kind="turnaround"]')).toHaveCount(counts.eightWay)
  await page.getByRole('radiogroup', { name: 'Direction' }).getByText('All', { exact: true }).click()
  await page.getByRole('searchbox', { name: 'Search samples' }).fill('fireball')
  await expect(samples).toHaveCount(1)
  await expect(samples.first()).toHaveAttribute('data-sample', 'effects-elemental')
  await page.getByRole('searchbox', { name: 'Search samples' }).fill('tavern')
  await expect(samples.first()).toHaveAttribute('data-sample', 'objects-tavern-room')
})

test('Use in Weapon Studio hands over the theme, orientation, scale switch and weapons, and asks before replacing the user’s own', async ({ page }) => {
  await serveSamples(page, null)
  await page.goto('/sample-library')
  await page.locator('[data-sample="weapons-elemental-upright"]').getByRole('button', { name: 'Use in Weapon Studio' }).click()
  await expect(page).toHaveURL(/\/weapon-studio$/)
  const theme = page.getByRole('textbox', { name: 'Theme and palette' })
  await expect(theme).toHaveValue('')
  await expect(page.getByRole('status').filter({ hasText: 'weapons' })).toHaveText('9 weapons · 9 sprites')
  await expect(page.locator('.ant-select').filter({ has: page.getByRole('combobox', { name: 'Orientation' }) })).toContainText('Upright, to hold')
  await page.locator('details.ca-advanced summary').click()
  await expect(page.getByRole('checkbox', { name: 'Keep weapons to scale with each other' })).toBeChecked()

  // A sample's setup is swapped for another sample without asking.
  await page.goBack()
  const useArmoury = page.locator('[data-sample="weapons-armoury-icons"]').getByRole('button', { name: 'Use in Weapon Studio' })
  await useArmoury.click()
  await expect(page).toHaveURL(/\/weapon-studio$/)
  await expect(theme).toHaveValue(ARMOURY_THEME)
  await page.locator('details.ca-advanced summary').click()
  await expect(page.getByRole('checkbox', { name: 'Keep weapons to scale with each other' })).not.toBeChecked()

  // Once the theme is the user's own, the page asks first.
  await theme.fill('rusted iron from a sunken fleet')
  await page.goBack()
  await useArmoury.click()
  const question = page.getByRole('dialog', { name: 'Replace the setup in Weapon Studio?' })
  await question.getByRole('button', { name: 'Keep mine' }).click()
  await expect(page).toHaveURL(/\/sample-library$/)
  await useArmoury.click()
  await question.getByRole('button', { name: 'Replace' }).click()
  await expect(page).toHaveURL(/\/weapon-studio$/)
  await expect(theme).toHaveValue(ARMOURY_THEME)
})

test('an entry that starts part-way along a line of the sheet plays from its own cell', async ({ page }) => {
  await page.goto('/')
  const entry = await assetEntry(page, 'objects-tavern-room')
  // The clay pot's two states sit in columns 3 and 4 of the fourth line; the sheet is four 64-pixel cells wide, shown ×2.
  const rows = entry.rows.map(row => row.id === 'o0208' ? { ...row, at: 14 } : row)
  expect(entry.columns).toBe(4)
  await serveSamples(page, [{ ...entry, rows }])
  await page.goto('/sample-library')
  const sample = page.locator('[data-sample="objects-tavern-room"]')
  const pot = sample.locator('[data-entry="o0208"] [role="img"]')
  await expect(pot).toHaveAttribute('data-at', '14')
  await expect(pot).toHaveAttribute('data-frames', '2')
  const strip = await pot.evaluate(element => {
    const style = getComputedStyle(element)
    const read = (name: string) => style.getPropertyValue(name).trim()
    return { x: read('--sl-x'), y: read('--sl-y'), end: read('--sl-end'), steps: read('--sl-steps'), size: style.backgroundSize, width: style.width }
  })
  expect(strip).toEqual({ x: '-256px', y: '-384px', end: '-512px', steps: '2', size: '512px auto', width: '128px' })
  // The fireplace fills the second line: four frames from its first cell.
  const fire = await sample.locator('[data-entry="o0120"] [role="img"]').evaluate(element => {
    const style = getComputedStyle(element)
    return [style.getPropertyValue('--sl-x').trim(), style.getPropertyValue('--sl-y').trim(), style.getPropertyValue('--sl-end').trim()]
  })
  expect(fire).toEqual(['0px', '-128px', '-512px'])
})

test('Use in Object Studio and Use in Effect Studio open their own studio with the sample’s entries', async ({ page }) => {
  await serveSamples(page, null)
  await page.goto('/sample-library')
  await page.locator('[data-sample="objects-tavern-room"]').getByRole('button', { name: 'Use in Object Studio' }).click()
  await expect(page).toHaveURL(/\/object-studio$/)
  await expect(page.getByRole('heading', { name: 'Object Studio', exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Theme and palette' })).toHaveValue('a cosy medieval tavern, warm oak and iron')
  await expect(page.getByRole('status').filter({ hasText: 'objects' })).toContainText('9 objects')

  await page.goBack()
  await page.locator('[data-sample="effects-elemental"]').getByRole('button', { name: 'Use in Effect Studio' }).click()
  await expect(page).toHaveURL(/\/effect-studio$/)
  await expect(page.getByRole('heading', { name: 'Effect Studio', exact: true })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'effects' })).toContainText('4 effects')
})

test('a studio holds the user’s own setup when anything a sample would replace is theirs', async ({ page }) => {
  await page.goto('/sample-library')
  const report = await page.evaluate(async () => {
    const paths = ['/src/components/sampleLibrary/sampleHandoff.ts', '/src/components/useRunDraft.ts', '/src/lib/sampleLibrary/assetRecipes.ts',
      '/src/lib/sampleLibrary/recipes.ts']
    const [{ studioHoldsOwnSetup, loadIntoStudio }, { setRunDraft, peekRunDraft }, { ASSET_RECIPES_BY_ID }, { SAMPLE_RECIPES }] = await Promise.all(paths.map(path => import(path)))
    const armoury = { kind: 'weapon', recipe: ASSET_RECIPES_BY_ID.get('weapons-armoury-icons') }
    const knight = { kind: 'character', recipe: SAMPLE_RECIPES[0] }
    const result: Record<string, boolean> = {}
    /** Loads the sample afresh, makes one change and asks whether the studio now holds the user's own setup. */
    const after = async (item: { kind: string }, key: string, value: unknown) => {
      await loadIntoStudio(item, 'en')
      setRunDraft(key, value)
      return studioHoldsOwnSetup(item.kind) as boolean
    }
    result.untouched = studioHoldsOwnSetup('weapon')
    // A style reference alone is work to find again, though nothing is typed or picked.
    setRunDraft('weapon:reference', new File(['x'], 'style.png', { type: 'image/png' }))
    result.referenceOnly = studioHoldsOwnSetup('weapon')
    await loadIntoStudio(armoury, 'en')
    result.sample = studioHoldsOwnSetup('weapon')
    result.otherStudio = studioHoldsOwnSetup('object')
    result.unit = await after(armoury, 'weapon:unit', 128)
    result.background = await after(armoury, 'weapon:background', '#00FFFF')
    result.sameBackground = await after(armoury, 'weapon:background', '#ff00ff')
    result.guideOff = await after(armoury, 'weapon:guide', false)
    result.batch = await after(armoury, 'weapon:batch', 4)
    result.fewerWeapons = await after(armoury, 'weapon:choices', (peekRunDraft('weapon:choices') as unknown[]).slice(1))
    result.otherView = await after(armoury, 'weapon:view', 'flat')
    result.character = await after(knight, 'description', SAMPLE_RECIPES[0].description)
    result.characterCell = await after(knight, 'cell', 128)
    result.characterBackground = await after(knight, 'background', '#0000FF')
    result.characterCutout = await after(knight, 'aiCutout', true)
    return result
  })
  expect(report).toEqual({
    untouched: false, referenceOnly: true, sample: false, otherStudio: false, unit: true, background: true, sameBackground: false, guideOff: true, batch: true,
    fewerWeapons: true, otherView: true, character: false, characterCell: true, characterBackground: true, characterCutout: true,
  })
})
