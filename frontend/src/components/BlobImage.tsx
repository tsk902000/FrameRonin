import { useEffect, useRef, type ImgHTMLAttributes } from 'react'

interface BlobImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  blob: Blob
}

/** An image backed by a Blob; the object URL lives exactly as long as the element shows that Blob. */
export default function BlobImage({ blob, alt = '', ...props }: BlobImageProps) {
  const ref = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const url = URL.createObjectURL(blob)
    if (ref.current) ref.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return <img ref={ref} alt={alt} {...props} />
}
