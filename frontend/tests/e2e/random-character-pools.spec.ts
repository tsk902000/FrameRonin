import { expect, test } from '@playwright/test'
import {
  CHARACTER_FIELDS, drawRandomDescription, emptyDesign, fieldOptions, optionText, type CharacterDesign,
} from '../../src/lib/randomCharacter'
import { SETTING_PACKS } from '../../src/lib/randomCharacterPacks'
import { MAX_AGE, MIN_AGE } from '../../src/lib/randomCharacterPools'

const FIELD_ORDER = [
  'age', 'gender', 'occupation', 'species', 'socialRole', 'world', 'era', 'environment', 'belief', 'hair', 'hairColor', 'eyes', 'face', 'skin',
  'physique', 'height', 'marks', 'head', 'body', 'pants', 'shoes', 'outerwear', 'hands', 'waist', 'material', 'backpack', 'accessory',
]
const JAPANESE = /[぀-ヿ一-鿿]/

function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function field(key: string) {
  const found = CHARACTER_FIELDS.find(entry => entry.key === key)
  if (!found) throw new Error(`Missing field ${key}`)
  return found
}

test('field ids, order and the 8–80 age range stay stable', () => {
  expect(CHARACTER_FIELDS.map(entry => entry.key)).toEqual(FIELD_ORDER)
  const ages = field('age').options.map(option => Number.parseInt(option.en, 10))
  expect([MIN_AGE, MAX_AGE]).toEqual([8, 80])
  expect(ages).toEqual(Array.from({ length: 73 }, (_, i) => i + 8))
  expect(field('age').options.filter(option => !option.exotic).map(option => option.en)).toContain('16 years old')
  expect(field('age').options.find(option => option.en === '8 years old')?.exotic).toBe(true)
})

test('pools are broad, trilingual and free of duplicates', () => {
  const total = CHARACTER_FIELDS.filter(entry => entry.key !== 'age').reduce((sum, entry) => sum + entry.options.length, 0)
  expect(total).toBeGreaterThanOrEqual(900)
  for (const entry of CHARACTER_FIELDS) {
    expect(entry.options.length, entry.key).toBeGreaterThanOrEqual(entry.key === 'gender' || entry.key === 'height' ? 6 : 15)
    for (const option of entry.options) {
      for (const text of [option.zh, option.en, option.ja]) {
        expect(text.trim(), `${entry.key}: ${option.en}`).not.toBe('')
        expect(text.length, `${entry.key}: ${option.en}`).toBeLessThanOrEqual(80)
        expect(text, `${entry.key}: ${option.en}`).not.toContain('|')
      }
      expect(option.ja, `${entry.key}: ${option.en}`).toMatch(JAPANESE)
    }
    for (const lang of ['zh', 'en', 'ja'] as const) {
      const texts = entry.options.map(option => option[lang])
      expect(texts.filter((text, index) => texts.indexOf(text) !== index), `${entry.key} ${lang}`).toEqual([])
    }
  }
})

test('every pack option comes from its pool with the same wording and is regular', () => {
  for (const pack of SETTING_PACKS) {
    for (const [key, options] of Object.entries(pack.fields)) {
      expect(options.length, `${pack.id} ${key}`).toBeGreaterThanOrEqual(key === 'world' || key === 'era' ? 3 : 8)
      for (const option of options) {
        const pooled = field(key).options.find(entry => entry.en === option.en)
        expect(pooled, `${pack.id} ${key}: ${option.en}`).toEqual(option)
        expect(option.exotic, `${pack.id} ${key}: ${option.en}`).toBe(false)
      }
    }
  }
  const worlds = SETTING_PACKS.flatMap(pack => pack.fields.world.map(option => option.en))
  expect(new Set(worlds).size).toBe(worlds.length)
})

test('the regular filter leaves out every unusual option and keeps humans only', () => {
  for (const entry of CHARACTER_FIELDS) {
    const regular = fieldOptions(entry, true)
    expect(regular.length, entry.key).toBeGreaterThan(0)
    expect(regular.filter(option => option.exotic).map(option => option.en), entry.key).toEqual([])
  }
  expect(fieldOptions(field('species'), true).map(option => option.en)).toEqual(['human'])
  expect(fieldOptions(field('species'), false).length).toBeGreaterThan(30)
})

test('a Japanese draw uses Japanese labels and option text', () => {
  const design: CharacterDesign = { ...emptyDesign(), included: FIELD_ORDER }
  for (const seed of [1, 7, 42]) {
    const parts = drawRandomDescription(design, 'ja', seeded(seed)).split('；')
    expect(parts).toHaveLength(FIELD_ORDER.length)
    parts.forEach((part, index) => {
      const entry = field(FIELD_ORDER[index]!)
      const [label, value] = part.split('：')
      expect(label).toBe(entry.label.ja)
      expect(entry.options.map(option => optionText(option, 'ja'))).toContain(value)
    })
  }
  const regular = drawRandomDescription({ ...design, regular: true }, 'ja', seeded(3))
  expect(regular).toContain('種族：人間')
})

test('the designer offers Japanese options in the Japanese UI', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'ja'))
  await page.goto('/api-image/simple?preset=battle')
  await page.getByRole('button', { name: 'ランダムキャラクター設定' }).click()
  const designer = page.getByRole('dialog', { name: 'ランダムキャラクター設定' })
  await designer.getByRole('button', { name: 'すべてランダム' }).click()
  const occupation = await designer.getByRole('combobox', { name: '職業', exact: true }).inputValue()
  expect(field('occupation').options.map(option => option.ja)).toContain(occupation)
  expect(occupation).toMatch(JAPANESE)
  const top = await designer.getByRole('combobox', { name: '上半身', exact: true }).inputValue()
  expect(field('body').options.map(option => option.ja)).toContain(top)
})
