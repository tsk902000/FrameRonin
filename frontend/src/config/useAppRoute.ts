import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppMode } from '../components/ModeSelector'
import type { ImageSubMode } from '../components/ImageResizeStroke/ImageModuleEntry'
import { roninNavigationTarget } from '../components/roninProEntries'
import { apiImageURL } from './apiImageRoute'
import { readRoute, routeURL, syncRoute, type AppRoute } from './appRoute'
import type { Destination } from './featureDestinations'
import { tileURL } from './tileRoute'

export type Hd2dLayout = 'actions' | 'max1'
export type ImageView = ImageSubMode | 'select'

export interface AppRouteState {
  mode: AppMode
  setMode: (mode: AppMode) => void
  /** True while a tool was opened from Pixel Lab, so leaving it returns to the lab. */
  labReturn: boolean
  /** True while a full-page module was opened from the RoninPro hub, so leaving it returns to the hub. */
  roninReturn: boolean
  wallTiles: boolean
  hd2dLayout: Hd2dLayout | undefined
  roninProFeature: string | null
  setRoninProFeature: (feature: string | null) => void
  imageSubMode: ImageView
  setImageSubMode: (view: ImageView) => void
  goHome: () => void
  openTool: (mode: AppMode, feature?: string) => void
  openFromLab: (destination: Destination) => void
  /** Opens a full-page module from the RoninPro hub; its Back returns to the hub. */
  openFromRonin: (mode: AppMode, feature?: string) => void
}

function routeHd2dLayout(route: AppRoute | undefined): Hd2dLayout | undefined {
  return route?.mode === 'hd2d' && (route.feature === 'actions' || route.feature === 'max1') ? route.feature : undefined
}

function routeImageSubMode(route: AppRoute | undefined): ImageView {
  return route?.mode === 'image' && (route.feature === 'normal' || route.feature === 'fine') ? route.feature : 'select'
}

/**
 * RoninPro cards such as Map Stitch 2 open a full-page module. A /ronin-pro?feature=<id> link for one of them
 * names that module directly, so history never keeps an entry that would bounce Back into the module.
 */
function resolveRoninLink(route: AppRoute | undefined): AppRoute | undefined {
  if (route?.mode !== 'roninPro') return route
  const target = roninNavigationTarget(route.feature ?? null)
  return target ? { mode: target.mode, feature: target.feature } : route
}

function routeFeature(mode: AppMode, roninPro: string | null, image: ImageView, hd2d: Hd2dLayout | undefined, wall: boolean): string | undefined {
  if (mode === 'roninPro') return roninPro ?? undefined
  if (mode === 'image') return image === 'select' ? undefined : image
  if (mode === 'hd2d') return hd2d
  return mode === 'tileMap' && wall ? 'wall16' : undefined
}

/**
 * The open tool, its sub-feature and the address bar, kept in step: opening a tool or a sub-feature
 * pushes a history entry, Back/Forward restore the tool named by the URL, and a reload reopens it.
 * `clearHandoffs` drops one-shot data passed from one tool to the next; it runs whenever a tool is
 * left, so a later visit never re-imports stale data. It must be a stable callback.
 */
export function useAppRoute(clearHandoffs: () => void): AppRouteState {
  const [linkedRoute] = useState(readRoute)
  const startRoute = resolveRoninLink(linkedRoute)
  const [mode, setMode] = useState<AppMode>(() => startRoute?.mode ?? null)
  const modeRef = useRef(mode)
  const [labReturn, setLabReturn] = useState(false)
  const labReturnRef = useRef(false)
  const [roninReturn, setRoninReturn] = useState(() => startRoute !== linkedRoute)
  const roninReturnRef = useRef(startRoute !== linkedRoute)
  const [wallTiles, setWallTiles] = useState(() => startRoute?.mode === 'tileMap' && startRoute.feature === 'wall16')
  const [hd2dLayout, setHd2dLayout] = useState(() => routeHd2dLayout(startRoute))
  const [roninProFeature, setRoninProFeature] = useState(() => startRoute?.mode === 'roninPro' ? startRoute.feature ?? null : null)
  const [imageSubMode, setImageSubMode] = useState(() => routeImageSubMode(startRoute))

  /** Point the tool and every sub-feature at `route` (undefined is the home page). */
  const applyRoute = useCallback((route: AppRoute | undefined) => {
    setWallTiles(route?.mode === 'tileMap' && route.feature === 'wall16')
    setHd2dLayout(routeHd2dLayout(route))
    setRoninProFeature(route?.mode === 'roninPro' ? route.feature ?? null : null)
    setImageSubMode(routeImageSubMode(route))
    setMode(route?.mode ?? null)
  }, [])

  useEffect(() => { modeRef.current = mode }, [mode])

  useEffect(() => {
    const restore = () => {
      let route = readRoute()
      if (route?.mode === 'roninPro' && roninNavigationTarget(route.feature ?? null)) {
        // An old entry naming a full-page module: show the hub instead of opening the module again.
        route = { mode: 'roninPro' }
        window.history.replaceState(null, '', routeURL(route))
      }
      if (!route || route.mode === 'pixelLab') { labReturnRef.current = false; setLabReturn(false) }
      if (!route || route.mode === 'roninPro') { roninReturnRef.current = false; setRoninReturn(false) }
      if ((route?.mode ?? null) !== modeRef.current) clearHandoffs()
      applyRoute(route)
    }
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [applyRoute, clearHandoffs])

  const routeSynced = useRef(false)
  useEffect(() => {
    const feature = routeFeature(mode, roninProFeature, imageSubMode, hd2dLayout, wallTiles)
    syncRoute(mode === null ? undefined : { mode, feature }, !routeSynced.current)
    routeSynced.current = true
  }, [mode, roninProFeature, imageSubMode, hd2dLayout, wallTiles])

  const goHome = useCallback(() => {
    clearHandoffs()
    if (roninReturnRef.current) {
      roninReturnRef.current = false
      setRoninReturn(false)
      applyRoute({ mode: 'roninPro' })
      return
    }
    const toLab = labReturnRef.current
    labReturnRef.current = false
    setLabReturn(false)
    if (!toLab && readRoute()) window.history.replaceState(null, '', import.meta.env.BASE_URL)
    applyRoute(toLab ? { mode: 'pixelLab' } : undefined)
  }, [applyRoute, clearHandoffs])

  const openTool = useCallback((next: AppMode, feature?: string) => {
    roninReturnRef.current = false
    setRoninReturn(false)
    if (next === 'apiImage') window.history.pushState(null, '', apiImageURL())
    if (next === 'tileMap') window.history.pushState(null, '', tileURL(feature === 'wall16' ? 'wall16' : undefined))
    clearHandoffs()
    applyRoute(next === null ? undefined : { mode: next, feature })
  }, [applyRoute, clearHandoffs])

  const openFromLab = useCallback((destination: Destination) => {
    if (!('mode' in destination)) return
    labReturnRef.current = true
    setLabReturn(true)
    openTool(destination.mode, destination.feature)
  }, [openTool])

  const openFromRonin = useCallback((next: AppMode, feature?: string) => {
    openTool(next, feature)
    roninReturnRef.current = true
    setRoninReturn(true)
  }, [openTool])

  return {
    mode, setMode, labReturn, roninReturn, wallTiles, hd2dLayout, roninProFeature, setRoninProFeature,
    imageSubMode, setImageSubMode, goHome, openTool, openFromLab, openFromRonin,
  }
}
