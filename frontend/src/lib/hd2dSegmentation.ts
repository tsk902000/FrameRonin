import { loadOpenCv } from './pixellise/opencv'

export type SegmentationQuality = 'fast' | 'quality'

// Sample at native resolution so a small sprite on a large sheet still contributes
// its actual colors. Background seeds come from recurring opaque perimeter tones.
function edgePalette(image: ImageData) {
  const { width, height, data } = image
  const bins = new Map<number, { count: number; rgb: number[] }>()
  function sample(pixel: number) {
    const i = pixel * 4
    if (data[i + 3] < 192) return
    const key = (data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4)
    const bin = bins.get(key) ?? { count: 0, rgb: [0, 0, 0] }
    bin.count++
    for (let c = 0; c < 3; c++) bin.rgb[c] += data[i + c]
    bins.set(key, bin)
  }
  for (let x = 0; x < width; x++) {
    sample(x)
    sample((height - 1) * width + x)
  }
  for (let y = 1; y < height - 1; y++) {
    sample(y * width)
    sample(y * width + width - 1)
  }
  const sorted = [...bins.values()].sort((a, b) => b.count - a.count)
  return sorted.slice(0, 12).filter(b => b.count >= sorted[0].count * 0.08)
    .map(b => b.rgb.map(value => value / b.count))
}

export async function segmentHd2dForeground(image: ImageData, quality: SegmentationQuality) {
  const { width, height, data } = image
  if (width < 3 || height < 3) throw Error('The image is too small for foreground segmentation.')
  const palette = edgePalette(image)
  if (!palette.length) throw Error('No opaque background was found along the edges. Use the original transparent PNG or the color controls.')
  function distance(i: number) {
    let best = Infinity
    for (const color of palette) {
      best = Math.min(best, (data[i] - color[0]) ** 2 + (data[i + 1] - color[1]) ** 2 + (data[i + 2] - color[2]) ** 2)
    }
    return best
  }

  const scale = Math.min(1, (quality === 'quality' ? 768 : 384) / Math.max(width, height))
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const colors = new Uint8Array(w * h * 3)
  const seeds = new Uint8Array(w * h)
  let background = 0
  let foreground = 0
  for (let y = 0; y < h; y++) {
    const sy = Math.floor((y + 0.5) * height / h)
    for (let x = 0; x < w; x++) {
      const p = y * w + x
      const i = (sy * width + Math.floor((x + 0.5) * width / w)) * 4
      colors.set(data.subarray(i, i + 3), p * 3)
      const d = distance(i)
      const rim = x === 0 || y === 0 || x === w - 1 || y === h - 1
      // OpenCV GC_BGD / GC_FGD / GC_PR_BGD / GC_PR_FGD.
      seeds[p] = !data[i + 3] || (rim && d <= 24 ** 2) ? 0
        : d >= 80 ** 2 ? 1 : d <= 24 ** 2 ? 2 : 3
      if ((seeds[p] & 1) === 0) background++
      else foreground++
    }
  }
  if (background < 5 || foreground < 5) throw Error('Could not distinguish the subject from the background. Try the color controls.')
  const cv = await loadOpenCv()
  const src = cv.matFromArray(h, w, cv.CV_8UC3, colors)
  const mask = cv.matFromArray(h, w, cv.CV_8UC1, seeds)
  const bg = new cv.Mat()
  const fg = new cv.Mat()
  try {
    cv.grabCut(src, mask, new cv.Rect(), bg, fg, quality === 'quality' ? 5 : 1, cv.GC_INIT_WITH_MASK)
    const labels = mask.data
    if (!labels.some(label => label & 1)) throw Error('No foreground was found. Try the color controls.')
    for (let y = 0; y < height; y++) {
      const row = Math.floor(y * h / height) * w
      for (let x = 0; x < width; x++) {
        const i = 4 * (y * width + x)
        if (!data[i + 3]) continue
        const label = labels[row + Math.floor(x * w / width)]
        // Restore high-confidence linework that falls between downsampled seeds.
        if (!(label & 1) && (scale === 1 || distance(i) < 80 ** 2)) data[i + 3] = 0
      }
    }
  } finally {
    fg.delete()
    bg.delete()
    mask.delete()
    src.delete()
  }
}
