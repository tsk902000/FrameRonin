import { useEffect, useRef, useState } from 'react'
import { message } from 'antd'
import { loadBoundedImageFile, type LoadedImage } from '../../lib/mapStitchCore'
import { MAX_STYLE_SOURCE_BYTES } from '../../lib/mapStyleInference'
import { MAX_OUTSIDE_STYLE_IMAGES, type OutsideStyleImage } from './MapQueueStyle'
import { fill } from './copy'
import type { PlanningCopy } from './planningCopy'

const MAX_STYLE_PIXELS = 64 * 1024 * 1024
const STYLE_TYPES = ['image/png', 'image/jpeg', 'image/webp']

async function loadStyleImage(file: File): Promise<LoadedImage> {
  if (!STYLE_TYPES.includes(file.type) || file.size > MAX_STYLE_SOURCE_BYTES) throw new Error(file.name)
  return loadBoundedImageFile(file, MAX_STYLE_PIXELS)
}

/** Style reference pictures from outside the map, kept for the page session and released on unmount. */
export function useStyleUploads(copy: PlanningCopy) {
  const [images, setImages] = useState<LoadedImage[]>([])
  const latest = useRef(images)
  useEffect(() => { latest.current = images })
  useEffect(() => () => latest.current.forEach(image => URL.revokeObjectURL(image.url)), [])

  const add = async (files: readonly File[]) => {
    const room = MAX_OUTSIDE_STYLE_IMAGES - latest.current.length
    const loaded: LoadedImage[] = []
    for (const file of files.slice(0, Math.max(0, room))) {
      try {
        loaded.push(await loadStyleImage(file))
      } catch {
        message.warning(`${copy.addStyleImage}: ${file.name}`)
      }
    }
    if (files.length > room) message.warning(fill(copy.styleUploadHint, {}))
    if (loaded.length) setImages(previous => [...previous, ...loaded])
  }

  const remove = (id: string) => {
    const target = latest.current.find(image => image.url === id)
    if (!target) return
    URL.revokeObjectURL(target.url)
    setImages(previous => previous.filter(image => image.url !== id))
  }

  const outside: OutsideStyleImage[] = images.map(image => ({ id: image.url, url: image.url, name: image.file.name }))
  return { images, outside, add, remove }
}
