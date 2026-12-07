import { expect, test, type Page } from '@playwright/test'

/** Creates database `name` at version 3 with one keyed store holding `records`, or an empty store when none. */
function seedDatabase(page: Page, name: string, records: Record<string, string>) {
  return page.evaluate(({ name, records }) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name, 3)
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore('items', { keyPath: 'id' })
      store.createIndex('byLabel', 'label', { unique: false })
    }
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('items', 'readwrite')
      for (const [id, label] of Object.entries(records)) tx.objectStore('items').put({ id, label, blob: new Blob([label]) })
      tx.oncomplete = () => { db.close(); resolve() }
      tx.onerror = () => reject(tx.error)
    }
  }), { name, records })
}

function readDatabase(page: Page, name: string) {
  return page.evaluate(name => new Promise<{ version: number; labels: string[]; indexes: string[]; blobText: string } | null>(resolve => {
    indexedDB.databases().then(list => {
      if (!list.some(info => info.name === name)) return resolve(null)
      const open = indexedDB.open(name)
      open.onsuccess = () => {
        const db = open.result
        const store = db.transaction('items', 'readonly').objectStore('items')
        const all = store.getAll()
        all.onsuccess = async () => {
          const rows = all.result as { label: string; blob: Blob }[]
          resolve({ version: db.version, labels: rows.map(row => row.label).sort(), indexes: [...store.indexNames], blobText: rows[0] ? await rows[0].blob.text() : '' })
          db.close()
        }
      }
    })
  }), name)
}

test('settings and databases saved under the old app name move to the SpriteBook names once', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.setItem('frameronin_lang', 'en')
    localStorage.setItem('frameronin-theme', 'paper')
    localStorage.setItem('spritebook-home-groups-v1', '["maps"]')
    localStorage.setItem('frameronin-home-groups-v1', '["video"]')
  })
  await seedDatabase(page, 'frameronin-legacy-demo', { a: 'first', b: 'second' })
  // An empty copy made by the renamed app before the move ran is replaced; a filled one is kept.
  await seedDatabase(page, 'spritebook-legacy-empty', {})
  await seedDatabase(page, 'frameronin-legacy-empty', { c: 'kept' })
  await seedDatabase(page, 'spritebook-legacy-filled', { d: 'newer' })
  await seedDatabase(page, 'frameronin-legacy-filled', { e: 'older' })

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-site-theme', 'paper')
  expect(await page.evaluate(() => [localStorage.getItem('frameronin-theme'), localStorage.getItem('spritebook-home-groups-v1')]))
    .toEqual([null, '["maps"]'])
  await expect.poll(() => readDatabase(page, 'spritebook-legacy-demo')).toEqual({ version: 3, labels: ['first', 'second'], indexes: ['byLabel'], blobText: 'first' })
  expect(await readDatabase(page, 'frameronin-legacy-demo')).toBeNull()
  expect((await readDatabase(page, 'spritebook-legacy-empty'))?.labels).toEqual(['kept'])
  expect((await readDatabase(page, 'spritebook-legacy-filled'))?.labels).toEqual(['newer'])
})
