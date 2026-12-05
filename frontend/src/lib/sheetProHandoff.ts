/**
 * One-shot hand-off of an image into Sheet Pro (RoninPro › 单图调整 Pro). The sender stores the file
 * and navigates; Sheet Pro reads it as its initial upload and clears it after mounting.
 */
let pending: File | null = null

export function handOffToSheetPro(file: File): void {
  pending = file
}

export function peekSheetProHandoff(): File | null {
  return pending
}

export function clearSheetProHandoff(): void {
  pending = null
}
