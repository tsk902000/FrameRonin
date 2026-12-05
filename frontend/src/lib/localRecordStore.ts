/** A record kept in a small per-feature IndexedDB store, newest first. */
export interface StoredRecord {
  id: string
  createdAt: number
}

export interface RecordStore<T extends StoredRecord> {
  list: () => Promise<T[]>
  put: (record: T) => Promise<void>
  remove: (id: string) => Promise<void>
}

interface StoreLimits<T> {
  maxItems: number
  maxBytes: number
  sizeOf: (record: T) => number
}

function openDatabase(name: string, store: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(store, { keyPath: 'id' }).createIndex('createdAt', 'createdAt')
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => reject(request.error ?? new Error('Could not open local records.'))
    request.onblocked = () => reject(new Error('Local records are blocked by another tab.'))
  })
}

async function transact(name: string, store: string, mode: IDBTransactionMode, run: (objects: IDBObjectStore) => void): Promise<void> {
  const db = await openDatabase(name, store)
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, mode)
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('Local record transaction aborted.'))
      tx.onerror = () => reject(tx.error ?? new Error('Local record transaction failed.'))
      run(tx.objectStore(store))
    })
  } finally {
    db.close()
  }
}

/** Creates a bounded record store; the oldest records are evicted past the item or byte limit. */
export function createRecordStore<T extends StoredRecord>(name: string, limits: StoreLimits<T>, store = 'records'): RecordStore<T> {
  const list = async (): Promise<T[]> => {
    const rows: T[] = []
    await transact(name, store, 'readonly', objects => {
      const request = objects.index('createdAt').openCursor(null, 'prev')
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) return
        rows.push(cursor.value as T)
        cursor.continue()
      }
    })
    return rows
  }
  const put = async (record: T): Promise<void> => {
    const size = limits.sizeOf(record)
    if (size > limits.maxBytes) throw new Error('This result is too large to keep locally; download it instead.')
    await transact(name, store, 'readwrite', objects => {
      let count = 1
      let bytes = size
      const request = objects.index('createdAt').openCursor(null, 'prev')
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) {
          objects.put(record)
          return
        }
        const value = cursor.value as T
        if (value.id !== record.id) {
          count++
          bytes += limits.sizeOf(value)
          if (count > limits.maxItems || bytes > limits.maxBytes) cursor.delete()
        }
        cursor.continue()
      }
    })
  }
  const remove = async (id: string): Promise<void> => transact(name, store, 'readwrite', objects => { objects.delete(id) })
  return { list, put, remove }
}
