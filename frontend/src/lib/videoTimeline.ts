import { decodeBoundedRaster } from './rasterDimensions'

const MiB = 1024 * 1024
export type Effect = 'none' | 'grayscale' | 'sepia'
export interface Clip {
  id: string
  name: string
  source: HTMLVideoElement | ImageBitmap
  bytes: number
  duration: number
  start: number
  end: number
  caption: string
  effect: Effect
}
export interface Sound { source: HTMLAudioElement; name: string; offset: number; volume: number }
export const lengthOf = (clips: Clip[]) => clips.reduce((seconds, clip) => seconds + clip.end - clip.start, 0)

function event(element: HTMLMediaElement, eventName: string, start: () => void) {
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: string) => {
      clearTimeout(timer)
      element.removeEventListener(eventName, done)
      element.removeEventListener('error', fail)
      if (error) reject(new Error(error))
      else resolve()
    }
    const done = () => finish()
    const fail = () => finish('Cannot decode this media.')
    const timer = setTimeout(() => finish('Media decoding timed out.'), 12000)
    element.addEventListener(eventName, done)
    element.addEventListener('error', fail)
    try { start() } catch { fail() }
  })
}

function unload(element: HTMLMediaElement) {
  element.pause()
  element.removeAttribute('src')
  element.load()
}

export function release(source: Clip['source'] | HTMLAudioElement) {
  if (source instanceof ImageBitmap) source.close()
  else {
    const url = source.src
    unload(source)
    URL.revokeObjectURL(url)
  }
}

async function loadMedia<T extends HTMLMediaElement>(media: T, file: File) {
  if (!file.size || file.size > 96 * MiB) throw new Error('Choose a file under 96 MiB.')
  const url = URL.createObjectURL(file)
  media.preload = 'auto'
  try {
    await event(media, 'loadeddata', () => { media.src = url })
    // Streaming WebM containers can omit their duration. Seeking past the end
    // lets the browser discover the last timestamp in the local file.
    if (media.duration === Infinity) {
      await seek(media, Number.MAX_SAFE_INTEGER)
      await seek(media, 0)
    }
    if (!Number.isFinite(media.duration) || media.duration < 0.1 || media.duration > 600) throw new Error('Choose media between 0.1 seconds and 10 minutes.')
    return media
  } catch (error) { unload(media); URL.revokeObjectURL(url); throw error }
}

export async function loadSound(file: File): Promise<Sound> {
  return {source: await loadMedia(document.createElement('audio'), file), name: file.name, offset: 0, volume: 1}
}

export async function loadClip(file: File): Promise<Clip> {
  const source = file.type.startsWith('image/')
    ? await decodeBoundedRaster(file, 12 * MiB, 8 * MiB)
    : await loadMedia(document.createElement('video'), file)
  if (source instanceof HTMLVideoElement && (!source.videoWidth || source.videoWidth * source.videoHeight > 9 * MiB)) {
    release(source)
    throw new Error('Choose video up to 4K resolution.')
  }
  const duration = source instanceof HTMLVideoElement ? source.duration : 120
  return {id: crypto.randomUUID(), name: file.name, source, duration, bytes: file.size,
    start: 0, end: Math.min(duration, source instanceof HTMLVideoElement ? 120 : 3), effect: 'none', caption: ''}
}

export function validate(clips: Clip[]) {
  if (clips.length > 24 || lengthOf(clips) > 120.00001 || clips.reduce((a,c) => a+c.bytes,0) > 256*MiB ||
    clips.reduce((a,c) => a + (c.source instanceof ImageBitmap ? c.source.width*c.source.height : 0),0) > 32*MiB) {
    throw new Error('Timeline limit is 24 clips, 120 seconds, 256 MiB and 32 megapixels of stills.')
  }
  if (clips.some(c => !Number.isFinite(c.start+c.end) || c.start < 0 || c.end > c.duration || c.end-c.start < 0.09999)) throw new Error('Clip trims must leave at least 0.1 seconds.')
}

function locate(clips: Clip[], time: number) {
  let offset = 0
  for (const [index,clip] of clips.entries()) {
    if (time < offset + clip.end - clip.start || index === clips.length-1) {
      return {clip, index, local: Math.min(clip.end - 0.001, clip.start + Math.max(0,time-offset))}
    }
    offset += clip.end-clip.start
  }
  throw new Error('Add a clip first.')
}

function draw(canvas: HTMLCanvasElement, clip: Clip, source: Clip['source']) {
  const ctx = canvas.getContext('2d')!
  const w = source instanceof ImageBitmap ? source.width : source.videoWidth
  const h = source instanceof ImageBitmap ? source.height : source.videoHeight
  const {width,height} = canvas
  const scale = Math.min(width/w,height/h)
  ctx.fillStyle = '#111'
  ctx.fillRect(0,0,width,height)
  ctx.filter = clip.effect === 'none' ? 'none' : clip.effect+'(1)'
  ctx.drawImage(source,(width-w*scale)/2,(height-h*scale)/2,w*scale,h*scale)
  ctx.filter = 'none'
  if (clip.caption) {
    ctx.font = 'bold 26px sans-serif'
    ctx.textAlign = 'center'
    ctx.lineWidth = 5
    ctx.strokeStyle = '#111'
    ctx.fillStyle = 'white'
    ctx.strokeText(clip.caption,width/2,height-24,width-32)
    ctx.fillText(clip.caption,width/2,height-24,width-32)
  }
}

async function seek(media: HTMLMediaElement, time: number) {
  if (Math.abs(media.currentTime-time) > 0.0001 || media.seeking) {
    await event(media,'seeked',() => { media.currentTime = time })
  }
}
export async function still(canvas: HTMLCanvasElement, clips: Clip[], time: number, valid: () => boolean) {
  if (!clips.length) { canvas.getContext('2d')!.clearRect(0,0,canvas.width,canvas.height); return }
  const {clip,local} = locate(clips,time)
  if (clip.source instanceof HTMLVideoElement) await seek(clip.source,local)
  if (valid()) draw(canvas,clip,clip.source)
}
export function recordingType() {
  return typeof MediaRecorder === 'undefined' ? undefined : ['video/mp4;codecs=avc1.42001E,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/webm'].find(type => MediaRecorder.isTypeSupported(type))
}

// Each run owns its media elements so simultaneous scrubs and canceled renders cannot alter the output.
export async function playTimeline(canvas: HTMLCanvasElement, clips: Clip[], sound: Sound | null, start: number,
  signal: AbortSignal, progress: (t:number) => void, mime?: string): Promise<Blob | undefined> {
  // WebM encoders can preserve a canvas alpha plane even for fully opaque
  // shots. Use an opaque recording surface for reliable WebM playback.
  const recordingCanvas = mime?.startsWith('video/webm') ? document.createElement('canvas') : canvas
  if (recordingCanvas !== canvas) {
    recordingCanvas.width = canvas.width
    recordingCanvas.height = canvas.height
    recordingCanvas.getContext('2d', {alpha: false})
  }
  const context = new AudioContext()
  const mixed = context.createMediaStreamDestination()
  const output = mime ? mixed : context.destination
  const owned: HTMLMediaElement[] = []
  let recording: MediaRecorder | undefined
  let stream: MediaStream | undefined
  async function prepare(original: HTMLMediaElement, position: number, volume: number) {
    const media = document.createElement(original instanceof HTMLVideoElement ? 'video' : 'audio')
    owned.push(media)
    media.preload = 'auto'
    await event(media,'loadeddata',() => {media.src=original.src})
    await seek(media,position)
    const gain = context.createGain()
    gain.gain.value = volume
    context.createMediaElementSource(media).connect(gain).connect(output)
    return media
  }
  try {
    await context.resume()
    const first = locate(clips,start)
    const sources = await Promise.all(clips.map(async (c,i) => c.source instanceof ImageBitmap ? c.source :
      await prepare(c.source,i===first.index ? first.local : c.start,1) as HTMLVideoElement))
    const audio = sound && await prepare(sound.source,Math.min(sound.source.duration,Math.max(0,start-sound.offset)),sound.volume)
    signal.throwIfAborted()
    draw(canvas,first.clip,sources[first.index])
    const chunks: Blob[] = []
    let stopped: Promise<void> | undefined
    let recordingError = false
    if (mime) {
      if (recordingCanvas !== canvas) recordingCanvas.getContext('2d')!.drawImage(canvas,0,0)
      stream = recordingCanvas.captureStream(30)
      if (recordingCanvas !== canvas) {
        // A WebM with an empty audio track can fail to decode. Supply silent
        // samples during stills, video-only clips and delayed soundtracks.
        const silence = context.createConstantSource()
        silence.offset.value = 0
        silence.connect(mixed)
        silence.start()
      }
      for (const track of mixed.stream.getAudioTracks()) stream.addTrack(track)
      recording = new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:3_000_000})
      recording.ondataavailable = e => {if (e.data.size) chunks.push(e.data)}
      recording.onerror = () => {recordingError=true}
      stopped = new Promise(resolve => {recording!.onstop=() => resolve()})
      recording.start()
    }
    // Use the audio clock for both preview and export.
    const epoch = context.currentTime
    const total = lengthOf(clips)
    let previous = -1
    let audioStarted = false
    while (true) {
      signal.throwIfAborted()
      if (recordingError) throw new Error('Browser encoder failed.')
      const t = Math.min(total,start+context.currentTime-epoch)
      const {clip,index} = locate(clips,t)
      const source = sources[index]
      if (previous !== index) {
        const old = sources[previous]
        if (old instanceof HTMLVideoElement) old.pause()
        if (source instanceof HTMLVideoElement) await source.play()
        previous = index
      }
      if (sound && audio && !audioStarted && t >= sound.offset && t-sound.offset < audio.duration) {
        audioStarted = true
        await audio.play()
      }
      draw(canvas,clip,source)
      if (recordingCanvas !== canvas) recordingCanvas.getContext('2d')!.drawImage(canvas,0,0)
      progress(t)
      if (t >= total) break
      await new Promise(resolve => setTimeout(resolve, 25))
    }
    if (recording) {
      recording.stop()
      await stopped
      const result = new Blob(chunks,{type:recording.mimeType})
      if (recordingError || !result.size) throw new Error('Browser produced no usable video.')
      return result
    }
  } finally {
    if (recording?.state === 'recording') recording.stop()
    stream?.getTracks().forEach(t => t.stop())
    mixed.stream.getTracks().forEach(t => t.stop())
    owned.forEach(unload)
    await context.close()
  }
}
