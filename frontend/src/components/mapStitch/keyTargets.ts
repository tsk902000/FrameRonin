/** Input types that never take typed text, so canvas shortcuts stay active while they have focus. */
const NON_TEXT_INPUTS = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit'])

/** Overlays that handle their own keys: modals, dropdown menus and select popups. */
const OVERLAY_SELECTOR = '.ant-modal, .ant-dropdown, .ant-select-dropdown, [role="dialog"]'

function isTextEntry(target: Element): boolean {
  if (target instanceof HTMLElement && target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  return target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type)
}

/**
 * True when a window-level canvas shortcut (Esc, Ctrl+Z, C, Enter) must leave the key alone: the user is typing
 * in a text field, or the focus sits inside a modal or popup that owns the key.
 */
export function keyBelongsElsewhere(event: KeyboardEvent): boolean {
  if (event.defaultPrevented) return true
  const target = event.target
  if (!(target instanceof Element)) return false
  return isTextEntry(target) || Boolean(target.closest(OVERLAY_SELECTOR))
}
