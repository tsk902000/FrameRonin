import { expect, test } from '@playwright/test'
import { Document, NodeIO } from '@gltf-transform/core'
import { KHRTextureTransform } from '@gltf-transform/extensions'
import { readFile } from 'node:fs/promises'

const io = new NodeIO().registerExtensions([KHRTextureTransform])
async function fixture(blockRotation: boolean) {
  const doc = new Document(),
    buffer = doc.createBuffer()
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  for (let i = 0; i < 3; i++) {
    const angle = i === 0 ? Math.PI / 6 : 0
    const size = i === 0 ? 0.2 : 0.025
    const center = i === 0 ? [0.3, 0.3] : blockRotation ? [0.485, 0.485] : [0.85, 0.85]
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      positions.push(x * (i === 2 ? 4 : 1) + 10 * i, y, 0)
      uv.push(
        center[0] + size * (x * Math.cos(angle) - y * Math.sin(angle)),
        center[1] + size * (x * Math.sin(angle) + y * Math.cos(angle)),
      )
    }
    indices.push(...[0, 1, 2, 0, 2, 3].map((k) => k + 4 * i))
  }
  const attrs = (type: 'VEC2' | 'VEC3' | 'VEC4', data: Float32Array | Uint8Array) =>
    doc.createAccessor().setBuffer(buffer).setType(type).setArray(data)
  const primitive = doc
    .createPrimitive()
    .setAttribute('POSITION', attrs('VEC3', new Float32Array(positions)))
    .setAttribute('TEXCOORD_0', attrs('VEC2', new Float32Array(uv.length).fill(0.125)))
    .setAttribute('TEXCOORD_1', attrs('VEC2', new Float32Array(uv)))
    .setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(new Uint16Array(indices)))
    .setAttribute('JOINTS_0', attrs('VEC4', new Uint8Array(48)))
    .setAttribute(
      'WEIGHTS_0',
      attrs(
        'VEC4',
        Float32Array.from({ length: 48 }, (_, i) => +(i % 4 === 0)),
      ),
    )
    .addTarget(
      doc
        .createPrimitiveTarget()
        .setAttribute('POSITION', attrs('VEC3', new Float32Array(positions).fill(0.01))),
    )
  const texture = doc
    .createTexture()
    .setMimeType('image/png')
    .setImage(
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXkAAAAASUVORK5CYII=',
        'base64',
      ),
    )
  const material = doc.createMaterial().setBaseColorTexture(texture)
  material
    .getBaseColorTextureInfo()!
    .setExtension(
      'KHR_texture_transform',
      doc.createExtension(KHRTextureTransform).createTransform().setTexCoord(1),
    )
  primitive.setMaterial(material)
  const joint = doc.createNode()
  doc
    .createScene()
    .addChild(joint)
    .addChild(
      doc
        .createNode()
        .setSkin(doc.createSkin().addJoint(joint))
        .setMesh(doc.createMesh().addPrimitive(primitive)),
    )
  return { bytes: Buffer.from(await io.writeBinary(doc)), uv }
}

for (const blocked of [false, true])
  test(
    'UV island export ' + (blocked ? 'rejects new overlap' : 'aligns only tilted island'),
    async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
      await page.goto('/')
      await page.locator('.migration-notice-secondary').click()
      await page.getByRole('button', { name: 'HD-2D Model Optimizer', exact: true }).click()
      const { bytes, uv } = await fixture(blocked)
      const file = page.locator('input[type=file]:not([webkitdirectory])').first()
      await file.setInputFiles({ name: 'islands.glb', mimeType: 'model/gltf-binary', buffer: bytes })
      const panel = page.getByRole('region', { name: 'UV islands' })
      await expect(panel).toContainText(
        '3 UV islands · 1 tilted islands · 2 distorted faces · 0 collapsed faces · 2 overlapping face pairs',
      )
      await page.getByRole('slider').first().focus()
      await page.keyboard.press('End')
      await panel.getByRole('checkbox').check()
      await page.getByRole('button', { name: 'Optimize model' }).click()
      await expect(panel).toContainText(blocked ? '0 aligned · 1 blocked' : '1 aligned · 0 blocked')
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Download GLB' }).click()
      const result = await readFile((await (await download).path())!)
      const doc = await io.readBinary(result)
      const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0]
      for (let i = 0; i < 12; i++) {
        const expected =
          !blocked && i < 4
            ? [
                [0.1, 0.1],
                [0.5, 0.1],
                [0.5, 0.5],
                [0.1, 0.5],
              ][i]
            : uv.slice(2 * i, 2 * i + 2)
        const actual = prim.getAttribute('TEXCOORD_1')!.getElement(i, [])
        actual.forEach((n, k) => expect(n).toBeCloseTo(expected[k], 5))
        expect(prim.getAttribute('TEXCOORD_0')!.getElement(i, [])).toEqual([0.125, 0.125])
        expect(prim.getAttribute('WEIGHTS_0')!.getElement(i, [])).toEqual([1, 0, 0, 0])
        expect(prim.listTargets()[0].getAttribute('POSITION')!.getElement(i, [])[0]).toBeCloseTo(0.01)
      }
      await file.setInputFiles({ name: 'reopened.glb', mimeType: 'model/gltf-binary', buffer: result })
      await expect(page.getByText('reopened', { exact: true })).toBeVisible()
      await expect(panel).toContainText(blocked ? '1 tilted islands' : '0 tilted islands')
    },
  )

test('dense overlapping triangles report a partial scan', async ({ page }) => {
  const doc = new Document(),
    buffer = doc.createBuffer()
  const fixtureDoc = await io.readBinary((await fixture(false)).bytes)
  const source = fixtureDoc.getRoot().listMeshes()[0].listPrimitives()[0]
  const prim = doc.createPrimitive()
  for (const semantic of ['POSITION', 'TEXCOORD_0']) {
    const attr = source.getAttribute(semantic === 'POSITION' ? semantic : 'TEXCOORD_1')!
    prim.setAttribute(
      semantic,
      doc.createAccessor().setBuffer(buffer).setType(attr.getType()).setArray(attr.getArray()!.slice()),
    )
  }
  prim.setIndices(
    doc
      .createAccessor()
      .setBuffer(buffer)
      .setType('SCALAR')
      .setArray(Uint16Array.from({ length: 1800 }, (_, i) => i % 3)),
  )
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)))
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Model Optimizer', exact: true }).click()
  await page
    .locator('input[type=file]:not([webkitdirectory])')
    .first()
    .setInputFiles({
      name: 'overlapping.glb',
      mimeType: 'model/gltf-binary',
      buffer: Buffer.from(await io.writeBinary(doc)),
    })
  await expect(page.getByRole('region', { name: 'UV islands' })).toContainText(
    '150000 overlapping face pairs · Partial scan',
  )
})
test('straightening exports connected horizontal and vertical edges and reports density', async ({
  page,
}) => {
  const { bytes } = await fixture(false)
  const fixtureDoc = await io.readBinary(bytes)
  const uv = fixtureDoc.getRoot().listMeshes()[0].listPrimitives()[0].getAttribute('TEXCOORD_1')!
  for (const [i, p] of [
    [0.1, 0.1],
    [0.5, 0.12],
    [0.51, 0.52],
    [0.11, 0.5],
  ].entries())
    uv.setElement(i, p)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'HD-2D Model Optimizer', exact: true }).click()
  const file = page.locator('input[type=file]:not([webkitdirectory])').first()
  await file.setInputFiles({
    name: 'skew.glb',
    mimeType: 'model/gltf-binary',
    buffer: Buffer.from(await io.writeBinary(fixtureDoc)),
  })
  const panel = page.getByRole('region', { name: 'UV islands' })
  await expect(panel).toContainText('0.0125 – 0.200 texels per mesh unit')
  await page.getByRole('slider').first().focus()
  await page.keyboard.press('End')
  await panel.getByLabel('Straighten near-axis edges').click()
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: /^5°$/ })
    .click()
  await page.getByRole('button', { name: 'Optimize model' }).click()
  await expect(panel).toContainText('1 islands straightened')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download GLB' }).click()
  const result = await readFile((await (await download).path())!)
  const exported = await io.readBinary(result)
  const adjusted = exported.getRoot().listMeshes()[0].listPrimitives()[0].getAttribute('TEXCOORD_1')!
  const expected = [
    [0.105, 0.11],
    [0.505, 0.11],
    [0.505, 0.51],
    [0.105, 0.51],
  ]
  for (let i = 0; i < 12; i++)
    adjusted
      .getElement(i, [])
      .forEach((v, k) => expect(v).toBeCloseTo((expected[i] ?? uv.getElement(i, []))[k], 6))
  await file.setInputFiles({ name: 'reopened.glb', mimeType: 'model/gltf-binary', buffer: result })
  await expect(page.getByText('reopened', { exact: true })).toBeVisible()
  await expect(panel).toContainText('0.0125 – 0.200 texels per mesh unit')
})

for (const thin of [false, true])
  test(
    'density packing ' +
      (thin ? 'rejects collapsing a snapped face' : 'rebakes to a separate texel-aligned channel'),
    async ({ page }) => {
      const { bytes } = await fixture(false)
      const fixtureDoc = await io.readBinary(bytes)
      const prim = fixtureDoc.getRoot().listMeshes()[0].listPrimitives()[0]
      if (thin) {
        const attr = prim.getAttribute('TEXCOORD_1')!
        for (const [i, v] of [
          [0.1, 0.1],
          [0.8, 0.1],
          [0.8, 0.10001],
          [0.1, 0.10001],
        ].entries())
          attr.setElement(4 + i, v)
      }
      const image = await page.evaluate(() => {
        const canvas = document.createElement('canvas')
        canvas.width = 4
        canvas.height = 4
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = 'red'
        ctx.fillRect(0, 0, 4, 4)
        ctx.fillStyle = 'blue'
        ctx.fillRect(2, 2, 2, 2)
        return canvas.toDataURL().split(',')[1]
      })
      prim.getMaterial()!.getBaseColorTexture()!.setImage(Buffer.from(image, 'base64'))
      await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
      await page.goto('/')
      await page.locator('.migration-notice-secondary').click()
      await page.getByRole('button', { name: 'HD-2D Model Optimizer', exact: true }).click()
      const file = page.locator('input[type=file]:not([webkitdirectory])').first()
      await file.setInputFiles({
        name: 'pack.glb',
        mimeType: 'model/gltf-binary',
        buffer: Buffer.from(await io.writeBinary(fixtureDoc)),
      })
      await page.getByRole('slider').first().focus()
      await page.keyboard.press('End')
      await page.getByLabel('UV chart atlas').click()
      await page
        .locator('.ant-select-dropdown:visible .ant-select-item-option')
        .filter({ hasText: '128' })
        .click()
      await page.getByLabel('Pack existing islands at uniform density').check()
      await page.getByLabel('Snap packed UVs to whole texels').check()
      await page.getByRole('button', { name: 'Optimize model' }).click()
      if (thin) {
        await expect(page.getByRole('alert')).toContainText('collapse or flip')
        await expect(page.getByRole('button', { name: 'Download GLB' })).toHaveCount(0)
        await page.getByLabel('Snap packed UVs to whole texels').uncheck()
        await page.getByRole('button', { name: 'Optimize model' }).click()
        await expect(page.getByRole('button', { name: 'Download GLB' })).toBeVisible()
        return
      }
      const download = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Download GLB' }).click()
      const result = await readFile((await (await download).path())!)
      const exported = await io.readBinary(result),
        target = exported.getRoot().listMeshes()[0].listPrimitives()[0]
      const info = target.getMaterial()!.getBaseColorTextureInfo()!
      expect(info.getTexCoord()).toBe(2)
      const uv = target.getAttribute('TEXCOORD_2')!
      const ids = target.getIndices()!
      const density: number[] = [],
        colors: number[][] = []
      for (let f = 0; f < 6; f++) {
        const pt = [0, 1, 2].map((k) => uv.getElement(ids.getScalar(3 * f + k), []))
        const [a, b, c] = pt
        for (const [u, v] of pt) expect([u * 128, v * 128].every(Number.isInteger)).toBe(true)
        const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
        density.push(128 * Math.sqrt(area / (f < 4 ? 4 : 16)))
        colors.push([0, 1].map((k) => Math.floor((128 * (a[k] + b[k] + c[k])) / 3)))
        for (let k = 0; k < 3; k++) {
          const original = prim.getIndices()!.getScalar(3 * f + k),
            i = ids.getScalar(3 * f + k)
          for (const semantic of ['TEXCOORD_0', 'TEXCOORD_1', 'JOINTS_0', 'WEIGHTS_0'])
            expect(target.getAttribute(semantic)!.getElement(i, [])).toEqual(
              prim.getAttribute(semantic)!.getElement(original, []),
            )
          expect(target.listTargets()[0].getAttribute('POSITION')!.getElement(i, [])).toEqual(
            prim.listTargets()[0].getAttribute('POSITION')!.getElement(original, []),
          )
        }
      }
      expect(Math.max(...density) / Math.min(...density)).toBeLessThan(1.05)
      const png = target.getMaterial()!.getBaseColorTexture()!.getImage()!
      const pixels = await page.evaluate(
        async ({ png, points }) => {
          const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob())
          const ctx = new OffscreenCanvas(128, 128).getContext('2d')!
          ctx.drawImage(bitmap, 0, 0)
          bitmap.close()
          return points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data])
        },
        { png: Buffer.from(png).toString('base64'), points: colors },
      )
      expect(pixels).toEqual([[255, 0, 0, 255], [255, 0, 0, 255], ...Array(4).fill([0, 0, 255, 255])])
      await file.setInputFiles({ name: 'repacked.glb', mimeType: 'model/gltf-binary', buffer: result })
      await expect(page.getByText('repacked', { exact: true })).toBeVisible()
      await expect(page.getByRole('region', { name: 'UV islands' })).toContainText('0 overlapping face pairs')
    },
  )
