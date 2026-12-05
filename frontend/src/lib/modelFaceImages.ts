import type { Document, Material, Mesh, Primitive, Texture } from '@gltf-transform/core'
import type { Face } from './modelFaceProjection'
import { addPlanarUVs, textureUVChannel } from './modelMaterials'
import { rasterDimensions } from './rasterDimensions'

export interface FaceImageEdit {
  faces: Face[]
  image: File
}

export async function applyFaceImages(doc: Document, edits: FaceImageEdit[]) {
  const meshes = doc.getRoot().listMeshes()
  const selection = new Map<Primitive, { mesh: Mesh; faces: Map<number, File> }>()
  for (const edit of edits) for (const address of edit.faces) {
    const mesh = meshes[address.mesh]
    const prim = mesh?.listPrimitives()[address.primitive]
    const count = (prim?.getIndices() ?? prim?.getAttribute('POSITION'))?.getCount() ?? 0
    if (!prim || prim.getMode() !== 4 || !Number.isInteger(address.face) || address.face < 0 || address.face * 3 + 2 >= count)
      throw new Error('Invalid triangle for face image.')
    let group = selection.get(prim)
    if (!group) selection.set(prim, group = { mesh, faces: new Map() })
    group.faces.set(address.face, edit.image)
  }

  const textures = new Map<File, Texture>()
  const materials = new Map<File, Map<Material | null, Material>>()
  async function materialFor(image: File, original: Material | null) {
    let variants = materials.get(image)
    if (!variants) materials.set(image, variants = new Map())
    const existing = variants.get(original)
    if (existing) return existing
    let texture = textures.get(image)
    if (!texture) {
      if (!image.size || image.size > 20 * 1024 * 1024) throw new Error('Face image exceeds size limits.')
      const bytes = new Uint8Array(await image.arrayBuffer())
      const { width, height } = rasterDimensions(bytes, image.type)
      if (!width || !height || width * height > 16_000_000) throw new Error('Invalid face image dimensions.')
      texture = doc.createTexture(image.name).setMimeType(image.type).setImage(bytes)
      textures.set(image, texture)
    }
    const variant = original?.clone() ?? doc.createMaterial()
    variant.setName([original?.getName(), image.name].filter(Boolean).join(' / ')).setBaseColorTexture(texture)
    variants.set(original, variant)
    return variant
  }

  for (const [prim, { mesh, faces }] of selection) {
    const original = prim.getMaterial()
    const index = prim.getIndices()
    const position = prim.getAttribute('POSITION')!
    const count = (index ?? position).getCount()
    const groups = new Map<File | undefined, number[]>()
    for (let corner = 0; corner < count; corner += 3) {
      const image = faces.get(corner / 3)
      let corners = groups.get(image)
      if (!corners) groups.set(image, corners = [])
      for (let i = corner; i < corner + 3; i++) corners.push(index?.getScalar(i) ?? i)
    }
    // Accessors can be shared, but atlas remapping mutates each target's attribute bindings.
    const keep = groups.has(undefined) ? undefined : groups.keys().next().value
    for (const [image, corners] of [...groups].sort(([a], [b]) => Number(a === keep) - Number(b === keep))) {
      const target = image === keep ? prim : prim.clone()
      if (target !== prim) {
        for (const morph of prim.listTargets()) target.removeTarget(morph).addTarget(morph.clone())
        mesh.addPrimitive(target)
      }
      if (groups.size > 1) {
        const ArrayType = position.getCount() <= 65535 ? Uint16Array : Uint32Array
        target.setIndices(doc.createAccessor().setType('SCALAR').setArray(new ArrayType(corners)).setBuffer(position.getBuffer()))
      }
      if (image) {
        target.setMaterial(await materialFor(image, original))
        if (!target.getAttribute('TEXCOORD_' + textureUVChannel(target.getMaterial()?.getBaseColorTextureInfo())))
          addPlanarUVs(doc, target)
      }
    }
    if (groups.size > 1 && index?.listParents().every(parent => parent === doc.getRoot())) index.dispose()
  }
}
