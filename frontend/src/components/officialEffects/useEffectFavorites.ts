import { useCallback, useState } from 'react'

export const EFFECT_FAVORITES_KEY = 'frameronin-official-effect-favorites'
/** More names than the catalogue holds are never needed; the cap keeps a tampered entry from growing unbounded. */
const MAX_FAVORITES = 500
const MAX_NAME = 200

/** Favourite effect names saved in this browser; unreadable or malformed storage counts as none. */
export function readEffectFavorites(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(EFFECT_FAVORITES_KEY) || '[]')
    if (!Array.isArray(saved)) return []
    return [...new Set(saved.filter((value): value is string => typeof value === 'string' && value.length <= MAX_NAME))].slice(0, MAX_FAVORITES)
  } catch {
    return []
  }
}

function storeFavorites(favorites: readonly string[]) {
  try {
    localStorage.setItem(EFFECT_FAVORITES_KEY, JSON.stringify(favorites))
  } catch {
    // Storage is full or blocked: the favourite stays for this session only.
  }
}

export interface EffectFavorites {
  favorites: readonly string[]
  isFavorite: (name: string) => boolean
  toggle: (name: string) => void
}

/** Favourites shared by the gallery cards and the detail row; a failed save keeps them for this session. */
export function useEffectFavorites(): EffectFavorites {
  const [favorites, setFavorites] = useState<readonly string[]>(readEffectFavorites)
  const toggle = useCallback((name: string) => {
    const updated = favorites.includes(name) ? favorites.filter(entry => entry !== name) : [...favorites, name].slice(-MAX_FAVORITES)
    setFavorites(updated)
    storeFavorites(updated)
  }, [favorites])
  const isFavorite = useCallback((name: string) => favorites.includes(name), [favorites])
  return { favorites, isFavorite, toggle }
}
