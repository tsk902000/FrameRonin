import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { expect, test, type Locator, type Page } from '@playwright/test'

interface UnityAsset { guid: string; data: Buffer; meta: string }
type Point = [number, number]
interface Annotation { name: string; kind: string; tile: string; points: Point[]; unityPoints: Point[]; baseline: number; bounds: { x: number; y: number; width: number; height: number }; sprite?: string }

const SCRIPT_PATH = 'Assets/FrameRoninMaps/Scripts/FrameRoninMapRegions.cs'
const SCRIPT_GUID = '6f72616d65726f6e696e6d6170726567'
// Set FRAMERONIN_UNITY_DATA to a Unity 2022.3 Editor/Data folder to compile the runtime script with Unity's own Roslyn.
const UNITY_DATA = process.env.FRAMERONIN_UNITY_DATA ?? ''

/** Unpack a .unitypackage (gzipped ustar of <guid>/pathname|asset|asset.meta) keyed by asset path. */
function readUnityPackage(gz: Buffer): Map<string, UnityAsset> {
  const tar = gunzipSync(gz)
  const members = new Map<string, Buffer>()
  for (let i = 0; i + 512 <= tar.length && tar[i]; ) {
    const header = tar.subarray(i, i + 512)
    const name = header.subarray(0, 100).toString().replace(/\0.*$/s, '')
    const size = parseInt(header.subarray(124, 136).toString(), 8)
    const checksum = parseInt(header.subarray(148, 156).toString(), 8)
    expect(header.reduce((sum, v, index) => sum + (index >= 148 && index < 156 ? 32 : v), 0)).toBe(checksum)
    members.set(name, tar.subarray(i + 512, i + 512 + size))
    i += 512 + Math.ceil(size / 512) * 512
  }
  const assets = new Map<string, UnityAsset>()
  for (const [name, value] of members) {
    if (!name.endsWith('/pathname')) continue
    const guid = name.slice(0, -'/pathname'.length)
    assets.set(value.toString('utf8'), { guid, data: members.get(`${guid}/asset`)!, meta: members.get(`${guid}/asset.meta`)!.toString('utf8') })
  }
  return assets
}

function find(assets: Map<string, UnityAsset>, suffix: string): UnityAsset {
  const entry = [...assets.entries()].find(([path]) => path.endsWith(suffix))
  if (!entry) throw new Error(`Missing ${suffix} in ${[...assets.keys()].join(', ')}`)
  return entry[1]
}

async function pixels(page: Page, png: Buffer, points: Point[]): Promise<{ size: Point; rgba: number[][] }> {
  return page.evaluate(async ([encoded, list]) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + encoded)).blob())
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return { size: [canvas.width, canvas.height] as [number, number], rgba: list.map(([x, y]) => Array.from(ctx.getImageData(x, y, 1, 1).data)) }
  }, [png.toString('base64'), points] as const)
}

async function seedPng(page: Page): Promise<Buffer> {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 200
    canvas.height = 100
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#3c8d3c'
    ctx.fillRect(0, 0, 200, 100)
    ctx.fillStyle = '#7a4a2a'
    ctx.fillRect(130, 10, 50, 40)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  return Buffer.from(data, 'base64')
}

async function rect(page: Page, overlay: Locator, from: Point, to: Point) {
  const box = (await overlay.boundingBox())!
  await page.mouse.click(box.x + from[0] * box.width, box.y + from[1] * box.height)
  await page.mouse.click(box.x + to[0] * box.width, box.y + to[1] * box.height)
}

/** Compile the runtime script against Unity's managed assemblies with the Roslyn compiler that ships with the editor. */
function compileWithUnity(source: string, folder: string): Promise<{ code: number; output: string }> {
  const dotnet = join(UNITY_DATA, 'NetCoreRuntime', process.platform === 'win32' ? 'dotnet.exe' : 'dotnet')
  const managed = join(UNITY_DATA, 'Managed', 'UnityEngine')
  const args = [join(UNITY_DATA, 'DotNetSdkRoslyn', 'csc.dll'), '-nologo', '-noconfig', '-nostdlib', '-target:library', '-langversion:9.0',
    '-warnaserror+', `-out:${join(folder, 'MapRegions.dll')}`, `-r:${join(UNITY_DATA, 'NetStandard', 'ref', '2.1.0', 'netstandard.dll')}`,
    `-r:${join(managed, 'UnityEngine.CoreModule.dll')}`, `-r:${join(managed, 'UnityEngine.Physics2DModule.dll')}`, source]
  return new Promise(resolve => execFile(dotnet, args, { timeout: 120000 }, (error, stdout, stderr) =>
    resolve({ code: error ? Number(error.code ?? 1) : 0, output: `${stdout}${stderr}` })))
}

test('Map Stitch Unity export carries runtime regions, sorting orders, 1 px/unit sprites and annotations', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  const seed = await seedPng(page)
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('Map Stitch', { exact: true }).click()
  await page.locator('input[type=file]').first().setInputFiles({ name: 'seed.png', mimeType: 'image/png', buffer: seed })
  const panel = page.getByRole('complementary', { name: 'Layers' })
  await page.locator('[data-tile-key="0,0"]').click()
  await panel.getByRole('button', { name: 'Draw regions' }).click()
  const overlay = page.getByLabel('Regions 0,0')
  await rect(page, overlay, [0.02, 0.02], [0.3, 0.4])
  await panel.getByText('Adjust (sorting)', { exact: true }).click()
  await rect(page, overlay, [0.6, 0.05], [0.95, 0.55])
  await panel.getByText('Topmost', { exact: true }).click()
  await rect(page, overlay, [0.05, 0.6], [0.3, 0.95])
  await panel.getByText('Occlusion', { exact: true }).click()
  await rect(page, overlay, [0.4, 0.6], [0.55, 0.9])
  await expect(panel.getByText('4 regions')).toBeVisible()
  await panel.getByRole('button', { name: 'Finish drawing' }).click()

  await page.getByRole('button', { name: 'More' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'Unity package' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('seed.unitypackage')
  const bytes = await readFile((await file.path())!)
  await writeFile(info.outputPath('seed.unitypackage'), bytes)
  await expect(page.getByText('Unity package downloaded.')).toBeVisible()
  const assets = readUnityPackage(bytes)

  // Runtime script: fixed path and GUID so several imported maps share one class.
  const script = assets.get(SCRIPT_PATH)!
  expect(script.guid).toBe(SCRIPT_GUID)
  expect(script.meta).toContain('MonoImporter:')
  const code = script.data.toString('utf8')
  expect(code).toContain('public class FrameRoninMapRegions : MonoBehaviour')
  expect(code).toContain('{ "shadow", "foot", "feet", "影", "脚" }')
  for (const kind of ['Collision = 0', 'Occlusion = 1', 'Adjust = 2', 'Top = 3']) expect(code).toContain(kind)

  // Sprites: point filtering, 1 pixel per unit, top-left pivot, uncompressed; no black/white helper layers.
  const paths = [...assets.keys()]
  expect(paths.some(path => /_(black|white)\.png$/.test(path))).toBe(false)
  const overall = find(assets, '/Sprites/source_overall.png')
  for (const setting of ['filterMode: 0', 'spritePixelsToUnits: 1', 'alignment: 1', 'spritePivot: {x: 0, y: 1}', 'textureCompression: 0', 'enableMipMap: 0', 'maxTextureSize: 16384']) {
    expect(overall.meta).toContain(setting)
  }
  const ground = await pixels(page, overall.data, [[150, 20], [10, 90]])
  expect(ground.size).toEqual([200, 100])
  expect(ground.rgba).toEqual([[0x7a, 0x4a, 0x2a, 255], [0x3c, 0x8d, 0x3c, 255]])

  // Annotations JSON: map pixels (y down) and Unity units (y up) for every region.
  const json = JSON.parse(find(assets, '_annotations.json').data.toString('utf8'))
  expect(json).toMatchObject({ format: 'frameronin-map-stitch-unity-annotations', version: 1, pixelsPerUnit: 1, canvas: { width: 200, height: 100 },
    sorting: { ground: -10, objects: -1, occlusion: 90, top: 100 }, prefab: 'seed.prefab' })
  const regions = json.regions as Annotation[]
  expect(regions.map(region => region.kind).sort()).toEqual(['adjust', 'collision', 'occlusion', 'top'])
  for (const region of regions) {
    expect(region.unityPoints).toEqual(region.points.map(([x, y]) => [x, -y]))
    expect(region.baseline).toBe(-Math.max(...region.points.map(point => point[1])))
    expect(Boolean(region.sprite)).toBe(region.kind !== 'collision')
  }
  const adjust = regions.find(region => region.kind === 'adjust')!
  expect(Math.abs(adjust.bounds.x - 120)).toBeLessThanOrEqual(2)
  expect(Math.abs(adjust.bounds.y - 5)).toBeLessThanOrEqual(2)
  const collision = regions.find(region => region.kind === 'collision')!
  expect(Math.abs(collision.bounds.width - 56)).toBeLessThanOrEqual(2)

  // The adjust cut-out keeps the brown block at its map position.
  const cut = find(assets, `/${adjust.sprite}`)
  const brown: Point = [150 - adjust.bounds.x, 20 - adjust.bounds.y]
  const sprite = await pixels(page, cut.data, [brown])
  expect(sprite.size).toEqual([adjust.bounds.width, adjust.bounds.height])
  expect(sprite.rgba[0]).toEqual([0x7a, 0x4a, 0x2a, 255])

  // Prefab: disabled runtime component on the root, sorting orders and region list matching the annotations.
  const prefab = find(assets, '/seed.prefab').data.toString('utf8')
  expect(prefab).toMatch(/MonoBehaviour:\n[^-]*m_Enabled: 0\n[^-]*m_Script: \{fileID: 11500000, guid: 6f72616d65726f6e696e6d6170726567, type: 3\}/)
  expect(prefab).toContain("m_Name: 'Ground'")
  expect(prefab).toContain("m_Name: 'Annotations'")
  expect(prefab).toContain(`m_Sprite: {fileID: 21300000, guid: ${overall.guid}, type: 3}`)
  const orders = [...prefab.matchAll(/m_SortingOrder: (-?\d+)/g)].map(match => Number(match[1])).sort((a, b) => a - b)
  expect(orders).toEqual([-10, -1, 90, 100])
  expect(prefab).toContain(`  - name: '${adjust.name}'\n    kind: 2\n    points:\n${adjust.unityPoints.map(([x, y]) => `    - {x: ${x}, y: ${y}}`).join('\n')}`)
  expect(prefab).toContain(`m_LocalPosition: {x: ${adjust.bounds.x}, y: ${-adjust.bounds.y}, z: 0}`)
  const collisionEntry = prefab.slice(prefab.indexOf(`  - name: '${collision.name}'`))
  expect(collisionEntry).toMatch(/^ {2}- name: '[^']+'\n {4}kind: 0\n[\s\S]*?sprite: \{fileID: 0\}/)
  expect(find(assets, '/README.txt').data.toString('utf8')).toContain('Shadow, Foot, Feet, 影 or 脚')
})

test('Unity package offsets every tile, keeps object layers at order -1 and the script compiles when Unity is available', async ({ page }, info) => {
  await page.goto('/')
  const encoded = await page.evaluate(async () => {
    const lib: typeof import('../../src/lib/mapStitchUnity') = await import('/src/lib/mapStitchUnity.ts' as string)
    const png = async (color: string) => {
      const canvas = document.createElement('canvas')
      canvas.width = 100
      canvas.height = 80
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 100, 80)
      return new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'))
    }
    const feather = { top: 0, right: 0, bottom: 0, left: 0 }
    const tile = async (key: string, name: string, x: number, regions: { kind: 'collision' | 'top'; points: [number, number][] }[], object?: Blob) => ({
      key, name, tile: { x: x / 100, y: 0, w: 1, h: 1 }, feather, order: 0, pixel: { x, y: 0, width: 100, height: 80 },
      render: await png(x ? '#0000ff' : '#ff0000'), layers: object ? { object } : {}, regions,
    })
    const blob = await lib.buildUnityMapPackage({ name: 'two tiles', view: 'topDown', tiles: [
      await tile('0,0', 'source', 0, []),
      await tile('1,0', 'tile_1_0', 100, [{ kind: 'collision', points: [[10, 10], [30, 10], [30, 30]] }, { kind: 'top', points: [[0, 0], [20, 0], [20, 20], [0, 20]] }], await png('#00ff00')),
    ] })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let text = ''
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(text)
  })
  const assets = readUnityPackage(Buffer.from(encoded, 'base64'))
  const json = JSON.parse(find(assets, '_annotations.json').data.toString('utf8'))
  const [collision, top] = json.regions as Annotation[]
  expect(collision).toMatchObject({ name: 'collision_tile_1_0_0', tile: '1,0', points: [[110, 10], [130, 10], [130, 30]], unityPoints: [[110, -10], [130, -10], [130, -30]], baseline: -30 })
  expect(top).toMatchObject({ name: 'top_tile_1_0_1', sprite: 'Regions/top_tile_1_0_1.png', bounds: { x: 100, y: 0, width: 20, height: 20 } })
  expect(json.tiles[1]).toMatchObject({ key: '1,0', overall: 'Sprites/tile_1_0_overall.png', object: 'Sprites/tile_1_0_object.png' })
  const prefab = find(assets, '/two_tiles.prefab').data.toString('utf8')
  expect(prefab).toContain("m_Name: 'tile_1_0_object'")
  expect(prefab).toContain('m_LocalPosition: {x: 100, y: 0, z: 0}')
  expect([...prefab.matchAll(/m_SortingOrder: (-?\d+)/g)].map(match => Number(match[1]))).toEqual([-10, -10, -1, 100])
  // Region cut-outs take colour from the tile render and coverage from its object layer.
  const topPixel = await pixels(page, find(assets, '/Regions/top_tile_1_0_1.png').data, [[5, 5]])
  expect(topPixel).toEqual({ size: [20, 20], rgba: [[0, 0, 255, 255]] })

  test.skip(!UNITY_DATA || !existsSync(join(UNITY_DATA, 'DotNetSdkRoslyn', 'csc.dll')), 'Set FRAMERONIN_UNITY_DATA to a Unity 2022.3 Editor/Data folder to compile the runtime script')
  const folder = await mkdtemp(join(tmpdir(), 'frameronin-unity-'))
  try {
    const source = join(folder, 'FrameRoninMapRegions.cs')
    await writeFile(source, assets.get(SCRIPT_PATH)!.data)
    const result = await compileWithUnity(source, folder)
    await writeFile(info.outputPath('csc.log'), result.output)
    expect(result.output).not.toMatch(/error CS/)
    expect(result.code).toBe(0)
    expect(existsSync(join(folder, 'MapRegions.dll'))).toBe(true)
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
})
