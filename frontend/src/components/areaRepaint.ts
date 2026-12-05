export const repaintLabels = {
  en: { mode: 'Repaint an area', source: 'Upload source image', current: 'Use preview as source', hint: 'Drag a rectangle over the pixels to repaint. Describe the change above.', image: 'Repaint source', run: 'Repaint selection' },
  zh: { mode: '区域重绘', source: '上传原图', current: '使用预览图作为原图', hint: '在原图上拖出需要重绘的矩形，并在上方描述要做的修改。', image: '重绘原图', run: '重绘选区' },
  ja: { mode: '範囲を再描画', source: '元画像をアップロード', current: 'プレビューを元画像にする', hint: '元画像の再描画する範囲をドラッグし、上の欄に変更内容を入力してください。', image: '再描画の元画像', run: '選択範囲を再描画' },
}

export interface PixelRect { x: number; y: number; width: number; height: number }
export interface RepaintArea { image: HTMLImageElement; rect: PixelRect }
function canvasFor(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.imageSmoothingEnabled = false
  return ctx
}

function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG export failed')), 'image/png'))
}

export async function cropReference({ image, rect }: RepaintArea) {
  const ctx = canvasFor(rect.width, rect.height)
  ctx.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height)
  return new File([await png(ctx.canvas)], 'selection.png', { type: 'image/png' })
}

export async function compositeRepaint({ image, rect }: RepaintArea, patch: Blob) {
  const ctx = canvasFor(image.naturalWidth, image.naturalHeight)
  ctx.drawImage(image, 0, 0)
  const bitmap = await createImageBitmap(patch)
  try {
    ctx.clearRect(rect.x, rect.y, rect.width, rect.height)
    ctx.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height)
    return await png(ctx.canvas)
  } finally { bitmap.close() }
}
