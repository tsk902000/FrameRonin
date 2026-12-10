import { expect, test, type Page } from '@playwright/test'

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const FOREST_ID = 'backgrounds-forest-morning'
const FOREST = 'Forest · morning light'
const FOREST_THEME = 'early morning, cool green shade with warm gold light slanting between the trunks'
const COAST_ID = 'backgrounds-coast-noon'
const COAST = 'Coast · noon, six layers'
const COAST_THEME = 'bright noon, turquoise water, white surf and sun-bleached sand'
const COAST_LAYERS = ['back', 'clouds', 'far', 'mid', 'near', 'front']

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
})

interface Drawn {
  /** Width of each layer as it repeats, back to front; 1920 where left out. */
  widths?: number[]
  /** How each layer was made to repeat; as drawn where left out. */
  wraps?: string[]
  notes?: unknown
}

/** A background recipe as the generator would record it: the studio's own layers and prompt, one sheet, one image per layer. */
function backgroundEntry(page: Page, id: string, drawn: Drawn = {}) {
  return page.evaluate(async ({ id, drawn }) => {
    const paths = ['/src/lib/sampleLibrary/backgroundRecipes.ts', '/src/lib/sampleLibrary/prompts.ts']
    const [{ BACKGROUND_RECIPES_BY_ID }, { planBackgroundRecipe }] = await Promise.all(paths.map(path => import(path)))
    const plan = planBackgroundRecipe(BACKGROUND_RECIPES_BY_ID.get(id), 'en')
    const ids: string[] = plan.layers.map((layer: { id: string }) => layer.id)
    return {
      id, kind: 'background', generatedAt: '2026-12-10T10:00:00.000Z', view: [plan.view[0] as number, plan.view[1] as number],
      layers: ids.map((layer, index) => ({
        id: layer, image: `${id}/layer-${index + 1}.png`, width: drawn.widths?.[index] ?? 1920, height: plan.view[1] as number, wrap: drawn.wraps?.[index] ?? 'asDrawn',
      })),
      flat: `${id}/flat.png`,
      sheets: [{
        prompt: plan.prompt as string, provider: 'codex', rows: ids, guide: `${id}/sheet-1-guide.png`, raw: `${id}/sheet-1-raw.webp`, width: 1536, height: 864,
        notes: drawn.notes ?? { empty: [], solid: [] },
      }],
    }
  }, { id, drawn })
}

/** How many background recipes the library lists; the page must already be on the app. */
function backgroundCount(page: Page): Promise<number> {
  return page.evaluate(async () => (await import('/src/lib/sampleLibrary/backgroundRecipes.ts')).BACKGROUND_RECIPES.length as number)
}

async function serveSamples(page: Page, samples: unknown[] | null) {
  await page.route('**/samples/manifest.json', route => samples
    ? route.fulfill({ json: { format: 'spritebook-sample-library', version: 1, samples } })
    : route.fulfill({ status: 404, body: 'Not found' }))
  await page.route(/\/samples\/[a-z0-9-]+\/[a-z0-9.-]+\.(png|webp)$/, route => route.fulfill({ contentType: 'image/png', body: PIXEL }))
}

test('every background recipe is planned with Background Studio’s own layers, settings and prompt', async ({ page }) => {
  await page.goto('/')
  const report = await page.evaluate(async () => {
    const paths = ['/src/lib/sampleLibrary/backgroundRecipes.ts', '/src/lib/sampleLibrary/prompts.ts', '/src/lib/sampleLibrary/recipes.ts',
      '/src/lib/sampleLibrary/assetRecipes.ts', '/src/lib/parallax/scenes.ts', '/src/lib/parallax/prompt.ts',
      '/src/lib/parallax/types.ts']
    const [{ BACKGROUND_RECIPES }, { planBackgroundRecipe }, { SAMPLE_RECIPES }, { ASSET_RECIPES }, { SCENES, sceneLayers, withExtraLayer },
      { DEFAULT_BACKGROUND, parallaxPrompt }, { DEFAULT_VIEW, MAX_LAYERS, inFront }] = await Promise.all(paths.map(path => import(path)))
    type Layer = { id: string; label: string; kind: string; speed: number }
    const problems: string[] = []
    const counts: number[] = []
    const screens: Record<string, string> = {}
    let floats = false, front = false
    for (const recipe of BACKGROUND_RECIPES) {
      const plan = planBackgroundRecipe(recipe, 'en')
      // What the studio holds after the scene is picked and its optional layers are switched on, in that order.
      const layers: Layer[] = (recipe.extras ?? []).reduce((held: Layer[], extra: string) => withExtraLayer(held, extra, 'en'), sceneLayers(recipe.scene, 'en'))
      if (!SCENES.some((scene: { id: string }) => scene.id === recipe.scene)) problems.push(`${recipe.id}: unknown scene`)
      if (JSON.stringify(plan.layers) !== JSON.stringify(layers)) problems.push(`${recipe.id}: layers differ from the studio`)
      if (plan.prompt !== parallaxPrompt(layers, plan.settings, false)) problems.push(`${recipe.id}: prompt differs from the studio`)
      if (plan.layers.length > MAX_LAYERS) problems.push(`${recipe.id}: more layers than one sheet holds`)
      if (plan.view.join() !== DEFAULT_VIEW.join()) problems.push(`${recipe.id}: not the studio’s default view`)
      if (!plan.settings.guide) problems.push(`${recipe.id}: the layout guide is off`)
      // The screen is the one the scene brings when it is picked in the studio.
      const screen = SCENES.find((scene: { id: string }) => scene.id === recipe.scene)?.screen ?? DEFAULT_BACKGROUND
      if (plan.settings.background !== screen.hex || plan.settings.backgroundName !== screen.name) problems.push(`${recipe.id}: not its scene’s screen colour`)
      if (!plan.prompt.includes(`one flat, uniform ${screen.name} (${screen.hex})`)) problems.push(`${recipe.id}: the prompt names another screen`)
      screens[recipe.id] = plan.settings.backgroundName
      if (plan.settings.theme !== recipe.theme) problems.push(`${recipe.id}: theme changed`)
      if (recipe.theme && !plan.prompt.includes(`Theme for the whole scene: ${recipe.theme}.`)) problems.push(`${recipe.id}: theme missing`)
      // Layer names follow the page's language; what the model is asked for does not.
      const japanese = planBackgroundRecipe(recipe, 'ja')
      if (japanese.prompt !== plan.prompt) problems.push(`${recipe.id}: the prompt changes with the language`)
      if (japanese.layers.map((layer: Layer) => layer.id).join() !== layers.map(layer => layer.id).join()) problems.push(`${recipe.id}: layer ids change with the language`)
      if (japanese.layers[1].label === layers[1]!.label) problems.push(`${recipe.id}: layer names are not translated`)
      counts.push(layers.length)
      floats ||= layers.some(layer => layer.kind === 'float')
      front ||= layers.some(layer => inFront(layer.speed))
    }
    const ids = [...SAMPLE_RECIPES, ...ASSET_RECIPES, ...BACKGROUND_RECIPES].map((recipe: { id: string }) => recipe.id)
    let unknownScene = '', unknownExtra = ''
    try { planBackgroundRecipe({ ...BACKGROUND_RECIPES[0], scene: 'moon-base' }, 'en') } catch (error) { unknownScene = error instanceof Error ? error.message : String(error) }
    try { planBackgroundRecipe({ ...BACKGROUND_RECIPES[0], extras: ['fog'] }, 'en') } catch (error) { unknownExtra = error instanceof Error ? error.message : String(error) }
    return {
      problems, counts, floats, front, screens, unknownScene, unknownExtra, unique: new Set(ids).size === ids.length,
      folders: BACKGROUND_RECIPES.every((recipe: { id: string }) => /^[a-z0-9][a-z0-9-]{0,63}$/.test(recipe.id)),
      named: BACKGROUND_RECIPES.every((recipe: { names: Record<string, string> }) => ['en', 'zh', 'ja'].every(lang => recipe.names[lang])),
    }
  })
  expect(report.problems).toEqual([])
  expect(report.unique).toBe(true)
  expect(report.folders).toBe(true)
  expect(report.named).toBe(true)
  expect(report.unknownScene).toContain('unknown scene moon-base')
  expect(report.unknownExtra).toContain('unknown layer fog')
  // The samples show the shortest and the longest sheet the studio draws, a floating layer and one in front of the game.
  expect(Math.min(...report.counts)).toBe(4)
  expect(Math.max(...report.counts)).toBe(6)
  expect(report.floats).toBe(true)
  expect(report.front).toBe(true)
  // And both screens: the purple night city stands on green, the others on magenta.
  expect(report.screens).toEqual({
    'backgrounds-forest-morning': 'magenta', 'backgrounds-desert-dusk': 'magenta', 'backgrounds-city-night': 'green', 'backgrounds-coast-noon': 'magenta',
  })
})

test('the manifest reader keeps background samples that match their recipe and drops the rest', async ({ page }) => {
  await page.goto('/')
  const good = await backgroundEntry(page, COAST_ID, { wraps: ['asDrawn', 'overlap'], notes: { empty: ['clouds'], solid: ['far'] } })
  const result = await page.evaluate(async good => {
    const { parseManifest } = await import('/src/lib/sampleLibrary/manifest.ts')
    const read = (sample: unknown) => parseManifest({ format: 'spritebook-sample-library', version: 1, samples: [sample] }) as Record<string, unknown>[]
    const kept = (patch: Record<string, unknown>) => read({ ...good, ...patch }).length
    const layer = (index: number, patch: Record<string, unknown>) => kept({ layers: good.layers.map((item, at) => at === index ? { ...item, ...patch } : item) })
    const sheet = (patch: Record<string, unknown>) => read({ ...good, sheets: [{ ...good.sheets[0]!, ...patch }] })
    return {
      entry: read(good)[0],
      unreadableNotes: (sheet({ notes: { empty: ['clouds', 'the sun'], solid: 'no' } })[0]?.sheets as { notes: unknown }[] | undefined)?.[0]?.notes,
      dropped: {
        wrongKind: kept({ kind: 'weapon' }),
        unknownView: kept({ view: [481, 270] }),
        viewNotAPair: kept({ view: [480] }),
        layerMissing: kept({ layers: good.layers.slice(1) }),
        layerTooMany: kept({ layers: [...good.layers, good.layers[0]] }),
        layersOutOfOrder: kept({ layers: [good.layers[1], good.layers[0], ...good.layers.slice(2)] }),
        layerAbove: layer(0, { image: '../secrets.png' }),
        layerOtherFolder: layer(0, { image: 'backgrounds-forest-morning/layer-1.png' }),
        layerElsewhere: layer(0, { image: 'https://example.com/layer-1.png' }),
        // The path ends up inside url("…") in a style, so nothing that could close it is a file name.
        layerPathQuote: layer(0, { image: 'backgrounds-coast-noon/layer-1").png' }),
        layerPathSpace: layer(0, { image: 'backgrounds-coast-noon/layer 1.png' }),
        layerTallerThanView: layer(1, { height: 271 }),
        layerWithoutWidth: layer(1, { width: 0 }),
        layerWrap: layer(1, { wrap: 'stretch' }),
        flatOutside: kept({ flat: '/etc/flat.png' }),
        twoSheets: kept({ sheets: [good.sheets[0], good.sheets[0]] }),
        noSheet: kept({ sheets: [] }),
        sheetOfOtherLayers: sheet({ rows: good.sheets[0]!.rows.slice(1) }).length,
        sheetGuideScript: sheet({ guide: 'javascript:alert(1)' }).length,
        sheetWithoutPrompt: sheet({ prompt: '' }).length,
      },
    }
  }, good)
  expect(result.entry).toEqual(good)
  // Notes are a courtesy: a list that cannot be read is left out, and the sample stays.
  expect(result.unreadableNotes).toEqual({ empty: [], solid: [] })
  expect(Object.entries(result.dropped).filter(([, count]) => count !== 0)).toEqual([])
})

test('before anything is drawn a background lists its layers back to front with the prompt the studio would send', async ({ page }) => {
  await serveSamples(page, null)
  await page.goto('/sample-library')
  const samples = page.getByRole('list', { name: 'Samples' }).getByRole('listitem')
  await page.getByRole('radiogroup', { name: 'Studio' }).getByText('Backgrounds', { exact: true }).click()
  await expect(samples).toHaveCount(await backgroundCount(page))
  // Backgrounds face no direction.
  await expect(page.getByRole('radiogroup', { name: 'Direction' })).toHaveCount(0)

  const forest = page.locator(`[data-sample="${FOREST_ID}"]`)
  await expect(forest.getByRole('heading', { name: FOREST })).toBeVisible()
  await expect(forest.getByText('Not drawn yet')).toBeVisible()
  await expect(forest.getByText('Background Studio', { exact: true })).toBeVisible()
  await expect(forest.getByText('480 × 270 px', { exact: true })).toBeVisible()
  await expect(forest.getByText('4 layers', { exact: true })).toBeVisible()
  await expect(forest.getByText(`Scene: Forest · Theme: ${FOREST_THEME}`, { exact: true })).toBeVisible()
  await expect(forest.locator('.sl-band .sl-action-name')).toHaveText(['Backdrop', 'Far', 'Middle', 'Near'])
  await expect(forest.locator('.sl-band .sl-action-meta')).toHaveText(['Backdrop · Speed 0.05', 'Standing · Speed 0.2', 'Standing · Speed 0.45', 'Standing · Speed 0.75'])
  // Nothing scrolls until there is something to scroll.
  await expect(forest.locator('.sl-layer')).toHaveCount(0)
  await expect(forest.getByRole('link', { name: 'Download flat picture' })).toHaveCount(0)

  await forest.getByRole('button', { name: 'Show prompts' }).click()
  const prompts = page.getByRole('region', { name: `Prompts · ${FOREST}` })
  await expect(prompts.getByRole('heading', { name: 'Sheet 1 · Backdrop, Far, Middle, Near' })).toBeVisible()
  await expect(prompts.getByText('You are a senior pixel artist making a production-ready parallax background', { exact: false })).toBeVisible()
  await expect(prompts.getByText(`Theme for the whole scene: ${FOREST_THEME}.`, { exact: false })).toBeVisible()
  await expect(prompts.getByText('Nothing is drawn yet. These are the prompts the studio would send.')).toBeVisible()
  // Background Studio draws no appearance reference first.
  await expect(prompts.getByRole('heading', { name: 'Appearance reference' })).toHaveCount(0)

  // Optional layers are listed where the studio puts them, with what sets them apart.
  const coast = page.locator(`[data-sample="${COAST_ID}"]`)
  await expect(coast.getByText('6 layers', { exact: true })).toBeVisible()
  await expect(coast.locator('.sl-band .sl-action-name')).toHaveText(['Backdrop', 'Clouds', 'Far', 'Middle', 'Near', 'Foreground'])
  await expect(coast.locator('.sl-band[data-layer="clouds"] .sl-action-meta')).toHaveText('Floating · Speed 0.1 · Drift -4')
  await expect(coast.locator('.sl-band[data-layer="front"] .sl-action-meta')).toHaveText('Standing · Speed 1.3 · In front of the game')
  // A recipe with no theme says so instead of showing an empty line.
  await expect(page.locator('[data-sample="backgrounds-city-night"]').getByText('Scene: City at night · No theme: every layer is drawn from its own description.', { exact: true })).toBeVisible()

  // A search reads what the layers show.
  await page.getByRole('radiogroup', { name: 'Studio' }).getByText('All', { exact: true }).click()
  await page.getByRole('searchbox', { name: 'Search samples' }).fill('mesas')
  await expect(samples).toHaveCount(1)
  await expect(samples.first()).toHaveAttribute('data-sample', 'backgrounds-desert-dusk')
  // A layer is found by its name in any of the three languages, whichever the page is shown in.
  const found = () => samples.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-sample')).sort())
  for (const clouds of ['云层', '雲']) {
    await page.getByRole('searchbox', { name: 'Search samples' }).fill(clouds)
    await expect(samples).toHaveCount(2)
    expect(await found()).toEqual([COAST_ID, 'backgrounds-desert-dusk'])
  }
  await page.getByRole('searchbox', { name: 'Search samples' }).fill('遠景')
  await expect(samples).toHaveCount(await backgroundCount(page))
})

test('a drawn background scrolls every layer at its own speed and shows the guide, the agent’s image and what the clean-up found', async ({ page }) => {
  await page.goto('/')
  const coastEntry = await backgroundEntry(page, COAST_ID, {
    widths: [1920, 1200, 1920, 2160, 1800, 2340], wraps: ['asDrawn', 'asDrawn', 'overlap'], notes: { empty: [], solid: ['near'] },
  })
  const forestEntry = await backgroundEntry(page, FOREST_ID)
  await serveSamples(page, [coastEntry, forestEntry])
  await page.goto('/sample-library')
  await expect(page.getByText(/^2 of \d+ drawn$/)).toBeVisible()
  const coast = page.locator(`[data-sample="${COAST_ID}"]`)
  await expect(coast).toHaveAttribute('data-drawn', 'true')
  const view = coast.getByRole('img', { name: `${COAST}: scrolling preview` })
  const layers = view.locator('.sl-layer')
  await expect(layers).toHaveCount(6)

  const shown = await layers.evaluateAll(nodes => nodes.map(node => {
    const style = getComputedStyle(node), box = node.getBoundingClientRect(), frame = node.parentElement!.getBoundingClientRect()
    return {
      id: node.getAttribute('data-layer'), image: style.backgroundImage, duration: style.animationDuration, state: style.animationPlayState,
      // In view pixels: how much wider than the view the strip is (one repeat), and how tall it stands.
      extra: Math.round((box.width - frame.width) * 480 / frame.width), height: Math.round(box.height * 480 / frame.width),
      onFloor: Math.abs(box.bottom - frame.bottom) < 1.5,
    }
  }))
  // Back to front, so a nearer layer covers a farther one.
  expect(shown.map(layer => layer.id)).toEqual(COAST_LAYERS)
  expect(shown.map(layer => layer.image)).toEqual(COAST_LAYERS.map((_, index) => expect.stringContaining(`/samples/${COAST_ID}/layer-${index + 1}.png`)))
  // One repeat passes in its width ÷ (camera speed × layer speed − drift), with the camera at the studio's 60 px a second.
  expect(shown.map(layer => layer.duration)).toEqual(['640s', '120s', '160s', '80s', '40s', '30s'])
  expect(shown.map(layer => layer.extra)).toEqual([1920, 1200, 1920, 2160, 1800, 2340])
  expect(shown.every(layer => layer.height === 270 && layer.onFloor)).toBe(true)
  expect(shown.every(layer => layer.state === 'running')).toBe(true)
  await page.getByRole('button', { name: 'Pause animations' }).click()
  expect(await layers.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationPlayState))).toEqual(Array(6).fill('paused'))
  // Half-way through its repeat a layer has slid half of its own width to the left, so the repeat ends where it began.
  const slid = await layers.evaluateAll(nodes => nodes.map(node => {
    const [animation] = node.getAnimations()
    animation!.currentTime = Number(animation!.effect!.getComputedTiming().duration) / 2
    const scale = 480 / node.parentElement!.getBoundingClientRect().width
    return Math.round(new DOMMatrix(getComputedStyle(node).transform).m41 * scale)
  }))
  expect(slid).toEqual([-960, -600, -960, -1080, -900, -1170])

  // Each layer is also shown on its own, since the view hides most of the far ones.
  const bands = coast.locator('.sl-band')
  await expect(bands).toHaveCount(6)
  expect(await bands.locator('.sl-band-strip').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundImage)))
    .toEqual(COAST_LAYERS.map((_, index) => expect.stringContaining(`/samples/${COAST_ID}/layer-${index + 1}.png`)))
  await expect(coast.getByRole('link', { name: 'Download flat picture' })).toHaveAttribute('href', new RegExp(`/samples/${COAST_ID}/flat\\.png$`))

  await coast.getByRole('button', { name: 'Show prompts' }).click()
  const prompts = page.getByRole('region', { name: `Prompts · ${COAST}` })
  await expect(prompts.getByRole('img', { name: 'Layout guide · sheet 1' })).toHaveAttribute('src', new RegExp(`/samples/${COAST_ID}/sheet-1-guide\\.png$`))
  await expect(prompts.getByRole('link', { name: 'Agent’s original image · sheet 1' })).toHaveAttribute('href', new RegExp(`/samples/${COAST_ID}/sheet-1-raw\\.webp$`))
  await expect(prompts.getByText('What the agent drew · Codex · 1536 × 864 px')).toBeVisible()
  await expect(prompts.locator('.sl-note')).toHaveText([
    'Near: it came back without a see-through part, so it hides the layers behind it.',
    'Far: its two ends did not meet, so the clean-up overlapped them.',
  ])
  await expect(prompts.getByText('The studio’s prompt has changed since this was drawn')).toHaveCount(0)

  const forest = page.locator(`[data-sample="${FOREST_ID}"]`)
  await forest.getByRole('button', { name: 'Show prompts' }).click()
  await expect(page.getByRole('region', { name: `Prompts · ${FOREST}` }).locator('.sl-note'))
    .toHaveText(['The clean-up found every layer, and every layer’s ends meet as drawn.'])
})

test('Use in Background Studio hands over the name, theme and layers, and asks before replacing the user’s own', async ({ page }) => {
  await serveSamples(page, null)
  await page.goto('/sample-library')
  const coastFar = await page.evaluate(async () => (await import('/src/lib/parallax/scenes.ts')).sceneLayers('coast', 'en')[1].prompt as string)
  await page.locator(`[data-sample="${COAST_ID}"]`).getByRole('button', { name: 'Use in Background Studio' }).click()
  await expect(page).toHaveURL(/\/background-studio$/)
  const theme = page.getByRole('textbox', { name: 'Theme and palette' })
  const far = page.getByRole('textbox', { name: 'What Far shows' })
  const layers = page.getByRole('list', { name: 'Layers' }).getByRole('listitem')
  await expect(page.getByRole('textbox', { name: 'Background name' })).toHaveValue(COAST)
  await expect(theme).toHaveValue(COAST_THEME)
  await expect(layers).toHaveCount(6)
  expect(await layers.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-layer')))).toEqual(COAST_LAYERS)
  await expect(far).toHaveValue(coastFar)

  // A sample's setup is swapped for another sample without asking.
  await page.goBack()
  const useForest = page.locator(`[data-sample="${FOREST_ID}"]`).getByRole('button', { name: 'Use in Background Studio' })
  await useForest.click()
  await expect(page).toHaveURL(/\/background-studio$/)
  await expect(page.getByRole('textbox', { name: 'Background name' })).toHaveValue(FOREST)
  await expect(theme).toHaveValue(FOREST_THEME)
  await expect(layers).toHaveCount(4)

  // Once a layer is described in the user's own words, the page asks first.
  await far.fill('a row of windmills on low hills')
  await page.goBack()
  await useForest.click()
  const question = page.getByRole('dialog', { name: 'Replace the setup in Background Studio?' })
  await question.getByRole('button', { name: 'Keep mine' }).click()
  await expect(page).toHaveURL(/\/sample-library$/)
  await useForest.click()
  await question.getByRole('button', { name: 'Replace' }).click()
  await expect(page).toHaveURL(/\/background-studio$/)
  await expect(far).not.toHaveValue('a row of windmills on low hills')
})

test('Background Studio holds the user’s own setup when anything a sample would replace is theirs', async ({ page }) => {
  await page.goto('/sample-library')
  const report = await page.evaluate(async () => {
    const paths = ['/src/components/sampleLibrary/sampleHandoff.ts', '/src/components/useRunDraft.ts', '/src/lib/sampleLibrary/backgroundRecipes.ts',
      '/src/lib/parallax/scenes.ts']
    const [{ studioHoldsOwnSetup, loadIntoStudio }, { setRunDraft, peekRunDraft }, { BACKGROUND_RECIPES_BY_ID }, { SCENES, sceneLayers, withCustomLayer }] = await Promise.all(paths.map(path => import(path)))
    const forest = { kind: 'background', recipe: BACKGROUND_RECIPES_BY_ID.get('backgrounds-forest-morning') }
    const held = () => peekRunDraft('background:layers') as { label: string; prompt: string }[]
    const result: Record<string, boolean> = {}
    /** Loads the sample afresh in English, makes one change and asks whether the studio now holds the user's own setup. */
    const after = async (key: string, value: unknown) => {
      await loadIntoStudio(forest, 'en')
      setRunDraft(key, value)
      return studioHoldsOwnSetup('background') as boolean
    }
    result.neverOpened = studioHoldsOwnSetup('background')
    // What the studio holds once its page has been opened and nothing was touched, in whatever language it was opened.
    setRunDraft('background:name', '')
    setRunDraft('background:theme', '')
    setRunDraft('background:layers', sceneLayers(SCENES[0].id, 'zh'))
    result.openedUntouched = studioHoldsOwnSetup('background')
    setRunDraft('background:background', 'green')
    result.untouchedOnGreen = studioHoldsOwnSetup('background')
    setRunDraft('background:background', '#FF00FF')
    setRunDraft('background:layers', sceneLayers(SCENES[1].id, 'en'))
    result.otherScene = studioHoldsOwnSetup('background')
    setRunDraft('background:layers', sceneLayers(SCENES[0].id, 'en'))
    setRunDraft('background:reference', new File(['x'], 'style.png', { type: 'image/png' }))
    result.referenceOnly = studioHoldsOwnSetup('background')
    await loadIntoStudio(forest, 'en')
    result.sample = studioHoldsOwnSetup('background')
    result.otherStudio = studioHoldsOwnSetup('weapon')
    // The same sample loaded while the page was in another language is still the sample's.
    await loadIntoStudio(forest, 'ja')
    result.sampleInJapanese = studioHoldsOwnSetup('background')
    result.theme = await after('background:theme', 'a storm at midnight')
    result.name = await after('background:name', 'My forest')
    result.noName = await after('background:name', '')
    result.view = await after('background:view', 0)
    result.guideOff = await after('background:guide', false)
    result.background = await after('background:background', '#00FFFF')
    result.sameBackground = await after('background:background', 'magenta')
    await loadIntoStudio(forest, 'en')
    result.fewerLayers = await after('background:layers', held().slice(1))
    await loadIntoStudio(forest, 'en')
    result.layerReworded = await after('background:layers', held().map((layer, index) => index === 2 ? { ...layer, prompt: 'a line of birch trees' } : layer))
    await loadIntoStudio(forest, 'en')
    // Renaming a layer is the user's work even though nothing drawn changes; the editor clears its export name with it.
    const renamed = (label: string) => held().map((layer, index) => index === 2 ? { ...layer, label, slug: '' } : layer)
    result.layerRenamed = await after('background:layers', renamed('Treeline'))
    await loadIntoStudio(forest, 'en')
    result.layerRenamedBack = await after('background:layers', renamed('Middle'))
    await loadIntoStudio(forest, 'en')
    result.layerNamedInChinese = await after('background:layers', renamed('中景'))
    await loadIntoStudio(forest, 'en')
    result.layerNamedAsAnother = await after('background:layers', renamed('Near'))
    await loadIntoStudio(forest, 'en')
    result.layerNameEmptied = await after('background:layers', renamed('  '))
    await loadIntoStudio(forest, 'en')
    result.layerNamePadded = await after('background:layers', renamed(' Middle '))
    await loadIntoStudio(forest, 'en')
    result.ownLayerAdded = await after('background:layers', withCustomLayer(held(), 'Layer 5'))
    // Whatever else was stored under the draft is not a sample's, so it is asked about rather than replaced.
    result.layersUnreadable = await after('background:layers', 'four layers')
    result.layerUnreadable = await after('background:layers', [null, 5])
    // Every sample's own setup is recognised, with or without optional layers or a theme.
    for (const id of ['backgrounds-desert-dusk', 'backgrounds-city-night', 'backgrounds-coast-noon']) {
      await loadIntoStudio({ kind: 'background', recipe: BACKGROUND_RECIPES_BY_ID.get(id) }, 'zh')
      result[id] = studioHoldsOwnSetup('background')
    }
    // A sample comes with its scene's screen colour: the night city with green, and any other colour on it is the user's.
    const city = { kind: 'background', recipe: BACKGROUND_RECIPES_BY_ID.get('backgrounds-city-night') }
    await loadIntoStudio(city, 'en')
    result.cityOnGreen = peekRunDraft('background:background') === '#00FF00'
    setRunDraft('background:background', 'green')
    result.cityGreenByName = studioHoldsOwnSetup('background')
    setRunDraft('background:background', '#FF00FF')
    result.cityOnMagenta = studioHoldsOwnSetup('background')
    // A colour never set shows as the studio's magenta, which is not the city's.
    setRunDraft('background:background', undefined)
    result.cityColourUnset = studioHoldsOwnSetup('background')
    // The forest sample on the city's green is no sample either.
    await loadIntoStudio(forest, 'en')
    result.forestOnGreen = await after('background:background', '#00FF00')
    // The same holds in a studio that was opened and otherwise left alone.
    setRunDraft('background:name', '')
    setRunDraft('background:theme', '')
    setRunDraft('background:layers', sceneLayers(SCENES[0].id, 'en').map((layer: { id: string }) => layer.id === 'near' ? { ...layer, label: 'Treeline', slug: '' } : layer))
    result.untouchedButRenamed = studioHoldsOwnSetup('background')
    // The hand-off also sets the scene list to the sample's scene, so "Use this scene" gives the same layers again.
    await loadIntoStudio({ kind: 'background', recipe: BACKGROUND_RECIPES_BY_ID.get('backgrounds-coast-noon') }, 'en')
    result.sceneFollows = peekRunDraft('background:scene') === 'coast'
    return result
  })
  expect(report).toEqual({
    neverOpened: false, openedUntouched: false, untouchedOnGreen: true, otherScene: true, referenceOnly: true, sample: false, otherStudio: false, sampleInJapanese: false,
    theme: true, name: true, noName: false, view: true, guideOff: true, background: true, sameBackground: false,
    fewerLayers: true, layerReworded: true, layerRenamed: true, layerRenamedBack: false, layerNamedInChinese: false, layerNamedAsAnother: true,
    layerNameEmptied: true, layerNamePadded: false, ownLayerAdded: true, layersUnreadable: true, layerUnreadable: true,
    'backgrounds-desert-dusk': false, 'backgrounds-city-night': false, 'backgrounds-coast-noon': false,
    cityOnGreen: true, cityGreenByName: false, cityOnMagenta: true, cityColourUnset: true, forestOnGreen: true,
    untouchedButRenamed: true, sceneFollows: true,
  })
})

test('a layer’s repeat takes its width at the pace Background Studio’s preview moves it; one that keeps up with the camera stands still', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const [{ layerScroll }, { layerShift, DEFAULT_PACE }] = await Promise.all(['/src/lib/sampleLibrary/view.ts', '/src/lib/parallax/view.ts'].map(path => import(path)))
    const cases: Record<string, [number, number, number]> = {
      backdrop: [1920, 0.05, 0], clouds: [1200, 0.1, -4], front: [2340, 1.3, 0], still: [600, 0.5, 30], ahead: [600, 0.1, 36],
    }
    return Object.fromEntries(Object.entries(cases).map(([name, [width, speed, drift]]) => {
      const scroll = layerScroll(width, speed, drift) as { duration: number; reverse: boolean }
      const seconds = scroll.duration / 4
      return [name, {
        ...scroll,
        // A quarter of the way through: how far the page has slid the layer to the left, and how far the studio's own preview has.
        page: scroll.duration ? Math.round((scroll.reverse ? 0.75 : 0.25) * width) : 0,
        studio: Math.round(layerShift(width, speed, drift, DEFAULT_PACE * seconds, seconds)),
      }]
    }))
  })
  expect(result).toEqual({
    backdrop: { duration: 640, reverse: false, page: 480, studio: 480 },
    clouds: { duration: 120, reverse: false, page: 300, studio: 300 },
    front: { duration: 30, reverse: false, page: 585, studio: 585 },
    still: { duration: 0, reverse: false, page: 0, studio: 0 },
    // Drifting faster than the camera carries it, the layer slides to the right: the page runs its repeat backwards.
    ahead: { duration: 20, reverse: true, page: 450, studio: 450 },
  })
})

test('with reduced motion asked for, a background stands still until its animation is played', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await serveSamples(page, [await backgroundEntry(page, COAST_ID)])
  await page.goto('/sample-library')
  const layers = page.locator(`[data-sample="${COAST_ID}"] .sl-layer`)
  await expect(layers).toHaveCount(6)
  const states = () => layers.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).animationPlayState))
  expect(await states()).toEqual(Array(6).fill('paused'))
  await page.getByRole('button', { name: 'Play animations' }).click()
  expect(await states()).toEqual(Array(6).fill('running'))
})

test('the coast and night city samples are what Background Studio’s own buttons build: the same layers, screen colour, settings and prompt', async ({ page }) => {
  await page.goto('/background-studio')
  await expect(page.getByRole('heading', { name: 'Background Studio', level: 3 })).toBeVisible()
  /**
   * Picks a scene by typing its name into the list, as the list shows only the scenes around the one picked before,
   * and uses it. A click on an option now and then closes the list without picking, so the pick is tried until the
   * list shows the scene.
   */
  const useScene = async (name: string) => {
    const list = page.getByLabel('Scene', { exact: true })
    await expect(async () => {
      await list.click()
      await list.fill(name)
      await page.locator(`.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option[title="${name}"]`).click({ timeout: 3000 })
      await expect(page.locator('.ant-select').filter({ has: list })).toHaveText(name, { timeout: 3000 })
    }).toPass()
    await page.getByRole('button', { name: 'Use this scene' }).click()
  }
  await useScene('Coast')
  await page.getByRole('button', { name: 'Add clouds' }).click()
  await page.getByRole('button', { name: 'Add foreground' }).click()
  await page.getByRole('textbox', { name: 'Theme and palette' }).fill(COAST_THEME)
  await expect(page.locator('.ca-job')).toContainText('6 strips, one per layer · 2:3 image')

  /** Compares what the page holds after the clicks, read as its setup step reads it, with a sample's plan. */
  const sameAsSample = (sample: string) => page.evaluate(async id => {
    const paths = ['/src/components/useRunDraft.ts', '/src/lib/sampleLibrary/backgroundRecipes.ts', '/src/lib/sampleLibrary/prompts.ts',
      '/src/lib/parallax/prompt.ts', '/src/lib/parallax/types.ts', '/src/lib/customActions/reference.ts']
    const [{ peekRunDraft }, { BACKGROUND_RECIPES_BY_ID }, { planBackgroundRecipe }, { parallaxPrompt }, { VIEWS }, { parseBackground }] = await Promise.all(paths.map(path => import(path)))
    const plan = planBackgroundRecipe(BACKGROUND_RECIPES_BY_ID.get(id), 'en')
    const layers = peekRunDraft('background:layers'), screen = parseBackground(peekRunDraft('background:background'))
    const settings = { theme: peekRunDraft('background:theme'), background: screen.hex, backgroundName: screen.name, guide: peekRunDraft('background:guide') }
    return {
      layers: JSON.stringify(layers) === JSON.stringify(plan.layers), settings: JSON.stringify(settings) === JSON.stringify(plan.settings),
      view: JSON.stringify(VIEWS[peekRunDraft('background:view')]) === JSON.stringify(plan.view),
      prompt: parallaxPrompt(layers, settings, false) === plan.prompt, reference: peekRunDraft('background:reference') === undefined,
    }
  }, sample)
  expect(await sameAsSample(COAST_ID)).toEqual({ layers: true, settings: true, view: true, prompt: true, reference: true })

  // The night city has no theme and four layers, and its scene brings a green screen.
  await useScene('City at night')
  await page.getByRole('textbox', { name: 'Theme and palette' }).fill('')
  await expect(page.locator('.ca-job')).toContainText('4 strips, one per layer · 1:1 image')
  expect(await sameAsSample('backgrounds-city-night')).toEqual({ layers: true, settings: true, view: true, prompt: true, reference: true })
})
