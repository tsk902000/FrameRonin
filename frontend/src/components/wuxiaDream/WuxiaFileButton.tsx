import { useRef } from 'react'
import { Button } from 'antd'

interface Props {
  label: string
  /** Largest accepted file in bytes; bigger files are rejected before they are read. */
  maxBytes: number
  onText: (text: string) => void
  onError: () => void
}

/** A button that opens a JSON file picker and hands over the file's text after a size check. */
export default function WuxiaFileButton({ label, maxBytes, onText, onError }: Props) {
  const input = useRef<HTMLInputElement>(null)
  async function read(file: File | undefined) {
    if (!file) return
    try {
      if (file.size > maxBytes) throw new Error('File too large')
      onText(await file.text())
    } catch { onError() }
  }
  return <>
    <Button onClick={() => input.current?.click()}>{label}</Button>
    <input hidden ref={input} type="file" accept=".json,application/json" aria-label={label}
      onChange={event => { void read(event.target.files?.[0]); event.target.value = '' }} />
  </>
}
