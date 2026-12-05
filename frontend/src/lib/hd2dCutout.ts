export type CutoutSettings = {
  background: string
  autoColor: boolean
  tolerance: number
  connected: boolean
  protectColor?: string
  protectEyes: boolean
  speckArea: number
}
function rgb(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw Error('Invalid color')
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))
}
export function borderTone(image: ImageData, fallback: string): number[] {
  const { width, height, data } = image
  const buckets = new Map<number, { count: number; sum: number[] }>()
  function sample(pixel: number) {
    const i = pixel * 4
    if (data[i + 3] < 192) return
    const bucket = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4)
    const current = buckets.get(bucket) ?? { count: 0, sum: [0, 0, 0] }
    current.count++
    for (let channel = 0; channel < 3; channel++) current.sum[channel] += data[i + channel]
    buckets.set(bucket, current)
  }
  for (let x = 0; x < width; x++) {
    sample(x)
    if (height > 1) sample((height - 1) * width + x)
  }
  for (let y = 1; y < height - 1; y++) {
    sample(y * width)
    if (width > 1) sample(y * width + width - 1)
  }
  const tone = [...buckets.values()].sort((a, b) => b.count - a.count)[0]
  return tone ? tone.sum.map((v) => Math.round(v / tone.count)) : rgb(fallback)
}

// Keep RGB intact. The operator can re-run the mask against the same source pixels.
export function applyHd2dCutout(image: ImageData, settings: CutoutSettings) {
  const { width: w, height: h, data } = image
  const target = settings.autoColor ? borderTone(image, settings.background) : rgb(settings.background)
  const protection = settings.protectColor ? rgb(settings.protectColor) : undefined
  const n = w * h
  const matches = new Uint8Array(n)
  const protectedPixel = new Uint8Array(n)
  const seen = new Uint8Array(n)
  const queue = new Uint32Array(n)
  const distance = (i: number, c: number[]) =>
    (data[i] - c[0]) ** 2 + (data[i + 1] - c[1]) ** 2 + (data[i + 2] - c[2]) ** 2
  for (let pixel = 0; pixel < n; pixel++) {
    const p = pixel * 4
    if (!data[p + 3]) continue
    protectedPixel[pixel] = Number(!!protection && distance(p, protection) <= 24 ** 2)
    matches[pixel] = Number(!protectedPixel[pixel] && distance(p, target) <= settings.tolerance ** 2)
  }
  function component(start: number, eligible: (p: number) => boolean, visit?: (p: number) => void) {
    let count = 1
    queue[0] = start
    seen[start] = 1
    function add(i: number) {
      if (!seen[i] && eligible(i)) {
        seen[i] = 1
        queue[count++] = i
      }
    }
    for (let j = 0; j < count; j++) {
      const i = queue[j]
      visit?.(i)
      if (i % w) add(i - 1)
      if (i % w < w - 1) add(i + 1)
      if (i >= w) add(i - w)
      if (i < (h - 1) * w) add(i + w)
    }
    return count
  }
  const candidate = (p: number) => !!matches[p]
  const clear = (count: number) => {
    for (let j = 0; j < count; j++) data[4 * queue[j] + 3] = 0
  }
  if (settings.connected) {
    const flood = (pixel: number) => {
      if (candidate(pixel) && !seen[pixel]) clear(component(pixel, candidate))
    }
    if (settings.autoColor) {
      for (let x = 0; x < w; x++) {
        flood(x)
        flood((h - 1) * w + x)
      }
      for (let y = 1; y < h - 1; y++) {
        flood(y * w)
        flood(y * w + w - 1)
      }
    } else flood(0)
  } else {
    for (let p = 0; p < n; p++)
      if (candidate(p) && !seen[p]) {
        let border = false
        const count = component(p, candidate, (i) => {
          if (!i || i < w || i >= n - w || i % w === 0 || i % w === w - 1) border = true
        })
        // Small enclosed matching regions can be eye whites or highlights.
        if (settings.protectEyes && !border && count <= 9) {
          for (let j = 0; j < count; j++) protectedPixel[queue[j]] = 1
        } else clear(count)
      }
  }
  if (settings.speckArea > 0) {
    seen.fill(0)
    const visible = (p: number) => !!data[p * 4 + 3]
    for (let p = 0; p < n; p++)
      if (visible(p) && !seen[p]) {
        let protectedRegion = false
        const count = component(p, visible, (i) => {
          if (protectedPixel[i]) protectedRegion = true
        })
        if (!protectedRegion && count <= settings.speckArea) clear(count)
      }
  }
  return '#' + target.map((v) => v.toString(16).padStart(2, '0')).join('')
}
