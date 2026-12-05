import { useEffect, useRef, useState, type CSSProperties } from 'react'

export interface PausableGifProps {
  src: string
  alt: string
  playing: boolean
  width: number | string
  height: number
  /** Background behind the image (for example a checkerboard), drawn under both the GIF and its still frame. */
  background?: string
  lazy?: boolean
}

/**
 * An animated GIF that can be paused: while paused a canvas shows its still (first) frame. The GIF stays in
 * layout but invisible, so a lazy image that first appears while paused still loads and gets its still frame.
 */
export default function PausableGif({ src, alt, playing, width, height, background, lazy = false }: PausableGifProps) {
  const imageRef = useRef<HTMLImageElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The source whose image has loaded, so a new `src` waits for its own load before its still frame is drawn.
  const [loadedSrc, setLoadedSrc] = useState<string>()
  const loaded = loadedSrc === src

  useEffect(() => {
    const image = imageRef.current
    const canvas = canvasRef.current
    if (playing || !loaded || !image || !canvas) return
    canvas.width = image.naturalWidth || 1
    canvas.height = image.naturalHeight || 1
    canvas.getContext('2d')?.drawImage(image, 0, 0)
  }, [playing, loaded])

  const media: CSSProperties = {
    width: '100%', height, objectFit: 'contain', imageRendering: 'pixelated', display: 'block', position: 'absolute', inset: 0,
  }
  return (
    <span style={{ display: 'block', position: 'relative', width, height, background }}>
      <img ref={imageRef} src={src} alt={alt} loading={lazy ? 'lazy' : undefined} onLoad={() => setLoadedSrc(src)}
        style={{ ...media, visibility: playing ? 'visible' : 'hidden' }} />
      <canvas ref={canvasRef} aria-hidden data-poster-ready={loaded ? 'true' : 'false'}
        style={{ ...media, display: playing ? 'none' : 'block' }} />
    </span>
  )
}
