import type { ImageAgent } from '../api'

export type TavernRecord = { id: string; createdAt: number; description: string; style: string; provider: ImageAgent; image: Blob }

const roles = ['travelling apothecary', 'night watch officer', 'cartographer', 'retired duelist', 'river pilot', 'clockmaker', 'wandering musician', 'botanist', 'messenger', 'potter']
const details = ['a patched satchel', 'a copper lantern', 'a silver flute', 'embroidered gloves', 'a folded map', 'a leather notebook', 'a blue scarf', 'a green cape', 'a broken compass', 'a flower pin']
const colors = ['ochre and navy', 'violet and rust', 'moss green and cream', 'umber and turquoise', 'vermilion and gray', 'gold and indigo']
const uniforms = ['railway uniform', 'city guard uniform', 'courier uniform', 'harbor pilot uniform', 'field medic uniform']
const pick = (items: string[]) => items[Math.floor(Math.random() * items.length)]

export function drawCharacterBrief(uniform: boolean) {
  return `A ${pick(roles)} carrying ${pick(details)}, in ${pick(colors)}${uniform ? ', wearing a ' + pick(uniforms) : ''}.`
}

async function tavernDB() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('spritebook-scene-tavern', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('characters', { keyPath: 'id' }).createIndex('createdAt', 'createdAt')
    request.onsuccess = () => { const db = request.result; db.onversionchange = () => db.close(); resolve(db) }
    request.onerror = () => reject(request.error)
  })
}

export async function listTavern() {
  const db = await tavernDB()
  try {
    return await new Promise<TavernRecord[]>((resolve, reject) => {
      const rows: TavernRecord[] = []
      const tx = db.transaction('characters', 'readonly')
      const request = tx.objectStore('characters').index('createdAt').openCursor(null, 'prev')
      request.onsuccess = () => {
        const cursor = request.result
        if (cursor) { rows.push(cursor.value); cursor.continue() }
      }
      tx.oncomplete = () => resolve(rows)
      tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}

export async function saveTavern(record: TavernRecord | string) {
  const db = await tavernDB()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('characters', 'readwrite')
      const store = tx.objectStore('characters')
      if (typeof record === 'string') store.delete(record)
      else store.put(record)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}
