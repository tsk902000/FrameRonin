import { createRecordStore, type StoredRecord } from './localRecordStore'
import { isStarterTemplateId, type StarterTemplateId } from './starterTemplates'

export interface StarterRecordOutput {
  blob: Blob
  name: string
  width: number
  height: number
  label?: 'adaptive' | 'tall'
}

/** One generated (or imported) Starter draw: the untouched original and every processed output. */
export interface StarterRecord extends StoredRecord {
  templateId: StarterTemplateId
  description: string
  /** Target height used for fitting, and the size sample height for custom-height. */
  height: number
  sampleHeight?: number
  raw: Blob
  rawName: string
  outputs: StarterRecordOutput[]
  /** Set on Scene Character Draw characters, which Starter lists from their own store (see sceneCharacterRecords). */
  origin?: 'sceneDraw'
}

export const starterRecords = createRecordStore<StarterRecord>('frameronin-starter-records', {
  maxItems: 60,
  maxBytes: 200 * 1024 * 1024,
  sizeOf: record => record.raw.size + record.outputs.reduce((sum, output) => sum + output.blob.size, 0),
})

/** Drops malformed rows read back from browser storage. */
export function validStarterRecord(value: StarterRecord): boolean {
  return typeof value.id === 'string' && typeof value.createdAt === 'number' && Number.isInteger(value.height) && isStarterTemplateId(value.templateId)
    && value.raw instanceof Blob && Array.isArray(value.outputs) && value.outputs.every(output => output.blob instanceof Blob)
}
