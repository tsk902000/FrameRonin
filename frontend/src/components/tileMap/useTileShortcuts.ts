import { useEffect, useRef } from 'react'

export interface TileShortcutHandlers {
  undo: () => void
  redo: () => void
  /** Copy (raw: flattened pixels) the map or palette selection. */
  copy: (raw: boolean) => void
  paste: () => void
  /** Delete / Backspace on a map selection; false when there is none. */
  clear: () => boolean
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest('input, textarea, select, [contenteditable="true"]')
}

/**
 * Editor keyboard shortcuts: Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) undo and redo, Ctrl+C / Ctrl+Shift+C copy and
 * copy raw, Ctrl+V paste, Delete / Backspace clear the selection. Keys typed into fields, and copying
 * selected page text, are left to the browser.
 */
export function useTileShortcuts(active: boolean, handlers: TileShortcutHandlers): void {
  const latest = useRef(handlers)
  useEffect(() => { latest.current = handlers })

  useEffect(() => {
    if (!active) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (isTyping(event.target) || event.altKey) return
      const key = event.key.toLowerCase()
      const actions = latest.current
      if ((key === 'delete' || key === 'backspace') && !event.ctrlKey && !event.metaKey) {
        if (actions.clear()) event.preventDefault()
        return
      }
      if (!(event.ctrlKey || event.metaKey)) return
      if (key === 'z' && !event.shiftKey) actions.undo()
      else if (key === 'y' || (key === 'z' && event.shiftKey)) actions.redo()
      else if ((key === 'c' || key === 'v') && !window.getSelection()?.toString()) {
        if (key === 'c') actions.copy(event.shiftKey)
        else actions.paste()
      } else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])
}
