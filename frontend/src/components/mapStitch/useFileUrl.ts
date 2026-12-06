import { useEffect, useState } from 'react'

/**
 * Object URL for a file, created after mount and revoked when the file changes or the component unmounts.
 * The URL is published from a microtask so a Strict Mode remount never shows a URL that was already revoked.
 */
export function useFileUrl(file: File | null): string | null {
  const [state, setState] = useState<{ file: File; url: string } | null>(null)
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    let active = true
    queueMicrotask(() => {
      if (active) setState({ file, url })
    })
    return () => {
      active = false
      URL.revokeObjectURL(url)
    }
  }, [file])
  return state && state.file === file ? state.url : null
}
