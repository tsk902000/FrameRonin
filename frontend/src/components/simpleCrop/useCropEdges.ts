import { useState } from 'react'
import { boxEdges, centreLockedBox, FULL_IMAGE_EDGES, lockBoxSize, type CropEdges } from '../../lib/simpleCrop'

export interface LockSize { w: number; h: number }
interface ImageSize { width: number; height: number }

export interface CropEdgesState {
  edges: CropEdges
  locked: boolean
  lockSize: LockSize
  /** Type one signed edge value; unlocks the fixed box size. */
  setEdge: (key: keyof CropEdges, value: number | null) => void
  /** Replace all edges (full image, tight bounds); unlocks the fixed box size. */
  setFree: (next: CropEdges) => void
  /** Box dragged in the selection editor; a locked box keeps its size. */
  moveBox: (next: CropEdges) => void
  toggleLock: (on: boolean) => void
  resizeLock: (key: keyof LockSize, value: number | null) => void
  /** Back to the full image for a newly opened source. */
  reset: (width: number, height: number) => void
}

/** Signed crop edges plus the optional fixed-size selection box for the image currently open. */
export function useCropEdges(size: ImageSize | null): CropEdgesState {
  const [edges, setEdges] = useState<CropEdges>(FULL_IMAGE_EDGES)
  const [locked, setLocked] = useState(false)
  const [lockSize, setLockSize] = useState<LockSize>({ w: 64, h: 64 })

  const setEdge = (key: keyof CropEdges, value: number | null) => {
    setEdges(prev => ({ ...prev, [key]: Math.round(value ?? 0) }))
    setLocked(false)
  }

  const setFree = (next: CropEdges) => {
    setLocked(false)
    setEdges(next)
  }

  const moveBox = (next: CropEdges) => {
    if (!size) return
    setEdges(locked ? lockBoxSize(next, size.width, size.height, lockSize.w, lockSize.h) : next)
  }

  const toggleLock = (on: boolean) => {
    setLocked(on)
    if (!on || !size) return
    const box = boxEdges(edges)
    const next = { w: size.width - box.left - box.right, h: size.height - box.top - box.bottom }
    setLockSize(next)
    setEdges(centreLockedBox(box, size.width, size.height, next.w, next.h))
  }

  const resizeLock = (key: keyof LockSize, value: number | null) => {
    if (!size) return
    const next = { ...lockSize, [key]: Math.max(1, Math.round(value ?? 1)) }
    setLockSize(next)
    setEdges(centreLockedBox(edges, size.width, size.height, next.w, next.h))
  }

  const reset = (width: number, height: number) => {
    setEdges(FULL_IMAGE_EDGES)
    setLocked(false)
    setLockSize({ w: width, h: height })
  }

  return { edges, locked, lockSize, setEdge, setFree, moveBox, toggleLock, resizeLock, reset }
}
