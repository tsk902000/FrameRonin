declare module 'draco3dgltf' {
  const draco: {
    createEncoderModule(options: { wasmBinary: ArrayBuffer }): Promise<object>
    createDecoderModule(options: { wasmBinary: ArrayBuffer }): Promise<object>
  }
  export default draco
}
