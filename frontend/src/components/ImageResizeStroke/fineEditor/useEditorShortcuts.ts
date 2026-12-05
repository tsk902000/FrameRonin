import { useEffect, useRef } from 'react'
import type { Tool } from './types'

export interface ShortcutActions {
  setTool: (tool: Tool) => void
  resize: (delta: 1 | -1) => void
  undo: () => void
  redo: () => void
  /** Selection / polygon actions return false when there was nothing to act on, so the browser default still runs. */
  copy: () => boolean
  paste: () => boolean
  removeSelection: () => boolean
  escape: () => boolean
  enter: () => boolean
  nudge: (dx: number, dy: number) => boolean
}

const TOOL_BY_KEY: Record<string, Tool> = {
  KeyB: 'brush', KeyE: 'eraser', KeyI: 'eyedropper', KeyS: 'superEraser', KeyG: 'fill', KeyL: 'line', KeyM: 'selectMove',
}

const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'])

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  if (el.tagName === 'INPUT') return !NON_TEXT_INPUTS.has((el as HTMLInputElement).type)
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

function modifierAction(e: KeyboardEvent, a: ShortcutActions): (() => boolean | void) | null {
  const key = e.key.toLowerCase()
  if (key === 'z') return e.shiftKey ? a.redo : a.undo
  if (key === 'y') return a.redo
  if (key === 'c') return a.copy
  if (key === 'v') return a.paste
  return null
}

function plainAction(e: KeyboardEvent, a: ShortcutActions): (() => boolean | void) | null {
  if (e.code === 'KeyU') return () => a.setTool(e.shiftKey ? 'ellipse' : 'rectangle')
  const tool = TOOL_BY_KEY[e.code]
  if (tool && !e.shiftKey) return () => a.setTool(tool)
  if (e.key === '[' || e.key === '【') return () => a.resize(-1)
  if (e.key === ']' || e.key === '】') return () => a.resize(1)
  if (e.key === 'Delete' || e.key === 'Backspace') return a.removeSelection
  if (e.key === 'Escape') return a.escape
  if (e.key === 'Enter') return a.enter
  const step = e.shiftKey ? 8 : 1
  const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
  const arrow = arrows[e.key]
  return arrow ? () => a.nudge(arrow[0], arrow[1]) : null
}

/** Window-level editor shortcuts (ignored while typing in inputs); Space is tracked in `spaceHeld` for hold-to-pan. */
export function useEditorShortcuts(enabled: boolean, actions: ShortcutActions, spaceHeld: React.RefObject<boolean>): void {
  const latest = useRef(actions)
  useEffect(() => { latest.current = actions })
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (typing(e.target) || e.altKey) return
      if (e.code === 'Space') {
        spaceHeld.current = true
        e.preventDefault()
        return
      }
      const action = e.ctrlKey || e.metaKey ? modifierAction(e, latest.current) : plainAction(e, latest.current)
      if (!action) return
      if (action() !== false) e.preventDefault()
    }
    const onKeyUp = (e: KeyboardEvent) => { if (e.code === 'Space') spaceHeld.current = false }
    const onBlur = () => { spaceHeld.current = false }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [enabled, spaceHeld])
}
