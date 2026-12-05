/* xatlas-wasm 0.2.0, MIT. Each primitive receives its own chart atlas. */
import createXAtlas from './index.mjs'

self.onmessage = async ({ data }) => {
  try {
    const kernel = await createXAtlas()
    const results = []
    const buffers = []
    for (const mesh of data.meshes) {
      const atlas = kernel.createAtlas()
      try {
        const error = atlas.addMesh(mesh)
        if (error !== kernel.AddMeshError.Success) throw new Error(kernel.addMeshErrorString(error))
        atlas.generate({ normalSeamWeight: 1001 }, { resolution: data.size, padding: 4 })
        if (atlas.atlasCount !== 1 || !atlas.width || !atlas.height) throw new Error('Could not pack mesh into a single atlas')
        const { vertices, indices } = atlas.getMesh(0)
        const uv = new Float32Array(vertices.length * 2)
        const source = new Uint32Array(vertices.length)
        vertices.forEach((vertex, i) => {
          if (vertex.atlasIndex !== 0) throw new Error('Atlas contains a degenerate surface')
          source[i] = vertex.xref
          uv[2 * i] = vertex.uv[0] / atlas.width
          uv[2 * i + 1] = vertex.uv[1] / atlas.height
        })
        results.push({ uv, source, indices })
        buffers.push(uv.buffer, source.buffer, indices.buffer)
      } finally { atlas.destroy() }
    }
    self.postMessage({ results }, buffers)
  } catch (error) { self.postMessage({ error: String(error) }) }
}
