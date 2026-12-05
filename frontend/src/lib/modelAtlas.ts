import type { Accessor, Document, Material, Primitive, Texture, TextureInfo, TypedArray, TypedArrayConstructor } from '@gltf-transform/core'

import { packDensityCharts } from './modelUVIslands'
import { textureUVChannel } from './modelMaterials'
import type { Transform } from '@gltf-transform/extensions'

export interface AtlasMesh {
  uv: Float32Array<ArrayBuffer>
  source: Uint32Array<ArrayBuffer>
  indices: Uint32Array<ArrayBuffer>
}

function floatElements(accessor: Accessor) {
  const values = new Float32Array(accessor.getCount() * accessor.getElementSize())
  const element: number[] = []
  for (let i = 0; i < accessor.getCount(); i++) values.set(accessor.getElement(i, element), i * accessor.getElementSize())
  return values
}

function charts(primitives: Primitive[], size: number) {
  const meshes = primitives.map(prim => ({
    positions: floatElements(prim.getAttribute('POSITION')!),
    normals: prim.getAttribute('NORMAL') ? floatElements(prim.getAttribute('NORMAL')!) : undefined,
    indices: prim.getIndices() ? Uint32Array.from(prim.getIndices()!.getArray()!) : undefined,
  }))
  return new Promise<AtlasMesh[]>((resolve, reject) => {
    const worker = new Worker(import.meta.env.BASE_URL + 'vendor/xatlas/atlas-worker.mjs', { type: 'module' })
    worker.onerror = event => { worker.terminate(); reject(new Error(event.message)) }
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (data.error) reject(new Error(data.error))
      else resolve(data.results)
    }
    worker.postMessage({ meshes, size })
  })
}

export function remap(accessor: Accessor, source: Uint32Array) {
  const original = accessor.getArray()!
  const channels = accessor.getElementSize()
  const ctor = original.constructor as TypedArrayConstructor
  const output: TypedArray = new ctor(source.length * channels)
  for (let i = 0; i < source.length; i++) {
    const offset = source[i] * channels
    output.set(original.subarray(offset, offset + channels), i * channels)
  }
  return accessor.clone().setArray(output)
}

function wrap(value: number, mode: number) {
  if (mode === 33071) return Math.max(0, Math.min(1, value))
  if (mode === 33648) return 1 - Math.abs(((value % 2 + 2) % 2) - 1)
  return value - Math.floor(value)
}

async function bakeBaseColor(material: Material, oldUV: Accessor, { uv, source, indices }: AtlasMesh, size: number) {
  const texture = material.getBaseColorTexture()!
  const info: TextureInfo = material.getBaseColorTextureInfo()!
  const bitmap = await createImageBitmap(new Blob([texture.getImage()!], { type: texture.getMimeType() }))
  const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
  const canvas = new OffscreenCanvas(size, size)
  const out = canvas.getContext('2d')!
  const atlas = out.createImageData(size, size)
  const coverage = new Uint8Array(size * size)
  const old = floatElements(oldUV)
  const transform = info.getExtension<Transform>('KHR_texture_transform')
  if (transform) {
    const [scaleU, scaleV] = transform.getScale(), [offsetU, offsetV] = transform.getOffset()
    const c = Math.cos(transform.getRotation()), s = Math.sin(transform.getRotation())
    for (let i = 0; i < old.length; i += 2) {
      const u = old[i] * scaleU, v = old[i + 1] * scaleV
      old[i] = offsetU + c * u - s * v
      old[i + 1] = offsetV + s * u + c * v
    }
  }
  const wrapS = info.getWrapS(), wrapT = info.getWrapT()
  // Rasterize each chart triangle at pixel centers and sample its original material UVs.
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.subarray(i, i + 3)
    const ax = uv[a * 2] * size, ay = uv[a * 2 + 1] * size
    const bx = uv[b * 2] * size, by = uv[b * 2 + 1] * size
    const cx = uv[c * 2] * size, cy = uv[c * 2 + 1] * size
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if (Math.abs(det) < 1e-8) continue
    const [sa, sb, sc] = [source[a] * 2, source[b] * 2, source[c] * 2]
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y < Math.min(size, Math.ceil(Math.max(ay, by, cy))); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x < Math.min(size, Math.ceil(Math.max(ax, bx, cx))); x++) {
        const u = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / det
        const v = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / det
        const w = 1 - u - v
        if (Math.min(u, v, w) < -1e-6) continue
        const sx = Math.min(image.width - 1, Math.floor(image.width * wrap(u * old[sa] + v * old[sb] + w * old[sc], wrapS)))
        const sy = Math.min(image.height - 1, Math.floor(image.height * wrap(u * old[sa + 1] + v * old[sb + 1] + w * old[sc + 1], wrapT)))
        const offset = (sy * image.width + sx) * 4
        const pixel = y * size + x
        atlas.data.set(image.data.subarray(offset, offset + 4), pixel * 4)
        coverage[pixel] = 1
      }
    }
  }
  // Extend chart borders into padding to avoid sampling transparent black at seams.
  for (let pass = 1; pass <= 4; pass++) {
    for (let i = 0; i < coverage.length; i++) {
      if (coverage[i]) continue
      const x = i % size
      const adjacent = x && coverage[i - 1] === pass ? i - 1
        : x < size - 1 && coverage[i + 1] === pass ? i + 1
        : coverage[i - size] === pass ? i - size : coverage[i + size] === pass ? i + size : -1
      if (adjacent < 0) continue
      atlas.data.copyWithin(i * 4, adjacent * 4, adjacent * 4 + 4)
      coverage[i] = pass + 1
    }
  }
  out.putImageData(atlas, 0, 0)
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
}

export async function unwrapAtlas(doc: Document, size: number, generated: Set<Material>, inheritFormat: (texture: Texture, original: Texture) => void, densityPacking=false, snap=false) {
  if (![128, 256, 512, 1024].includes(size)) throw new Error('Unsupported UV atlas size.')
  const primitives = doc.getRoot().listMeshes().flatMap(mesh => mesh.listPrimitives())
  let triangles = 0, pixels = 0
  for (const prim of primitives) {
    const position = prim.getAttribute('POSITION')
    if (!position || prim.getMode() !== 4) throw new Error('UV chart unwrap requires triangle primitives.')
    triangles += (prim.getIndices() ?? position).getCount() / 3
    if (triangles > 200_000) throw new Error('UV chart unwrap supports up to 200,000 triangles.')
    if ([0, 1, 2, 3].every(channel => prim.getAttribute('TEXCOORD_' + channel)))
      throw new Error('UV chart unwrap requires an available UV channel (0–3).')
    const material = prim.getMaterial()
    const info = material?.getBaseColorTextureInfo()
    if (material && info && !generated.has(material)) {
      const channel = textureUVChannel(info)
      if (!prim.getAttribute('TEXCOORD_' + channel)) throw new Error('Base-color rebaking requires existing source UVs.')
      pixels += size * size
      if (pixels > 48_000_000) throw new Error('Baked UV atlases exceed 48 megapixels.')
    }
  }
  const results = densityPacking ? packDensityCharts(primitives, size, snap) : await charts(primitives, size)
  const unused = new Set<Accessor | Material>()
  for (const [i, prim] of primitives.entries()) {
    const chart = results[i]
    let channel = 0
    while (prim.getAttribute('TEXCOORD_' + channel)) channel++
    const material = prim.getMaterial()
    if (material?.getBaseColorTexture()) {
      const copy = material.clone()
      if (!generated.has(material)) {
        const original = material.getBaseColorTexture()!
        const info = material.getBaseColorTextureInfo()!
        const sourceChannel = textureUVChannel(info)
        const old = prim.getAttribute('TEXCOORD_' + sourceChannel)!
        const image = await bakeBaseColor(material, old, chart, size)
        const baked = original.clone().setName(original.getName() + ' UV atlas').setImage(image).setURI('').setMimeType('image/png')
        inheritFormat(baked, original)
        copy.setBaseColorTexture(baked)
      }
      copy.getBaseColorTextureInfo()!.setExtension('KHR_texture_transform', null).setTexCoord(channel)
      prim.setMaterial(copy)
      unused.add(material)
    }
    // Preserve vertex order at seams for all attributes, including joint weights and morph deltas.
    for (const target of [prim, ...prim.listTargets()]) for (const semantic of target.listSemantics()) {
      const original = target.getAttribute(semantic)!
      target.setAttribute(semantic, remap(original, chart.source))
      unused.add(original)
    }
    const index = prim.getIndices()
    if (index) unused.add(index)
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(chart.source.length <= 65535 ? new Uint16Array(chart.indices) : chart.indices))
    prim.setAttribute('TEXCOORD_' + channel, doc.createAccessor().setType('VEC2').setArray(chart.uv))
  }
  const root = doc.getRoot()
  for (const property of unused) if (property.listParents().every(parent => parent === root)) {
    const texture = property.propertyType === 'Material' ? (property as Material).getBaseColorTexture() : null
    property.dispose()
    if (texture && texture.listParents().every(parent => parent === root)) texture.dispose()
  }
}
