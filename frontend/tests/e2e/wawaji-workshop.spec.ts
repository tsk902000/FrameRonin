import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'

test('the workshop preserves frame motion, exports nine stretch layers and NPC frame rectangles', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'Wawaji Workshop',exact:true}).click()
  await page.getByRole('button',{name:'Try sample'}).click()
  await page.getByRole('button',{name:'Generate preview'}).click()
  const result=page.locator('canvas[aria-label="Result"]')
  await expect(result).toHaveJSProperty('width',46)
  const origins=await result.evaluate(canvas=>{
    const c=canvas as HTMLCanvasElement
    const data=c.getContext('2d')!.getImageData(0,0,c.width,c.height).data
    return [0,1].map(cell=>{
      for(let x=0;x<23;x++)if(data[4*(4*46+cell*23+x)+3])return x
      return -1
    })
  })
  expect(origins).toEqual([9,12])
  await page.getByText('Game exports',{exact:true}).click()
  const npcDownload=page.waitForEvent('download')
  await page.getByRole('button',{name:'Download NPC atlas and frame metadata'}).click()
  const npc=await JSZip.loadAsync(await readFile((await(await npcDownload).path())!))
  const meta=JSON.parse(await npc.file('npc.json')!.async('string'))
  expect(meta.animations[0].frames).toEqual([{x:0,y:0,width:23,height:16,durationMs:100},{x:23,y:0,width:23,height:16,durationMs:100}])
  await page.getByRole('button',{name:'Nine-slice stretch'}).click()
  await page.getByRole('button',{name:'Generate preview'}).click()
  await expect(result).toHaveJSProperty('width',96)
  const downloading=page.waitForEvent('download')
  await page.getByRole('button',{name:'Export nine layers (ZIP)'}).click()
  const zip=await JSZip.loadAsync(await readFile((await(await downloading).path())!))
  const layers=JSON.parse(await zip.file('layers.json')!.async('string')).layers
  expect(layers).toHaveLength(9)
  expect(layers[4]).toMatchObject({x:4,y:4,width:88,height:56})
  const center=await zip.file(layers[4].file)!.async('nodebuffer')
  expect([center.readUInt32BE(16),center.readUInt32BE(20)]).toEqual([88,56])
})

test('rotates only saturated pixels and distinguishes interior outlines from exterior outlines', async ({page})=>{
  await page.goto('/')
  const actual=await page.evaluate(async()=>{
    const path='/src/lib/wawajiWorkshop.ts'
    const m=await import(path)
    const pixel=new ImageData(2,1)
    pixel.data.set([255,0,0,128,128,125,126,255])
    m.rotateHue(pixel,{...m.defaults,source:'#ff0000',target:'#00ff00'})
    const ring=new ImageData(7,7)
    for(let y=1;y<6;y++)for(let x=1;x<6;x++)if(x!==3||y!==3)ring.data.set([255,255,255,180],4*(y*7+x))
    m.outlineImage(ring,m.defaults)
    const before=[...ring.data.slice(4*(3*7+2),4*(3*7+2)+4)]
    m.outlineImage(ring,{...m.defaults,holes:true})
    return {hue:[...pixel.data],before,after:[...ring.data.slice(4*(3*7+2),4*(3*7+2)+4)]}
  })
  expect(actual).toEqual({hue:[0,255,0,128,128,125,126,255],before:[255,255,255,180],after:[0,0,0,180]})
})

test('batch hue preserves animated GIF timing, disposal, palette indices and loop metadata', async ({page}) => {
  const encoded='R0lGODlhBAAEAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACAAAACwAAAAABAAEAAAICQABCBxIsCCAgAAh+QQBEwABACwAAAAABAAEAIEA/wAAAAAAAAAAAAAICQABCBxIsCCAgAA7'
  await page.addInitScript(()=>localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'Wawaji Workshop',exact:true}).click()
  await page.getByRole('button',{name:'Effect hue'}).click()
  await page.getByLabel('Reference color',{exact:true}).fill('#ff0000')
  await page.getByLabel('Target color',{exact:true}).fill('#00ff00')
  const downloading=page.waitForEvent('download')
  await page.getByLabel('Recolor batch or GIF (ZIP)').setInputFiles({name:'motion.gif',mimeType:'image/gif',buffer:Buffer.from(encoded,'base64')})
  const zip=await JSZip.loadAsync(await readFile((await(await downloading).path())!))
  const gif=await zip.file('001-motion.gif')!.async('uint8array')
  const {parseGIF,decompressFrames}=await import('gifuct-js')
  const parsed=parseGIF(Uint8Array.from(gif).buffer)
  const original=parseGIF(Uint8Array.from(Buffer.from(encoded,'base64')).buffer)
  const frames=decompressFrames(parsed,true)
  expect(frames.map(f=>[f.delay,...f.patch.slice(0,3)])).toEqual([[80,0,255,0],[190,0,0,255]])
  expect(decompressFrames(original,true).map(f=>[f.disposalType,f.pixels])).toEqual(frames.map(f=>[f.disposalType,f.pixels]))
  expect(parsed.frames.filter(f=>'application' in f)).toEqual(original.frames.filter(f=>'application' in f))
})
