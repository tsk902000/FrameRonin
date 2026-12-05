/** Shared view: zoom 0 means "fit"; centre is in source-image pixels. */
export interface PaneView {
  zoom: number
  cx: number
  cy: number
}

export type PaneBackground = { kind: 'checker' } | { kind: 'none' } | { kind: 'color'; color: string }

export const FIT_VIEW: PaneView = { zoom: 0, cx: 0, cy: 0 }
