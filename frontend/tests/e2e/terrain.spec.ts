import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { Document, NodeIO } from '@gltf-transform/core'
import { ensureDefaultScene } from '../../src/lib/gltfScene'
import { generateTerrain, applyBrush, readProject } from '../../src/lib/terrain'

test('every written GLB names a default scene, gathering loose nodes into one when there is none', async () => {
  const io = new NodeIO()
  const named = new Document()
  named.createScene('First').addChild(named.createNode('A'))
  named.createScene('Second')
  expect((await io.writeJSON(ensureDefaultScene(named))).json.scene).toBe(0)
  const loose = new Document()
  const parent = loose.createNode('Parent').addChild(loose.createNode('Child'))
  const json = (await io.writeJSON(ensureDefaultScene(loose))).json
  expect(json.scene).toBe(0)
  expect(json.scenes![0].nodes!.map(i => json.nodes![i].name)).toEqual([parent.getName()])
  const kept = new Document()
  const second = kept.createScene('Kept')
  kept.createScene('Other')
  kept.getRoot().setDefaultScene(second)
  expect(ensureDefaultScene(kept).getRoot().getDefaultScene()).toBe(second)
  expect(ensureDefaultScene(new Document()).getRoot().getDefaultScene()).toBeNull()
})

test('seed, brushes and project validation preserve the normalized grid', () => {
  const field = generateTerrain('Hill',33), original=field.heights.slice()
  expect(generateTerrain('Hill',33).heights).toEqual(original)
  expect(generateTerrain('Other',33).heights).not.toEqual(original)
  const i=16*33+16
  applyBrush(field,16,16,'raise',3,1,0)
  expect(field.heights[i]).toBe(1)
  applyBrush(field,16,16,'lower',3,1,0)
  expect(field.heights[i]).toBe(0)
  applyBrush(field,16,16,'smooth',3,1,0)
  expect(field.heights[i]).toBeGreaterThan(0)
  applyBrush(field,16,16,'flatten',3,1,0.25)
  expect(field.heights[i]).toBe(0.25)
  expect(field.heights[0]).toBe(original[0])
  const p={...field, format:'frameronin-terrain-1', heights:Array.from(field.heights)}
  expect(readProject(JSON.stringify(p))).toEqual(field)
  for(const invalid of [{side:2049},{span:0},{relief:1025},{heights:p.heights.map(()=>2)}]) {
    expect(()=>readProject(JSON.stringify({...p,...invalid}))).toThrow()
  }
})

test('paints, restores a project, imports heightmap and exports a Godot mesh', async ({page})=>{
  await page.addInitScript(()=>localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.getByRole('button',{name:'继续使用'}).click()
  await page.getByText('Terrain Editor',{exact:true}).click()
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  async function getFile(name:string) {
    const pending=page.waitForEvent('download')
    await button(name).click()
    return readFile((await (await pending).path())!)
  }
  await page.getByLabel('Surface palette').selectOption('desert')
  const beforeErosion=JSON.parse((await getFile('Save project')).toString()).heights
  await button('Apply thermal erosion').click()
  expect(JSON.parse((await getFile('Save project')).toString()).heights).not.toEqual(beforeErosion)
  await button('Bake noise layer').click()
  const original=await getFile('Save project')
  const relief=page.getByLabel('Terrain relief')
  await relief.click()
  const edited=await getFile('Save project')
  expect(edited.equals(original)).toBe(false)
  await button('Undo').click()
  expect((await getFile('Save project')).equals(original)).toBe(true)
  await page.getByLabel('Load project').setInputFiles({name:'terrain.json',mimeType:'application/json',buffer:edited})
  expect(JSON.parse((await getFile('Save project')).toString())).toEqual(JSON.parse(edited.toString()))
  await button('3D preview').click()
  await expect(page.getByLabel('Terrain orbit preview')).toBeVisible()
  const doc=await new NodeIO().readBinary(await getFile('Export mesh GLB'))
  expect(doc.getRoot().getDefaultScene()?.getName()).toBe('Terrain')
  const p=doc.getRoot().listMeshes()[0].listPrimitives()[0]
  const positions=p.getAttribute('POSITION')!, normals=p.getAttribute('NORMAL')!, uv=p.getAttribute('TEXCOORD_0')!
  expect(p.getAttribute('COLOR_0')!.getCount()).toBe(65*65)
  expect(p.getAttribute('COLOR_0')!.getElement(0,[])[0]).toBeGreaterThan(p.getAttribute('COLOR_0')!.getElement(0,[])[2])
  expect(positions.getCount()).toBe(65*65)
  expect(positions.getMax([])[0]-positions.getMin([])[0]).toBe(64)
  expect(uv.getElement(65*65-1,[])).toEqual([1,1])
  expect(p.getIndices()!.getArray()!.slice(0,3)).toEqual(new Uint32Array([0,65,1]))
  expect(normals.getElement(0,[])[1]).toBeGreaterThan(0)
  const png=await getFile('Export heightmap PNG')
  expect(png.readUInt32BE(16)).toBe(65)
  await page.getByLabel('Import heightmap').setInputFiles({name:'terrain.png',mimeType:'image/png',buffer:png})
  const after=JSON.parse((await getFile('Save project')).toString())
  const before=JSON.parse(edited.toString())
  expect(Math.max(...after.heights.map((h:number,i:number)=>Math.abs(h-before.heights[i])))).toBeLessThan(1/255)
})
