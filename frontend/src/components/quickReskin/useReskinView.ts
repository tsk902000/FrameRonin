/** Which Quick Reskin workflow is open (sequence or advanced projects), remembered per browser as a convenience. */
import { useCallback, useState } from 'react'

export type ReskinView = 'sequence' | 'advanced'

const VIEW_KEY = 'spritebook-quick-reskin-view'

function readView(): ReskinView {
  try { return localStorage.getItem(VIEW_KEY) === 'advanced' ? 'advanced' : 'sequence' } catch { return 'sequence' }
}

/** `forced` opens a given view regardless of the remembered one (e.g. a sheet handed over for a sequence reskin). */
export function useReskinView(forced?: ReskinView): [ReskinView, (view: ReskinView) => void] {
  const [view, setView] = useState<ReskinView>(() => forced ?? readView())
  const change = useCallback((next: ReskinView) => {
    setView(next)
    try { localStorage.setItem(VIEW_KEY, next) } catch { /* The open tab is a convenience; nothing else depends on it. */ }
  }, [])
  return [view, change]
}
