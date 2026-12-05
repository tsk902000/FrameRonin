/**
 * Immutable layer document for the fine editor. Layers are ordered bottom → top; every operation returns a new
 * document and never mutates the ImageData of an existing layer, so history snapshots can share pixels.
 */
export interface Layer {
  id: string
  name: string
  visible: boolean
  pixels: ImageData
}

export interface EditorDoc {
  width: number
  height: number
  layers: Layer[]
  activeId: string
  /** Size of the original artwork after a ×32 canvas expansion (drawn as the blue drawable frame). */
  bounds: { width: number; height: number } | null
  /** Number given to the next created layer ("Layer n"). */
  nextLayerNo: number
}

export type LayerNamer = (n: number) => string

let counter = 0
const nextId = () => `layer-${Date.now().toString(36)}-${(counter++).toString(36)}`

export function blankPixels(width: number, height: number): ImageData {
  return new ImageData(width, height)
}

export function clonePixels(image: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
}

export function createDoc(image: ImageData, baseName: string): EditorDoc {
  const base: Layer = { id: nextId(), name: baseName, visible: true, pixels: clonePixels(image) }
  return { width: image.width, height: image.height, layers: [base], activeId: base.id, bounds: null, nextLayerNo: 1 }
}

export function activeLayer(doc: EditorDoc): Layer {
  return doc.layers.find((l) => l.id === doc.activeId) ?? doc.layers[doc.layers.length - 1]!
}

export function activeIndex(doc: EditorDoc): number {
  return doc.layers.findIndex((l) => l.id === doc.activeId)
}

export function setActivePixels(doc: EditorDoc, pixels: ImageData): EditorDoc {
  return { ...doc, layers: doc.layers.map((l) => (l.id === doc.activeId ? { ...l, pixels } : l)) }
}

export function setActive(doc: EditorDoc, id: string): EditorDoc {
  return doc.layers.some((l) => l.id === id) ? { ...doc, activeId: id } : doc
}

export function setVisible(doc: EditorDoc, id: string, visible: boolean): EditorDoc {
  return { ...doc, layers: doc.layers.map((l) => (l.id === id ? { ...l, visible } : l)) }
}

/** Inserts a layer directly above the active one and makes it active. */
export function insertLayer(doc: EditorDoc, pixels: ImageData, name: LayerNamer): EditorDoc {
  const layer: Layer = { id: nextId(), name: name(doc.nextLayerNo), visible: true, pixels }
  const at = activeIndex(doc) + 1
  return { ...doc, layers: [...doc.layers.slice(0, at), layer, ...doc.layers.slice(at)], activeId: layer.id, nextLayerNo: doc.nextLayerNo + 1 }
}

export function addLayer(doc: EditorDoc, duplicate: boolean, name: LayerNamer): EditorDoc {
  const pixels = duplicate ? clonePixels(activeLayer(doc).pixels) : blankPixels(doc.width, doc.height)
  return insertLayer(doc, pixels, name)
}

export function removeActiveLayer(doc: EditorDoc): EditorDoc {
  if (doc.layers.length <= 1) return doc
  const index = activeIndex(doc)
  const layers = doc.layers.filter((l) => l.id !== doc.activeId)
  return { ...doc, layers, activeId: layers[Math.max(0, index - 1)]!.id }
}

/** delta +1 moves the active layer up (towards the top), −1 down. */
export function moveActiveLayer(doc: EditorDoc, delta: 1 | -1): EditorDoc {
  const from = activeIndex(doc)
  const to = from + delta
  if (from < 0 || to < 0 || to >= doc.layers.length) return doc
  const layers = [...doc.layers]
  const [moved] = layers.splice(from, 1)
  layers.splice(to, 0, moved!)
  return { ...doc, layers }
}

/** Source-over composite of the visible layers (straight alpha). */
export function compositeLayers(layers: readonly Layer[], width: number, height: number): ImageData {
  const out = new Float32Array(width * height * 4)
  for (const layer of layers) {
    if (!layer.visible) continue
    const d = layer.pixels.data
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3]! / 255
      if (a === 0) continue
      const da = out[i + 3]!
      const oa = a + da * (1 - a)
      for (let k = 0; k < 3; k++) out[i + k] = (d[i + k]! * a + out[i + k]! * da * (1 - a)) / oa
      out[i + 3] = oa
    }
  }
  const bytes = new Uint8ClampedArray(out.length)
  for (let i = 0; i < out.length; i += 4) {
    bytes[i] = Math.round(out[i]!)
    bytes[i + 1] = Math.round(out[i + 1]!)
    bytes[i + 2] = Math.round(out[i + 2]!)
    bytes[i + 3] = Math.round(out[i + 3]! * 255)
  }
  return new ImageData(bytes, width, height)
}

export function flatten(doc: EditorDoc): ImageData {
  return compositeLayers(doc.layers, doc.width, doc.height)
}

/** Merges visible layers into one base layer; hidden layers are dropped. */
export function mergeAll(doc: EditorDoc, name: string): EditorDoc {
  const base: Layer = { id: doc.layers[0]!.id, name, visible: true, pixels: flatten(doc) }
  return { ...doc, layers: [base], activeId: base.id }
}

function padTo(image: ImageData, width: number, height: number): ImageData {
  const out = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < image.height; y++) out.set(image.data.subarray(y * image.width * 4, (y + 1) * image.width * 4), y * width * 4)
  return new ImageData(out, width, height)
}

/** Pads every layer (top-left anchored) so both sides are multiples of `step`; remembers the original bounds. */
export function expandCanvas(doc: EditorDoc, step = 32): EditorDoc {
  const width = Math.ceil(doc.width / step) * step
  const height = Math.ceil(doc.height / step) * step
  if (width === doc.width && height === doc.height) return doc
  return {
    ...doc, width, height,
    bounds: doc.bounds ?? { width: doc.width, height: doc.height },
    layers: doc.layers.map((l) => ({ ...l, pixels: padTo(l.pixels, width, height) })),
  }
}
