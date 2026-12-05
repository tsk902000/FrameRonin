/** Minimal layered PSD writer used by Map Stitch exports. */

function writeAscii(out: number[], value: string) {
  for (let i = 0; i < value.length; i++) out.push(value.charCodeAt(i) & 0xff)
}

function writeU16(out: number[], value: number) {
  out.push((value >>> 8) & 0xff, value & 0xff)
}

function writeU32(out: number[], value: number) {
  out.push((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff)
}

function writeI16(out: number[], value: number) {
  writeU16(out, value < 0 ? 0x10000 + value : value)
}

function bytesFromWriter(write: (out: number[]) => void): Uint8Array<ArrayBuffer> {
  const out: number[] = []
  write(out)
  return new Uint8Array(out)
}

function psdPascalName(name: string): Uint8Array<ArrayBuffer> {
  const bytes = Array.from(name).map((ch) => ch.charCodeAt(0) & 0x7f)
  const len = Math.min(255, bytes.length)
  const total = 1 + len
  const padded = total + ((4 - (total % 4)) % 4)
  const out = new Uint8Array(padded)
  out[0] = len
  for (let i = 0; i < len; i++) out[i + 1] = bytes[i] ?? 0
  return out
}

function imageDataChannelBytes(imageData: ImageData, channel: 0 | 1 | 2 | 3): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(imageData.width * imageData.height)
  const data = imageData.data
  for (let src = channel, dst = 0; src < data.length; src += 4, dst++) {
    out[dst] = data[src] ?? 0
  }
  return out
}

export type PsdLayer = {
  name: string
  left: number
  top: number
  imageData: ImageData
}

export function layeredPsdBlob(width: number, height: number, composite: ImageData, layers: PsdLayer[]): Blob {
  if (width > 30000 || height > 30000) {
    throw new Error('PSD 尺寸超过 30000px，请减少扩展范围后再导出')
  }

  const chunks: BlobPart[] = []
  chunks.push(bytesFromWriter((out) => {
    writeAscii(out, '8BPS')
    writeU16(out, 1)
    out.push(0, 0, 0, 0, 0, 0)
    writeU16(out, 4)
    writeU32(out, height)
    writeU32(out, width)
    writeU16(out, 8)
    writeU16(out, 3)
    writeU32(out, 0)
    writeU32(out, 0)
  }))

  const layerRecordChunks: BlobPart[] = []
  const channelDataChunks: BlobPart[] = []
  let layerRecordsLen = 2
  let layerChannelsLen = 0

  for (const layer of layers) {
    const layerW = layer.imageData.width
    const layerH = layer.imageData.height
    const channelByteLen = layerW * layerH
    const channelDataLen = 2 + channelByteLen
    const nameBytes = psdPascalName(layer.name)
    const extraLen = 4 + 4 + nameBytes.length

    const record = bytesFromWriter((out) => {
      writeU32(out, layer.top)
      writeU32(out, layer.left)
      writeU32(out, layer.top + layerH)
      writeU32(out, layer.left + layerW)
      writeU16(out, 4)
      for (const channelId of [0, 1, 2, -1]) {
        writeI16(out, channelId)
        writeU32(out, channelDataLen)
      }
      writeAscii(out, '8BIM')
      writeAscii(out, 'norm')
      out.push(255, 0, 8, 0)
      writeU32(out, extraLen)
      writeU32(out, 0)
      writeU32(out, 0)
      for (const b of nameBytes) out.push(b)
    })
    layerRecordChunks.push(record)
    layerRecordsLen += record.length

    for (const channel of [0, 1, 2, 3] as const) {
      channelDataChunks.push(bytesFromWriter((out) => writeU16(out, 0)))
      channelDataChunks.push(imageDataChannelBytes(layer.imageData, channel))
      layerChannelsLen += channelDataLen
    }
  }

  const layerInfoLenRaw = layerRecordsLen + layerChannelsLen
  const layerInfoPad = layerInfoLenRaw % 2
  const layerInfoLen = layerInfoLenRaw + layerInfoPad
  const layerMaskLen = 4 + layerInfoLen + 4

  chunks.push(bytesFromWriter((out) => {
    writeU32(out, layerMaskLen)
    writeU32(out, layerInfoLen)
    writeI16(out, layers.length)
  }))
  chunks.push(...layerRecordChunks)
  chunks.push(...channelDataChunks)
  if (layerInfoPad) chunks.push(new Uint8Array([0]) as Uint8Array<ArrayBuffer>)
  chunks.push(bytesFromWriter((out) => writeU32(out, 0)))

  chunks.push(bytesFromWriter((out) => writeU16(out, 0)))
  for (const channel of [0, 1, 2, 3] as const) {
    chunks.push(imageDataChannelBytes(composite, channel))
  }

  return new Blob(chunks, { type: 'image/vnd.adobe.photoshop' })
}
