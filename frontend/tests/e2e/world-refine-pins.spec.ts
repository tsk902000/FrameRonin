// Terrain refinement round trip: town sites pinned across a refinement (saved in Wuxia version 4 projects), a pin
// that is no longer buildable re-chosen and reported, and Apply keeping the edited width (through the export scale in
// the World Generator, refused with the accepted range in Wuxia Dream) instead of clamping it to 64-1,024 m.
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { generateWorld, scaleWorld } from '../../src/lib/godotWorld'
import type { Terrain } from '../../src/lib/terrain'
import { finishRefinement, readSitePins, readTerrainOverride, RefineSpanError, startRefinement, terrainOverrideJson, type RefineSession } from '../../src/lib/worldRefine'
import { EXPORT_SCALE_RANGE, WATER_SEA, WORLD_SPAN_RANGE, type GeneratedWorld, type WorldSite } from '../../src/lib/worldTypes'
import { defaultWuxiaProject, readWuxiaProject, withRefinedTerrain, wuxiaProjectJson } from '../../src/lib/wuxiaProject'
import { placeTown } from '../../src/lib/wuxiaTown'

const place = (sites: readonly WorldSite[]) => sites.map(s => [s.id, s.name, s.gridX, s.gridZ, s.footprint.rotation])

/** A copy of the editor terrain with `change(dx, dz)` added to the heights within `radius` cells of (gx, gz). */
function edited(session: RefineSession, gx: number, gz: number, radius: number, change: (dx: number, dz: number) => number): Terrain {
  const t = session.terrain, heights = t.heights.slice()
  for (let z = 0; z < t.side; z++) for (let x = 0; x < t.side; x++) {
    if (Math.hypot(x - gx, z - gz) <= radius) heights[z * t.side + x] = Math.min(1, Math.max(0, heights[z * t.side + x] + change(x - gx, z - gz)))
  }
  return { ...t, heights }
}

// ---------- pinned sites ----------

test('a refinement pins the town sites: they stay put on edited ground where chosen sites would move', () => {
  const world = generateWorld({ seed: 'Pinned ridge', side: 65, span: 256, siteCount: 3 })
  const session = startRefinement(world)
  expect(session.sites.map(p => p.id)).toEqual(world.sites.map(s => s.id))
  // An unedited refinement regenerates the very same sites, each marked as kept.
  const unchanged = finishRefinement(session, session.terrain, world.options)
  const same = generateWorld(unchanged.options, unchanged.terrain)
  expect(place(same.sites)).toEqual(place(world.sites))
  expect(same.sites.every(s => s.pin === 'kept')).toBe(true)
  // A tilt across the first pad makes it a worse candidate: re-chosen sites move, pinned ones stay.
  const first = world.sites[0], reach = Math.ceil(first.footprint.width / world.step)
  const tilted = finishRefinement(session, edited(session, first.gridX, first.gridZ, reach, dx => dx * 0.004), world.options)
  const pinned = generateWorld(tilted.options, tilted.terrain)
  const chosen = generateWorld(tilted.options, { ...tilted.terrain, sites: undefined })
  expect(place(chosen.sites), 'without pins the sites are chosen again').not.toEqual(place(world.sites))
  expect(place(pinned.sites)).toEqual(place(world.sites))
  // The pinned pad is flattened where it was.
  const pad = pinned.sites[0], i = pad.gridZ * 65 + pad.gridX
  expect(pinned.terrain.heights[i] * pinned.terrain.relief).toBeCloseTo(pad.y, 3)
})

test('a pin whose pad is now under the sea is chosen again, keeps its id and name, and is marked moved', () => {
  const world = generateWorld({ seed: 'Sunken town', side: 65, span: 256, siteCount: 3 })
  const session = startRefinement(world)
  const first = world.sites[0], reach = Math.ceil((first.footprint.width / 2 + first.footprint.skirt) / world.step) + 2
  const sunk = finishRefinement(session, edited(session, first.gridX, first.gridZ, reach, () => -1), world.options)
  const after = generateWorld(sunk.options, sunk.terrain)
  const moved = after.sites.find(s => s.id === first.id)!
  expect(moved).toMatchObject({ name: first.name, pin: 'moved' })
  expect([moved.gridX, moved.gridZ]).not.toEqual([first.gridX, first.gridZ])
  expect(after.water[first.gridZ * 65 + first.gridX]).toBe(WATER_SEA)
  expect(after.water[moved.gridZ * 65 + moved.gridX]).toBe(0)
  for (const site of after.sites.filter(s => s.pin === 'kept')) {
    const before = world.sites.find(s => s.id === site.id)!
    expect([site.gridX, site.gridZ]).toEqual([before.gridX, before.gridZ])
  }
  expect(new Set(after.sites.map(s => s.id)).size).toBe(after.sites.length)
})

test('a site count above the pins adds chosen sites with new ids around the pinned ones', () => {
  const world = generateWorld({ seed: 'Growing coast', side: 129, span: 1024, siteCount: 2 })
  const session = startRefinement(world)
  const refined = finishRefinement(session, session.terrain, world.options)
  const more = generateWorld({ ...refined.options, siteCount: 4 }, refined.terrain)
  expect(more.sites.length).toBeGreaterThan(2)
  expect(place(more.sites.slice(0, 2))).toEqual(place(world.sites))
  expect(more.sites.slice(2).map(s => [s.id, s.pin])).toEqual(more.sites.slice(2).map((_, i) => [`Site${i + 3}`, undefined]))
  // Fewer sites than pins keeps the first pins.
  const fewer = generateWorld({ ...refined.options, siteCount: 1 }, refined.terrain)
  expect(place(fewer.sites)).toEqual(place(world.sites.slice(0, 1)))
})

test('the Wuxia town stays on its pinned site after a refinement that would re-rank the sites', () => {
  const base = defaultWuxiaProject('en', 'Pinned town')
  const world = generateWorld(base.world)
  const before = placeTown(world, base.town)!
  const session = startRefinement(world)
  const site = before.site, reach = Math.ceil(site.footprint.width / world.step)
  const project = withRefinedTerrain(base, finishRefinement(session, edited(session, site.gridX, site.gridZ, reach, (dx, dz) => (dx + dz) * 0.003), base.world))
  const loaded = readWuxiaProject(wuxiaProjectJson(project))
  expect(loaded.terrain!.sites).toEqual(project.terrain!.sites)
  const refined: GeneratedWorld = generateWorld(loaded.world, loaded.terrain)
  const after = placeTown(refined, loaded.town)!
  expect([after.site.id, after.site.gridX, after.site.gridZ]).toEqual([site.id, site.gridX, site.gridZ])
  expect(after.site.pin).toBe('kept')
})

test('pins round-trip in the saved form; malformed pins, and pins in version 2 or 3 documents, are refused', () => {
  const world = generateWorld({ seed: 'Pin file', side: 65, span: 192 })
  const session = startRefinement(world)
  const { terrain } = finishRefinement(session, session.terrain, world.options)
  const json = terrainOverrideJson(terrain)
  expect(readTerrainOverride(JSON.parse(JSON.stringify(json)), 16, true).sites).toEqual(terrain.sites)
  expect(() => readTerrainOverride(json, 16, false), 'documents before version 4 hold no pins').toThrow('sites')
  const pin = terrain.sites![0]
  for (const bad of [[], [{ ...pin, u: 1.5 }], [{ ...pin, id: 'Site1; rm' }], [pin, pin], Array.from({ length: 9 }, (_, i) => ({ ...pin, id: `Site${i + 1}` })),
    [{ ...pin, name: 'a\u0001' }], [{ ...pin, rotation: null }], [{ ...pin, v: '0.5' }], 'Site1', [null]]) {
    expect(() => readSitePins(bad), JSON.stringify(bad)).toThrow('sites')
  }
  const base = defaultWuxiaProject('en', 'Pin file')
  const wuxiaSession = startRefinement(generateWorld(base.world))
  const doc = JSON.parse(wuxiaProjectJson(withRefinedTerrain(base, finishRefinement(wuxiaSession, wuxiaSession.terrain, base.world))))
  expect(doc.version).toBe(4)
  for (const version of [2, 3]) expect(() => readWuxiaProject(JSON.stringify({ ...doc, version })), `version ${version}`).toThrow('Invalid Wuxia project: terrain')
})

// ---------- edited width ----------

/** The error a call throws (the test fails when it returns). */
function refusal(run: () => unknown): unknown {
  try { run() } catch (error) { return error }
  throw new Error('not refused')
}

test('Apply keeps the edited width: inside the span range as it is, outside it through the export scale, never clamped', () => {
  const world = generateWorld({ seed: 'Wide refine', side: 65, span: 512, exportScale: 1 })
  const session = startRefinement(world)
  const relief = session.terrain.relief
  const inside = finishRefinement(session, { ...session.terrain, span: 900 }, world.options)
  expect([inside.options.span, inside.options.exportScale, inside.terrain.relief, inside.spanScale]).toEqual([900, 1, relief, undefined])
  const wide = finishRefinement(session, { ...session.terrain, span: 3072 }, world.options)
  expect([wide.options.span, wide.options.exportScale, wide.spanScale]).toEqual([WORLD_SPAN_RANGE[1], 3, 3])
  expect(wide.terrain.relief).toBeCloseTo(relief / 3, 6)
  // The export multiplies everything by the export scale: the Godot terrain has the edited width and height range.
  const exported = scaleWorld(generateWorld(wide.options, wide.terrain), wide.options.exportScale)
  expect(exported.terrain.span).toBeCloseTo(3072, 6)
  expect(exported.terrain.relief).toBeCloseTo(relief, 6)
  const narrow = finishRefinement(session, { ...session.terrain, span: 32 }, { ...world.options, exportScale: 2 })
  expect([narrow.options.span, narrow.options.exportScale, narrow.spanScale]).toEqual([WORLD_SPAN_RANGE[0], 1, 0.5])
  // A width the export scale range cannot reach, and any width outside the span range for a fixed scale, is refused.
  const tooWide = refusal(() => finishRefinement(session, { ...session.terrain, span: 4096 }, { ...world.options, exportScale: 16 }))
  expect(tooWide).toBeInstanceOf(RefineSpanError)
  // The narrowest width still keeps the relief within 1,024 m once the span is stretched to 64 m.
  const narrowest = Math.round(Math.max(WORLD_SPAN_RANGE[0] * EXPORT_SCALE_RANGE[0] / 16, WORLD_SPAN_RANGE[0] * relief / 1024) * 10) / 10
  expect([(tooWide as RefineSpanError).min, (tooWide as RefineSpanError).max]).toEqual([narrowest, WORLD_SPAN_RANGE[1]])
  const wuxia = refusal(() => finishRefinement(session, { ...session.terrain, span: 2048 }, world.options, { fixedScale: true }))
  expect(wuxia).toBeInstanceOf(RefineSpanError)
  expect([(wuxia as RefineSpanError).min, (wuxia as RefineSpanError).max]).toEqual([...WORLD_SPAN_RANGE])
  expect(finishRefinement(session, { ...session.terrain, span: 700 }, world.options, { fixedScale: true }).options.span).toBe(700)
})

test('the export is always editor width × export scale wide, inside and outside the span range and over repeated refinements', () => {
  const world = generateWorld({ seed: 'Scaled refine', side: 65, span: 512, exportScale: 2 })
  const exportedWidth = (r: { options: { span: number; exportScale: number } }) => r.options.span * r.options.exportScale
  const first = startRefinement(world)
  const wide = finishRefinement(first, { ...first.terrain, span: 2000 }, world.options)
  expect(wide.options.span).toBe(1024)
  expect(wide.options.exportScale).toBeCloseTo(2 * 2000 / 1024, 9)
  expect(exportedWidth(wide)).toBeCloseTo(4000, 6)
  // The refined world opens at its generator width (1024 m at about ×3.9); editing it to 500 m exports 500 × that scale.
  const again = generateWorld(wide.options, wide.terrain)
  const second = startRefinement(again)
  expect(second.terrain.span).toBe(1024)
  const narrower = finishRefinement(second, { ...second.terrain, span: 500 }, wide.options)
  expect([narrower.options.span, narrower.options.exportScale, narrower.spanScale]).toEqual([500, wide.options.exportScale, undefined])
  expect(exportedWidth(narrower)).toBeCloseTo(500 * wide.options.exportScale, 6)
  for (const span of [32, 64, 700, 1024, 1500, 4000]) {
    const r = finishRefinement(first, { ...first.terrain, span }, world.options)
    expect(exportedWidth(r), `edited ${span} m`).toBeCloseTo(span * 2, 6)
    expect(r.terrain.relief * r.options.exportScale, `edited ${span} m`).toBeCloseTo(first.terrain.relief * 2, 6)
  }
})

// ---------- pages ----------

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
})

async function home(page: Page) {
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
}

async function download(page: Page, name: string): Promise<Buffer> {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name, exact: true }).click()
  return readFile((await (await pending).path())!)
}

test('the Terrain Editor names the widths Wuxia Dream accepts, and the World Generator keeps a wider terrain through the export scale', async ({ page }) => {
  test.setTimeout(180_000)
  await home(page)
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Wuxia Dream', exact: true }).click()
  const status = page.getByRole('status').filter({ hasText: /Town on Site \d/ })
  await expect(status).toBeVisible({ timeout: 30_000 })
  const siteBefore = (await status.textContent())!.match(/Site \d+ · \S+/)![0]
  await page.getByRole('button', { name: 'Refine terrain in the Terrain Editor' }).click()
  await expect(page.getByRole('heading', { name: 'Terrain Editor', exact: true })).toBeVisible()
  const width = page.getByLabel('Width (m)', { exact: true })
  await width.fill('2048')
  await width.press('Tab')
  await page.getByRole('button', { name: 'Apply to Wuxia Dream' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Set the width (m) to between 64 and 1024' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Terrain Editor', exact: true })).toBeVisible()
  await width.fill('800')
  await width.press('Tab')
  await page.getByRole('button', { name: 'Apply to Wuxia Dream' }).click()
  await expect(status).toBeVisible({ timeout: 30_000 })
  // The town stays on the site it had before the refinement.
  await expect(status).toContainText(siteBefore)
  const saved = JSON.parse((await download(page, 'Save project JSON')).toString())
  expect([saved.version, saved.world.span]).toEqual([4, 800])

  await page.getByRole('button', { name: 'Back', exact: true }).first().click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Terrain plugin', exact: true }).click()
  await page.getByText('World Generator DLC', { exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'town sites' })).toBeVisible()
  await page.getByRole('button', { name: 'Edit this terrain' }).click()
  await expect(page.getByRole('heading', { name: 'Terrain Editor', exact: true })).toBeVisible()
  await width.fill('3000')
  await width.press('Tab')
  await page.getByRole('button', { name: 'Apply to World Generator' }).click()
  await expect(page.getByText(/the Godot export is 3000 m wide/)).toBeVisible()
  await expect(page.getByText(/generated 1024 m wide at export scale ×2\.93/)).toBeVisible()
})
