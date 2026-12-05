import { MAX_AUXILIARY_REFERENCES, type AuxiliaryReference } from './sequenceReferencePack'
import { MAX_ARCHIVED_REFERENCES, type ArchivedReference } from './sequenceResultArchive'

export type ReferenceSlots = Partial<Record<'primary' | 'start' | 'end', File>>
const SLOTS = ['primary', 'start', 'end'] as const

/** The reference images in the Free Sequence slots, in slot order and then the auxiliary images; none gives undefined. */
export function archivedReferences(slots: ReferenceSlots, auxiliary: readonly AuxiliaryReference[]): ArchivedReference[] | undefined {
  const list: ArchivedReference[] = [
    ...SLOTS.flatMap(role => { const file = slots[role]; return file ? [{ role, file }] : [] }),
    ...auxiliary.map(item => item.note ? { role: 'auxiliary' as const, file: item.file, note: item.note } : { role: 'auxiliary' as const, file: item.file }),
  ]
  return list.length ? list.slice(0, MAX_ARCHIVED_REFERENCES) : undefined
}

/** Slots and auxiliary images to put back when an archived result is opened. */
export function restoredReferences(references: readonly ArchivedReference[]): { slots: ReferenceSlots; auxiliary: AuxiliaryReference[] } {
  const slots: ReferenceSlots = {}
  const auxiliary: AuxiliaryReference[] = []
  references.forEach((reference, index) => {
    if (reference.role === 'auxiliary') auxiliary.push({ id: `archived-${index}`, file: reference.file, note: reference.note ?? '' })
    else slots[reference.role] = reference.file
  })
  return { slots, auxiliary: auxiliary.slice(0, MAX_AUXILIARY_REFERENCES) }
}
