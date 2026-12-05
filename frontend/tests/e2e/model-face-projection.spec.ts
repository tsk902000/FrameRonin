import { expect, test } from '@playwright/test'
import { Document, NodeIO } from '@gltf-transform/core'
import { KHRTextureTransform } from '@gltf-transform/extensions'
import { readFile } from 'node:fs/promises'

test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl'] } })
test.describe('manual face projection', () => {

  for (const method of ['Planar', 'Box', 'Cylindrical', 'Generate missing UVs']) test(method + ' projects a picked triangle and preserves its neighbor', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
    await page.goto('/')
    await page.locator('.migration-notice-secondary').click()
    await page.getByRole('button', { name: 'HD-2D Model Optimizer', exact: true }).click()
    const pos = new Float32Array([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0])
    const uv = new Float32Array(8).fill(0.125)
    const idx = new Uint16Array([0,1,2,0,2,3])
    const missing = method === 'Generate missing UVs'
    const override = method === 'Box' || missing
    const joints = new Uint8Array(16)
    const weights = Uint8Array.from({length:16}, (_, i) => i % 4 === 0 ? 255 : 0)
    const morph = Float32Array.from(pos, (_, i) => (i + 1) / 64)
    const bin = Buffer.concat([pos, uv, idx, joints, weights, morph].map(a => Buffer.from(a.buffer)))
    const image = await page.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 8; c.height = 8
      const ctx = c.getContext('2d')!
      ctx.fillStyle = 'blue'; ctx.fillRect(0, 0, 8, 8)
      ctx.fillStyle = 'red'; ctx.fillRect(0, 0, 2, 2)
      return c.toDataURL()
    })
    const model = { asset: {version:'2.0'}, scene:0, scenes:[{nodes:[0,1]}], nodes:[{mesh:0, skin:0},{}], skins:[{joints:[1]}], extensionsUsed:override ? ['KHR_texture_transform'] : [],
      meshes:[{primitives:[{attributes:{POSITION:0,...(missing ? {} : {TEXCOORD_0:1}), ...(override && !missing ? {TEXCOORD_1:1} : {}), JOINTS_0:3, WEIGHTS_0:4}, targets:[{POSITION:5}], indices:2, material:0}]}],
      materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0,...(override ? {extensions:{KHR_texture_transform:{texCoord:1}}} : {})},metallicFactor:0}}], textures:[{source:0}], images:[{uri:image}],
      buffers:[{byteLength:bin.length, uri:'quad.bin'}], bufferViews:[{buffer:0,byteLength:48},{buffer:0,byteOffset:48,byteLength:32},{buffer:0,byteOffset:80,byteLength:12},{buffer:0,byteOffset:92,byteLength:16},{buffer:0,byteOffset:108,byteLength:16},{buffer:0,byteOffset:124,byteLength:48}],
      accessors:[{bufferView:0,componentType:5126,count:4,type:'VEC3',min:[-1,-1,0],max:[1,1,0]}, {bufferView:1,componentType:5126,count:4,type:'VEC2'}, {bufferView:2,componentType:5123,count:6,type:'SCALAR'}, {bufferView:3,componentType:5121,count:4,type:'VEC4'}, {bufferView:4,componentType:5121,normalized:true,count:4,type:'VEC4'}, {bufferView:5,componentType:5126,count:4,type:'VEC3',min:[1/64,2/64,3/64],max:[10/64,11/64,12/64]}] }
    const input = page.locator('input[type=file]:not([webkitdirectory])')
    await input.setInputFiles([{name:'quad.gltf',mimeType:'model/gltf+json',buffer:Buffer.from(JSON.stringify(model))},{name:'quad.bin',mimeType:'application/octet-stream',buffer:bin}])
    await page.getByRole('slider').focus()
    await page.keyboard.press('End')
    if (missing) await page.getByLabel('Generate missing planar UV coordinates').check()
    await page.getByLabel('Select faces').check()
    const canvas = page.getByLabel('Model preview', {exact:true}).locator('canvas')
    const box = await canvas.boundingBox()
    const point = {x: box!.width / 2 + 14, y: box!.height / 2}
    await expect(async () => {
      await canvas.click({position:point})
      await expect(page.getByText('1 selected faces')).toBeVisible({timeout:300})
    }).toPass()
    await page.getByLabel('UV projection method').click()
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:missing ? 'Planar' : method}).click()
    if(method !== 'Box'){
      await page.getByLabel('UV projection axis').click()
      await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({hasText:/^Z$/}).click()
    }
    const queue = page.getByRole('button',{name:'Queue UV projection'})
    await queue.click()
    await page.getByRole('button',{name:'Undo projection'}).click()
    await expect(page.getByText('1 queued projections')).toHaveCount(0)
    await queue.click()
    await page.getByRole('button',{name:'Optimize model'}).click()
    const pending = page.waitForEvent('download')
    await page.getByRole('button',{name:'Download GLB'}).click()
    const bytes = await readFile((await (await pending).path())!)
    const end = 20 + bytes.readUInt32LE(12)
    const json = JSON.parse(bytes.toString('utf8',20,end))
    const data = bytes.subarray(end+8)
    const prim = json.meshes[0].primitives[0]
    const acc = json.accessors[override ? prim.attributes.TEXCOORD_1 : prim.attributes.TEXCOORD_0], view = json.bufferViews[acc.bufferView]
    const coord = (i:number,j:number) => data.readFloatLE((view.byteOffset ?? 0)+(acc.byteOffset ?? 0)+i*(view.byteStride ?? 8)+j*4)
    const ia = json.accessors[prim.indices], iv = json.bufferViews[ia.bufferView]
    const ids = Array.from({length:6},(_,i)=>data.readUInt16LE((iv.byteOffset ?? 0)+(ia.byteOffset ?? 0)+2*i))
    const pairs = ids.map(i=>[coord(i,0),coord(i,1)])
    const doc = await new NodeIO().registerExtensions([KHRTextureTransform]).readBinary(bytes)
    const mesh = doc.getRoot().listMeshes()[0].listPrimitives()[0]
    const positions = mesh.getAttribute('POSITION')!
    for (const i of ids) {
      const p = positions.getElement(i, [])
      const original = [0,1,2,3].find(j => p.every((v,k) => v === pos[3*j+k]))!
      expect(mesh.listTargets()[0].getAttribute('POSITION')!.getElement(i, [])).toEqual([...morph.slice(3*original, 3*original+3)])
      expect(mesh.getAttribute('WEIGHTS_0')!.getElement(i, [])).toEqual([1,0,0,0])
      if (override) {
        const fallback = missing ? [(p[0]+1)/2, (1-p[1])/2] : [0.125,0.125]
        expect(mesh.getAttribute('TEXCOORD_0')!.getElement(i, [])).toEqual(fallback)
      }
    }
    if (missing) {
      // The selected face uses manual Z projection. Its neighbor retains the generated, flipped V.
      const flipped = ids.map((i,j) => {
        const [x, y] = positions.getElement(i, [])
        expect(pairs[j][0]).toBe((x+1)/2)
        return pairs[j][1] === (1-y)/2
      })
      expect(flipped.filter(Boolean)).toHaveLength(3)
    } else {
      expect(pairs.filter(pair=>pair.every(v=>v===0.125))).toHaveLength(3)
      expect(new Set(pairs.flat()).size).toBeGreaterThanOrEqual(3)
    }
    const imageView = json.bufferViews[json.images[0].bufferView]
    const pixels = await page.evaluate(async ({base64, pairs})=>{
      const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,'+base64)).blob())
      const ctx = new OffscreenCanvas(8,8).getContext('2d')!
      ctx.drawImage(bitmap,0,0)
      return [0,3].map(i=>{
        const center = [0,1].map(k=>pairs.slice(i,i+3).reduce((sum,p)=>sum+p[k]/3,0))
        return Array.from(ctx.getImageData(...center.map(v=>Math.floor((v%1)*8)) as [number,number],1,1).data)
      })
    },{base64:data.subarray(imageView.byteOffset ?? 0,(imageView.byteOffset ?? 0)+imageView.byteLength).toString('base64'),pairs})
    if (!missing) expect(pixels).toContainEqual([255,0,0,255])
    expect(pixels).toContainEqual([0,0,255,255])
    await input.setInputFiles({name:'projected.glb',mimeType:'model/gltf-binary',buffer:bytes})
    await expect(page.getByText('projected',{exact:true})).toBeVisible()
  })
})
test('selectively repairs mixed UVs and projects a wireframe-picked face after reimport', async ({page}) => {
  test.slow()
  await page.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'HD-2D Model Optimizer',exact:true}).click()
  const image = await page.evaluate(()=>{
    const c=document.createElement('canvas')
    c.width=c.height=8
    const ctx=c.getContext('2d')!
    ctx.fillStyle='blue'; ctx.fillRect(0,0,8,8)
    ctx.fillStyle='red'; ctx.fillRect(0,0,2,2)
    return c.toDataURL().split(',')[1]
  })
  const doc = new Document()
  doc.createBuffer()
  const positions = new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0])
  const pos = doc.createAccessor().setType('VEC3').setArray(positions)
  const idx = doc.createAccessor().setType('SCALAR').setArray(new Uint16Array([0,1,2,0,2,3]))
  const goodUV = new Float32Array([0,0,0.2,0,0.2,0.2,0,0])
  const uv = doc.createAccessor().setType('VEC2').setArray(goodUV)
  const deltas = Float32Array.from(positions, (_,i)=>i/64)
  const morph = doc.createAccessor().setType('VEC3').setArray(deltas)
  const joint = doc.createNode('joint')
  const joints = doc.createAccessor().setType('VEC4').setArray(new Uint8Array(16))
  const weights = doc.createAccessor().setType('VEC4').setNormalized(true).setArray(Uint8Array.from({length:16},(_,i)=>i%4===0?255:0))
  const texture=doc.createTexture().setImage(new Uint8Array(Buffer.from(image,'base64'))).setMimeType('image/png')
  const scene = doc.createScene().addChild(joint)
  for (const name of ['Mixed','Missing']) {
    const prim = doc.createPrimitive().setAttribute('POSITION',pos).setIndices(idx)
      .setMaterial(doc.createMaterial(name).setBaseColorTexture(texture)).setAttribute('JOINTS_0',joints).setAttribute('WEIGHTS_0',weights)
      .addTarget(doc.createPrimitiveTarget().setAttribute('POSITION',morph))
    if(name==='Mixed') prim.setAttribute('TEXCOORD_0',uv)
    scene.addChild(doc.createNode().setMesh(doc.createMesh(name).addPrimitive(prim)).setSkin(doc.createSkin().addJoint(joint)))
  }
  const io=new NodeIO()
  const input=page.locator('input[type=file]:not([webkitdirectory])')
  await input.setInputFiles({name:'mixed.glb',mimeType:'model/gltf-binary',buffer:Buffer.from(await io.writeBinary(doc))})
  await page.getByRole('slider').focus(); await page.keyboard.press('End')
  await page.getByLabel('Repair missing or collapsed triangle UVs').check()
  async function save(expected:number) {
    await page.getByRole('button',{name:'Optimize model'}).click()
    await expect(page.getByText(`Repaired ${expected} faces · 0 zero-area faces skipped`)).toBeVisible()
    const pending=page.waitForEvent('download')
    await page.getByRole('button',{name:'Download GLB'}).click()
    return readFile((await (await pending).path())!)
  }
  async function check(bytes:Buffer, manual:boolean, atlas=false) {
    const exported=await io.readBinary(bytes)
    for(const mesh of exported.getRoot().listMeshes()) {
      const prim=mesh.listPrimitives()[0]
      expect(prim.getMaterial()!.getName()).toBe(mesh.getName())
      const ids=Array.from(prim.getIndices()!.getArray()!)
      const xy=ids.map((i,corner)=>{
        const src=idx.getScalar(corner)
        expect(prim.getAttribute('POSITION')!.getElement(i,[])).toEqual(pos.getElement(src,[]))
        expect(prim.getAttribute('WEIGHTS_0')!.getElement(i,[])).toEqual([1,0,0,0])
        expect(prim.listTargets()[0].getAttribute('POSITION')!.getElement(i,[])).toEqual(morph.getElement(src,[]))
        return prim.getAttribute('TEXCOORD_0')!.getElement(i,[])
      })
      const expected=ids.map((_,i)=>{
        const src=idx.getScalar(i)
        return mesh.getName()==='Mixed' && i<3 && !manual ? uv.getElement(src,[]) : [(positions[3*src]+1)/2,(positions[3*src+1]+1)/2]
      })
      expect(xy).toEqual(expected)
      const channel = prim.getMaterial()!.getBaseColorTextureInfo()!.getTexCoord()
      expect(channel).toBe(atlas ? 1 : 0)
      const sampled = ids.map(i=>prim.getAttribute('TEXCOORD_'+channel)!.getElement(i,[]))
      const pixels=await page.evaluate(async({img,xy})=>{
        const bitmap=await createImageBitmap(await(await fetch('data:image/png;base64,'+img)).blob())
        const ctx=new OffscreenCanvas(bitmap.width,bitmap.height).getContext('2d')!
        ctx.drawImage(bitmap,0,0)
        return [0,3].map(i=>{
          const [x,y]=[0,1].map(k=>Math.floor(xy.slice(i,i+3).reduce((s,p)=>s+p[k]/3,0)*(k ? bitmap.height : bitmap.width)))
          return Array.from(ctx.getImageData(x,y,1,1).data)
        })
      },{img:Buffer.from(prim.getMaterial()!.getBaseColorTexture()!.getImage()!).toString('base64'),xy:sampled})
      expect(pixels).toEqual([mesh.getName()==='Mixed'&&!manual ? [255,0,0,255] : [0,0,255,255],[0,0,255,255]])
    }
  }
  const repaired=await save(3)
  await check(repaired,false)
  await input.setInputFiles({name:'repaired.glb',mimeType:'model/gltf-binary',buffer:repaired})
  await expect(page.getByText('repaired',{exact:true})).toBeVisible()
  await page.getByLabel('Select faces').check()
  await page.getByText('UV wireframe',{exact:true}).click()
  const canvas=page.locator('canvas[aria-label="UV wireframe"]')
  const click = () => canvas.click({position:{x:56,y:23}})
  await click()
  await expect(page.getByText('1 selected faces')).toBeVisible()
  await click()
  await expect(page.getByText('0 selected faces')).toBeVisible()
  await click()
  await page.getByRole('button',{name:'Queue UV projection'}).click()
  const edited=await save(0)
  await check(edited,true)
  await input.setInputFiles({name:'picked.glb',mimeType:'model/gltf-binary',buffer:edited})
  await expect(page.getByText('picked',{exact:true})).toBeVisible()
  await input.setInputFiles({name:'atlas-input.glb',mimeType:'model/gltf-binary',buffer:Buffer.from(await io.writeBinary(doc))})
  await expect(page.getByText('atlas-input',{exact:true})).toBeVisible()
  await page.getByLabel('UV chart atlas',{exact:true}).click()
  await page.getByText('128 × 128',{exact:true}).click()
  await check(await save(3),false,true)
})
