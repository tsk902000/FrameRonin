import { expect, test } from '@playwright/test'

for (const destination of ['Character Turnaround','Free Sequence']) {
  test('preserves completed equipment variations and hands selected pixels to ' + destination, async ({page}) => {
    await page.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
    await page.goto('/')
    await page.locator('.migration-notice-secondary').click()
    await page.getByRole('button',{name:'Sprite Equipment',exact:true}).click()
    const sprite = async (color: string) => Buffer.from(await page.evaluate(fill => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 5
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = 'white'
      ctx.fillRect(0,0,5,5)
      ctx.fillStyle = fill
      ctx.fillRect(1,1,3,3)
      ctx.fillStyle = 'white'
      ctx.fillRect(2,2,1,1)
      return canvas.toDataURL().split(',')[1]
    },color),'base64')
    const source = await sprite('blue')
    const variants = [await sprite('red'), await sprite('green')]
    await page.getByLabel('Character frame').setInputFiles({name:'hero.png',mimeType:'image/png',buffer:source})
    await page.getByLabel('Item image').setInputFiles({name:'prop.png',mimeType:'image/png',buffer:source})
    await page.getByLabel('Remove connected background').check()
    await page.getByLabel('Variations',{exact:true}).selectOption('3')
    await page.route('**/api/image-agents',r => r.fulfill({json:{codex:true,claude:true,antigravity:true}}))
    let calls = 0
    await page.route('**/api/image-agents/generate-with-reference', route => {
      const request = route.request()
      expect(request.headers()['x-frameronin-image-agent-token']).toBe('fixture-token')
      const body = request.postDataBuffer()!.toString('latin1')
      expect(body).toContain('filename="hero.png"')
      expect(body).toContain('filename="prop.png"')
      expect(body).toContain('Variation ' + (++calls) + ' of 3')
      return calls === 3 ? route.fulfill({status:503,json:{detail:'Fixture failure'}})
        : route.fulfill({contentType:'image/png',body:variants[calls-1]})
    })
    await page.getByLabel('Local connection token').fill('fixture-token')
    await page.getByRole('button',{name:'Connect',exact:true}).click()
    await page.getByRole('button',{name:'Generate variations'}).click()
    await expect(page.getByRole('alert')).toContainText('Fixture failure')
    const previews = page.getByRole('img',{name:/hero-equipped-/})
    await expect(previews).toHaveCount(2)
    for (const [index,color] of [[0,[255,0,0]],[1,[0,128,0]]] as const) {
      const pixels = await previews.nth(index).evaluate(async el => {
        const img = el as HTMLImageElement
        await img.decode()
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.drawImage(img,0,0)
        return [0,1,2].map(n => [...ctx.getImageData(n,n,1,1).data])
      })
      expect(pixels).toEqual([[0,0,0,0],[...color,255],[255,255,255,255]])
    }
    await page.getByRole('radio').first().check()
    const download = page.waitForEvent('download')
    await page.getByRole('button',{name:'Download PNG'}).click()
    expect((await download).suggestedFilename()).toBe('hero-equipped-1.png')
    if (destination === 'Free Sequence') {
      await page.unroute('**/api/image-agents/generate-with-reference')
      let submitted = 0
      await page.route('**/api/image-agents/generate-with-reference', async route => {
        submitted++
        if (submitted === 1) await route.fulfill({contentType:'image/png',body:variants[0]})
      })
      await page.getByRole('button',{name:'Generate variations'}).click()
      await expect.poll(() => submitted).toBe(2)
      await page.getByRole('button',{name:'Cancel',exact:true}).click()
      await expect(page.getByRole('button',{name:'Generate variations'})).toBeEnabled()
      await expect(previews).toHaveCount(3)
      expect(submitted).toBe(2)
      await page.getByRole('radio').first().check()
    }
    await page.getByRole('button',{name:destination,exact:true}).click()
    await expect(page.getByText('hero-equipped-1.png',{exact:true})).toBeVisible()
    // Exercise the one-time handoff independently of Free Sequence's draft restore.
    if (destination === 'Free Sequence') await page.getByLabel('Cache results automatically').uncheck()
    await page.getByRole('button',{name:'Back to home'}).click()
    await page.getByRole('button',{name:destination,exact:true}).click()
    await expect(page.getByRole('heading',{name:destination})).toBeVisible()
    await expect(page.getByText('hero-equipped-1.png',{exact:true})).toHaveCount(0)
  })
}

test('pose-only editing sends the character and pose guide without an item',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'Sprite Equipment',exact:true}).click()
  const png=Buffer.from(await page.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1]),'base64')
  await page.getByLabel('Character frame').setInputFiles({name:'hero.png',mimeType:'image/png',buffer:png})
  await page.getByLabel('Equipment mode').selectOption('pose')
  await page.getByLabel('Pose reference (optional)').setInputFiles({name:'pose.png',mimeType:'image/png',buffer:png})
  await page.getByLabel('Pose instructions').fill('Lift the left mitten')
  await page.route('**/api/image-agents',route=>route.fulfill({json:{codex:true}}))
  await page.route('**/api/image-agents/generate-with-reference',route=>{
    const data=route.request().postDataBuffer()!.toString('latin1')
    expect(data).toContain('filename="pose.png"')
    expect(data).toContain('Reference 2 is only the target pose')
    expect(data).toContain('Lift the left mitten')
    return route.fulfill({contentType:'image/png',body:png})
  })
  await page.getByLabel('Local connection token').fill('fixture')
  await page.getByRole('button',{name:'Connect',exact:true}).click()
  await page.getByRole('button',{name:'Generate variations'}).click()
  await expect(page.getByRole('button',{name:'Download PNG'})).toBeVisible()
})

test('Sprite Equipment can use Gemini without contacting the local bridge', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button',{name:'Sprite Equipment',exact:true}).click()
  const data = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
  const file = {name:'sprite.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')}
  await page.getByLabel('Character frame').setInputFiles(file)
  await page.getByLabel('Item image').setInputFiles(file)
  let bridgeCalls = 0
  await page.route('**/api/image-agents**', route => { bridgeCalls++; return route.abort() })
  await page.getByLabel('Agent',{exact:true}).selectOption('browser')
  await page.getByLabel('Gemini API Key').fill('fixture-direct-key')
  await page.route('https://generativelanguage.googleapis.com/v1beta/interactions', route => {
    expect(route.request().headers()['x-goog-api-key']).toBe('fixture-direct-key')
    expect(route.request().postDataJSON().input.slice(1)).toEqual(
      Array(2).fill({type:'image', mime_type:'image/png', data}))
    return route.fulfill({json:{steps:[{type:'model_output', content:[{type:'image', mime_type:'image/png',data}]}]}})
  })
  await page.getByRole('button',{name:'Generate variations'}).click()
  await expect(page.getByRole('img',{name:'sprite-equipped-1.png'})).toBeVisible()
  expect(bridgeCalls).toBe(0)
})
