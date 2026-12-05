/** Minimal Unity 2022.3 prefab YAML writer: GameObjects with a Transform, optional SpriteRenderer and MonoBehaviour. */

export interface PrefabSprite {
  /** GUID of a single-sprite texture asset. */
  guid: string
  order: number
}

export interface PrefabBehaviour {
  scriptGuid: string
  enabled: boolean
  /** Serialized field lines (already indented by two spaces); `renderer` resolves a node's SpriteRenderer fileID. */
  fields: (renderer: (node: PrefabNode) => number) => string[]
}

export interface PrefabNode {
  name: string
  /** Local position in Unity units (+y up). */
  x: number
  y: number
  active?: boolean
  sprite?: PrefabSprite
  behaviour?: PrefabBehaviour
  children: PrefabNode[]
}

interface NodeIds { go: number; transform: number; renderer?: number; behaviour?: number }

const HEADER = '%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n'
const SPRITE_MATERIAL = '{fileID: 10754, guid: 0000000000000000f000000000000000, type: 0}'

/** Single-quoted YAML scalar: safe for any name, including leading dashes, colons and non-ASCII text. */
export function yamlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/** Unity writes integral floats without a fraction; keep a few decimals otherwise. */
export function unityNumber(value: number): string {
  if (!Number.isFinite(value)) return '0'
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10000) / 10000)
}

function assignIds(root: PrefabNode): Map<PrefabNode, NodeIds> {
  const ids = new Map<PrefabNode, NodeIds>()
  let next = 1
  const visit = (node: PrefabNode) => {
    ids.set(node, {
      go: next++, transform: next++,
      renderer: node.sprite ? next++ : undefined,
      behaviour: node.behaviour ? next++ : undefined,
    })
    node.children.forEach(visit)
  }
  visit(root)
  return ids
}

function gameObjectDoc(node: PrefabNode, id: NodeIds): string {
  const components = [id.transform, id.renderer, id.behaviour].filter((value): value is number => value !== undefined)
  return [
    `--- !u!1 &${id.go}`, 'GameObject:', '  m_ObjectHideFlags: 0', '  serializedVersion: 6', '  m_Component:',
    ...components.map(component => `  - component: {fileID: ${component}}`),
    '  m_Layer: 0', `  m_Name: ${yamlString(node.name)}`, '  m_TagString: Untagged', `  m_IsActive: ${node.active === false ? 0 : 1}`,
  ].join('\n')
}

function transformDoc(node: PrefabNode, id: NodeIds, parent: number, ids: ReadonlyMap<PrefabNode, NodeIds>): string {
  const children = node.children.map(child => `  - {fileID: ${ids.get(child)!.transform}}`)
  return [
    `--- !u!4 &${id.transform}`, 'Transform:', '  m_ObjectHideFlags: 0', `  m_GameObject: {fileID: ${id.go}}`,
    '  serializedVersion: 2', '  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}',
    `  m_LocalPosition: {x: ${unityNumber(node.x)}, y: ${unityNumber(node.y)}, z: 0}`, '  m_LocalScale: {x: 1, y: 1, z: 1}',
    children.length ? '  m_Children:' : '  m_Children: []', ...children, `  m_Father: {fileID: ${parent}}`,
  ].join('\n')
}

function rendererDoc(sprite: PrefabSprite, id: NodeIds): string {
  return [
    `--- !u!212 &${id.renderer}`, 'SpriteRenderer:', '  m_ObjectHideFlags: 0', `  m_GameObject: {fileID: ${id.go}}`, '  m_Enabled: 1',
    '  m_CastShadows: 0', '  m_ReceiveShadows: 0', '  m_Materials:', `  - ${SPRITE_MATERIAL}`, '  m_SortingLayerID: 0', '  m_SortingLayer: 0',
    `  m_SortingOrder: ${sprite.order}`, `  m_Sprite: {fileID: 21300000, guid: ${sprite.guid}, type: 3}`,
    '  m_Color: {r: 1, g: 1, b: 1, a: 1}', '  m_FlipX: 0', '  m_FlipY: 0', '  m_DrawMode: 0', '  m_MaskInteraction: 0', '  m_SpriteSortPoint: 0',
  ].join('\n')
}

function behaviourDoc(behaviour: PrefabBehaviour, id: NodeIds, ids: ReadonlyMap<PrefabNode, NodeIds>): string {
  const renderer = (node: PrefabNode) => ids.get(node)?.renderer ?? 0
  return [
    `--- !u!114 &${id.behaviour}`, 'MonoBehaviour:', '  m_ObjectHideFlags: 0', `  m_GameObject: {fileID: ${id.go}}`,
    `  m_Enabled: ${behaviour.enabled ? 1 : 0}`, '  m_EditorHideFlags: 0',
    `  m_Script: {fileID: 11500000, guid: ${behaviour.scriptGuid}, type: 3}`, '  m_Name: ', '  m_EditorClassIdentifier: ',
    ...behaviour.fields(renderer),
  ].join('\n')
}

/** Serialize a node tree; the root has no parent and comes first, as Unity expects for a prefab asset. */
export function writePrefab(root: PrefabNode): string {
  const ids = assignIds(root)
  const docs: string[] = []
  const visit = (node: PrefabNode, parent: number) => {
    const id = ids.get(node)!
    docs.push(gameObjectDoc(node, id), transformDoc(node, id, parent, ids))
    if (node.sprite) docs.push(rendererDoc(node.sprite, id))
    if (node.behaviour) docs.push(behaviourDoc(node.behaviour, id, ids))
    node.children.forEach(child => visit(child, id.transform))
  }
  visit(root, 0)
  return HEADER + docs.join('\n') + '\n'
}

/** TextureImporter settings for pixel art: point filtering, 1 pixel per unit, top-left pivot, no compression or mipmaps. */
export function spriteTextureMeta(guid: string): string {
  return [
    'fileFormatVersion: 2', `guid: ${guid}`, 'TextureImporter:', '  serializedVersion: 12',
    '  mipmaps:', '    enableMipMap: 0', '    sRGBTexture: 1',
    '  isReadable: 0', '  maxTextureSize: 16384',
    '  textureSettings:', '    serializedVersion: 2', '    filterMode: 0', '    aniso: 1', '    mipBias: 0', '    wrapU: 1', '    wrapV: 1', '    wrapW: 1',
    '  nPOTScale: 0', '  spriteMode: 1', '  spriteExtrude: 1', '  spriteMeshType: 0', '  alignment: 1', '  spritePivot: {x: 0, y: 1}',
    '  spritePixelsToUnits: 1', '  spriteBorder: {x: 0, y: 0, z: 0, w: 0}', '  spriteGenerateFallbackPhysicsShape: 0',
    '  alphaUsage: 1', '  alphaIsTransparency: 1', '  textureType: 8', '  textureShape: 1',
    '  platformSettings:', '  - serializedVersion: 3', '    buildTarget: DefaultTexturePlatform', '    maxTextureSize: 16384',
    '    resizeAlgorithm: 0', '    textureFormat: -1', '    textureCompression: 0', '    compressionQuality: 50', '    crunchedCompression: 0',
    '    overridden: 0',
    '  userData: ', '  assetBundleName: ', '  assetBundleVariant: ', '',
  ].join('\n')
}

export function monoScriptMeta(guid: string): string {
  return [
    'fileFormatVersion: 2', `guid: ${guid}`, 'MonoImporter:', '  externalObjects: {}', '  serializedVersion: 2', '  defaultReferences: []',
    '  executionOrder: 0', '  icon: {instanceID: 0}', '  userData: ', '  assetBundleName: ', '  assetBundleVariant: ', '',
  ].join('\n')
}

export function textAssetMeta(guid: string): string {
  return ['fileFormatVersion: 2', `guid: ${guid}`, 'TextScriptImporter:', '  externalObjects: {}', '  userData: ', '  assetBundleName: ', '  assetBundleVariant: ', ''].join('\n')
}

export function prefabMeta(guid: string): string {
  return ['fileFormatVersion: 2', `guid: ${guid}`, 'PrefabImporter:', '  externalObjects: {}', '  userData: ', '  assetBundleName: ', '  assetBundleVariant: ', ''].join('\n')
}
