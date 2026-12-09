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

/**
 * One sliced sprite: its name and rectangle, with `y` measured from the bottom of the texture as Unity does, and
 * optionally a custom physics shape in pixels from the middle of the sprite, y up, and a pivot of its own (a share of
 * its width and height from the bottom left) in place of the sheet's.
 */
export interface UnitySprite {
  name: string; x: number; y: number; w: number; h: number
  physicsShape?: readonly (readonly [number, number])[]
  pivot?: readonly [x: number, y: number]
}

/** Unity's SpriteAlignment for a pivot given as a point. */
const CUSTOM_ALIGNMENT = 9

/** A sprite's physics shape lines: one outline, as Unity writes it. */
function physicsShapeLines(points: UnitySprite['physicsShape']): string[] {
  if (!points?.length) return ['      physicsShape: []']
  return ['      physicsShape:', ...points.map(([x, y], index) => `${index ? '        ' : '      - '}- {x: ${x}, y: ${y}}`)]
}
/** Where a sprite's pivot sits: at the feet (bottom centre) or in the middle. */
export type UnityPivot = 'bottom' | 'center'

/** One cell-sized sprite per frame of every clip (`<clip>_<frame>`), for a sheet with one row per clip. */
export function clipSprites(clips: readonly UnityClip[], rowCount: number, cell: number): UnitySprite[] {
  const height = rowCount * cell
  return clips.flatMap(clip => Array.from({ length: clip.frames }, (_, frame) => ({
    name: `${clip.name}_${frame}`, x: frame * cell, y: height - (clip.row + 1) * cell, w: cell, h: cell,
  })))
}

/** TextureImporter settings: Multiple sprites, point filtered and uncompressed, with the given pivot. */
export function slicedTextureMeta(guid: string, list: readonly UnitySprite[], pixelsPerUnit: number, pivot: UnityPivot = 'bottom'): string {
  const sprites = list.map((sprite, index) => ({ ...sprite, id: FIRST_SPRITE_ID + index }))
  const alignment = pivot === 'bottom' ? 7 : 0
  const pivotPoint = `{x: 0.5, y: ${pivot === 'bottom' ? 0 : 0.5}}`
  return [
    'fileFormatVersion: 2', `guid: ${guid}`, 'TextureImporter:', '  internalIDToNameTable: []', '  externalObjects: {}', '  serializedVersion: 12',
    '  mipmaps:', '    mipMapMode: 0', '    enableMipMap: 0', '    sRGBTexture: 1', '    linearTexture: 0',
    '  isReadable: 0', '  maxTextureSize: 16384',
    '  textureSettings:', '    serializedVersion: 2', '    filterMode: 0', '    aniso: 1', '    mipBias: 0', '    wrapU: 1', '    wrapV: 1', '    wrapW: 1',
    '  nPOTScale: 0', '  spriteMode: 2', '  spriteExtrude: 1', '  spriteMeshType: 0', `  alignment: ${alignment}`, `  spritePivot: ${pivotPoint}`,
    `  spritePixelsToUnits: ${pixelsPerUnit}`, '  spriteBorder: {x: 0, y: 0, z: 0, w: 0}', '  spriteGenerateFallbackPhysicsShape: 0',
    '  alphaUsage: 1', '  alphaIsTransparency: 1', '  textureType: 8', '  textureShape: 1',
    '  platformSettings:', '  - serializedVersion: 3', '    buildTarget: DefaultTexturePlatform', '    maxTextureSize: 16384',
    '    resizeAlgorithm: 0', '    textureFormat: -1', '    textureCompression: 0', '    compressionQuality: 50', '    crunchedCompression: 0',
    '    overridden: 0',
    '  spriteSheet:', '    serializedVersion: 2', '    sprites:',
    ...sprites.flatMap(sprite => [
      '    - serializedVersion: 2', `      name: ${sprite.name}`, '      rect:', '        serializedVersion: 2',
      `        x: ${sprite.x}`, `        y: ${sprite.y}`, `        width: ${sprite.w}`, `        height: ${sprite.h}`,
      `      alignment: ${sprite.pivot ? CUSTOM_ALIGNMENT : alignment}`,
      `      pivot: ${sprite.pivot ? `{x: ${sprite.pivot[0]}, y: ${sprite.pivot[1]}}` : pivotPoint}`,
      '      border: {x: 0, y: 0, z: 0, w: 0}', '      outline: []', ...physicsShapeLines(sprite.physicsShape),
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

/** A sliced sprite sheet for Unity; with `animation`, clips are built from sprites named `<clip>_<frame>`. */
export interface UnitySpriteSheet {
  name: string
  texture: HTMLCanvasElement
  sprites: readonly UnitySprite[]
  pixelsPerUnit: number
  pivot: UnityPivot
  animation?: { fps: number; clips: readonly { name: string; frames: number; loop: boolean }[] }
  /** Text files placed beside the texture as `<name><suffix>`. */
  files?: readonly { suffix: string; text: string }[]
}

/**
 * A `.unitypackage` holding the texture sliced into the given sprites. With `animation` it also carries the clip list
 * and the editor script that builds the clips and an Animator Controller on import.
 */
export async function unitySpritePackage(sheet: UnitySpriteSheet): Promise<{ blob: Blob; folder: string }> {
  const name = engineFileName(sheet.name)
  const folder = `Assets/SpriteBook/${name}`
  const textureGuid = newGuid()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  const asset = (guid: string, path: string, data: Uint8Array<ArrayBuffer>, meta: string) => {
    for (const [member, bytes] of [['pathname', utf8.encode(path)], ['asset', data], ['asset.meta', utf8.encode(meta)]] as const) {
      chunks.push(...tarMember(`${guid}/${member}`, bytes))
    }
  }
  asset(textureGuid, `${folder}/${name}.png`, await pngBytes(sheet.texture), slicedTextureMeta(textureGuid, sheet.sprites, sheet.pixelsPerUnit, sheet.pivot))
  for (const file of sheet.files ?? []) {
    const guid = newGuid()
    asset(guid, `${folder}/${name}${file.suffix}`, utf8.encode(file.text), textAssetMeta(guid))
  }
  if (sheet.animation) {
    const list = { texture: `${name}.png`, fps: sheet.animation.fps, clips: sheet.animation.clips.map(({ name, frames, loop }) => ({ name, frames, loop })) }
    const listGuid = newGuid()
    asset(listGuid, `${folder}/${name}.spritebook.json`, utf8.encode(JSON.stringify(list, null, 2)), textAssetMeta(listGuid))
    asset(UNITY_ANIMATION_SCRIPT_GUID, 'Assets/SpriteBook/Editor/SpriteBookAnimationBuilder.cs', utf8.encode(UNITY_ANIMATION_SCRIPT),
      monoScriptMeta(UNITY_ANIMATION_SCRIPT_GUID))
  }
  chunks.push(new Uint8Array(1024))
  const blob = await new Response(new Blob(chunks).stream().pipeThrough(new CompressionStream('gzip'))).blob()
  return { blob, folder }
}

/** The character package and the folder it imports into (`Assets/SpriteBook/<name>`). */
export async function unityCharacterPackage(input: UnityPackageInput): Promise<{ blob: Blob; folder: string; clips: UnityClip[] }> {
  const clips = unityClips(input.rows)
  const built = await unitySpritePackage({
    name: input.name, texture: input.composite, sprites: clipSprites(clips, input.rows.length, input.cell), pixelsPerUnit: input.cell, pivot: 'bottom',
    animation: { fps: input.fps, clips },
  })
  return { ...built, clips }
}
