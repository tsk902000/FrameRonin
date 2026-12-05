import type JSZip from 'jszip'

/** Count expanded bytes across all entries read for a single map import. */
export class MapArchiveReader {
  private remaining: number
  constructor(budget: number) { this.remaining = budget }

  async read(entry: JSZip.JSZipObject, entryLimit: number): Promise<Blob> {
    const limit = Math.min(this.remaining, entryLimit)
    const streamable = entry as JSZip.JSZipObject & {
      _data?: { uncompressedSize?: number }
      internalStream(kind: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>
    }
    // An advertised size can reject a file early. Streamed bytes enforce both limits.
    if ((streamable._data?.uncompressedSize ?? 0) > limit) throw Error('Map archive byte limit exceeded')
    const stream = streamable.internalStream('uint8array')
    return new Promise((resolve, reject) => {
      const parts: Uint8Array<ArrayBuffer>[] = []
      let length = 0
      let stopped = false
      stream.on('data', chunk => {
        if (stopped) return
        if (chunk.byteLength > this.remaining || chunk.byteLength > entryLimit - length) {
          stopped = true
          stream.pause()
          parts.length = 0
          reject(Error('Map archive byte limit exceeded'))
          return
        }
        this.remaining -= chunk.byteLength
        length += chunk.byteLength
        parts.push(new Uint8Array(chunk))
      }).on('error', reject).on('end', () => {
        if (!stopped) resolve(new Blob(parts))
      }).resume()
    })
  }
}
