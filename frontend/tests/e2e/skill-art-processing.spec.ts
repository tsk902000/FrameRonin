import { expect, test } from '@playwright/test'

test('keys a halo, reconstructs black pixels and processes canvas child branches at native size', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const effectsPath = '/src/lib/effectLibrary.ts'
    const cardsPath = '/src/lib/freeImageCanvas.ts'
    const reskinPath = '/src/lib/reskin.ts'
    const effects: typeof import('../../src/lib/effectLibrary') = await import(effectsPath)
    const cards: typeof import('../../src/lib/freeImageCanvas') = await import(cardsPath)
    const reskin: typeof import('../../src/lib/reskin') = await import(reskinPath)
    const canvas = document.createElement('canvas')
    canvas.width = 8
    canvas.height = 4
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'black'
    ctx.fillRect(0, 0, 8, 4)
    ctx.fillStyle = 'rgb(80,20,0)'
    ctx.fillRect(2, 1, 2, 2)
    const key = effects.effectBackdrop([{canvas, delay:70}], 'key')
    const black = effects.effectBackdrop(key, 'black')
    const rgba = (c: HTMLCanvasElement, x: number, y: number) => Array.from(c.getContext('2d')!.getImageData(x,y,1,1).data)
    const encode = () => new Promise<File>(r => canvas.toBlob(b => r(new File([b!], 'source.png', {type:'image/png'}))))
    const card = await cards.importCard(await encode())
    const opts = { margin:0, width:8,height:4,colors:8,tolerance:0,region:{x:0,y:0,w:4,h:4},crop:{left:1,right:0,top:1,bottom:0},
      padding:{left:0,right:1,top:0,bottom:1}, splitCols:2,splitRows:2, mergeCols:2,frameCount:4 }
    const child = await cards.processCard(card,['matteRegion','crop','padExpand','evenSplitStrip','mergeStrip'],opts)
    const jpg = await cards.processCard(card,['pngToJpg'],opts)
    const png = await cards.processCard(jpg,['toPng'],opts)
    const pixel = await createImageBitmap(cards.asFile(child))
    ctx.clearRect(0,0,8,4)
    ctx.drawImage(pixel,0,0)
    pixel.close()
    const region = [rgba(canvas,0,0)[3], rgba(canvas,4,0)[3], rgba(canvas,7,3)[3]]
    ctx.clearRect(0,0,8,4)
    ctx.fillStyle = 'red'
    ctx.fillRect(0,0,2,2)
    ctx.fillRect(5,0,3,2)
    ctx.fillRect(4,3,1,1)
    const source = await reskin.prepareReskinSource(await encode(),1,1,32,1)
    const archive = await reskin.unpackReskin(source.sheet,[source],source.width*source.columns,source.height*source.rows)
    return { halo: rgba(key[0].canvas,2,1), black: rgba(black[0].canvas,2,1), region,
      size:[child.width,child.height], branches:child.parent === card.id && jpg.parent === card.id && png.parent === jpg.id,
      jpg:cards.asFile(jpg).type, png:cards.asFile(png).type, frames:archive.results[0].frames.map(f => [f.canvas.width,f.canvas.height,f.delay]) }
  })
  expect(result.halo).toEqual([255,64,0,80])
  expect(result.black).toEqual([80,20,0,255])
  expect(result.region).toEqual([0,255,0])
  expect(result.size).toEqual([8,4])
  expect(result.branches).toBe(true)
  expect(result.jpg).toBe('image/jpeg')
  expect(result.png).toBe('image/png')
  expect(result.frames).toEqual([[3,2,100],[3,2,100],[3,2,100]])
})

test('opens the selected effect in Free Sequence with the actual atlas layout and preserved timing', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'Effects',exact:true}).click()
  await page.getByRole('button',{name:'Enter Free Sequence',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Free Sequence',exact:true})).toBeVisible()
  await expect(page.getByText('Amber shockwave',{exact:true}).first()).toBeVisible()
  await page.getByRole('button',{name:'Generate sheet'}).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('textarea')).toHaveValue(/Effect template: Amber shockwave; 4 columns × 3 rows, 64 × 64 pixels per frame/)
  await expect(dialog.locator('textarea')).toHaveValue(/50, 50, 50, 50, 90/)
})

test('adds a trimmed local preset with original timing and verifies keyed and black PNG exports', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'Quick Reskin',exact:true}).click()
  await page.getByLabel('First preset frame').fill('2')
  await page.getByLabel('Last preset frame').fill('4')
  await page.getByRole('button',{name:'Add preset',exact:true}).click()
  await expect(page.getByText(/32 × 38 px · 3 frames/)).toBeVisible()
  await page.getByRole('button',{name:/Back to home/i}).click()
  await page.getByRole('button',{name:'Effects',exact:true}).click()
  for (const background of ['Transparent','Black']) {
    const pending = page.waitForEvent('download')
    await page.getByRole('button',{name:background + ' PNG ZIP',exact:true}).click()
    const path = await (await pending).path()
    const { readFile } = await import('node:fs/promises')
    const { default:JSZip } = await import('jszip')
    const zip = await JSZip.loadAsync(await readFile(path!))
    const timing = JSON.parse(await zip.file('sequence.json')!.async('string'))
    expect(timing.frames.length).toBe(12)
    const frame = await zip.file('frame_0001.png')!.async('base64')
    const alpha = await page.evaluate(async base64 => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + base64
      await img.decode()
      const ctx = document.createElement('canvas').getContext('2d')!
      ctx.drawImage(img,0,0)
      return ctx.getImageData(0,0,1,1).data[3]
    },frame)
    expect(alpha).toBe(background === 'Black' ? 255 : 0)
  }
})
