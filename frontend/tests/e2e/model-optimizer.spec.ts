import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

function gridFixture() {
  const side = 17
  const positions: number[] = [], uv: number[] = [], indices: number[] = []
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      positions.push(x, y, 0)
      uv.push(x / (side - 1), y / (side - 1))
      if (x + 1 < side && y + 1 < side) {
        const i = y * side + x
        indices.push(i, i + 1, i + side, i + 1, i + side + 1, i + side)
      }
    }
  }
  const chunks = [new Float32Array(positions), new Float32Array(uv), new Uint16Array(indices)]
  const bin = Buffer.concat(chunks.map(chunk => Buffer.from(chunk.buffer)))
  let offset = 0
  const model = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }], images: [{ uri: 'atlas.png' }],
    buffers: [{ uri: 'grid.bin', byteLength: bin.length }],
    bufferViews: chunks.map(({ byteLength }) => {
      const byteOffset = offset
      offset += byteLength
      return { buffer: 0, byteOffset, byteLength }
    }),
    accessors: [
      { bufferView: 0, componentType: 5126, count: side * side, type: 'VEC3', min: [0, 0, 0], max: [16, 16, 0] },
      { bufferView: 1, componentType: 5126, count: side * side, type: 'VEC2' },
      { bufferView: 2, componentType: 5123, count: indices.length, type: 'SCALAR' },
    ],
  }
  return { model, bin }
}

test('optimizes a local textured grid and preserves the GLB when a remote dependency is rejected', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByText('HD-2D Model Optimizer', { exact: true }).click()
  const foreignURL = 'https://foreign.invalid/grid.bin'
  const requests: string[] = []
  await page.route('https://foreign.invalid/**', route => {
    requests.push(route.request().url())
    return route.abort()
  })
  const atlas = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2048
    canvas.height = 128
    canvas.getContext('2d')!.fillRect(0, 0, 2048, 128)
    return canvas.toDataURL().split(',')[1]
  })
  const { model, bin } = gridFixture()
  const modelFile = () => ({ name: 'grid.gltf', mimeType: 'model/gltf+json', buffer: Buffer.from(JSON.stringify(model)) })
  const image = { name: 'atlas.png', mimeType: 'image/png', buffer: Buffer.from(atlas, 'base64') }
  const input = page.locator('input[type=file]:not([webkitdirectory])')
  await input.setInputFiles([modelFile(), { name: 'grid.bin', mimeType: 'application/octet-stream', buffer: bin }, image])
  await expect(page.getByText(/512 triangles · 1 textures/)).toBeVisible()
  await page.getByRole('button', { name: 'Optimize model' }).click()
  const save = page.getByRole('button', { name: 'Download GLB' })
  await expect(save).toBeVisible()
  async function download() {
    const pending = page.waitForEvent('download')
    await save.click()
    const file = await pending
    expect(file.suggestedFilename()).toBe('grid-optimized.glb')
    return readFile((await file.path())!)
  }
  const glb = await download()
  expect(glb.toString('ascii', 0, 4)).toBe('glTF')
  expect(glb.readUInt32LE(4)).toBe(2)
  expect(glb.readUInt32LE(8)).toBe(glb.length)
  const jsonEnd = 20 + glb.readUInt32LE(12)
  const json = JSON.parse(glb.toString('utf8', 20, jsonEnd))
  const triangles = json.accessors[json.meshes[0].primitives[0].indices].count / 3
  expect(triangles).toBeGreaterThan(0)
  expect(triangles).toBeLessThan(512)
  expect(json.buffers[0].uri).toBeUndefined()
  const texture = json.images[0]
  expect(texture.mimeType).toBe('image/png')
  const imageView = json.bufferViews[texture.bufferView]
  const png = jsonEnd + 8 + (imageView.byteOffset ?? 0)
  expect(glb.readUInt32BE(png + 16)).toBe(1024)
  expect(glb.readUInt32BE(png + 20)).toBe(64)

  model.buffers[0].uri = foreignURL
  await input.setInputFiles([modelFile(), image])
  await expect(page.getByRole('alert').filter({ hasText: /local files/i })).toBeVisible()
  expect(await download()).toEqual(glb)
  expect(requests).toEqual([])
})

test('generates a texture for a bare material and bakes tint with planar UVs', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.getByRole('button', { name: '继续使用' }).click()
  await page.getByRole('button', { name: 'HD-2D Model Optimizer' }).click()
  const [original, generated] = await page.evaluate(() => ['#004477', '#ffffff'].map(color => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 4, 4)
    return canvas.toDataURL()
  }))
  const { model, bin } = gridFixture()
  const fixture = {
    ...model,
    images: [{ uri: original }],
    materials: [...model.materials, {
      name: 'Clay', alphaMode: 'BLEND', pbrMetallicRoughness: { baseColorFactor: [0.25, 0.5, 1, 0.5] },
    }],
    meshes: [{ primitives: [...model.meshes[0].primitives, { attributes: { POSITION: 0 }, indices: 2, material: 1 }] }],
  }
  await page.locator('input[type=file]:not([webkitdirectory])').setInputFiles([
    { name: 'materials.gltf', mimeType: 'model/gltf+json', buffer: Buffer.from(JSON.stringify(fixture)) },
    { name: 'grid.bin', mimeType: 'application/octet-stream', buffer: bin },
  ])
  await page.getByRole('slider').focus()
  await page.keyboard.press('End')
  await page.getByLabel('Texture to edit').click()
  await page.getByText('Clay', { exact: true }).click()
  await page.route('**/api/image-agents', route => route.fulfill({ json: { codex: true } }))
  await page.route('**/api/image-agents/generate', async route => {
    expect(route.request().postDataJSON().prompt).toContain('Clay')
    await route.fulfill({ contentType: 'image/png', body: Buffer.from(generated.split(',')[1], 'base64') })
  })
  await page.getByRole('button', { name: 'Generate material texture' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('fixture-frameronin-e2e-valid-token')
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click()
  await dialog.getByRole('button', { name: 'Generate image', exact: true }).click()
  await dialog.getByRole('button', { name: 'Use in this tool' }).click()
  await page.getByLabel('Nearest-neighbor pixel textures').check()
  await page.getByLabel('Bake material tints into base-color textures').check()
  await page.getByRole('button', { name: 'Optimize model' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download GLB' }).click()
  const glb = await readFile((await (await download).path())!)
  const end = 20 + glb.readUInt32LE(12)
  const json = JSON.parse(glb.toString('utf8', 20, end))
  const data = glb.subarray(end + 8)
  function vectors(index: number, width: number) {
    const accessor = json.accessors[index]
    expect(accessor.componentType).toBe(5126)
    const view = json.bufferViews[accessor.bufferView]
    return Array.from({ length: accessor.count }, (_, i) => Array.from({ length: width }, (_, j) =>
      data.readFloatLE((view.byteOffset ?? 0) + (accessor.byteOffset ?? 0) + i * (view.byteStride ?? width * 4) + j * 4)))
  }
  const [oldPrim, newPrim] = json.meshes[0].primitives
  const positions = vectors(newPrim.attributes.POSITION, 3)
  expect(positions).toEqual(Array.from({ length: 289 }, (_, i) => [i % 17, Math.floor(i / 17), 0]))
  expect(vectors(newPrim.attributes.TEXCOORD_0, 2)).toEqual(positions.map(([x, y]) => [x / 16, 1 - y / 16]))
  expect(vectors(oldPrim.attributes.TEXCOORD_0, 2)).toEqual(positions.map(([x, y]) => [x / 16, y / 16]))
  function baseTexture(material: number) {
    const pbr = json.materials[material].pbrMetallicRoughness
    const texture = json.textures[pbr.baseColorTexture.index]
    const view = json.bufferViews[json.images[texture.source].bufferView]
    const offset = view.byteOffset ?? 0
    return { png: data.subarray(offset, offset + view.byteLength), pbr, sampler: json.samplers[texture.sampler] }
  }
  expect(baseTexture(oldPrim.material).png).toEqual(Buffer.from(original.split(',')[1], 'base64'))
  const baked = baseTexture(newPrim.material)
  expect(baked.sampler).toMatchObject({ magFilter: 9728, minFilter: 9728 })
  expect(baked.pbr.baseColorFactor ?? [1, 1, 1, 1]).toEqual([1, 1, 1, 1])
  expect(json.materials[newPrim.material].alphaMode).toBe('BLEND')
  const pixel = await page.evaluate(async png => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob())
    const ctx = new OffscreenCanvas(4, 4).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [...ctx.getImageData(0, 0, 1, 1).data]
  }, baked.png.toString('base64'))
  // Canvas may round a color channel by one when unpremultiplying half-transparent pixels.
  expect(pixel[3]).toBe(128)
  for (const [channel, expected] of [137, 188, 255].entries()) {
    expect(Math.abs(pixel[channel] - expected)).toBeLessThanOrEqual(1)
  }
})

test('writes and reimports a Draco-compressed GLB with generated UV coordinates', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'HD-2D Model Optimizer',exact:true}).click()
  const {model,bin}=gridFixture()
  model.meshes[0].primitives[0].attributes={POSITION:0} as typeof model.meshes[0]['primitives'][0]['attributes']
  model.materials=[];model.textures=[];model.images=[]
  delete (model.meshes[0].primitives[0] as {material?:number}).material
  const input=page.locator('input[type=file]:not([webkitdirectory])')
  await input.setInputFiles([{name:'grid.gltf',mimeType:'model/gltf+json',buffer:Buffer.from(JSON.stringify(model))},{name:'grid.bin',mimeType:'application/octet-stream',buffer:bin}])
  await page.getByLabel('Generate missing planar UV coordinates').check()
  await page.getByLabel(/Draco ·/).check()
  await page.getByRole('button',{name:'Optimize model'}).click()
  const pending=page.waitForEvent('download')
  await page.getByRole('button',{name:'Download GLB'}).click()
  const bytes=await readFile((await(await pending).path())!)
  const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  expect(json.extensionsRequired).toContain('KHR_draco_mesh_compression')
  const prim=json.meshes[0].primitives[0]
  expect(prim.extensions.KHR_draco_mesh_compression.attributes.TEXCOORD_0).toBeDefined()
  const triangles=json.accessors[prim.indices].count/3
  expect(triangles).toBeGreaterThan(0)
  await input.setInputFiles({name:'compressed.glb',mimeType:'model/gltf-binary',buffer:bytes})
  await expect(page.getByText('compressed',{exact:true})).toBeVisible()
  await expect(page.getByText(new RegExp(triangles+' triangles · 0 textures'))).toBeVisible()
})
