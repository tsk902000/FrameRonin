import { useCallback, useEffect, useRef, useState } from 'react'

export interface BlobEntry {
  blob: Blob
  url: string
}

/**
 * Holds one blob together with its object URL. Replacing or clearing the blob revokes the previous URL,
 * and the last URL is revoked on unmount.
 */
export function useBlobUrl(): [BlobEntry | null, (blob: Blob | null) => void] {
  const [entry, setEntry] = useState<BlobEntry | null>(null)
  const latest = useRef<string | null>(null)
  const set = useCallback((blob: Blob | null) => {
    const next = blob ? { blob, url: URL.createObjectURL(blob) } : null
    if (latest.current) URL.revokeObjectURL(latest.current)
    latest.current = next?.url ?? null
    setEntry(next)
  }, [])
  useEffect(() => () => {
    if (latest.current) URL.revokeObjectURL(latest.current)
    latest.current = null
  }, [])
  return [entry, set]
}
