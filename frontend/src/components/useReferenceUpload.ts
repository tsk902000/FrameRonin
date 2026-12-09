import { useState } from 'react'
import { message } from 'antd'
import { useLanguage } from '../i18n/context'
import { CUSTOM_COPY, fill } from '../lib/customActions/copy'
import { compressReference, ReferenceError } from '../lib/customActions/reference'

export interface ReferenceUpload {
  /** Says when the picked image was compressed, and to what size. */
  note: string
  pick: (file: File) => Promise<void>
  clear: () => void
}

/** Takes a reference image a studio sends with every sheet: checks it, compresses it above 300 KB and reports problems. */
export function useReferenceUpload(onChange: (file?: File) => void): ReferenceUpload {
  const { lang } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const [note, setNote] = useState('')

  async function pick(file: File) {
    try {
      const compressed = await compressReference(file)
      setNote(compressed === file ? '' : fill(copy.compressed, { size: Math.ceil(compressed.size / 1024) }))
      onChange(compressed)
    } catch (error) {
      const code = error instanceof ReferenceError ? error.code : 'decode'
      setNote('')
      void message.error(code === 'type' ? copy.referenceType : code === 'compress' ? copy.referenceCompress : copy.referenceDecode)
    }
  }

  function clear() {
    setNote('')
    onChange(undefined)
  }

  return { note, pick, clear }
}
