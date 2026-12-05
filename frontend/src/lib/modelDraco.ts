import encoderWasm from 'draco3dgltf/draco_encoder.wasm?url'
import decoderWasm from 'draco3dgltf/draco_decoder_gltf.wasm?url'

let encoder: Promise<object> | undefined
let decoder: Promise<object> | undefined

async function loadModule(encode: boolean) {
  const [{ default: draco }, response] = await Promise.all([
    import('draco3dgltf'),
    fetch(encode ? encoderWasm : decoderWasm),
  ])
  if (!response.ok) throw Error('Could not load the bundled Draco codec')
  const wasmBinary = await response.arrayBuffer()
  return encode ? draco.createEncoderModule({ wasmBinary }) : draco.createDecoderModule({ wasmBinary })
}

export function dracoEncoder() {
  return (encoder ??= loadModule(true).catch((error) => {
    encoder = undefined
    throw error
  }))
}
export function dracoDecoder() {
  return (decoder ??= loadModule(false).catch((error) => {
    decoder = undefined
    throw error
  }))
}
