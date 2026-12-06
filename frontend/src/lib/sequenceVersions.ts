import { readSequenceSheet, type SequenceFrame } from './sequenceFrames'

/** Cutout or original-background version of a Free Sequence result. */
export type ResultVersion = 'cutout' | 'original'

/**
 * Frames of the untouched original sheet in the same order and timing as `mapping` (the cutout frames),
 * so both versions of a result line up frame for frame.
 */
export async function originalVersionFrames(file: File, columns: number, rows: number,
  mapping: readonly Pick<SequenceFrame, 'sourceIndex' | 'delay'>[]): Promise<SequenceFrame[]> {
  const cells = await readSequenceSheet(file, columns, rows)
  return mapping.map(({ sourceIndex, delay }) => {
    const cell = cells[sourceIndex ?? -1]
    if (!cell) throw new Error('Missing source cell')
    return { ...cell, delay }
  })
}

/** One frame as a PNG file, e.g. to send it back to a reference slot. */
export function frameFile(frame: SequenceFrame, index: number, prefix = 'result-frame'): Promise<File> {
  return new Promise((resolve, reject) => frame.canvas.toBlob(blob => (blob
    ? resolve(new File([blob], `${prefix}-${index + 1}.png`, { type: 'image/png' }))
    : reject(new Error('PNG'))), 'image/png'))
}
