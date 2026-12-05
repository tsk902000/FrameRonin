/** Deep link of the tile editor (hosted RoninTile lives at /tile). Wall 16 opens with ?rule=wall16. */
export type TileRouteRule = 'wall16'

export function tileURL(rule?: TileRouteRule): string {
  const base = import.meta.env.BASE_URL
  if (base !== '/') return base + '?tool=tile' + (rule ? '&rule=' + rule : '')
  return '/tile' + (rule ? '?rule=' + rule : '')
}

export function isTileURL(): boolean {
  return /^\/tile\/?$/.test(location.pathname) || new URLSearchParams(location.search).get('tool') === 'tile'
}

export function tileURLRule(): TileRouteRule | undefined {
  return new URLSearchParams(location.search).get('rule') === 'wall16' ? 'wall16' : undefined
}
