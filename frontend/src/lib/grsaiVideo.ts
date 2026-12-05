export type VideoReferences = { images: File[]; audios: File[]; first: File[]; last: File[] }
export type VideoMode = 'text' | 'references' | 'frames'

export const emptyVideoRefs: VideoReferences = { images: [], audios: [], first: [], last: [] }

async function audioDuration(file: File) {
  const src = URL.createObjectURL(file)
  const audio = new Audio()
  try {
    const duration = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Could not read audio duration.')), 10000)
      audio.onloadedmetadata = () => {
        clearTimeout(timer)
        resolve(audio.duration)
      }
      audio.onerror = () => {
        clearTimeout(timer)
        reject(Error('Unsupported audio file.'))
      }
      audio.preload = 'metadata'
      audio.src = src
    })
    if (!Number.isFinite(duration) || duration > 15)
      throw Error('Wan audio references must be at most 15 seconds each.')
  } finally {
    audio.removeAttribute('src')
    audio.load()
    URL.revokeObjectURL(src)
  }
}

export async function encodeVideoReferences(refs: VideoReferences, mode: VideoMode, wan: boolean) {
  const files =
    mode === 'frames' ? [...refs.first, ...refs.last] : mode === 'references' ? [...refs.images, ...refs.audios] : []
  if (mode === 'frames' && !refs.first.length) throw Error('Select a first frame.')
  if (
    mode === 'references' &&
    (!files.length || refs.images.length > (wan ? 10 : 5) || refs.audios.length > (wan ? 5 : 3))
  )
    throw Error('Check the number of image and audio references.')
  if (
    files.some((f) => !f.size || f.size > 8 * 1024 * 1024) ||
    files.reduce((sum, f) => sum + f.size, 0) > 12 * 1024 * 1024
  )
    throw Error('References must be at most 8 MiB per file and 12 MiB combined.')
  if (mode === 'references' && wan) await Promise.all(refs.audios.map(audioDuration))
  const encoded = await Promise.all(
    files.map(
      (f) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onerror = () => reject(Error('Could not read reference.'))
          reader.onload = () => resolve(String(reader.result))
          reader.readAsDataURL(f)
        }),
    ),
  )
  if (mode === 'frames') return { firstFrame: encoded[0], lastFrame: encoded[1] }
  if (mode === 'references')
    return { images: encoded.slice(0, refs.images.length), audios: encoded.slice(refs.images.length) }
  return {}
}
