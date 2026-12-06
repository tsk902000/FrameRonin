// Plant assets of the Wuxia Dream browser draft. They can reach several megabytes, more than localStorage holds next
// to the draft, so they are kept in a one-record IndexedDB store and validated like an imported file when read back.
import { createRecordStore, type StoredRecord } from './localRecordStore'
import { assetsJson, hasAssets, MAX_ASSET_TOTAL_BYTES, readAssetsJson, type PlantAssetJson, type PlantAssets } from './plantAssets'

interface DraftAssetsRecord extends StoredRecord { assets: PlantAssetJson[] }

const DRAFT_ID = 'draft'
/** Base64 is a third larger than the raw bytes the asset limit counts. */
const MAX_RECORD_CHARS = Math.ceil(MAX_ASSET_TOTAL_BYTES * 4 / 3) + 4096

const store = createRecordStore<DraftAssetsRecord>('frameronin-wuxia-draft-assets', {
  maxItems: 1, maxBytes: MAX_RECORD_CHARS, sizeOf: record => record.assets.reduce((sum, asset) => sum + asset.data.length + asset.name.length, 0),
})

/** The draft's plant assets, validated; undefined when none are kept. Rejects when storage fails or a file is invalid. */
export async function loadDraftAssets(): Promise<PlantAssets | undefined> {
  const record = (await store.list()).find(item => item.id === DRAFT_ID)
  if (!record) return undefined
  const assets = readAssetsJson(record.assets)
  return hasAssets(assets) ? assets : undefined
}

/** Keeps the draft's plant assets (none removes the record). Rejects when storage refuses them. */
export async function saveDraftAssets(assets: PlantAssets | undefined): Promise<void> {
  if (!hasAssets(assets)) return store.remove(DRAFT_ID)
  return store.put({ id: DRAFT_ID, createdAt: Date.now(), assets: assetsJson(assets) })
}
