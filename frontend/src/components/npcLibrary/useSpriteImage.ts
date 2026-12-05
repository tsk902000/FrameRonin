import { useEffect, useRef, useState, type RefObject } from 'react'

export interface SpriteImage {
  image: HTMLImageElement | null
  url: string
}

interface Loaded extends SpriteImage { blob: Blob }

const NEAR_VIEWPORT = '240px'

/** Loads a sprite blob into an image element and revokes its object URL on change. */
export function useSpriteImage(blob: Blob | undefined): SpriteImage {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  useEffect(() => {
    if (!blob) return
    let active = true
    const url = URL.createObjectURL(blob)
    const image = new Image()
    image.onload = () => { if (active) setLoaded({ blob, image, url }) }
    image.onerror = () => { if (active) setLoaded({ blob, image: null, url: '' }) }
    image.src = url
    return () => {
      active = false
      URL.revokeObjectURL(url)
    }
  }, [blob])
  return loaded && loaded.blob === blob ? { image: loaded.image, url: loaded.url } : { image: null, url: '' }
}

/** True once the element has come near the viewport; it stays true afterwards. */
export function useSeen<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const node = ref.current
    if (seen || !node) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setSeen(true)
    }, { rootMargin: NEAR_VIEWPORT })
    observer.observe(node)
    return () => observer.disconnect()
  }, [seen])
  return [ref, seen]
}
