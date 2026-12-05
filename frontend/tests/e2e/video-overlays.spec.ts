import { expect, test } from '@playwright/test'

test('reopens layered media and encodes timed, ordered picture-in-picture pixels', async ({page}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const libPath = '/src/lib/videoTimeline.ts', projectPath = '/src/lib/videoProject.ts'
    const lib: typeof import('../../src/lib/videoTimeline') = await import(libPath)
    const project: typeof import('../../src/lib/videoProject') = await import(projectPath)
    const canvas = document.createElement('canvas')
    canvas.width=320; canvas.height=180
    const ctx=canvas.getContext('2d')!
    async function shot(color:string,end:number) {
      ctx.fillStyle=color; ctx.fillRect(0,0,320,180)
      const blob=await new Promise<Blob>(resolve=>canvas.toBlob(b=>resolve(b!)))
      const clip=await lib.loadClip(new File([blob],color+'.png',{type:'image/png'}))
      return {...clip,end}
    }
    const black=await shot('black',2.5), red=await shot('red',0.85), blue=await shot('blue',0.85), lime=await shot('lime',2.5)
    const mime=lib.recordingType()!
    const signal=new AbortController().signal
    const video=await lib.playTimeline(canvas,[red,blue],null,0,signal,()=>{},mime)
    const asset=await lib.loadClip(new File([video!],'moving.mp4',{type:mime.split(';')[0]}))
    const pip={...asset,start:0.3,end:1.9,x:100,y:0,size:50}
    const badge={...lime,start:0.55,end:1.4,x:100,y:0,size:25}
    const blob=project.saveTimeline([black],null,[],640,[pip,badge])
    const reopened=await project.openTimeline(new File([blob],'layers.ronincut'))
    const saved=reopened.overlays.map(o=>[o.name,o.start,o.end,o.x,o.y,o.size])
    const pixel = (x:number,y:number) => Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3)
    await lib.still(canvas,reopened.clips,0.8,()=>true,[],reopened.overlays)
    const front=pixel(280,20)
    await lib.still(canvas,reopened.clips,0.8,()=>true,[],[...reopened.overlays].reverse())
    const back=pixel(280,20)
    const encoded=await lib.playTimeline(canvas,reopened.clips,null,0,signal,()=>{},mime,[],reopened.overlays)
    const cut=await lib.loadClip(new File([encoded!],'result.mp4',{type:mime.split(';')[0]}))
    async function sample(t:number) {
      await lib.still(canvas,[cut],t,()=>true)
      return [pixel(200,55),pixel(280,20),pixel(50,140)]
    }
    const before=await sample(0.13), during=await sample(0.85), later=await sample(1.65), after=await sample(2.2)
    ;[black,red,blue,lime,asset,cut,...reopened.clips,...reopened.overlays].forEach(c=>lib.release(c.source))
    return {saved,front,back,before,during,later,after}
  })
  expect(result.saved).toEqual([['moving.mp4',0.3,1.9,100,0,50],['lime.png',0.55,1.4,100,0,25]])
  expect(result.front).toEqual([0,255,0])
  expect(result.back[0]).toBeGreaterThan(200)
  for (const pixel of [...result.before,...result.after,result.during[2],result.later[2]]) expect(Math.max(...pixel)).toBeLessThan(30)
  expect(result.during[0][0]).toBeGreaterThan(200)
  expect(result.during[1][1]).toBeGreaterThan(200)
  for (const pixel of result.later.slice(0,2)) expect(pixel[2]).toBeGreaterThan(200)
})

test('edits overlay controls and restores them through the project picker', async ({page})=>{
  await page.addInitScript(()=>localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('Video Timeline',{exact:true}).click()
  const png=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=c.height=16
    c.getContext('2d')!.fillRect(0,0,16,16)
    return c.toDataURL().split(',')[1]
  })
  const image=(name:string)=>({name,mimeType:'image/png',buffer:Buffer.from(png,'base64')})
  await page.getByLabel('Add clips').setInputFiles(image('base.png'))
  const input=page.getByLabel('Add overlay images or videos')
  await input.setInputFiles([image('logo.png'),image('mask.png')])
  const layer=page.getByRole('group',{name:/\d\. logo\.png/})
  await layer.getByLabel('Horizontal position (%)').fill('87')
  await layer.getByLabel('Vertical position (%)').fill('15')
  await layer.getByLabel('Layer size (%)').fill('22')
  await layer.getByLabel('Layer start (s)').fill('0.3')
  await layer.getByLabel('Layer end (s)').fill('2')
  await layer.getByRole('button',{name:'Bring forward'}).click()
  await expect(page.getByRole('group',{name:'2. logo.png'})).toBeVisible()
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:'Save project'}).click()
  const path=await (await download).path()
  await layer.getByRole('button',{name:'Remove overlay'}).click()
  await page.getByLabel('Open project').setInputFiles(path!)
  await expect(page.getByRole('group',{name:'2. logo.png'})).toBeVisible()
  for (const [label,value] of [['Layer start (s)','0.3'],['Layer end (s)','2'],['Layer size (%)','22'],['Horizontal position (%)','87'],['Vertical position (%)','15']]) {
    await expect(layer.getByLabel(label)).toHaveAttribute('aria-valuenow',value)
  }
  await input.setInputFiles([image('valid.png'),{name:'broken.png',mimeType:'image/png',buffer:Buffer.from('invalid')}])
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('group',{name:/valid\.png/})).toHaveCount(0)
  await expect(layer.getByLabel('Layer size (%)')).toHaveValue('22')
})
