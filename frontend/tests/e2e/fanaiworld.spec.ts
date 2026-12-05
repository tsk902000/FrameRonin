import { expect, test, type Page, type Route } from '@playwright/test'

const token = 'fixture-frameronin-e2e-valid-token'

async function openFanWorld(page: Page) {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  const modal = page.getByRole('dialog')
  await modal.getByRole('searchbox').fill('fanAIworld')
  await modal.getByRole('button', { name: 'fanAIworld', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'fanAIworld', exact: true })).toBeVisible()
  await expect(page.getByTestId('fan-world-status')).toBeVisible({ timeout: 20_000 })
}

async function focusWorld(page: Page) {
  await page.getByRole('region', { name: 'fanAIworld map' }).focus()
}

/** Answers decision batches from the prompt's own INPUT block: first NPC legal, second invented. */
async function fulfilChat(route: Route, bodies: unknown[], dialogueText = 'Model says hi, traveler.') {
  const body = route.request().postDataJSON() as { messages: { text: string }[] }
  bodies.push(body)
  const prompt = body.messages[0].text
  if (!prompt.includes('INPUT:')) return route.fulfill({ json: { text: dialogueText } })
  const input = JSON.parse(prompt.slice(prompt.indexOf('INPUT:') + 6)) as { npcs: { id: string; menu: { id: string }[] }[] }
  const [first, second] = input.npcs
  const decisions = [
    { npcId: first.id, optionId: first.menu[0].id, reason: 'Fixture reason', line: 'Hello from the model' },
    ...(second ? [{ npcId: second.id, optionId: 'invented@option', reason: 'nope', line: '' }] : []),
  ]
  return route.fulfill({ json: { text: '```json\n' + JSON.stringify({ decisions }) + '\n```' } })
}

test('tile 37 opens fanAIworld; F greets a camp NPC with rule-based dialogue and the inspector follows them', async ({ page }) => {
  await openFanWorld(page)
  await expect(page.locator('[role=region][tabindex="0"]')).toBeAttached()
  const rows = page.getByRole('table', { name: 'NPC roster' }).locator('tbody tr')
  await expect(rows).toHaveCount(18)
  await expect(page.getByText('Your NPC library is empty.', { exact: false })).toBeVisible()
  // A focused checkbox does not take typed text, so F still greets without refocusing the map.
  const libraryToggle = page.getByRole('checkbox', { name: 'NPCs from my NPC library' })
  await libraryToggle.uncheck()
  await libraryToggle.check()
  await expect(libraryToggle).toBeFocused()
  await page.keyboard.press('KeyF')
  const transcript = page.getByRole('list', { name: 'Transcript' })
  await expect(page.getByText(/^Talking with /)).toBeVisible()
  const partner = (await page.getByText(/^Talking with /).textContent())!.replace('Talking with ', '')
  await expect(transcript.locator('li')).toHaveCount(2)
  await expect(transcript.locator('li').first()).toContainText('Hello, what are you busy with?')
  await expect(transcript.locator('li').nth(1)).toContainText(`Well met, Traveler. I am ${partner}`)
  await expect(transcript.locator('li').nth(1)).toContainText('rule-based')
  await page.getByRole('button', { name: 'Ask for quests' }).click()
  await expect(transcript.locator('li')).toHaveCount(4)
  await expect(transcript.locator('li').nth(3)).toContainText(/I do have a request: ".+"\.|I have no work for you/)
  const input = page.getByLabel('Say something to the NPC…')
  await input.fill('What can you trade?')
  await input.press('Enter')
  await expect(transcript.locator('li').nth(5)).toContainText(/I can trade|I am no trader/)
  await input.fill('wasd typed safely')
  await expect(input).toHaveValue('wasd typed safely')
  await page.getByRole('tab', { name: 'Inspector' }).click()
  await expect(page.getByTestId('fan-inspect-name')).toHaveText(partner)
  await expect(page.getByText('dialogue partner')).toBeVisible()
  const menu = page.getByRole('list', { name: 'Legal action menu' }).locator('li')
  await expect(menu.first()).toBeVisible()
  expect(await menu.count()).toBeGreaterThan(1)
  await expect(page.getByRole('list', { name: 'Retrieved memories' })).toContainText('The traveler said: What can you trade?')
  await expect(page.locator('.fan-world-dl')).toContainText(/Area(Town|Starting camp|Town outskirts|Wilderness|Shore|Foothills|Near a monster hut)Weatherlight snow/)
  await expect(page.locator('.fan-world-dl')).toContainText(/Town \(\d+ m (north|south|east|west)\)/)
  await page.getByRole('tab', { name: 'Dialogue' }).click()
  await page.getByRole('button', { name: 'Close dialogue' }).click()
  await expect(page.getByText('No conversation yet. Press F next to an NPC.')).toBeVisible()
  await page.getByRole('button', { name: 'Open Scene Playground' }).click()
  await expect(page.getByRole('heading', { name: 'Scene Playground' })).toBeVisible()
})

test('the LLM brain batches decisions through the local bridge, validates menus and talks in character', async ({ page }) => {
  const bodies: unknown[] = []
  const headers: Record<string, string>[] = []
  await page.route('**/api/studio/chat', route => {
    headers.push(route.request().headers())
    return fulfilChat(route, bodies)
  })
  await openFanWorld(page)
  await page.getByRole('tab', { name: 'AI brain' }).click()
  await expect(page.getByTestId('fan-llm-status')).toContainText('Not ready')
  await page.getByLabel('Batch interval (ms)').fill('600000')
  await page.getByLabel('Temperature').fill('0.3')
  await page.getByLabel('Local bridge token').fill(token)
  await page.getByText('Enable LLM brain').click()
  await expect(page.getByTestId('fan-llm-status')).toContainText('Ready. A batch runs every 600 s.')
  const hud = page.getByRole('list', { name: 'LLM decisions & dialogue' })
  await expect(hud.locator('li[data-kind="decision"]')).toHaveCount(1)
  await expect(hud.locator('li[data-kind="decision"]')).toContainText('Fixture reason')
  await expect(hud.locator('li[data-kind="fallback"]', { hasText: 'The model chose an option outside the legal menu' })).toHaveCount(1)
  await expect(hud.locator('li[data-kind="fallback"]', { hasText: 'The model returned no decision for this NPC' })).toHaveCount(2)
  const batch = bodies[0] as { provider: string; model: string; temperature: number; messages: { role: string; text: string }[] }
  expect(batch).toMatchObject({ provider: 'ollama', model: 'gemma3', temperature: 0.3 })
  expect(batch.messages).toHaveLength(1)
  expect(batch.messages[0].text).toContain('copy its "id" unchanged into "optionId"')
  expect(JSON.stringify(batch)).not.toContain(token)
  expect(headers[0]['x-frameronin-image-agent-token']).toBe(token)
  const stored = await page.evaluate(() => localStorage.getItem('frameronin_fanaiworld_llm'))
  expect(stored).not.toContain(token)
  expect(JSON.parse(stored!)).toMatchObject({ enabled: true, temperature: 0.3, intervalMs: 600000 })
  await focusWorld(page)
  await page.keyboard.press('KeyF')
  const transcript = page.getByRole('list', { name: 'Transcript' })
  await expect(transcript.locator('li').nth(1)).toContainText('Model says hi, traveler.')
  await expect(transcript.locator('li').nth(1)).toContainText('model')
  const persona = (bodies.at(-1) as { messages: { text: string }[] }).messages[0].text
  expect(persona).toContain('You are role-playing')
  expect(persona).toContain('World: area ')
  expect(persona).toContain('Answer in English')
  await page.unroute('**/api/studio/chat')
  await page.route('**/api/studio/chat', route => route.fulfill({ status: 502, json: { detail: 'Unable to reach the selected provider.' } }))
  await page.getByRole('button', { name: 'Ask about the area' }).click()
  await expect(transcript.locator('li').nth(3)).toContainText('rule-based')
  await expect(page.getByText('Unable to reach the selected provider.')).toBeVisible()
  await page.getByRole('tab', { name: 'AI brain' }).click()
  await page.getByRole('button', { name: 'Run a batch now' }).click()
  await expect(page.getByText('Last LLM error: Unable to reach the selected provider.')).toBeVisible()
  await expect(hud.locator('li[data-kind="dialogue"]')).toContainText('Model says hi, traveler.')
})

test('battle royale starts with every NPC, toggles playing dead with X and logs the match', async ({ page }) => {
  await openFanWorld(page)
  await page.getByRole('tab', { name: 'Battle royale' }).click()
  await page.getByRole('button', { name: 'Start battle royale' }).click()
  await expect(page.getByTestId('fan-br-hp')).toHaveText('100')
  await expect(page.getByTestId('fan-br-alive')).toHaveText('NPCs alive: 18')
  await expect(page.getByText('Safe zone radius:')).toBeVisible()
  const hpBarPixel = () => page.evaluate(() => {
    const canvas = document.querySelector('[aria-label="fanAIworld map"] canvas') as HTMLCanvasElement
    return Array.from(canvas.getContext('2d')!.getImageData(40, 19, 1, 1).data)
  })
  await expect.poll(hpBarPixel).toEqual([95, 211, 95, 255])
  await focusWorld(page)
  await page.keyboard.press('KeyX')
  await expect(page.getByTestId('fan-br-feigning')).toBeVisible()
  await page.keyboard.press('KeyX')
  await expect(page.getByTestId('fan-br-feigning')).toBeHidden()
  await page.getByRole('tab', { name: 'Events' }).click()
  await expect(page.getByRole('list', { name: 'World events' })).toContainText('Battle royale started with 18 NPCs.')
  await page.getByRole('tab', { name: 'Battle royale' }).click()
  await page.getByRole('button', { name: 'End match' }).click()
  await expect(page.getByTestId('fan-br-status')).toBeHidden()
  await expect.poll(hpBarPixel).not.toEqual([95, 211, 95, 255])
})

test('NPCs saved in the local NPC library join the roster with their own sprite sheet', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('frameronin_lang', 'en'))
  await page.goto('/')
  await page.evaluate(async () => {
    const libPath = '/src/lib/npcLibrary.ts'
    const storePath = '/src/lib/npcLibraryStore.ts'
    const lib: typeof import('../../src/lib/npcLibrary') = await import(libPath)
    const store: typeof import('../../src/lib/npcLibraryStore') = await import(storePath)
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 32
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#12a4ff'
    ctx.fillRect(8, 4, 16, 28)
    ctx.fillRect(40, 4, 16, 28)
    const sprite = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), 'image/png'))
    const entry = lib.newNpcEntry({ id: 'tea-seller', displayName: 'Tea Seller', role: 'merchant', sheet: { width: 64, height: 32 },
      clips: lib.gridClips(64, 32, 2, ['walk'], 6), meta: { description: 'Sells tea by the old bridge.' } })
    await store.saveNpcRecords([{ npc: { ...entry, dialogue: { lines: ['Warm tea, two coins!'], voiceLang: '' } }, pack: 'Test', sprite, savedAt: Date.now() }])
  })
  await page.reload()
  await page.locator('.migration-notice-secondary').click()
  await page.getByRole('button', { name: 'Feature index', exact: true }).click()
  await page.getByRole('dialog').getByRole('searchbox').fill('fanAIworld')
  await page.getByRole('dialog').getByRole('button', { name: 'fanAIworld', exact: true }).click()
  await expect(page.getByText('1 NPCs saved in the NPC library')).toBeVisible({ timeout: 20_000 })
  const row = page.getByRole('table', { name: 'NPC roster' }).locator('tr[data-npc-id="lib-tea-seller"]')
  await expect(row).toContainText('Tea Seller')
  await expect(row).toContainText('library')
  await expect(row).toContainText('trader')
  await page.getByText('NPCs from my NPC library').click()
  await expect(page.getByRole('table', { name: 'NPC roster' }).locator('tr[data-npc-id="lib-tea-seller"]')).toHaveCount(0)
})

test('procedural placeholder sprites are original 20×40 pixel figures with an outline and walk frames', async ({ page }) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const path = '/src/components/fanAIWorld/npcSprites.ts'
    const sprites: typeof import('../../src/components/fanAIWorld/npcSprites') = await import(path)
    const look = { skin: '#f2d3b3', hair: '#2b2118', top: '#a33b2f', bottom: '#3b3326', accent: '#c9c9c9', accessory: 'axe' as const, hairStyle: 0 as const }
    const sprite = sprites.proceduralSprite(look)
    const read = (canvas: HTMLCanvasElement) => canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    const at = (data: Uint8ClampedArray, x: number, y: number) => Array.from(data.slice((y * 20 + x) * 4, (y * 20 + x) * 4 + 4))
    const down = read(sprite.down[0])
    const step = read(sprite.down[1])
    let differs = 0
    for (let i = 3; i < down.length; i += 4) if (down[i] !== step[i]) differs++
    return {
      size: [sprite.down[0].width, sprite.down[0].height], frames: [sprite.down.length, sprite.up.length, sprite.side.length],
      corner: at(down, 0, 39), shirt: at(down, 8, 20), axe: at(down, 16, 15), outline: at(down, 4, 16), differs,
      cached: sprites.proceduralSprite({ ...look }) === sprite,
    }
  })
  expect(result.size).toEqual([20, 40])
  expect(result.frames).toEqual([4, 4, 4])
  expect(result.corner[3]).toBe(0)
  expect(result.shirt).toEqual([163, 59, 47, 255])
  expect(result.axe).toEqual([196, 200, 206, 255])
  expect(result.outline).toEqual([26, 20, 16, 255])
  expect(result.differs).toBeGreaterThan(0)
  expect(result.cached).toBe(true)
})
