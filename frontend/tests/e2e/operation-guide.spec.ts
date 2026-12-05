import { guideSections } from '../../src/config/operationGuide'
import { destinations } from '../../src/config/featureDestinations'
import { expect, test } from '@playwright/test'

const locales = [
  {lang:'en',title:'Operation guide',search:'transparent margins',question:'Why does Quick Reskin reject my sprite sheet?',tool:'Quick Reskin'},
  {lang:'zh',title:'使用说明',search:'透明留边',question:'为什么快速换皮不接受我的图集？',tool:'快速换皮'},
  {lang:'ja',title:'操作ガイド',search:'透明な余白',question:'クイック着せ替えでシートが拒否されるときは？',tool:'クイック着せ替え'},
]
for (const locale of locales) {
  test('searches steps and opens the matched tool in ' + locale.lang, async ({page}) => {
    await page.addInitScript(lang => localStorage.setItem('frameronin_lang',lang),locale.lang)
    await page.route('**/api/local-matte', route=>route.fulfill({json:{ready:false}}))
    await page.goto('/')
    await page.locator('.migration-notice-secondary').click()
    await page.getByRole('button',{name:locale.title,exact:true}).click()
    const modal = page.getByRole('dialog',{name:locale.title})
    const search = modal.getByRole('searchbox')
    await modal.getByRole('combobox').selectOption('troubleshooting')
    await search.fill('no-guide-number-51472')
    await expect(modal.getByRole('status')).toBeVisible()
    await search.fill(locale.search)
    await expect(modal.locator('summary')).toHaveCount(1)
    const summary = modal.getByText(locale.question,{exact:true})
    await expect(modal.locator('ol')).toBeHidden()
    await summary.focus()
    await page.keyboard.press('Enter')
    await expect(modal.locator('ol')).toBeVisible()
    await expect(modal.locator('li')).toHaveCount(2)
    await modal.getByRole('button',{name:locale.tool,exact:true}).click()
    await expect(modal).toBeHidden()
    await expect(page.getByRole('heading',{name:locale.lang === 'ja' ? 'クイックリスキン' : locale.tool,exact:true})).toBeVisible()
  })
}

test('indexes 64 unique module sections and registered destinations', () => {
  expect(Object.fromEntries(Object.entries(guideSections).map(([family,entries])=>[family,entries.length])))
    .toEqual({generate:16,image:5,frames:4,world:7,lab:9,resources:6,workflow:17})
  const entries = Object.values(guideSections).flat()
  for (const index of [0,1,2]) expect(new Set(entries.map(row=>row[index])).size).toBe(64)
  for (const row of entries) {
    expect(row.slice(4).every(text=>typeof text === 'string' && text.length > 12)).toBe(true)
    for (const link of row[3]) if (typeof link === 'number') expect(destinations[link]).toBeDefined()
  }
})

test('rebuilt tools are described as the local tools they open', () => {
  const rows = Object.values(guideSections).flat()
  const forLink = (link: number) => rows.filter(row => row[3].includes(link))
  const stale = /publisher page|publisher’s NPC introduction|Open regular Image Processing|Compare full RGBA|edge erosion|Select the region/
  for (const link of [17, 18, 35, 57, 64, 71, 78]) {
    expect(forLink(link).length).toBeGreaterThan(0)
    for (const row of forLink(link)) expect(row[4]).not.toMatch(stale)
  }
  expect(forLink(17)[0][4]).toContain('Godot 4 world')
  expect(forLink(57)[0][4]).toMatch(/holes.*regions/)
  expect(forLink(35)[0][4]).toContain('npc.json library')
  expect(forLink(27)[0][4]).toContain('Smart Layer Composer')
})

for (const [languageIndex,locale] of locales.entries()) {
  test('opens a module in every guide family in ' + locale.lang, async ({page}) => {
    test.setTimeout(100_000)
    await page.addInitScript(lang=>localStorage.setItem('frameronin_lang',lang),locale.lang)
    await page.route('**/api/local-matte', route=>route.fulfill({json:{ready:false}}))
    const destinationsToCheck: [string, string, string][] = [
      ['generate','快速换皮 / 一键生图简单版','input[type=file][multiple]'],
      ['image','智能图层合成','input[id$="-width"]'],
      ['frames','Sprite Sheet','[role=tablist]'],
      ['world','fanAIworld','[role=region][tabindex="0"]'],
      ['lab','墙体 tile16','select:has(option[value=wall16]:checked)'],
      ['resources','免费角色素材库','.character-motion'],
      ['workflow','Rseprite 像素编辑器','input[accept=".rseprite"]'],
    ]
    for (const [family,title,selector] of destinationsToCheck) {
      await page.goto('/')
      const notice = page.locator('.migration-notice-secondary')
      await notice.click()
      await page.getByRole('button',{name:locale.title,exact:true}).click()
      const modal = page.getByRole('dialog',{name:locale.title})
      await modal.getByRole('combobox').selectOption(family)
      await expect(modal.locator('details')).toHaveCount(guideSections[family].length)
      const entry = guideSections[family].find(row=>row[0] === title)!
      const heading = entry[[1,0,2][languageIndex]] as string
      await modal.getByRole('searchbox').fill(heading)
      const details = modal.locator('details').filter({has:page.locator('summary').filter({hasText:heading})}).first()
      await details.locator('summary').click()
      await expect(details.locator('p')).toBeVisible()
      await details.getByRole('button').first().click()
      await expect(modal).toBeHidden()
      await expect(page.locator(selector).first()).toBeAttached({timeout:15_000})
    }
  })
}
