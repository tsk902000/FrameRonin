import { decodeBoundedRaster } from './rasterDimensions'

export const localMatteLabel = {en:'Local AI · U²-Net small', zh:'本地 AI · U²-Net small', ja:'ローカル AI · U²-Net small'}
export const localMatteSetup = 'python -m backend.app.local_matte --install'
export function localMatteAvailable() {
  return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
}

export async function requestLocalMatte(blob: Blob, signal?: AbortSignal) {
  if (!localMatteAvailable()) throw Error('Open FrameRonin on localhost for local AI.')
  if (!blob.size || blob.size > 20 * 1024 * 1024) throw Error('Local AI input exceeds 20 MiB or is empty.')
  const deadline = AbortSignal.timeout(120_000)
  const response = await fetch('/api/local-matte', {
    method:'POST', body:blob, redirect:'error', signal:signal ? AbortSignal.any([signal, deadline]) : deadline,
  })
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}))
    throw Error(detail.detail || 'Start the FrameRonin backend and install the model.')
  }
  if (!response.headers.get('content-type')?.startsWith('image/png')) throw Error('Start the FrameRonin local backend.')
  return new File([await response.blob()], 'u2netp-cutout.png', {type:'image/png'})
}

export function canvasPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob =>
    blob ? resolve(blob) : reject(Error('Could not encode the frame.')), 'image/png'))
}

// Mutate only the private working canvas. The caller publishes a result after every frame succeeds.
export async function matteGrid(canvas: HTMLCanvasElement, columns: number, rows: number, count: number, signal?: AbortSignal) {
  if (![columns,rows,count].every(n => Number.isInteger(n) && n > 0) || count > columns * rows ||
      count > 1000 || columns > canvas.width || rows > canvas.height ||
      Math.max(canvas.width,canvas.height) > 16384 || canvas.width * canvas.height > 32_000_000 ||
      Math.ceil(canvas.width / columns) * Math.ceil(canvas.height / rows) > 16_000_000) {
    throw Error('Invalid local AI layout (1000 frames, 16384 px, 32 MP per sheet, 16 MP per frame).')
  }
  const frame = document.createElement('canvas')
  const target = canvas.getContext('2d')!
  for (let i = 0; i < count; i++) {
    signal?.throwIfAborted()
    const col = i % columns, row = Math.floor(i / columns)
    const x = Math.floor(col * canvas.width / columns), y = Math.floor(row * canvas.height / rows)
    frame.width = Math.floor((col + 1) * canvas.width / columns) - x
    frame.height = Math.floor((row + 1) * canvas.height / rows) - y
    frame.getContext('2d')!.drawImage(canvas, x, y, frame.width, frame.height, 0, 0, frame.width, frame.height)
    const result = await requestLocalMatte(await canvasPng(frame), signal)
    const bitmap = await decodeBoundedRaster(result, 70 * 1024 * 1024, frame.width * frame.height)
    try {
      if (bitmap.width !== frame.width || bitmap.height !== frame.height) throw Error('Unexpected cutout dimensions.')
      target.clearRect(x, y, frame.width, frame.height)
      target.drawImage(bitmap, x, y)
    } finally { bitmap.close() }
  }
}

export async function matteSheet(file: File, columns: number, rows: number, signal?: AbortSignal) {
  const bitmap = await decodeBoundedRaster(file, 64 * 1024 * 1024, 32_000_000)
  const canvas = document.createElement('canvas')
  try {
    if (Math.max(bitmap.width,bitmap.height) > 16384) throw Error('Maximum sheet edge: 16384 px.')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
  } finally { bitmap.close() }
  await matteGrid(canvas, columns, rows, columns * rows, signal)
  return new File([await canvasPng(canvas)], 'u2netp-' + file.name + '.png', {type:'image/png'})
}
