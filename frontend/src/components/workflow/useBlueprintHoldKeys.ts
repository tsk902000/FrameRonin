import { useEffect, useRef, type RefObject } from 'react'

export type HoldKeyNode = 'padExpand' | 'crop' | 'matteContiguous' | 'matteGlobal'

/** Hold-click letters that drop a node; they also suppress the global language hotkeys while over the canvas. */
export const HOLD_KEY_NODES: Readonly<Record<string, HoldKeyNode>> = {
  KeyK: 'padExpand',
  KeyC: 'crop',
  KeyQ: 'matteContiguous',
  KeyE: 'matteGlobal',
}

export interface HeldPlaceKeys { heldDigit: number; keyS: boolean; keyM: boolean; letter: string }

const RELEASED: HeldPlaceKeys = { heldDigit: 0, keyS: false, keyM: false, letter: '' }

export function isTypingTarget(el: EventTarget | null): boolean {
  const t = el as HTMLElement | null
  if (!t) return false
  if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true
  if (t.isContentEditable) return true
  return !!t.closest?.('input, textarea, select, [contenteditable="true"]')
}

function digitFromKeyCode(code: string): number | null {
  const dm = /^Digit(\d)$/.exec(code)
  if (dm) {
    const n = parseInt(dm[1]!, 10)
    return n >= 1 && n <= 9 ? n : null
  }
  const nm = /^Numpad(\d)$/.exec(code)
  if (nm) {
    const n = parseInt(nm[1]!, 10)
    return n >= 1 && n <= 9 ? n : null
  }
  return null
}

/** 按住数字 1–9：对应序号输入图；按住 S：缩放节点；按住 K/C/Q/E：扩边/裁剪/连通去背/全局去背 */
export function useBlueprintHoldKeys(pointerInsideRef: RefObject<boolean>): RefObject<HeldPlaceKeys> {
  const heldPlaceRef = useRef<HeldPlaceKeys>({ ...RELEASED })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      const d = digitFromKeyCode(e.code)
      if (d !== null) {
        heldPlaceRef.current.heldDigit = d
        return
      }
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey
      if (e.code === 'KeyM' && plain) heldPlaceRef.current.keyM = true
      if (e.code === 'KeyS' && plain) {
        heldPlaceRef.current.keyS = true
      }
      if (HOLD_KEY_NODES[e.code] && plain && pointerInsideRef.current) {
        heldPlaceRef.current.letter = e.code
        // Keep C (and friends) from also switching the UI language while placing nodes.
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      const d = digitFromKeyCode(e.code)
      if (d !== null && heldPlaceRef.current.heldDigit === d) {
        heldPlaceRef.current.heldDigit = 0
      }
      if (e.code === 'KeyM') heldPlaceRef.current.keyM = false
      if (e.code === 'KeyS') heldPlaceRef.current.keyS = false
      if (e.code === heldPlaceRef.current.letter) heldPlaceRef.current.letter = ''
    }
    const onBlur = () => {
      heldPlaceRef.current = { ...RELEASED }
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [pointerInsideRef])

  return heldPlaceRef
}
