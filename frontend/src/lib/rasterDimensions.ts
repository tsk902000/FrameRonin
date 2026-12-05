/** Read encoded dimensions before allocating a bitmap. Caller bounds the file size. */
export function rasterDimensions(buffer: ArrayBuffer | Uint8Array, mime: string) {
  const data = buffer instanceof Uint8Array
    ? new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)
    : new DataView(buffer)
  const invalid = () => new Error('Invalid raster header')
  if (mime === 'image/png' && data.getUint32(0) === 0x89504e47 &&
      data.getUint32(4) === 0x0d0a1a0a && data.getUint32(8) === 13 && data.getUint32(12) === 0x49484452) {
    return { width: data.getUint32(16), height: data.getUint32(20) }
  }
  if (mime === 'image/jpeg' && data.getUint16(0) === 0xffd8) {
    let offset = 2
    while (offset < buffer.byteLength && data.getUint8(offset++) === 0xff) {
      while (data.getUint8(offset) === 0xff) offset++
      const marker = data.getUint8(offset++)
      if (marker === 0xda || marker === 0xd9) break
      if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue
      const length = data.getUint16(offset)
      if (length < 2 || offset + length > buffer.byteLength) throw invalid()
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        if (length < 8) throw invalid()
        return { width: data.getUint16(offset + 5), height: data.getUint16(offset + 3) }
      }
      offset += length
    }
  }
  if (mime === 'image/webp' && data.getUint32(0) === 0x52494646 && data.getUint32(8) === 0x57454250) {
    const tag = data.getUint32(12)
    const length = data.getUint32(16, true)
    if (20 + length > buffer.byteLength) throw invalid()
    if (tag === 0x56503858 && length === 10) { // VP8X extended canvas
      const uint24 = (offset: number) => data.getUint16(offset, true) + data.getUint8(offset + 2) * 65536
      return { width: 1 + uint24(24), height: 1 + uint24(27) }
    }
    if (tag === 0x5650384c && length >= 5 && data.getUint8(20) === 0x2f) { // VP8L lossless
      const packed = data.getUint32(21, true)
      return { width: 1 + (packed & 0x3fff), height: 1 + ((packed >>> 14) & 0x3fff) }
    }
    if (tag === 0x56503820 && length >= 10 && data.getUint16(23) === 0x9d01 && data.getUint8(25) === 0x2a) {
      return { width: data.getUint16(26, true) & 0x3fff, height: data.getUint16(28, true) & 0x3fff }
    }
  }
  throw invalid()
}

export async function decodeBoundedRaster(file: File, maxBytes: number, maxPixels: number) {
  if (!file.size || file.size > maxBytes) throw new Error('Invalid image size')
  const encoded = rasterDimensions(await file.arrayBuffer(), file.type)
  if (!encoded.width || !encoded.height || encoded.width * encoded.height > maxPixels) throw new Error('Invalid image dimensions')
  const image = await createImageBitmap(file)
  // EXIF rotation can swap the displayed dimensions while preserving pixel count.
  const matches = image.width === encoded.width && image.height === encoded.height
  const rotated = image.width === encoded.height && image.height === encoded.width
  if ((!matches && !rotated) || image.width * image.height > maxPixels) {
    image.close()
    throw new Error('Invalid decoded dimensions')
  }
  return image
}
