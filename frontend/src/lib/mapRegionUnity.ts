import { canvasPng, renderExportLayer, type RegionExportScale, type RegionMap } from './mapRegionLayers'

const utf8 = new TextEncoder()
const guid = () => crypto.randomUUID().replaceAll('-', '')
export type UnityMapPipeline = 'builtin' | 'urp2d'

// Unity 2022.3 / URP 14 package asset GUIDs. Unity resolves these on import.
const spriteLitMaterial = '{fileID: 2100000, guid: a97c105638bdf8b4a8650670310a4cd3, type: 2}'
const defaultSpriteMaterial = '{fileID: 10754, guid: 0000000000000000f000000000000000, type: 0}'
const shadowCasterScript = '{fileID: 11500000, guid: 7db70e0ea77f5ac47a8f4565a9406397, type: 3}'

function shadowCaster(go: number, component: number, points: [number, number][]) {
  // Normalize winding after converting the map's downward Y axis to Unity's upward axis.
  const area = points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]
    return sum + x * ny - nx * y
  }, 0)
  const clockwise = area >= 0 ? points : [points[0], ...points.slice(1).reverse()]
  return [
    `--- !u!114 &${component}`, 'MonoBehaviour:', '  m_ObjectHideFlags: 0', `  m_GameObject: {fileID: ${go}}`,
    '  m_Enabled: 1', '  m_EditorHideFlags: 0', `  m_Script: ${shadowCasterScript}`,
    '  m_Name:', '  m_EditorClassIdentifier:', '  m_UseRendererSilhouette: 0',
    '  m_CastsShadows: 1', '  m_SelfShadows: 0', '  m_ApplyToSortingLayers: 00000000',
    '  m_ShapePath:', ...clockwise.map(([x, y]) => `  - {x: ${x / 100}, y: ${-y / 100}, z: 0}`), '',
  ].join('\n')
}

export function tarMember(name: string, data: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>[] {
  const header = new Uint8Array(512)
  const write = (value: string, offset: number) => header.set(utf8.encode(value), offset)
  const octal = (num: number, len: number) => num.toString(8).padStart(len - 1, '0') + '\0'
  write(name, 0)
  write(octal(420, 8), 100)
  write(octal(0, 8), 108)
  write(octal(0, 8), 116)
  write(octal(data.length, 12), 124)
  write(octal(0, 12), 136)
  write('        ', 148)
  write('0', 156)
  write('ustar\0', 257)
  write('00', 263)
  write(
    header
      .reduce((a, b) => a + b, 0)
      .toString(8)
      .padStart(6, '0') + '\0 ',
    148,
  )
  return [header, data, new Uint8Array((512 - (data.length % 512)) % 512)]
}

// A .unitypackage is a gzipped tar. Each asset directory is named by its Unity GUID.
export async function unityRegionMap(map: RegionMap, pipeline: UnityMapPipeline = 'builtin', scale: RegionExportScale = 1) {
  const chunks: BlobPart[] = []
  const material = pipeline === 'urp2d' ? spriteLitMaterial : defaultSpriteMaterial
  const root = 'Assets/FrameRoninMaps/' + guid().slice(0, 12)
  function asset(id: string, path: string, data: Uint8Array<ArrayBuffer>, meta: string) {
    for (const [member, bytes] of [
      ['pathname', utf8.encode(path)],
      ['asset', data],
      ['asset.meta', utf8.encode('fileFormatVersion: 2\nguid: ' + id + '\n' + meta)],
    ] as const)
      chunks.push(...tarMember(id + '/' + member, bytes))
  }
  const transforms: number[] = []
  const children: string[] = []
  let counter = 100
  function gameObject(id: number, name: string, components: number[], active: boolean) {
    return (
      '--- !u!1 &' +
      id +
      '\nGameObject:\n  m_ObjectHideFlags: 0\n  serializedVersion: 6\n  m_Component:\n' +
      components.map((n) => '  - component: {fileID: ' + n + '}').join('\n') +
      '\n  m_Layer: 0\n  m_Name: ' +
      name +
      '\n  m_TagString: Untagged\n  m_IsActive: ' +
      Number(active) +
      '\n'
    )
  }
  function transform(go: number, id: number, parent: number, x: number, y: number, childIds: number[], scaleX = 1, scaleY = 1) {
    return (
      '--- !u!4 &' +
      id +
      '\nTransform:\n  m_ObjectHideFlags: 0\n  m_GameObject: {fileID: ' +
      go +
      '}\n  serializedVersion: 2\n  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}\n  m_LocalPosition: {x: ' +
      x +
      ', y: ' +
      y +
      `, z: 0}\n  m_LocalScale: {x: ${scaleX}, y: ${scaleY}, z: 1}\n  m_Children: ` +
      (childIds.length ? '\n' + childIds.map((n) => '  - {fileID: ' + n + '}').join('\n') : '[]') +
      '\n  m_Father: {fileID: ' +
      parent +
      '}\n'
    )
  }
  for (const [i, region] of map.regions.entries()) {
    for (const [z, layer] of (['ground', 'foreground'] as const).entries()) {
      if (!region.files[layer]) continue
      const id = guid(),
        name = 'Region_' + i + '_' + layer
      const canvas = await renderExportLayer(map, region, layer, scale)
      const blob = await canvasPng(canvas)
      asset(
        id,
        root + '/' + name + '.png',
        new Uint8Array(await blob.arrayBuffer()),
        'TextureImporter:\n  serializedVersion: 12\n  mipmaps:\n    enableMipMap: 0\n  textureSettings:\n    serializedVersion: 2\n    filterMode: 0\n    wrapU: 1\n    wrapV: 1\n  spriteMode: 1\n  spriteAlignment: 0\n  spritePivot: {x: 0.5, y: 0.5}\n  spritePixelsToUnits: 100\n  alphaIsTransparency: 1\n  textureType: 8\n  textureShape: 1\n  nPOTScale: 0\n  maxTextureSize: 16384\n',
      )
      const go = counter++,
        tr = counter++,
        renderer = counter++
      transforms.push(tr)
      children.push(
        gameObject(go, name, [tr, renderer], !region.hidden),
        transform(go, tr, 2, ((region.x + 0.5) * map.width) / 100, (-(region.y + 0.5) * map.height) / 100, [],
          map.width / canvas.width, map.height / canvas.height),
        '--- !u!212 &' +
          renderer +
          '\nSpriteRenderer:\n  m_ObjectHideFlags: 0\n  m_GameObject: {fileID: ' +
          go +
          '}\n  m_Enabled: 1\n  m_Materials:\n  - ' + material + '\n  m_SortingLayerID: 0\n  m_SortingOrder: ' +
          z +
          '\n  m_Sprite: {fileID: 21300000, guid: ' +
          id +
          ', type: 3}\n  m_Color: {r: 1, g: 1, b: 1, a: 1}\n  m_FlipX: 0\n  m_FlipY: 0\n  m_DrawMode: 0\n  m_MaskInteraction: 0\n',
      )
    }
    for (const [index, polygon] of region.polygons.entries()) {
      if (polygon.kind === 'occlusion' && pipeline !== 'urp2d') continue
      const go = counter++, tr = counter++, component = counter++
      transforms.push(tr)
      children.push(gameObject(go, `Region_${i}_${polygon.kind}_${index}`, [tr, component], !region.hidden),
        transform(go, tr, 2, region.x * map.width / 100, -region.y * map.height / 100, []))
      if (polygon.kind === 'occlusion') {
        children.push(shadowCaster(go, component, polygon.points))
        continue
      }
      const vertices = polygon.points.map(([x,y], j) => (j ? '      - ' : '    - - ') + `{x: ${x / 100}, y: ${-y / 100}}`)
      children.push(
        [`--- !u!60 &${component}`, 'PolygonCollider2D:', '  m_ObjectHideFlags: 0', `  m_GameObject: {fileID: ${go}}`,
          '  m_Enabled: 1', '  m_Density: 1', '  m_IsTrigger: 0', '  m_Offset: {x: 0, y: 0}',
          '  m_Points:', '    m_Paths:', ...vertices, ''].join('\n'))
    }
  }
  const prefab = [
    '%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n',
    gameObject(1, 'Map', [2], true),
    transform(1, 2, 0, 0, 0, transforms),
    ...children,
  ].join('')
  asset(
    guid(),
    root + '/Map.prefab',
    utf8.encode(prefab),
    'PrefabImporter:\n  externalObjects: {}\n  userData: \n  assetBundleName: \n  assetBundleVariant: \n',
  )
  chunks.push(new Uint8Array(1024))
  return new Response(new Blob(chunks).stream().pipeThrough(new CompressionStream('gzip'))).blob()
}
