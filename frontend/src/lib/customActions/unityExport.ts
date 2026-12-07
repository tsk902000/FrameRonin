/**
 * Unity export of a Character Studio result: a `.unitypackage` with the composite atlas sliced into one sprite per
 * frame (`<clip>_<frame>`, point filtering, one cell per unit, feet at the pivot), a clip list, and the editor script
 * that turns them into AnimationClips and an Animator Controller on import.
 */
import { tarMember } from '../mapRegionUnity'
import { monoScriptMeta, textAssetMeta } from '../unityPrefab'
import { CATALOG_BY_ID } from './catalog'
import type { AtlasRow } from './jobs'
import { engineFileName, type FrameSheet } from './rpgMakerExport'
import { UNITY_ANIMATION_SCRIPT, UNITY_ANIMATION_SCRIPT_GUID } from './unityAnimationScript'

const utf8 = new TextEncoder()
const newGuid = () => crypto.randomUUID().replaceAll('-', '')
/** Sprite file ids inside the texture; any unique 64-bit value works, so they simply count up from here. */
const FIRST_SPRITE_ID = 1_000_000_000

export interface UnityClip { name: string; row: number; frames: number; loop: boolean }

/** One clip per action, named after its English catalogue name ("Walk · left" → "walk_left"), unique within the export. */
export function unityClips(rows: readonly AtlasRow[]): UnityClip[] {
  const used = new Set<string>()
  return rows.map((row, index) => {
    const action = CATALOG_BY_ID.get(row.id)
    const base = (action?.names.en ?? row.id).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || row.id
    const name = used.has(base) ? `${base}_${row.id}` : base
    used.add(name)
    return { name, row: index, frames: row.frames, loop: !!action?.loop }
  })
}

/** TextureImporter settings: Multiple sprites, one per frame, point filtered and uncompressed, pivot at the feet. */
export function slicedTextureMeta(guid: string, clips: readonly UnityClip[], rowCount: number, cell: number): string {
  const height = rowCount * cell
  const sprites = clips.flatMap(clip => Array.from({ length: clip.frames }, (_, frame) => ({
    name: `${clip.name}_${frame}`, x: frame * cell, y: height - (clip.row + 1) * cell,
  }))).map((sprite, index) => ({ ...sprite, id: FIRST_SPRITE_ID + index }))
  return [
    'fileFormatVersion: 2', `guid: ${guid}`, 'TextureImporter:', '  internalIDToNameTable: []', '  externalObjects: {}', '  serializedVersion: 12',
    '  mipmaps:', '    mipMapMode: 0', '    enableMipMap: 0', '    sRGBTexture: 1', '    linearTexture: 0',
    '  isReadable: 0', '  maxTextureSize: 16384',
    '  textureSettings:', '    serializedVersion: 2', '    filterMode: 0', '    aniso: 1', '    mipBias: 0', '    wrapU: 1', '    wrapV: 1', '    wrapW: 1',
    '  nPOTScale: 0', '  spriteMode: 2', '  spriteExtrude: 1', '  spriteMeshType: 0', '  alignment: 7', '  spritePivot: {x: 0.5, y: 0}',
    `  spritePixelsToUnits: ${cell}`, '  spriteBorder: {x: 0, y: 0, z: 0, w: 0}', '  spriteGenerateFallbackPhysicsShape: 0',
    '  alphaUsage: 1', '  alphaIsTransparency: 1', '  textureType: 8', '  textureShape: 1',
    '  platformSettings:', '  - serializedVersion: 3', '    buildTarget: DefaultTexturePlatform', '    maxTextureSize: 16384',
    '    resizeAlgorithm: 0', '    textureFormat: -1', '    textureCompression: 0', '    compressionQuality: 50', '    crunchedCompression: 0',
    '    overridden: 0',
    '  spriteSheet:', '    serializedVersion: 2', '    sprites:',
    ...sprites.flatMap(sprite => [
      '    - serializedVersion: 2', `      name: ${sprite.name}`, '      rect:', '        serializedVersion: 2',
      `        x: ${sprite.x}`, `        y: ${sprite.y}`, `        width: ${cell}`, `        height: ${cell}`,
      '      alignment: 7', '      pivot: {x: 0.5, y: 0}', '      border: {x: 0, y: 0, z: 0, w: 0}', '      outline: []', '      physicsShape: []',
      '      tessellationDetail: 0', '      bones: []', `      spriteID: ${newGuid()}`, `      internalID: ${sprite.id}`,
      '      vertices: []', '      indices: ', '      edges: []', '      weights: []',
    ]),
    '    outline: []', '    physicsShape: []', '    bones: []', '    spriteID: ', '    internalID: 0', '    vertices: []', '    indices: ',
    '    edges: []', '    weights: []', '    secondaryTextures: []', '    nameFileIdTable:',
    ...sprites.map(sprite => `      ${sprite.name}: ${sprite.id}`),
    '  spritePackingTag: ', '  pSDRemoveMatte: 0', '  userData: ', '  assetBundleName: ', '  assetBundleVariant: ', '',
  ].join('\n')
}

async function pngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array<ArrayBuffer>> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG encoding failed')
  return new Uint8Array(await blob.arrayBuffer())
}

export interface UnityPackageInput extends FrameSheet {
  name: string
  fps: number
}

/** The package and the folder it imports into (`Assets/SpriteBook/<name>`). */
export async function unityCharacterPackage(input: UnityPackageInput): Promise<{ blob: Blob; folder: string; clips: UnityClip[] }> {
  const name = engineFileName(input.name)
  const folder = `Assets/SpriteBook/${name}`
  const clips = unityClips(input.rows)
  const list = { texture: `${name}.png`, fps: input.fps, clips: clips.map(({ name, frames, loop }) => ({ name, frames, loop })) }
  const textureGuid = newGuid()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  const asset = (guid: string, path: string, data: Uint8Array<ArrayBuffer>, meta: string) => {
    for (const [member, bytes] of [['pathname', utf8.encode(path)], ['asset', data], ['asset.meta', utf8.encode(meta)]] as const) {
      chunks.push(...tarMember(`${guid}/${member}`, bytes))
    }
  }
  asset(textureGuid, `${folder}/${name}.png`, await pngBytes(input.composite), slicedTextureMeta(textureGuid, clips, input.rows.length, input.cell))
  const listGuid = newGuid()
  asset(listGuid, `${folder}/${name}.spritebook.json`, utf8.encode(JSON.stringify(list, null, 2)), textAssetMeta(listGuid))
  asset(UNITY_ANIMATION_SCRIPT_GUID, 'Assets/SpriteBook/Editor/SpriteBookAnimationBuilder.cs', utf8.encode(UNITY_ANIMATION_SCRIPT),
    monoScriptMeta(UNITY_ANIMATION_SCRIPT_GUID))
  chunks.push(new Uint8Array(1024))
  const blob = await new Response(new Blob(chunks).stream().pipeThrough(new CompressionStream('gzip'))).blob()
  return { blob, folder, clips }
}
