import { readFile } from 'node:fs/promises'
import JSZip from 'jszip'
import { expect, test } from '@playwright/test'

test('checkpoints five direction jobs, retries only the failed job, and mirrors each exported frame', async ({page}) => {
  test.setTimeout(90000)
  await page.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
  async function open() {
    await page.goto('/')
    const dismiss = page.locator('.migration-notice-secondary')
    if (await dismiss.isVisible()) await dismiss.click()
    await page.getByRole('button',{name:/eight.direction action pack/i}).click()
  }
  await open()
  const [sheet, animation] = await page.evaluate(() => {
    function png(cols: number, rows: number, size: number) {
      const c = document.createElement('canvas')
      c.width = cols * size; c.height = rows * size
      const ctx = c.getContext('2d')!
      for (let i = 0; i < cols * rows; i++) {
        ctx.fillStyle = 'rgb(' + (i + 10) + ',5,9)'
        ctx.fillRect(i % cols * size + i % 3, Math.floor(i / cols) * size + 2, 2, 3)
      }
      return c.toDataURL().split(',')[1]
    }
    return [png(3,3,8), png(6,4,64)]
  })
  let calls = 0
  await page.route('**/api/image-agents/generate-with-reference',async route => {
    calls++
    expect(route.request().postDataBuffer()?.toString('latin1')).toContain('attack action')
    if (calls === 2) await route.fulfill({status:503,json:{detail:'fixture failure'}})
    else await route.fulfill({contentType:'image/png',body:Buffer.from(animation,'base64')})
  })
  await page.getByLabel('Turnaround PNG').setInputFiles({name:'compass.png',mimeType:'image/png',buffer:Buffer.from(sheet,'base64')})
  for (const action of ['Walk','Run','Idle']) await page.getByRole('checkbox',{name:action,exact:true}).uncheck()
  await page.getByRole('button',{name:'Prepare jobs (5)'}).click()
  await expect(page.getByRole('listitem')).toHaveCount(5)
  await page.getByLabel('Local connection token').fill('fixture')
  await page.getByRole('button',{name:'Run pending jobs'}).click()
  await expect(page.getByText('· fixture failure')).toBeVisible()
  expect(calls).toBe(2)
  await open()
  await page.getByLabel('Local connection token').fill('fixture')
  await page.getByRole('button',{name:'Run pending jobs'}).click()
  await expect(page.getByText('Attack · backLeft · done')).toBeVisible()
  expect(calls).toBe(5)
  await page.getByRole('button',{name:'Retry job'}).click()
  await expect(page.getByText('Attack · back · done')).toBeVisible()
  expect(calls).toBe(6)
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button',{name:'Export completed animations (ZIP)'}).click()
  const zip = await JSZip.loadAsync(await readFile((await (await downloaded).path())!))
  expect(JSON.parse(await zip.file('manifest.json')!.async('text')).animations).toHaveLength(8)
  const meta = JSON.parse(await zip.file('attack/right/animation.json')!.async('text'))
  expect(meta).toMatchObject({loop:false,source:'left',mirrored:true,width:64,height:64,rows:4,columns:6})
  expect(meta.frames).toHaveLength(24)
  expect(meta.frames[23]).toEqual({file:'frame_0024.png',durationMs:100})
  expect((await zip.file('attack/right/animation.gif')!.async('nodebuffer')).includes(Buffer.from('NETSCAPE2.0'))).toBe(false)
  const files = await Promise.all(['left/frame_0001','right/frame_0001','right/frame_0002'].map(name => zip.file('attack/' + name + '.png')!.async('base64')))
  const pixels = await page.evaluate(async inputs => Promise.all(inputs.map(async data => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + data)).blob())
    const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height
    const ctx = c.getContext('2d')!; ctx.drawImage(bitmap,0,0); bitmap.close()
    const row = ctx.getImageData(0,2,c.width,1).data
    return Array.from({length:c.width},(_,x) => row[x*4+3] ? [x,row[x*4]] : null).filter(Boolean)
  })),files)
  expect(pixels).toEqual([[[0,10],[1,10]],[[62,10],[63,10]],[[61,11],[62,11]]])
  await page.getByRole('combobox',{name:'Export direction'}).click()
  await page.getByText('frontRight',{exact:true}).last().click()
  const single = page.waitForEvent('download')
  await page.getByRole('button',{name:'Export completed animations (ZIP)'}).click()
  const one = await JSZip.loadAsync(await readFile((await (await single).path())!))
  expect(JSON.parse(await one.file('manifest.json')!.async('text')).animations).toEqual(['attack/frontRight/animation.json'])
  expect(await one.file('attack/frontRight/frame_0001.png')!.async('nodebuffer')).toEqual(await zip.file('attack/frontRight/frame_0001.png')!.async('nodebuffer'))
})

test('preserves pixels for 1024px grids and rejects wrong aspect, oversized and static results', async ({page}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const url = '/src/lib/actionPack.ts'
    const {readJob, splitTurnaround} = await import(url)
    async function file(width: number, height: number, cols: number, rows: number, animate: boolean) {
      const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height
      const ctx = canvas.getContext('2d')!
      for (let i = 0; i < cols * rows; i++) {
        ctx.fillStyle = 'rgb(' + (animate ? i + 11 : 11) + ',3,5)'
        ctx.fillRect(Math.floor(i % cols * width / cols), Math.floor(Math.floor(i / cols) * height / rows), 1, 1)
      }
      const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!)))
      return new File([blob], 'grid.png', {type:'image/png'})
    }
    const frames = await readJob(await file(1024,1024,6,6,true),'walk')
    const refs = await splitTurnaround(await file(1024,1024,3,3,true),true)
    const bitmap = await createImageBitmap(refs.backRight)
    const canvas = document.createElement('canvas'); canvas.width=canvas.height=bitmap.width
    const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap,0,0);bitmap.close()
    const refPixels = ctx.getImageData(0,0,canvas.width,canvas.height).data
    const visible = Array.from(refPixels).filter((_,i) => i % 4 === 3 && refPixels[i] > 0).length
    const errors = []
    for (const input of [[16,12,true],[2460,2460,true],[12,12,false]] as const) {
      try { await readJob(await file(input[0],input[1],6,6,input[2]),'walk') }
      catch (e) { errors.push(String(e)) }
    }
    return {last:Array.from(frames[35].canvas.getContext('2d').getImageData(0,0,1,1).data),width:frames[35].canvas.width,visible,
      refCount:Object.keys(refs).length,errors}
  })
  expect(result).toMatchObject({last:[46,3,5,255],width:171,visible:1,refCount:8})
  expect(result.errors).toHaveLength(3)
  expect(result.errors[2]).toContain('identical')
})

test('prepares eight independent references from generated 1024px turnaround and rejects stale tab runs', async ({page,context}) => {
  test.setTimeout(90000)
  await context.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'Eight-direction action pack',exact:true}).click()
  const fixture = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width=c.height=1024
    const ctx = c.getContext('2d')!
    for (const x of [0,500,1023]) for (const y of [0,500,1023]) {
      ctx.fillStyle = x === 1023 && y === 1023 ? '#ef1234' : '#085612'
      ctx.fillRect(x,y,1,1)
    }
    return c.toDataURL().split(',')[1]
  })
  await page.route('**/api/image-agents', route => route.fulfill({json:{codex:true}}))
  await page.route('**/api/image-agents/generate', route => route.fulfill({contentType:'image/png',body:Buffer.from(fixture,'base64')}))
  await page.getByRole('button',{name:'Generate turnaround'}).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Local connection token').fill('fixture-token')
  await dialog.getByRole('button',{name:'Connect',exact:true}).click()
  await dialog.getByRole('button',{name:'Generate image',exact:true}).click()
  await expect(dialog.getByRole('img',{name:'Generated image preview'})).toHaveJSProperty('naturalWidth',1024)
  await dialog.getByRole('button',{name:'Use in this tool'}).click()
  await page.getByLabel(/Generate all eight directions/).check()
  await page.getByRole('button',{name:'Prepare jobs (32)'}).click()
  await expect(page.getByRole('listitem')).toHaveCount(32)
  for (const [direction, expected] of [['frontRight',[239,18,52]],['backLeft',[8,86,18]]] as const) {
    const img = page.getByRole('img',{name:direction + '.png',exact:true})
    await expect(img).toHaveJSProperty('naturalWidth',384)
    expect(await img.evaluate(element => {
      const c=document.createElement('canvas');c.width=c.height=384
      const ctx=c.getContext('2d')!;ctx.drawImage(element as HTMLImageElement,0,0)
      const data=ctx.getImageData(0,0,384,384).data
      const colors=[]
      for(let i=0;i<data.length;i+=4) if(data[i+3]) colors.push([...data.slice(i,i+3)])
      return colors
    })).toEqual([expected])
  }
  const second = await context.newPage()
  await second.goto('/')
  const dismiss = second.locator('.migration-notice-secondary')
  if (await dismiss.isVisible()) await dismiss.click()
  await second.getByRole('button',{name:'Eight-direction action pack',exact:true}).click()
  await expect(second.getByRole('listitem')).toHaveCount(32)
  let requests = 0
  await context.route('**/api/image-agents/generate-with-reference',route => {
    requests++
    return route.fulfill({status:503,json:{detail:'fixture offline'}})
  })
  await page.getByRole('button',{name:'Run job',exact:true}).first().click()
  await expect(page.getByText(/fixture offline/)).toBeVisible()
  await second.getByLabel('Local connection token').fill('fixture-token')
  await second.getByRole('button',{name:'Run job',exact:true}).first().click()
  await expect(second.getByText(/changed in another tab/)).toBeVisible()
  expect(requests).toBe(1)
})

test('keeps reference pixels, caps requested atlas sizes and cleans only the original opaque cell boundaries', async ({page}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const url = '/src/lib/actionPack.ts'
    const {splitTurnaround,readJob,requestedCellSide} = await import(url)
    async function whiteGrid(side: number, tiles: number, partialAlpha = false) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = side
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'white'; ctx.fillRect(0,0,side,side)
      for (let i=0; i<tiles*tiles; i++) {
        const x = Math.floor((i%tiles)*side/tiles), y = Math.floor(Math.floor(i/tiles)*side/tiles)
        ctx.fillStyle = 'rgb('+(10+i)+',17,29)'; ctx.fillRect(x,y,1,1)
        if (partialAlpha) {
          ctx.clearRect(x+1,y,1,1)
          ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x+1,y,1,1)
        }
      }
      const blob = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!)))
      return new File([blob],'white.png',{type:'image/png'})
    }
    async function measureRef(ref: File) {
      const bitmap = await createImageBitmap(ref)
      const canvas = document.createElement('canvas');canvas.width=canvas.height=bitmap.width
      const ctx=canvas.getContext('2d')!;ctx.drawImage(bitmap,0,0);bitmap.close()
      const data = ctx.getImageData(0,0,canvas.width,canvas.height).data
      return {side:canvas.width,nontransparent:data.filter((v,i) => i%4 === 3 && v>0).length}
    }
    const refs = await splitTurnaround(await whiteGrid(1024,3),true)
    const large = await splitTurnaround(await whiteGrid(1536,3),false)
    const ref = await measureRef(large.front)
    const cells = await Promise.all(Object.values(refs).map(f => measureRef(f as File)))
    const frames = await readJob(await whiteGrid(1024,6),'walk')
    const alphas = frames.map(({canvas}:{canvas:HTMLCanvasElement}) => {
      const pixels=canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data
      return pixels.filter((v,i) => i%4 === 3 && v>0).length
    })
    const soft = await readJob(await whiteGrid(1024,6,true),'walk')
    const edge=soft[0].canvas.getContext('2d').getImageData(0,0,3,1).data
    return {ref,cells,alphas,edge:[edge[3],edge[7],edge[11]],walk:requestedCellSide(ref.side,'walk'),attack:requestedCellSide(ref.side,'attack')}
  })
  expect(result.ref).toEqual({side:576,nontransparent:1})
  expect(result.walk).toBe(384)
  expect(result.attack).toBe(448)
  expect(result.alphas).toEqual(Array(36).fill(1))
  expect(result.cells).toEqual(Array(8).fill({side:384,nontransparent:1}))
  expect(result.edge).toEqual([255,128,255])
})

test('selects four visually distinct spin frames and records the chosen frame numbers', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:/eight.direction action pack/i}).click()
  await page.getByText('Select directions from a spin',{exact:true}).click()
  const png = Buffer.from(await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width=40; c.height=8
    const ctx=c.getContext('2d')!
    for(let i=0;i<5;i++) {ctx.fillStyle=['red','green','blue','orange','red'][i]; ctx.fillRect(i*8+1,1,5,5)}
    return c.toDataURL().split(',')[1]
  }), 'base64')
  await page.getByLabel('Sheet columns').fill('5')
  await page.getByLabel('Spin GIF or sheet').setInputFiles({name:'spin.png',mimeType:'image/png',buffer:png})
  await page.getByLabel('Direction count').selectOption('4')
  for (const [direction,frame] of [['front',1],['back',4],['left',3],['right',5]] as const) {
    await page.getByLabel('Facing').selectOption(direction)
    await page.getByRole('button',{name:'#'+frame,exact:true}).click()
  }
  await page.getByRole('button',{name:'Use selected directions'}).click()
  await expect(page.getByRole('alert')).toContainText('distinct pose')
  await page.getByRole('button',{name:'#2',exact:true}).click()
  await page.getByRole('button',{name:'Use selected directions'}).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button',{name:'Download directions and frame metadata'}).click()
  const archive = await JSZip.loadAsync(await readFile((await (await download).path())!))
  const meta = JSON.parse(await archive.file('directions.json')!.async('string'))
  expect(meta).toMatchObject({source:'spin.png', grid:{columns:5,rows:1},frames:{front:{frame:1},right:{frame:2},left:{frame:3},back:{frame:4}}})
  await page.getByRole('button',{name:'Prepare jobs (16)'}).click()
  await expect(page.getByRole('listitem')).toHaveCount(16)
})
