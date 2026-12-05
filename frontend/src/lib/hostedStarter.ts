import type { StarterRecord } from './starterRecords'

/**
 * Recovered hosted Starter files: character-NN.png (transparent) and character-NN-original.png (original background),
 * numbered 01–99 and then 100–256 (multi-image claims hold up to 256 characters).
 */
export const HOSTED_CHARACTER = /^character-(\d{2,3})\.png$/
const MAX_SIDE = 4096

async function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file)
  try {
    if (bitmap.width > MAX_SIDE || bitmap.height > MAX_SIDE) throw new Error(`${bitmap.width} × ${bitmap.height} px`)
    return { width: bitmap.width, height: bitmap.height }
  } finally { bitmap.close() }
}

/** The name of the original-background PNG that belongs to a recovered character PNG. */
export function hostedOriginalName(name: string): string {
  return name.replace(/\.png$/, '-original.png')
}

/**
 * A local Starter record for one recovered hosted character. It is already processed by the hosted service,
 * so it is kept as is ('classic' keeps source pixels); the original-background PNG, when sent, is the raw image.
 */
export async function hostedStarterRecord(jobId: string, image: File, original?: File): Promise<StarterRecord> {
  const match = HOSTED_CHARACTER.exec(image.name)
  if (!match || image.type !== 'image/png') throw new Error('Expected a recovered character PNG')
  const { width, height } = await imageSize(image)
  if (original) await imageSize(original)
  const raw = original ?? image
  return {
    id: `hosted-${jobId}-${match[1]}`, createdAt: Date.now(), templateId: 'classic', description: `Hosted ${jobId}`,
    height, raw, rawName: raw.name,
    outputs: [{ blob: image, name: `starter-character-hosted-${match[1]}`, width, height }],
  }
}
