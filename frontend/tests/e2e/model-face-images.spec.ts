import { expect, test } from '@playwright/test'
import { Document, NodeIO } from '@gltf-transform/core'
import { KHRMaterialsUnlit, KHRTextureTransform } from '@gltf-transform/extensions'
import { readFile } from 'node:fs/promises'

test('selected face image survives export and reimport with its neighbor, skin and morph data', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', {name:'HD-2D Model Optimizer', exact:true}).click()
  const doc = new Document()
  const io = new NodeIO().registerExtensions([KHRMaterialsUnlit, KHRTextureTransform])
  const buf = doc.createBuffer()
  const pos = doc.createAccessor().setBuffer(buf).setType('VEC3').setArray(new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]))
  const uv = doc.createAccessor().setBuffer(buf).setType('VEC2').setArray(new Float32Array([0,0,1,0,1,1,0,1]))
  const pixels = await page.evaluate(() => ['red','blue'].map(color => {
    const c = document.createElement('canvas')
    c.width = c.height = 4
    const ctx = c.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0,0,4,4)
    return c.toDataURL().split(',')[1]
  }))
  const images = pixels.map(data => Buffer.from(data,'base64'))
  const tex = doc.createTexture().setImage(images[0]).setMimeType('image/png')
  const mat = doc.createMaterial('paint').setBaseColorTexture(tex).setDoubleSided(true).setBaseColorFactor([0.5,1,1,1])
  mat.setExtension('KHR_materials_unlit', doc.createExtension(KHRMaterialsUnlit).createUnlit())
  mat.getBaseColorTextureInfo()!.setMinFilter(9728).setExtension('KHR_texture_transform', doc.createExtension(KHRTextureTransform).createTransform().setTexCoord(1))
  const prim = doc.createPrimitive().setMaterial(mat).setAttribute('POSITION',pos).setAttribute('TEXCOORD_0',uv).setAttribute('TEXCOORD_1',uv)
  prim.setIndices(doc.createAccessor().setBuffer(buf).setType('SCALAR').setArray(new Uint16Array([0,1,2,0,2,3])))
  prim.setAttribute('JOINTS_0',doc.createAccessor().setBuffer(buf).setType('VEC4').setArray(new Uint8Array(16)))
  prim.setAttribute('WEIGHTS_0',doc.createAccessor().setBuffer(buf).setType('VEC4').setArray(new Float32Array([1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0])))
  prim.addTarget(doc.createPrimitiveTarget().setAttribute('POSITION',pos))
  const joint = doc.createNode()
  const node = doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)).setSkin(doc.createSkin().addJoint(joint))
  doc.createScene().addChild(node).addChild(joint)
  const input = page.getByLabel('Open GLB or glTF and companion files', {exact:true}).locator('xpath=self::input')
  await input.setInputFiles({name:'input.glb', mimeType:'model/gltf-binary', buffer:Buffer.from(await io.writeBinary(doc))})
  await page.getByRole('slider').first().focus()
  await page.keyboard.press('End')
  await page.getByLabel('Select faces').check()
  await page.getByText('UV wireframe',{exact:true}).click()
  await page.locator('canvas[aria-label="UV wireframe"]').click({position:{x:50,y:250}})
  await expect(page.getByText('1 selected faces')).toBeVisible()
  const upload = page.locator('input[aria-label="Upload image for selected faces"]')
  await upload.setInputFiles({name:'blue.png',mimeType:'image/png',buffer:images[1]})
  await expect(page.getByText(/Queued face images · 1/)).toBeVisible()
  await page.getByRole('button',{name:'Undo image assignment'}).click()
  await page.getByRole('button',{name:'Generate image for selected faces'}).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox').click()
  for (const name of ['Codex','Antigravity','Claude Code'])
    await expect(page.locator('.ant-select-dropdown:visible').getByText(name,{exact:true})).toBeVisible()
  await page.locator('.ant-select-dropdown:visible').getByText('Antigravity',{exact:true}).click()
  await dialog.getByRole('tab',{name:/desktop/i}).click()
  await dialog.locator('input[type=file]').setInputFiles({name:'generated-blue.png',mimeType:'image/png',buffer:images[1]})
  await dialog.getByRole('button',{name:'Use in this tool'}).click()
  await expect(page.getByText(/Queued face images · 1/)).toBeVisible()
  await page.getByRole('button',{name:'Optimize model'}).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button',{name:'Download GLB'}).click()
  const bytes = await readFile((await (await download).path())!)
  const out = await io.readBinary(bytes)
  const parts = out.getRoot().listMeshes()[0].listPrimitives()
  expect(parts).toHaveLength(2)
  expect(out.getRoot().listSkins()[0].listJoints()).toHaveLength(1)
  for (const [i, part] of parts.entries()) {
    const material = part.getMaterial()!
    expect(Buffer.from(material.getBaseColorTexture()!.getImage()!)).toEqual(images[i])
    expect(material.getDoubleSided()).toBe(true)
    expect(material.getBaseColorFactor()).toEqual([0.5,1,1,1])
    expect(material.getExtension('KHR_materials_unlit')).toBeTruthy()
    expect(material.getBaseColorTextureInfo()!.getMinFilter()).toBe(9728)
    expect(material.getBaseColorTextureInfo()!.getExtension('KHR_texture_transform')).toBeTruthy()
    expect(Array.from(part.getIndices()!.getArray()!)).toEqual(i ? [0,2,3] : [0,1,2])
    for (const semantic of prim.listSemantics()) expect(part.getAttribute(semantic)!.getArray()).toEqual(prim.getAttribute(semantic)!.getArray())
    expect(part.listTargets()[0].getAttribute('POSITION')!.getArray()).toEqual(pos.getArray())
  }
  await page.getByLabel('UV chart atlas').click()
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:'128'}).click()
  await page.getByLabel('Pack existing islands at uniform density').check()
  await page.getByRole('button',{name:'Optimize model'}).click()
  const atlasDownload = page.waitForEvent('download')
  await page.getByRole('button',{name:'Download GLB'}).click()
  const packedBytes = await readFile((await (await atlasDownload).path())!)
  const packed = await io.readBinary(packedBytes)
  const packedParts = packed.getRoot().listMeshes()[0].listPrimitives()
  expect(packedParts).toHaveLength(2)
  for (const [i, part] of packedParts.entries()) {
    const originalCorners = i ? [0,2,3] : [0,1,2]
    const indices = part.getIndices()!
    const target = part.listTargets()[0].getAttribute('POSITION')!
    expect(indices.getCount()).toBe(3)
    for (const [corner, source] of originalCorners.entries())
      expect(target.getElement(indices.getScalar(corner), [])).toEqual(pos.getElement(source, []))
  }
  await input.setInputFiles({name:'reimport.glb',mimeType:'model/gltf-binary',buffer:packedBytes})
  await expect(page.getByText('reimport',{exact:true})).toBeVisible()
})
