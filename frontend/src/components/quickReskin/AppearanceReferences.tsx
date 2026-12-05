import { Button } from 'antd'
import { rasterDimensions } from '../../lib/rasterDimensions'
import { APPEARANCE_ROLES, type AppearanceRole } from './runFactory'

interface AppearanceReferencesProps {
  refs: Partial<Record<AppearanceRole, File>>
  disabled: boolean
  /** Comma-separated still image types accepted as references. */
  accept: string
  maxBytes: number
  label: string
  roleNames: Record<AppearanceRole, string>
  removeLabel: string
  invalidMessage: string
  onChange: (role: AppearanceRole, file: File | undefined) => void
  onBusy: (busy: boolean) => void
  onError: (message: string) => void
}

/** Front, back and side appearance references, each checked for type, size and decodability before use. */
export default function AppearanceReferences(props: AppearanceReferencesProps) {
  const { refs, disabled, accept, maxBytes, label, roleNames, removeLabel, invalidMessage, onChange, onBusy, onError } = props

  async function pick(role: AppearanceRole, file: File) {
    onBusy(true)
    try {
      if (file.size > maxBytes || !accept.split(',').includes(file.type)) throw new Error(invalidMessage)
      const {width, height} = rasterDimensions(await file.arrayBuffer(), file.type)
      if (width > 16384 || height > 16384 || width * height > 32_000_000) throw new Error('16384 px / 32 MP')
      const bitmap = await createImageBitmap(file)
      bitmap.close()
      onChange(role, file)
      onError('')
    } catch (cause) {onError(String(cause))}
    finally {onBusy(false)}
  }

  return <>{APPEARANCE_ROLES.map(role => <label key={role}>{label} · {roleNames[role]} <input type="file" accept={accept} disabled={disabled} onChange={e => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) void pick(role, file)
  }}/>{refs[role] && <>{refs[role].name}<Button disabled={disabled} onClick={() => onChange(role, undefined)}>{removeLabel}</Button></>}</label>)}</>
}
