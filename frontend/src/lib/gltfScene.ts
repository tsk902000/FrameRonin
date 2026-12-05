// glTF scene bookkeeping shared by every GLB the app writes.
import type { Document } from '@gltf-transform/core'

/**
 * Names a default scene (the top-level glTF "scene" index) so importers know what to load at load time.
 * Without it Godot prints "The load-time scene is not defined in the glTF2 file". Uses the first scene,
 * or gathers the parentless nodes into a new one when the document has none. Mutates `doc` (gltf-transform
 * documents are edited in place) and returns it for chaining.
 */
export function ensureDefaultScene(doc: Document): Document {
  const root = doc.getRoot()
  if (root.getDefaultScene()) return doc
  const first = root.listScenes()[0]
  if (first) {
    root.setDefaultScene(first)
    return doc
  }
  const topLevel = root.listNodes().filter(node => !node.getParentNode())
  if (!topLevel.length) return doc
  const scene = doc.createScene('Scene')
  topLevel.forEach(node => scene.addChild(node))
  root.setDefaultScene(scene)
  return doc
}
