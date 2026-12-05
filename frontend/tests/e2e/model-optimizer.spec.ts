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
    // No top-level "scene": the optimizer must name the default scene itself.
    asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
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
  expect(json.scene).toBe(0)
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

for (const [mode, colorModel] of [['ETC1S', 163], ['UASTC', 166]] as const) {
  test(`exports and reimports a textured KTX2 ${mode} GLB`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
    await page.goto('/')
    await page.locator('.migration-notice-secondary').click()
    await page.getByRole('button', { name: 'HD-2D Model Optimizer', exact: true }).click()
    const { model, bin } = gridFixture()
    const atlas = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 16
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#ef1833'
      ctx.fillRect(0, 0, 16, 8)
      ctx.fillStyle = '#2035f0'
      ctx.fillRect(0, 8, 16, 8)
      return canvas.toDataURL()
    })
    model.images[0].uri = atlas
    Object.assign(model.materials[0].pbrMetallicRoughness, { baseColorFactor: [0.6, 1, 1, 1] })
    const input = page.locator('input[type=file]:not([webkitdirectory])')
    await input.setInputFiles([
      { name: 'grid.gltf', mimeType: 'model/gltf+json', buffer: Buffer.from(JSON.stringify(model)) },
      { name: 'grid.bin', mimeType: 'application/octet-stream', buffer: bin },
    ])
    await page.getByLabel('Texture encoding', { exact: true }).click()
    await page.getByText('KTX2 · ' + mode, { exact: true }).click()
    async function exportModel() {
      await page.getByRole('button', { name: 'Optimize model' }).click()
      await expect(page.getByRole('button', { name: 'Open model folder' })).toBeEnabled()
      const pending = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Download GLB' }).click()
      const bytes = await readFile((await (await pending).path())!)
      const end = 20 + bytes.readUInt32LE(12)
      const json = JSON.parse(bytes.toString('utf8', 20, end))
      const texture = json.textures[json.materials[0].pbrMetallicRoughness.baseColorTexture.index]
      const image = json.images[texture.extensions?.KHR_texture_basisu?.source ?? texture.source]
      const view = json.bufferViews[image.bufferView]
      const start = end + 8 + (view.byteOffset ?? 0)
      return { bytes, json, image, texture, data: bytes.subarray(start, start + view.byteLength) }
    }
    const first = await exportModel()
    expect(first.json.extensionsRequired).toContain('KHR_texture_basisu')
    expect(first.texture.source).toBeUndefined()
    expect(first.image.mimeType).toBe('image/ktx2')
    expect(first.data.subarray(0, 12).toString('hex')).toBe('ab4b5458203230bb0d0a1a0a')
    const descriptor = first.data.readUInt32LE(48)
    expect(first.data[descriptor + 12]).toBe(colorModel)
    expect(first.data[descriptor + 14]).toBe(2) // sRGB
    await input.setInputFiles({ name: 'packed.glb', mimeType: 'model/gltf-binary', buffer: first.bytes })
    await expect(page.getByText('packed', { exact: true })).toBeVisible()
    await page.getByLabel('Texture encoding', { exact: true }).click()
    await page.getByText('Keep format', { exact: true }).click()
    const preserved = await exportModel()
    expect(preserved.data).toEqual(first.data)
    expect(preserved.json.extensionsRequired).toContain('KHR_texture_basisu')
    await page.getByLabel('Bake material tints into base-color textures').check()
    const changed = await exportModel()
    expect(changed.image.mimeType).toBe('image/ktx2')
    expect(changed.data).not.toEqual(first.data)
    expect(changed.data[changed.data.readUInt32LE(48) + 12]).toBe(colorModel)
    await page.getByLabel('Texture encoding', { exact: true }).click()
    const raster = mode === 'ETC1S' ? 'JPEG' : 'PNG'
    await page.getByText(raster, { exact: true }).click()
    const roundtrip = await exportModel()
    expect(roundtrip.image.mimeType).toBe('image/' + raster.toLowerCase())
    const [top, bottom] = await page.evaluate(async url => {
      const bitmap = await createImageBitmap(await (await fetch(url)).blob())
      const ctx = new OffscreenCanvas(16, 16).getContext('2d')!
      ctx.drawImage(bitmap, 0, 0)
      return [2, 12].map(y => [...ctx.getImageData(2, y, 1, 1).data])
    }, 'data:' + roundtrip.image.mimeType + ';base64,' + roundtrip.data.toString('base64'))
    expect(top[0] - top[2]).toBeGreaterThan(120)
    expect(bottom[2] - bottom[0]).toBeGreaterThan(120)
  })
}

test('xatlas splits cube seams, preserves skin, morph and color attributes, and rebakes the base color', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Model Optimizer', exact: true }).click()
  const positions = new Float32Array([0,0,0, 1,0,0, 1,1,0, 0,1,0, 0,0,1, 1,0,1, 1,1,1, 0,1,1])
  const indices = new Uint16Array([0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,3,7,6,3,6,2,0,4,7,0,7,3,1,2,6,1,6,5])
  const uvs = new Float32Array([0.1,0, 0.9,0, 0.9,1, 0.1,1, 0.1,0, 0.9,0, 0.9,1, 0.1,1])
  const colors = Uint8Array.from({ length: 32 }, (_, i) => i % 4 === 3 ? 255 : i * 3)
  const morphs = Float32Array.from(positions, (_, i) => (i % 3 === 0 ? i / 128 : 0))
  const joints = Uint8Array.from({ length: 32 }, (_, i) => i % 4 === 0 ? (i / 4) % 2 : 0)
  const weights = Uint8Array.from({ length: 32 }, (_, i) => i % 4 === 0 ? 255 : 0)
  const arrays = [positions, uvs, colors, morphs, indices, joints, weights]
  let offset = 0
  const bufferViews = arrays.map(a => {
    const start = offset
    offset += a.byteLength
    return { buffer: 0, byteOffset: start, byteLength: a.byteLength }
  })
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 16
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#f00'; ctx.fillRect(0, 0, 8, 16)
    ctx.fillStyle = '#00f'; ctx.fillRect(8, 0, 8, 16)
    return canvas.toDataURL()
  })
  const model = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 1] }], nodes: [{ mesh: 0, skin: 0 }, { children: [2] }, {}], skins: [{ joints: [1, 2] }],
    meshes: [{ weights: [0.25], primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1, COLOR_0: 2, JOINTS_0: 5, WEIGHTS_0: 6 }, targets: [{ POSITION: 3 }], indices: 4, material: 0 }] }],
    materials: [{ name: 'Paint', emissiveTexture: { index: 0 }, pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }], images: [{ uri: image }], bufferViews,
    buffers: [{ byteLength: offset, uri: 'cube.bin' }],
    accessors: [
      { bufferView: 0, type: 'VEC3', componentType: 5126, count: 8, min: [0,0,0], max: [1,1,1] },
      { bufferView: 1, type: 'VEC2', componentType: 5126, count: 8 },
      { bufferView: 2, type: 'VEC4', componentType: 5121, normalized: true, count: 8 },
      { bufferView: 3, type: 'VEC3', componentType: 5126, count: 8, min: [0,0,0], max: [21/128,0,0] },
      { bufferView: 4, type: 'SCALAR', componentType: 5123, count: indices.length },
      { bufferView: 5, type: 'VEC4', componentType: 5121, count: 8 },
      { bufferView: 6, type: 'VEC4', componentType: 5121, normalized: true, count: 8 },
    ],
  }
  const input = page.locator('input[type=file]:not([webkitdirectory])')
  await input.setInputFiles([
    { name: 'cube.gltf', mimeType: 'model/gltf+json', buffer: Buffer.from(JSON.stringify(model)) },
    { name: 'cube.bin', mimeType: 'application/octet-stream', buffer: Buffer.concat(arrays.map(a => Buffer.from(a.buffer))) },
  ])
  await page.getByRole('slider').focus()
  await page.keyboard.press('End')
  await page.getByLabel('UV chart atlas', { exact: true }).click()
  await page.getByText('128 × 128', { exact: true }).click()
  await page.getByRole('button', { name: 'Optimize model' }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download GLB' }).click()
  const bytes = await readFile((await (await pending).path())!)
  const end = 20 + bytes.readUInt32LE(12)
  const json = JSON.parse(bytes.toString('utf8', 20, end))
  const bin = bytes.subarray(end + 8)
  const mesh = json.meshes[0], prim = mesh.primitives[0], attr = prim.attributes
  expect(mesh.weights).toEqual([0.25])
  const mat = json.materials[prim.material]
  expect(mat.pbrMetallicRoughness.baseColorTexture.texCoord).toBe(1)
  expect(mat.emissiveTexture.texCoord ?? 0).toBe(0)
  function elements(index: number, width: number) {
    const acc = json.accessors[index], view = json.bufferViews[acc.bufferView]
    const size = acc.componentType === 5126 ? 4 : acc.componentType === 5123 ? 2 : 1
    return Array.from({ length: acc.count }, (_, i) => Array.from({ length: width }, (_, j) => {
      const p = (view.byteOffset ?? 0) + (acc.byteOffset ?? 0) + i * (view.byteStride ?? width * size) + j * size
      return size === 4 ? bin.readFloatLE(p) : size === 2 ? bin.readUInt16LE(p) : bin[p]
    }))
  }
  const pos = elements(attr.POSITION, 3), uv = elements(attr.TEXCOORD_1, 2), old = elements(attr.TEXCOORD_0, 2)
  const color = elements(attr.COLOR_0, 4), morph = elements(prim.targets[0].POSITION, 3)
  const exportedJoints = elements(attr.JOINTS_0, 4), exportedWeights = elements(attr.WEIGHTS_0, 4)
  expect(json.skins[json.nodes.find((node: { mesh?: number }) => node.mesh === 0).skin].joints.length).toBe(2)
  expect(json.accessors[attr.WEIGHTS_0].normalized).toBe(true)
  expect(json.accessors[attr.COLOR_0].normalized).toBe(true)
  expect(pos.length).toBeGreaterThan(8)
  const originalIndex = pos.map(p => Array.from({ length: 8 }, (_, i) => Array.from(positions.slice(i * 3, i * 3 + 3))).findIndex(v => v.every((x, j) => x === p[j])))
  for (const [i, j] of originalIndex.entries()) {
    expect(j).toBeGreaterThanOrEqual(0)
    expect(morph[i]).toEqual(Array.from(morphs.slice(j * 3, j * 3 + 3)))
    expect(exportedJoints[i]).toEqual(Array.from(joints.slice(j * 4, j * 4 + 4)))
    expect(exportedWeights[i]).toEqual(Array.from(weights.slice(j * 4, j * 4 + 4)))
    expect(color[i]).toEqual(Array.from(colors.slice(j * 4, j * 4 + 4)))
    expect(old[i]).toEqual(Array.from(uvs.slice(j * 2, j * 2 + 2)))
  }
  const idx = elements(prim.indices, 1).flat()
  expect(idx.map(i => originalIndex[i])).toEqual(Array.from(indices))
  expect(uv.every(pair => pair.every(x => x >= 0 && x <= 1))).toBe(true)
  expect(originalIndex.some((v, i) => originalIndex.some((w, j) => v === w && Math.hypot(uv[i][0] - uv[j][0], uv[i][1] - uv[j][1]) > 0.1))).toBe(true)
  const samples = Array.from({ length: 12 }, (_, i) => {
    const tri = idx.slice(i * 3, i * 3 + 3)
    return { x: tri.reduce((v, j) => v + uv[j][0] / 3, 0), y: tri.reduce((v, j) => v + uv[j][1] / 3, 0),
      red: tri.reduce((v, j) => v + old[j][0] / 3, 0) < 0.5 }
  })
  const tex = json.textures[mat.pbrMetallicRoughness.baseColorTexture.index]
  const view = json.bufferViews[json.images[tex.source].bufferView]
  const png = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)
  const pixels = await page.evaluate(async ({ base64, points }) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + base64)).blob())
    const ctx = new OffscreenCanvas(128, 128).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return points.map(p => Array.from(ctx.getImageData(Math.floor(p.x * 128), Math.floor(p.y * 128), 1, 1).data))
  }, { base64: png.toString('base64'), points: samples })
  pixels.forEach((p, i) => expect(p).toEqual(samples[i].red ? [255,0,0,255] : [0,0,255,255]))
  await input.setInputFiles({ name: 'charted.glb', mimeType: 'model/gltf-binary', buffer: bytes })
  await expect(page.getByText('charted', { exact: true })).toBeVisible()
})
