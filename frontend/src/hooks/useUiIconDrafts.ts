import { useEffect, useRef, useState } from 'react'
import type { UiIconDraftUpdate } from '../components/UiIconEditor'
import { readReference } from '../lib/uiIconAlpha'
import { emptyUiIconDraft, type UiIconDraft, type UiIconMode } from '../lib/uiIconStudio'
import type { ActionLock } from './useActionLock'

type Drafts = Record<UiIconMode, UiIconDraft>

interface UiIconDraftsOptions {
  mode: UiIconMode
  lock: ActionLock
  describe: (error: unknown) => string
  setError: (message: string) => void
}

export interface UiIconDrafts {
  /** The draft of the active tab. */
  draft: UiIconDraft
  reading: boolean
  update: (change: UiIconDraftUpdate) => void
  pickReference: (file: File) => Promise<void>
  removeReference: () => void
}

/** Object URLs made here are revoked when released and when the page unmounts. */
function useOwnedUrls() {
  const urls = useRef(new Set<string>())
  useEffect(() => {
    const owned = urls.current
    return () => {
      owned.forEach(url => URL.revokeObjectURL(url))
      owned.clear()
    }
  }, [])
  return {
    create(blob: Blob): string {
      const url = URL.createObjectURL(blob)
      urls.current.add(url)
      return url
    },
    release(url: string | undefined): void {
      if (!url) return
      URL.revokeObjectURL(url)
      urls.current.delete(url)
    },
  }
}

/** Each tab keeps its own draft. A new reference image is read and validated before it replaces the previous one. */
export function useUiIconDrafts({ mode, lock, describe, setError }: UiIconDraftsOptions): UiIconDrafts {
  const [drafts, setDrafts] = useState<Drafts>(() => ({ extract: emptyUiIconDraft(), icon: emptyUiIconDraft() }))
  const [reading, setReading] = useState(false)
  const urls = useOwnedUrls()

  function update(target: UiIconMode, change: Partial<UiIconDraft>) {
    setDrafts(all => ({ ...all, [target]: { ...all[target], ...change } }))
    setError('')
  }

  async function pickReference(file: File) {
    const target = mode, previous = drafts[target].reference?.url
    await lock.run(setReading, async () => {
      setError('')
      try {
        const reference = await readReference(file)
        update(target, { reference: { ...reference, url: urls.create(file) } })
        urls.release(previous)
      } catch (reason) {
        setError(describe(reason))
      }
    })
  }

  function removeReference() {
    urls.release(drafts[mode].reference?.url)
    update(mode, { reference: null })
  }

  return { draft: drafts[mode], reading, update: change => update(mode, change), pickReference, removeReference }
}
