// Text field that commits a trimmed, non-empty name on blur or Enter (one undo step per rename).
import { MAX_NAME_LENGTH } from '../lib/terrainPaint'

interface Props { value: string; label: string; onCommit: (name: string) => void }

export default function TerrainNameInput({ value, label, onCommit }: Props) {
  return <input key={value} aria-label={label} defaultValue={value} maxLength={MAX_NAME_LENGTH} size={14}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
    onBlur={e => {
      const name = e.currentTarget.value.trim()
      if (name && name !== value) onCommit(name)
      else e.currentTarget.value = value
    }} />
}
