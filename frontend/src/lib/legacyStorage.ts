/**
 * The app was renamed to SpriteBook. Data saved under the old name moves once to the new name before the app starts:
 * localStorage keys (for example `frameronin_lang` → `spritebook_lang`) and IndexedDB databases (for example the
 * generated image history `frameronin-agent-images` → `spritebook-agent-images`). Anything that already exists under
 * the new name is left alone.
 */
const LEGACY_PREFIX = 'frameronin'
const CURRENT_PREFIX = 'spritebook'

const renamed = (name: string) => CURRENT_PREFIX + name.slice(LEGACY_PREFIX.length)

/** Moves every legacy key that has no current counterpart; returns how many moved. */
export function migrateLegacyStorage(storage: Storage): number {
  const legacy: string[] = []
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (key?.startsWith(LEGACY_PREFIX)) legacy.push(key)
  }
  let moved = 0
  for (const key of legacy) {
    const value = storage.getItem(key)
    if (value === null) continue
    if (storage.getItem(renamed(key)) === null) {
      storage.setItem(renamed(key), value)
      moved++
    }
    storage.removeItem(key)
  }
  return moved
}

interface IndexShape { name: string; keyPath: string | string[]; unique: boolean; multiEntry: boolean }
interface StoreShape {
  name: string
  keyPath: string | string[] | null
  autoIncrement: boolean
  indexes: IndexShape[]
  keys: IDBValidKey[]
  values: unknown[]
}

function done(request: IDBRequest | IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    if (request instanceof IDBTransaction) {
      request.oncomplete = () => resolve()
      request.onerror = request.onabort = () => reject(request.error)
    } else {
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    }
  })
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return done(request).then(() => request.result)
}

/** Every store of a database with its schema, keys and values. */
async function readDatabase(db: IDBDatabase): Promise<StoreShape[]> {
  const names = [...db.objectStoreNames]
  if (!names.length) return []
  const tx = db.transaction(names, 'readonly')
  const stores = await Promise.all(names.map(async name => {
    const store = tx.objectStore(name)
    const indexes = [...store.indexNames].map(indexName => {
      const index = store.index(indexName)
      return { name: indexName, keyPath: index.keyPath, unique: index.unique, multiEntry: index.multiEntry }
    })
    const [keys, values] = await Promise.all([result(store.getAllKeys()), result(store.getAll())])
    return { name, keyPath: store.keyPath, autoIncrement: store.autoIncrement, indexes, keys, values }
  }))
  await done(tx)
  return stores
}

/**
 * Opens database `name` for the copy: created at the legacy `version` with the legacy stores, so the app's own upgrade
 * code sees it as current; or, when the app already created it (at this or a newer version), as it is.
 */
async function openTarget(factory: IDBFactory, name: string, version: number, stores: StoreShape[]): Promise<IDBDatabase> {
  try {
    const open = factory.open(name, version)
    open.onupgradeneeded = () => {
      for (const shape of stores) {
        if (open.result.objectStoreNames.contains(shape.name)) continue
        const store = open.result.createObjectStore(shape.name, { keyPath: shape.keyPath, autoIncrement: shape.autoIncrement })
        for (const index of shape.indexes) store.createIndex(index.name, index.keyPath, { unique: index.unique, multiEntry: index.multiEntry })
      }
    }
    return await result(open)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'VersionError') return result(factory.open(name))
    throw error
  }
}

/** Writes the legacy records into database `name`, into every store it has under the same name. */
async function writeDatabase(factory: IDBFactory, name: string, version: number, stores: StoreShape[]): Promise<void> {
  const db = await openTarget(factory, name, version, stores)
  try {
    const shared = stores.filter(shape => db.objectStoreNames.contains(shape.name))
    if (!shared.length) return
    const tx = db.transaction(shared.map(shape => shape.name), 'readwrite')
    for (const shape of shared) {
      const store = tx.objectStore(shape.name)
      shape.values.forEach((value, i) => { store.put(value, store.keyPath === null ? shape.keys[i] : undefined) })
    }
    await done(tx)
  } finally {
    db.close()
  }
}

/** True when no store of database `name` holds a record. */
async function isEmpty(factory: IDBFactory, name: string): Promise<boolean> {
  const db = await result(factory.open(name))
  try {
    const names = [...db.objectStoreNames]
    if (!names.length) return true
    const tx = db.transaction(names, 'readonly')
    const counts = await Promise.all(names.map(store => result(tx.objectStore(store).count())))
    return counts.every(count => count === 0)
  } finally {
    db.close()
  }
}

/**
 * Copies each legacy IndexedDB database into its current name, then deletes the legacy copy. A current database that
 * already holds records is kept as it is; an empty one (the app opened it before this ran) receives the legacy records.
 * The app keeps running meanwhile, so nothing waits for this.
 */
export async function migrateLegacyDatabases(factory: IDBFactory): Promise<string[]> {
  if (typeof factory.databases !== 'function') return []
  const existing = new Set((await factory.databases()).map(info => info.name).filter((name): name is string => !!name))
  const moved: string[] = []
  for (const legacy of existing) {
    if (!legacy.startsWith(LEGACY_PREFIX)) continue
    if (existing.has(renamed(legacy)) && !await isEmpty(factory, renamed(legacy))) continue
    const db = await result(factory.open(legacy))
    let stores: StoreShape[]
    const version = db.version
    try { stores = await readDatabase(db) } finally { db.close() }
    // A failed copy throws before the legacy database is deleted, so its data stays for the next start.
    await writeDatabase(factory, renamed(legacy), version, stores)
    await done(factory.deleteDatabase(legacy)).catch(() => undefined)
    moved.push(renamed(legacy))
  }
  return moved
}

/** Moves the legacy databases in the background; a failure only means that data stays under the old name. */
export function migrateLegacyIndexedDb(): void {
  if (typeof indexedDB === 'undefined') return
  migrateLegacyDatabases(indexedDB).catch(() => { /* The legacy data stays in place for the next start. */ })
}

// Runs when this module is first imported, before any other module reads its settings at load time.
try { migrateLegacyStorage(localStorage) } catch { /* Storage is blocked or full: the app starts with its defaults. */ }
