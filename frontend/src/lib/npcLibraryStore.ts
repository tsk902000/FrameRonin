// The browser's own NPC library. Records survive reloads in IndexedDB and are
// shared by NPC Studio, the Create flow and the Full Action 2000 hand-off.
import { pngSize, type NpcRecord } from './npcLibraryArchive'
import { NPC_SCHEMA } from './npcLibrary'
import { validateNpcEntry } from './npcLibraryValidate'

const DB_NAME = 'spritebook-npc-library'
const STORE = 'npcs'
const MAX_RECORDS = 2048
export const npcLibraryChanges = new EventTarget()

interface StoredRecord extends NpcRecord { key: string }

function openLibrary(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'key' }).createIndex('savedAt', 'savedAt')
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => reject(request.error ?? new Error('NPC library unavailable'))
    request.onblocked = () => reject(new Error('NPC library is open in another tab'))
  })
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, done: (value: T) => void) => void): Promise<T> {
  const db = await openLibrary()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      let result: T
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error ?? new Error('NPC library transaction aborted'))
      run(tx.objectStore(STORE), value => { result = value })
    })
  } finally {
    db.close()
  }
}

export async function listNpcRecords(): Promise<NpcRecord[]> {
  return transact<NpcRecord[]>('readonly', (store, done) => {
    const request = store.getAll()
    request.onsuccess = () => done((request.result as StoredRecord[])
      // Records saved as spritebook-npc/1 have no version 2 fields, so upgrading only renames the schema.
      .map(({ npc: stored, pack, sprite, raw, savedAt }) => {
        const npc: NpcRecord['npc'] = { ...stored, schema: NPC_SCHEMA }
        return raw ? { npc, pack, sprite, raw, savedAt } : { npc, pack, sprite, savedAt }
      })
      .sort((a, b) => b.savedAt - a.savedAt))
  })
}

/** IDs of the stored NPCs, without reading their sprites. */
export async function listNpcIds(): Promise<Set<string>> {
  return transact<Set<string>>('readonly', (store, done) => {
    const request = store.getAllKeys()
    request.onsuccess = () => done(new Set(request.result.map(String)))
  })
}

async function checkRecord(record: NpcRecord): Promise<void> {
  const { issues } = validateNpcEntry(record.npc)
  if (issues.length) throw new Error(`${record.npc.id || 'NPC'}: ${issues[0].path} ${issues[0].code}`)
  const size = await pngSize(record.sprite)
  if (!size || size.width !== record.npc.sheet.width || size.height !== record.npc.sheet.height) {
    throw new Error(`${record.npc.id}: sprite.png size differs from npc.json`)
  }
}

/** Validates and stores the records, replacing any with the same id. */
export async function saveNpcRecords(records: readonly NpcRecord[]): Promise<void> {
  for (const record of records) await checkRecord(record)
  const keys = await listNpcIds()
  const added = new Set(records.map(record => record.npc.id).filter(id => !keys.has(id))).size
  if (keys.size + added > MAX_RECORDS) throw new Error(`The library holds at most ${MAX_RECORDS} NPCs`)
  await transact<void>('readwrite', (store, done) => {
    records.forEach(record => store.put({ ...record, key: record.npc.id }))
    done(undefined)
  })
  npcLibraryChanges.dispatchEvent(new Event('change'))
}

export async function deleteNpcRecord(id: string): Promise<void> {
  await transact<void>('readwrite', (store, done) => {
    store.delete(id)
    done(undefined)
  })
  npcLibraryChanges.dispatchEvent(new Event('change'))
}
