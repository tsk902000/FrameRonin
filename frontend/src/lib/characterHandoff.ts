/** Tools that can receive a single character image from Starter or Perfect Directions. */
export type CharacterHandoffTarget = 'freeSequence' | 'turnaround' | 'spriteEquipment' | 'fine'

export type CharacterHandoff = (file: File, target: CharacterHandoffTarget) => void
