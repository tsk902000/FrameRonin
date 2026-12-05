import { useEffect, useState } from 'react'

export interface SpriteImage {
  image: HTMLImageElement | null
  url: string
}

interface Loaded extends SpriteImage { blob: Blob }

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
