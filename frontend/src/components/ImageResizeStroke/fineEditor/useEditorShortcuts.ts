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
  /** Pans the view by screen pixels (arrow keys when no selection is being nudged). */
  pan: (dx: number, dy: number) => void
}

const TOOL_BY_KEY: Record<string, Tool> = {
  KeyB: 'brush', KeyE: 'eraser', KeyI: 'eyedropper', KeyS: 'superEraser', KeyG: 'fill', KeyL: 'line', KeyM: 'selectMove',
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
const NUDGE_FAST = 8
const PAN_STEP = 32
const PAN_FAST = 4

const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'])
/** Focusable controls that use Space or arrow keys themselves. */
const CONTROL_TAGS = new Set(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A', 'SUMMARY'])
const CONTROL_ROLES = new Set([
  'button', 'tab', 'option', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'listbox', 'combobox',
])

function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  if (el.tagName === 'INPUT') return !NON_TEXT_INPUTS.has((el as HTMLInputElement).type)
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

function isControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (CONTROL_TAGS.has(target.tagName)) return true
  const role = target.getAttribute('role')
  return !!role && CONTROL_ROLES.has(role)
}

/** The stage owns Space / arrow panning when it has focus or the pointer is over it. */
function stageActive(stage: HTMLElement | null, target: EventTarget | null): boolean {
  return !!stage && ((target instanceof Node && stage.contains(target)) || stage.matches(':hover'))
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
  return null
}

/**
 * Space holds to pan and arrows nudge the selection (else pan the view). A focused button, checkbox, slider, tab
 * and so on keeps these keys, and Space / arrow panning only apply while the stage is focused or hovered.
 */
function navigationKey(e: KeyboardEvent, a: ShortcutActions, stage: HTMLElement | null, spaceHeld: React.RefObject<boolean>): void {
  if (e.ctrlKey || e.metaKey || isControl(e.target)) return
  const onStage = stageActive(stage, e.target)
  if (e.code === 'Space') {
    if (!onStage) return
    spaceHeld.current = true
    e.preventDefault()
    return
  }
  const [dx, dy] = ARROWS[e.key]!
  const nudge = e.shiftKey ? NUDGE_FAST : 1
  if (a.nudge(dx * nudge, dy * nudge)) {
    e.preventDefault()
    return
  }
  if (!onStage) return
  const pan = PAN_STEP * (e.shiftKey ? PAN_FAST : 1)
  a.pan(dx * pan, dy * pan)
  e.preventDefault()
}

/** Window-level editor shortcuts (ignored while typing in inputs); Space is tracked in `spaceHeld` for hold-to-pan. */
export function useEditorShortcuts(
  enabled: boolean, actions: ShortcutActions, spaceHeld: React.RefObject<boolean>, stageRef: React.RefObject<HTMLElement | null>,
): void {
  const latest = useRef(actions)
  useEffect(() => { latest.current = actions })
  useEffect(() => {
    if (!enabled) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (typing(e.target) || e.altKey) return
      if (e.code === 'Space' || ARROWS[e.key]) {
        navigationKey(e, latest.current, stageRef.current, spaceHeld)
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
  }, [enabled, spaceHeld, stageRef])
}
