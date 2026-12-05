import { TextureInfo, WebIO, type Document, type JSONDocument } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { draco, simplify, unpartition } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { rasterDimensions } from './rasterDimensions'
import { dracoEncoder, dracoDecoder } from './modelDraco'
import { addPlanarUVs, addMaterialTexture, bakeMaterialTints, untexturedMaterials } from './modelMaterials'

const supported = ALL_EXTENSIONS.filter(ext =>
  ['KHR_draco_mesh_compression', 'KHR_mesh_quantization', 'KHR_lights_punctual', 'KHR_texture_transform', 'EXT_texture_webp', 'EXT_meshopt_compression'].includes(ext.EXTENSION_NAME)
  || ext.EXTENSION_NAME.startsWith('KHR_materials_'))
const io = new WebIO().registerExtensions(supported).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const limit = 128 * 1024 * 1024

// Resolve companion resources only against the files the user selected.
class BundleIO extends WebIO {
  constructor(privateFiles: File[]) {
    super()
    this.files = privateFiles
  }
  private files: File[]
  private bytes = new Map<File, Promise<Uint8Array<ArrayBuffer>>>()
  protected async readURI(uri: string, type: 'view'): Promise<Uint8Array<ArrayBuffer>>
  protected async readURI(uri: string, type: 'text'): Promise<string>
  protected async readURI(uri: string, type: 'view' | 'text') {
    const path = decodeURIComponent(uri).replace(/^\.\//, '')
    if (/^[a-z][\w+.-]*:|^[\\/]|\\/i.test(path)) throw new Error('Supply all model resources as local files.')
    const exact = this.files.filter(file => (file.webkitRelativePath || file.name) === path)
    const candidates = exact.length || this.files.some(file => file.webkitRelativePath) ? exact
      : this.files.filter(file => file.name === path.split('/').pop())
    if (candidates.length !== 1) throw new Error(`Missing or ambiguous model resource: ${path}`)
    const file = candidates[0]
    if (!this.bytes.has(file)) this.bytes.set(file, file.arrayBuffer().then(buffer => new Uint8Array(buffer)))
    const bytes = await this.bytes.get(file)!
    return type === 'view' ? bytes : new TextDecoder().decode(bytes)
  }
}

function validateInput({ json }: JSONDocument) {
  if (json.asset.version !== '2.0') throw new Error('Choose a glTF 2.0 model.')
  const unknown = [...new Set([...(json.extensionsUsed ?? []), ...(json.extensionsRequired ?? [])])]
    .filter(name => !supported.some(ext => ext.EXTENSION_NAME === name))
  if (unknown.length) throw new Error(`Unsupported glTF extensions: ${unknown.join(', ')}`)
  let bytes = 0
  const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }
  for (const accessor of json.accessors ?? []) {
    const size = components[accessor.type]
    if (!size || !Number.isSafeInteger(accessor.count) || accessor.count < 0) throw new Error('Invalid accessor')
    bytes += accessor.count * size * 4
  }
  if (bytes > 2 * limit) throw new Error('Decoded mesh exceeds 256 MiB.')
  let unpacked = 0
  for (const view of json.bufferViews ?? []) {
    const ext = view.extensions?.EXT_meshopt_compression as { count: number; byteStride: number } | undefined
    if (!ext) continue
    const size = ext.count * ext.byteStride
    if (!Number.isSafeInteger(ext.count) || ext.count < 1 || !Number.isSafeInteger(ext.byteStride)
        || ext.byteStride < 1 || ext.byteStride > 256 || size !== view.byteLength || (unpacked += size) > limit)
      throw new Error('Invalid or oversized compressed buffer view.')
  }
  const nodes = json.nodes ?? []
  if (nodes.length > 10000) throw new Error('Model exceeds 10,000 nodes.')
  const state = new Uint8Array(nodes.length)
  const heights = new Uint16Array(nodes.length)
  function checkNode(i: number, depth: number): number {
    if (!nodes[i] || state[i] === 1 || depth + heights[i] > 256) throw new Error('Invalid or excessively deep scene graph')
    if (state[i] === 2) return heights[i]
    state[i] = 1
    let height = 0
    for (const child of nodes[i].children ?? []) height = Math.max(height, 1 + checkNode(child, depth + 1))
    state[i] = 2
    heights[i] = height
    return height
  }
  nodes.forEach((_, i) => checkNode(i, 0))
}

function modelStats(doc: Document) {
  const root = doc.getRoot()
  let triangles = 0
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const n = (prim.getIndices() ?? prim.getAttribute('POSITION'))?.getCount() ?? 0
      if (prim.getMode() === 4) triangles += Math.floor(n / 3)
      else if (prim.getMode() === 5 || prim.getMode() === 6) triangles += Math.max(0, n - 2)
    }
  }
  return { triangles, animations: root.listAnimations().length, textures: root.listTextures().length }
}

export async function loadLocalModel(files: File[]) {
  const models = files.filter(file => /\.gl(?:b|tf)$/i.test(file.name))
  if (models.length !== 1) throw new Error('Select one .glb or .gltf model together with its companion files.')
  if (files.length > 512 || files.reduce((sum, file) => sum + file.size, 0) > limit) throw new Error('Selection exceeds 128 MiB or 512 files.')
  const local = new BundleIO(files)
  const modelPath = (models[0].webkitRelativePath || models[0].name).split('/').map(encodeURIComponent).join('/')
  const jsonDoc = await local.readAsJSON(modelPath)
  validateInput(jsonDoc)
  if (jsonDoc.json.extensionsUsed?.includes('EXT_meshopt_compression')) await MeshoptDecoder.ready
  const compressed = jsonDoc.json.extensionsUsed?.includes('KHR_draco_mesh_compression')
  if (compressed) io.registerDependencies({ 'draco3d.decoder': await dracoDecoder() })
  const doc = await io.readJSON(jsonDoc)
  if (compressed) doc.getRoot().listExtensionsUsed().find(ext => ext.extensionName === 'KHR_draco_mesh_compression')?.dispose()
  // Accessors are now decoded. Write ordinary buffers so the exported GLB needs no meshopt decoder.
  doc.getRoot().listExtensionsUsed().find(ext => ext.extensionName === 'EXT_meshopt_compression')?.dispose()
  let totalPixels = 0
  const textures = doc.getRoot().listTextures().map((texture, index) => {
    const image = texture.getImage()
    if (!image) throw new Error('Missing texture data')
    const type = texture.getMimeType()
    const dimensions = rasterDimensions(image, type)
    if (!dimensions.width || !dimensions.height || dimensions.width * dimensions.height > 16_000_000) throw new Error('Texture exceeds 16 megapixels.')
    totalPixels += dimensions.width * dimensions.height
    if (totalPixels > 48_000_000) throw new Error('Combined textures exceed 48 megapixels.')
    const file = new File([image], `texture-${index + 1}.${type.split('/')[1]}`, {type})
    return { name: texture.getName() || texture.getURI() || file.name, file, ...dimensions }
  })
  if (doc.getRoot().listBuffers().length > 1) await doc.transform(unpartition())
  return { name: models[0].name.replace(/\.(glb|gltf)$/i, ''), bytes: await io.writeBinary(doc), textures,
    materials: untexturedMaterials(doc), stats: modelStats(doc) }
}

export interface OptimizeOptions {
  retain: number
  textureLimit: number
  pixelated: boolean
  bakeTint?: boolean
  draco?: boolean
  planarUV?: boolean
  replacements: ReadonlyMap<number, File>
}

export async function optimizeLocalModel(source: Uint8Array<ArrayBuffer>, options: OptimizeOptions) {
  const doc = await io.readBinary(source)
  const originalTextures = doc.getRoot().listTextures()
  const targets = untexturedMaterials(doc)
  const edits = new Map<number, File>()
  for (const [i, file] of options.replacements) {
    if (i < originalTextures.length) { edits.set(i, file); continue }
    const target = targets[i - originalTextures.length]
    if (!target) throw new Error('Unknown target material')
    const texture = addMaterialTexture(doc, target.index, target.name)
    edits.set(doc.getRoot().listTextures().indexOf(texture), file)
  }
  if (options.planarUV) {
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) addPlanarUVs(doc, prim)
  }
  if (options.retain < 100) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: options.retain / 100, error: 0.01 }))
  const textures = doc.getRoot().listTextures()
  let totalPixels = 0
  for (const [i, texture] of textures.entries()) {
    const replacement = edits.get(i)
    if (replacement && replacement.size > 20 * 1024 * 1024) throw new Error('Replacement exceeds 20 MiB.')
    const bytes = replacement ? new Uint8Array(await replacement.arrayBuffer()) : texture.getImage()!
    const mime = replacement?.type ?? texture.getMimeType()
    const { width, height } = rasterDimensions(bytes, mime)
    if (bytes.length > 64 * 1024 * 1024 || width * height > 16_000_000 || !width || !height) throw new Error('Texture exceeds size limits.')
    const scale = options.textureLimit ? Math.min(1, options.textureLimit / Math.max(width, height)) : 1
    totalPixels += Math.max(1, Math.round(width * scale)) * Math.max(1, Math.round(height * scale))
    if (totalPixels > 48_000_000) throw new Error('Combined textures exceed 48 megapixels.')
    if (scale === 1 && !replacement) continue
    const bitmap = await createImageBitmap(new Blob([bytes], {type: mime}))
    try {
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingEnabled = !options.pixelated
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      const format = mime === 'image/jpeg' ? mime : 'image/png'
      const blob = await new Promise<Blob>((resolve,reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Texture encoding failed')), format, 0.88))
      texture.setImage(new Uint8Array(await blob.arrayBuffer())).setURI('').setMimeType(format)
    } finally { bitmap.close() }
  }
  if (options.bakeTint) await bakeMaterialTints(doc, totalPixels)
  if (options.pixelated) {
    for (const edge of doc.getGraph().listEdges()) {
      const info = edge.getChild()
      if (info instanceof TextureInfo) info.setMagFilter(9728).setMinFilter(9728)
    }
  }
  if (options.draco) {
    const [encoder, decoder] = await Promise.all([dracoEncoder(), dracoDecoder()])
    io.registerDependencies({ 'draco3d.encoder': encoder, 'draco3d.decoder': decoder })
    await doc.transform(draco())
    const bytes = await io.writeBinary(doc)
    const decoded = await io.readBinary(bytes)
    decoded.getRoot().listExtensionsUsed().find(ext => ext.extensionName === 'KHR_draco_mesh_compression')?.dispose()
    return { bytes, previewBytes: await io.writeBinary(decoded), stats: modelStats(decoded) }
  }
  return { bytes: await io.writeBinary(doc), stats: modelStats(doc), previewBytes: undefined }
}
