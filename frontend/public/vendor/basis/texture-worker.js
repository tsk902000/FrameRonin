/* Basis Universal WebAssembly from @loaders.gl/textures 4.3.4 (Apache-2.0). */
importScripts('./basis_encoder.js')

self.onmessage = async ({ data }) => {
  try {
    const codec = await BASIS({ locateFile: name => new URL(name, self.location.href).href })
    codec.initializeBasis()
    const result = data.operation === 'encode' ? encode(codec, data) : decode(codec, data)
    self.postMessage(result, [result.bytes.buffer])
  } catch (error) {
    self.postMessage({ error: String(error) })
  }
}

function encode(codec, { bytes, width, height, srgb, uastc }) {
  const encoder = new codec.BasisEncoder()
  try {
    encoder.setCreateKTX2File(true)
    encoder.setUASTC(uastc)
    encoder.setKTX2UASTCSupercompression(uastc)
    encoder.setKTX2SRGBTransferFunc(srgb)
    encoder.setPerceptual(srgb)
    encoder.setMipSRGB(srgb)
    encoder.setMipGen(true)
    encoder.setQualityLevel(180)
    encoder.setSliceSourceImage(0, bytes, width, height, false)
    const buffer = new Uint8Array(width * height * 4 + 65536)
    const size = encoder.encode(buffer)
    if (!size) throw new Error('KTX2 encoding failed')
    return { bytes: buffer.slice(0, size) }
  } finally { encoder.delete() }
}

function decode(codec, { bytes, width, height }) {
  const file = new codec.KTX2File(bytes)
  try {
    const rgba32 = 13
    if (file.getWidth() !== width || file.getHeight() !== height || !file.startTranscoding())
      throw new Error('Unsupported Basis Universal KTX2 texture')
    const size = file.getImageTranscodedSizeInBytes(0, 0, 0, rgba32)
    if (size !== width * height * 4) throw new Error('Invalid KTX2 image size')
    const rgba = new Uint8Array(size)
    if (!file.transcodeImage(rgba, 0, 0, 0, rgba32, 0, -1, -1)) throw new Error('KTX2 decoding failed')
    return { bytes: rgba }
  } finally { file.close(); file.delete() }
}
