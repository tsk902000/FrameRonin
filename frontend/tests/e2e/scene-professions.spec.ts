import { expect, test } from '@playwright/test'
import { PROFESSION_PRESETS, shuffleProfessions } from '../../src/lib/sceneProfessions'

const ADDED = [
  'flight-attendant', 'train-attendant', 'ship-captain', 'secretary', 'engineer', 'veterinarian', 'archaeologist', 'stage-singer',
  'fitness-coach', 'racing-driver', 'maid', 'server', 'bartender', 'pastry-chef', 'hotel-manager',
]
// Wording the modest profession presets must never use, in any UI language.
const IMMODEST = /sexy|seductive|revealing|cleavage|mini ?skirt|short skirt|stockings|fishnet|tight-fitting|low-cut|性感|暴露|超短|迷你裙|丝袜|紧身|低胸|セクシー|ミニスカ|露出|網タイツ/i

test('profession presets cover the added jobs with modest wording in every language', () => {
  const ids = PROFESSION_PRESETS.map(preset => preset.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(ids.length).toBe(35)
  for (const id of ADDED) expect(ids).toContain(id)
  for (const preset of PROFESSION_PRESETS) {
    for (const lang of ['zh', 'en', 'ja'] as const) {
      expect(preset.label[lang].trim(), `${preset.id} label ${lang}`).not.toBe('')
      expect(preset.brief[lang].length, `${preset.id} brief ${lang}`).toBeGreaterThan(10)
      expect(preset.brief[lang], `${preset.id} brief ${lang}`).not.toMatch(IMMODEST)
    }
    expect(preset.brief.en).toMatch(/^An? .+\.$/)
    expect(preset.brief.zh).toMatch(/^一位.+。$/)
    expect(preset.brief.ja).toMatch(/。$/)
  }
})

test('shuffling draws distinct chips from the larger pool', () => {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const drawn = shuffleProfessions(35, random).map(preset => preset.id)
  expect(new Set(drawn).size).toBe(35)
  expect(shuffleProfessions(8, random)).toHaveLength(8)
})

test('a profession chip fills the description in the current language', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'zh'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: '场景抽角色', exact: true }).first().click()
  const chips = page.getByRole('group', { name: '职业预设' })
  const first = chips.getByRole('button').first()
  const label = (await first.textContent())?.replace(/\s/g, '')
  const preset = PROFESSION_PRESETS.find(row => row.label.zh === label)
  expect(preset, `chip ${label}`).toBeDefined()
  await first.click()
  await expect(page.getByLabel('角色描述')).toHaveValue(preset!.brief.zh)
})
