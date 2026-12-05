import type { Transform } from '@gltf-transform/extensions'
import type { Document, Primitive, Texture, TextureInfo } from '@gltf-transform/core'

function primitives(doc: Document) {
  return doc.getRoot().listMeshes().flatMap(mesh => mesh.listPrimitives())
}

export function untexturedMaterials(doc: Document) {
  const surfaces = primitives(doc)
  const used = new Set(surfaces.map(prim => prim.getMaterial()))
  const targets = doc.getRoot().listMaterials().flatMap((material, index) =>
    !material.getBaseColorTexture() && used.has(material)
      ? [{ index, name: material.getName() || 'Material ' + (index + 1) }] : [])
  if (used.has(null)) targets.push({ index: -1, name: 'Default material' })
  return targets
}

export function textureUVChannel(info?: TextureInfo | null) {
  return info?.getExtension<Transform>('KHR_texture_transform')?.getTexCoord() ?? info?.getTexCoord() ?? 0
}

export function addPlanarUVs(doc: Document, primitive: Primitive) {
  const channels = new Set(['TEXCOORD_0', 'TEXCOORD_' + textureUVChannel(primitive.getMaterial()?.getBaseColorTextureInfo())])
  const missing = [...channels].filter(channel => !primitive.getAttribute(channel))
  if (!missing.length) return
  const position = primitive.getAttribute('POSITION')
  if (!position) throw new Error('Surface has no vertex positions.')
  const min = position.getMinNormalized([])
  const max = position.getMaxNormalized([])
  const extent = max.map((n, i) => n - min[i])
  const [u, v] = [0, 1, 2].sort((a, b) => extent[b] - extent[a])
  const values = new Float32Array(position.getCount() * 2)
  const vector: number[] = []
  for (let i = 0; i < position.getCount(); i++) {
    position.getElement(i, vector)
    values[2 * i] = (vector[u] - min[u]) / (extent[u] || 1)
    values[2 * i + 1] = 1 - (vector[v] - min[v]) / (extent[v] || 1)
  }
  const uv = doc.createAccessor().setType('VEC2').setArray(values)
  for (const channel of missing) primitive.setAttribute(channel, uv)
}

export function addMaterialTexture(doc: Document, index: number, name: string, planar = true) {
  const original = index === -1 ? null : doc.getRoot().listMaterials()[index]
  const material = original ?? doc.createMaterial('FrameRonin material')
  for (const prim of primitives(doc)) {
    if (prim.getMaterial() !== original) continue
    if (planar) addPlanarUVs(doc, prim)
    prim.setMaterial(material)
  }
  const texture = doc.createTexture(name)
  material.setBaseColorTexture(texture)
  return texture
}

function tintChannel(byte: number, factor: number) {
  const s = byte / 255
  const linear = (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * factor
  return Math.round(255 * (linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055))
}

export async function bakeMaterialTints(doc: Document, totalPixels: number, inheritFormat: (texture: Texture, original: Texture) => void) {
  for (const material of doc.getRoot().listMaterials()) {
    const base = material.getBaseColorTexture()
    const bytes = base?.getImage()
    const factor = material.getBaseColorFactor()
    if (!base || !bytes || factor.every(n => n === 1)) continue
    const size = base.getSize()
    // A shared base texture is retained for the other uses when this material gets its own copy.
    const shared = base.listParents().some(parent => parent !== doc.getRoot() && parent !== material)
      || doc.getGraph().listParentEdges(base).filter(edge => edge.getParent() === material).length > 1
    if (!size || (shared && (totalPixels += size[0] * size[1]) > 48_000_000)) throw new Error('Baked textures exceed 48 megapixels.')
    const image = await createImageBitmap(new Blob([bytes], { type: base.getMimeType() }))
    try {
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      const pixels = ctx.getImageData(0, 0, image.width, image.height)
      const lookup = factor.slice(0, 3).map(f => Uint8Array.from({ length: 256 }, (_, b) => tintChannel(b, f)))
      for (let i = 0; i < pixels.data.length; i += 4) {
        for (let k = 0; k < 3; k++) pixels.data[i + k] = lookup[k][pixels.data[i + k]]
        pixels.data[i + 3] *= factor[3]
      }
      ctx.putImageData(pixels, 0, 0)
      const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Texture bake failed')), 'image/png'))
      const baked = doc.createTexture((material.getName() || 'Material') + ' baked tint')
      baked.setMimeType('image/png').setImage(new Uint8Array(await png.arrayBuffer()))
      inheritFormat(baked, base)
      material.setBaseColorTexture(baked).setBaseColorFactor([1, 1, 1, 1])
      if (base.listParents().every(p => p === doc.getRoot())) base.dispose()
    } finally { image.close() }
  }
}
