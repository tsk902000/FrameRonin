import { expect, test, type Page } from '@playwright/test'

interface Options { caster?: boolean; weaponMode?: boolean; noReference?: boolean; carried?: string }

/** The prompt Character Studio writes for one sheet holding these actions. */
async function sheetPrompt(page: Page, ids: string[], options: Options = {}): Promise<string> {
  return page.evaluate(async ({ ids, options }) => {
    const paths = ['/src/lib/customActions/catalog.ts', '/src/lib/customActions/jobs.ts']
    const [{ CATALOG_BY_ID }, { planJobs, jobPrompt }] = await Promise.all(paths.map(path => import(path)))
    const rows = ids.map(id => ({ id, frames: CATALOG_BY_ID.get(id).frames }))
    const [plan] = planJobs(rows, ids.length, false)
    const settings = { description: 'a traveller', background: '#00ff00', backgroundName: 'green', weaponMode: !!options.weaponMode, caster: !!options.caster, carried: options.carried }
    return jobPrompt(plan, settings, !options.noReference) as string
  }, { ids, options })
}

const NO_PROJECTILE = 'draw no flying arrow, thrown weapon or other loose piece'

test('a sheet with a shot or a throw asks for no loose projectile; other sheets are not told about one', async ({ page }) => {
  await page.goto('/')
  // Samples drawn before this rule showed an arrow hanging in the air beside the archer after the release.
  expect(await sheetPrompt(page, ['a502', 'a503'])).toContain(NO_PROJECTILE)
  // Told only that, the archer drew an empty bow: the arrow stays on the string until the release.
  expect(await sheetPrompt(page, ['a502', 'a503'])).toContain('with an arrow on the string while the bow is drawn')
  expect(await sheetPrompt(page, ['a204'])).toContain(NO_PROJECTILE)
  expect(await sheetPrompt(page, ['m201'])).toContain(NO_PROJECTILE)
  expect(await sheetPrompt(page, ['a001', 'a004'])).not.toContain(NO_PROJECTILE)
  // A caster's bolt is a spell effect and empty-hand sheets draw no weapon at all: both have their own rule.
  expect(await sheetPrompt(page, ['m201'], { caster: true })).not.toContain(NO_PROJECTILE)
  expect(await sheetPrompt(page, ['a502'], { weaponMode: true })).not.toContain(NO_PROJECTILE)
})

test('bow shots toward and away from the viewer say where the arrow points', async ({ page }) => {
  await page.goto('/')
  const prompt = await sheetPrompt(page, ['a503', 'a504'])
  // Drawn from “facing the viewer, draws and releases”, the archer aimed to the side of the frame.
  expect(prompt).toMatch(/Row 1 — Shoot · down: [^\n]*at the viewer[^\n]*never to the side[^\n]*; facing the viewer;/)
  expect(prompt).toMatch(/Row 3 — Shoot · up: [^\n]*away from the viewer[^\n]*never to the side[^\n]*; facing away from the viewer;/)
  // Told only where the arrow points, the model left the bow hanging at the side, or raised it upright and shot
  // sideways. Said as it looks on screen, the bow lies across the body and the arrow stands on it.
  expect(prompt).toContain('the bow is held horizontally across the front of the waist, its two tips pointing left and right, and the arrow lies vertically on it with its head pointing straight down to the bottom of the frame, never to the side, then pulls the string up to the chest and releases, holding a bow in the leading hand; facing the viewer;')
  expect(prompt).toContain('the bow is held horizontally in front of the body, so its two tips show to the left and right of the shoulders, and the arrow stands vertically with its head pointing straight up above the head, never to the side, then pulls the string back and releases, holding a bow in the leading hand; facing away from the viewer;')
  // A caster and weapon mode are told to draw no bow or arrow, so their text names neither: only the gesture.
  for (const mode of [{ caster: true }, { weaponMode: true }]) {
    const bare = await sheetPrompt(page, ['a503', 'a504'], mode)
    expect(bare).toContain('Shoot · down: facing the viewer, draws and releases; facing the viewer;')
    expect(bare).toContain('Shoot · up: facing away, draws and releases; facing away from the viewer;')
    expect(bare).not.toMatch(/held horizontally|the bow|arrow pointing/)
  }
})

test('an armed text is written for the actions that need one, and for no mistyped id', async ({ page }) => {
  await page.goto('/')
  const armed = await page.evaluate(async () => {
    const { CATALOG } = await import(/* @vite-ignore */ '/src/lib/customActions/catalog.ts')
    return (CATALOG as { id: string; armed?: string }[]).filter(action => action.armed).map(action => action.id)
  })
  expect(armed).toEqual(['a106', 'a206', 'a405', 'a503', 'a504'])
})

test('a dagger slash toward the viewer says how the blade crosses the picture, when a dagger is drawn', async ({ page }) => {
  await page.goto('/')
  // From “slashes across” the blade slid from the shoulder to the hip on one side and never crossed the body.
  const ACROSS = 'Dagger slash · down: facing the viewer, slashes diagonally across the body: the dagger starts raised beside the head on one side of the picture, cuts down across the chest and ends low on the other side of the picture with the arm straight, holding a dagger in the leading hand; facing the viewer;'
  expect(await sheetPrompt(page, ['a202', 'a206'])).toContain(ACROSS)
  for (const mode of [{ caster: true }, { weaponMode: true }]) {
    expect(await sheetPrompt(page, ['a206'], mode)).toContain('Dagger slash · down: facing the viewer, slashes across; facing the viewer;')
  }
})

test('a spin with its weapon drawn says that the body turns, which its pose guide does not show', async ({ page }) => {
  await page.goto('/')
  // The guide turns the weapon only. From “spins in place” the swordsman stood facing the viewer and swung an arm.
  const turns = (weapon: string) => `the body itself turns a little further in every frame and, unlike its mannequins, shows its left side, then its back, then its right side before it faces the viewer again, while the ${weapon} sweeps a full circle around the body`
  expect(await sheetPrompt(page, ['a106'])).toContain(`Spin slash: spins one full turn on the spot with the blade held out level at arm’s length: ${turns('blade')}, holding a sword in the leading hand; facing the viewer;`)
  expect(await sheetPrompt(page, ['a405'])).toContain(`Whirlwind: spins one full turn on the spot, knees bent low, with the axe held out level at arm’s length: ${turns('axe')}, holding an axe in the leading hand; facing the viewer;`)
  // A twirled spear circles a body that stands still, as its guide shows: alone, or on a sheet beside a spin that turns.
  const TWIRL = 'Spear twirl: twirls the spear around the body, holding a spear in the leading hand; facing the viewer;'
  expect(await sheetPrompt(page, ['a306'])).toContain(TWIRL)
  const mixed = await sheetPrompt(page, ['a106', 'a306'])
  expect(mixed).toContain(TWIRL)
  expect(mixed.match(/unlike its mannequins/g)).toHaveLength(1)
  // The weapon a run's bare actions carry changes nothing for an action that names its own.
  expect(await sheetPrompt(page, ['a001', 'a106'], { carried: 'sword' })).toContain(`${turns('blade')}, holding a sword in the leading hand; facing the viewer;`)
  // In weapon mode the weapon is laid over the guide's hand afterwards, so the body has to stay as the guide shows it.
  for (const mode of [{ caster: true }, { weaponMode: true }]) {
    expect(await sheetPrompt(page, ['a106'], mode)).toContain('Spin slash: spins in place with the blade extended; facing the viewer;')
    expect(await sheetPrompt(page, ['a405'], mode)).toContain('Whirlwind: spins low with the axe held out; facing the viewer;')
    expect(await sheetPrompt(page, ['a106', 'a405'], mode)).not.toMatch(/unlike its mannequins|one full turn/)
  }
})

test('no action text holds a semicolon, which separates the parts of a row', async ({ page }) => {
  await page.goto('/')
  const split = await page.evaluate(async () => {
    const { CATALOG } = await import(/* @vite-ignore */ '/src/lib/customActions/catalog.ts')
    return (CATALOG as { id: string; prompt: string; spell?: string; armed?: string }[])
      .filter(action => [action.prompt, action.spell, action.armed].some(text => text?.includes(';'))).map(action => action.id)
  })
  expect(split).toEqual([])
})

test('idle rows ask for breathing that can be seen, and every sheet for frames that differ', async ({ page }) => {
  await page.goto('/')
  const prompt = await sheetPrompt(page, ['a001', 'a002', 'a003'])
  for (const row of ['Row 1 — Idle · down', 'Row 3 — Idle · left', 'Row 5 — Idle · up']) {
    expect(prompt).toMatch(new RegExp(`${row}: standing idle with gentle breathing[^\\n]*rise one or two pixels`))
  }
  // A measure, so a held pose (a ready stance, a guard) shifts a little instead of bouncing or freezing.
  expect(prompt).toContain('neighbouring frames differ visibly, by a pixel or two even in a quiet pose')
  expect(await sheetPrompt(page, ['a502'])).toContain('neighbouring frames differ visibly')
  // A continuation row that holds one frame names one frame.
  expect(prompt).toContain('Row 2 — Idle · down (continued): frame 6 of 6 in column 1; leave columns 2–5 empty.')
})

/** How far each hand moves sideways along an action's row of the pose guide, as a share of the figure's height. */
function handTravel(page: Page, motion: string, frames: number, loop: boolean): Promise<{ front: number; back: number }> {
  return page.evaluate(async ({ motion, frames, loop }) => {
    const path = '/src/lib/customActions/poses.ts'
    const { samplePose, poseSkeleton } = await import(path)
    const row = Array.from({ length: frames }, (_, frame) => poseSkeleton(samplePose(motion, frame, frames, loop), 'down'))
    const span = (xs: number[]) => Math.max(...xs) - Math.min(...xs)
    return { front: span(row.map(skeleton => skeleton.handF.x)), back: span(row.map(skeleton => skeleton.handB.x)) }
  }, { motion, frames, loop })
}

test('a talk row asks for a gesture that changes with every frame, and its pose guide moves each hand in turn', async ({ page }) => {
  await page.goto('/')
  // “talking with small hand gestures” came back as four copies of one standing pose.
  expect(await sheetPrompt(page, ['a028'])).toMatch(/Row 1 — Talk: talks with lively hand gestures[^\n]*one open hand[^\n]*then the other[^\n]*; facing the viewer; seamless loop;/)
  // The mannequin leads the drawing, and seen from the front its hands did not move sideways at all.
  const travel = await handTravel(page, 'talk', 4, true)
  expect(travel.front).toBeGreaterThan(0.08)
  expect(travel.back).toBeGreaterThan(0.08)
})

test('a raised staff cast and a staff heal are told apart by what the staff does', async ({ page }) => {
  await page.goto('/')
  // Both were drawn as one pose: the staff upright at the side and one hand opened.
  const prompt = await sheetPrompt(page, ['a603', 'a607'])
  // Asked only to lift the staff "high overhead", the cleric still left it standing on the ground in both rows.
  expect(prompt).toMatch(/Row 1 — Raised cast: lifts the whole staff off the ground with both hands[^\n]*both arms stretched up[^\n]*lower end of the staff above the waist[^\n]*; facing the viewer; plays once;/)
  expect(prompt).toMatch(/Row \d — Heal: leaves the staff planted on the ground[^\n]*raises only the open free hand[^\n]*above the head[^\n]*; facing the viewer; plays once;/)
  // The heal's guide raises the free hand alone, so its row is not the raised cast's row again.
  const [heal, cast] = [await handTravel(page, 'staffHeal', 6, false), await handTravel(page, 'castRaise', 6, false)]
  expect(heal.back).toBeGreaterThan(0.08)
  expect(heal.front).toBeLessThan(0.03)
  expect(cast.front).toBeGreaterThan(0.03)
})

test('a sheet with a held weapon says the weapon moves with the hand that grips it', async ({ page }) => {
  await page.goto('/')
  const MOVES = 'A held weapon travels with the hand that grips it'
  // The guide lifted the cleric's staff arm and the staff stayed where the frame before had it.
  expect(await sheetPrompt(page, ['a603', 'a607'])).toContain(MOVES)
  expect(await sheetPrompt(page, ['a102'])).toContain(MOVES)
  expect(await sheetPrompt(page, ['m205'])).toContain(MOVES)
  // One armed row is enough: the rule is for the sheet, the “holding a …” text for the row.
  const mixed = await sheetPrompt(page, ['a001', 'a102'])
  expect(mixed).toContain(MOVES)
  expect(mixed.match(/holding a sword in the leading hand/g)).toHaveLength(1)
  // Bare-handed sheets, casters and empty-hand weapon layers hold nothing to move.
  expect(await sheetPrompt(page, ['a001', 'a020'])).not.toContain(MOVES)
  expect(await sheetPrompt(page, ['a102'], { caster: true })).not.toContain(MOVES)
  expect(await sheetPrompt(page, ['a102'], { weaponMode: true })).not.toContain(MOVES)
})

test('on a run with one kind of weapon, the actions a fighter performs weapon in hand keep it; busy hands, spells, a caster and weapon mode do not', async ({ page }) => {
  await page.goto('/')
  const MOVES = 'A held weapon travels with the hand that grips it'
  // The town guard let go of the spear to guard, and the barbarian fell without the axe.
  const guard = await sheetPrompt(page, ['a015', 'a301'], { carried: 'spear' })
  expect(guard).toContain('Row 1 — Guard: braced defensive stance with raised forearms, holding a spear in the leading hand; facing left in profile;')
  expect(guard).toContain('Spear ready: ready stance with the spear pointed forward, holding a spear in the leading hand;')
  expect(await sheetPrompt(page, ['a022'], { carried: 'axe' })).toContain('collapses face down, holding an axe in the leading hand;')
  expect(await sheetPrompt(page, ['a401'])).toContain('ready stance holding an axe, holding an axe in the leading hand;')
  // The Max+2 hammer shares the axe's weapon layer, but what the hand holds is a hammer, in its own row and in the rows beside it.
  const hammer = await sheetPrompt(page, ['m203', 'a002'], { carried: 'hammer' })
  expect(hammer).toContain('raises a heavy hammer overhead and slams it down, holding a hammer in the leading hand;')
  expect(hammer.match(/holding a hammer in the leading hand/g)).toHaveLength(2)
  expect(hammer).not.toContain('axe')
  // A sheet of nothing but carried rows still says how a held weapon moves; the Max+2 dodge carries like any other.
  const moving = await sheetPrompt(page, ['a001', 'a004', 'a018', 'm206'], { carried: 'sword' })
  expect(moving.match(/holding a sword in the leading hand/g)).toHaveLength(4)
  expect(moving).toContain(MOVES)
  // Hands that are busy or that fight bare hold nothing: a potion, a wave, a punch, a ladder, a crate, a spell.
  const busy = await sheetPrompt(page, ['a016', 'a020', 'a023', 'a027', 'a708', 'a801'], { carried: 'sword' })
  expect(busy).not.toContain('holding a sword')
  expect(busy).not.toContain(MOVES)
  // A run that carries nothing is written as before, and a caster or an empty-hand weapon layer holds nothing at all.
  expect(await sheetPrompt(page, ['a015', 'a301'])).toContain('Row 1 — Guard: braced defensive stance with raised forearms; facing left in profile;')
  for (const mode of [{ caster: true }, { weaponMode: true }]) {
    expect(await sheetPrompt(page, ['a015'], { ...mode, carried: 'spear' })).not.toContain('holding a spear')
  }
})

test('the weapon a run carries is the one kind its actions use: none when they use two kinds or no weapon', async ({ page }) => {
  await page.goto('/')
  const carried = await page.evaluate(async () => {
    const { carriedWeapon } = await import(/* @vite-ignore */ '/src/lib/customActions/catalog.ts')
    const runs = [['a015', 'a301', 'a302'], ['a001', 'a004'], ['a101', 'a501'], ['a001', 'm207'], ['a301', 'no-such-action'], [], ['a001', 'm203'], ['m203', 'm207']]
    return runs.map(ids => (carriedWeapon as (ids: string[]) => string | undefined)(ids) ?? null)
  })
  // A hammer and an axe are two things to hold, though one weapon layer serves both.
  expect(carried).toEqual(['spear', null, null, 'axe', 'spear', null, 'hammer', null])
})

test('Character Studio keeps a run’s one weapon in hand between attacks until the user unticks it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto('/api-image/custom')
  await page.getByLabel('Character description').fill('town guard')
  await page.getByRole('button', { name: 'Browse all actions' }).click()
  const drawer = page.locator('.ant-drawer').filter({ hasText: 'Action selection' })
  for (const id of ['a015', 'a301']) await drawer.locator(`[data-action-id="${id}"] .ca-toggle`).click()
  await drawer.getByRole('button', { name: 'Close' }).click()
  const generate = page.locator('.ca-job[data-job="1"]').getByRole('button', { name: 'Generate', exact: true })
  const prompt = page.getByRole('dialog').getByLabel('Image description')

  await generate.click()
  await expect(prompt).toHaveValue(/Guard: braced defensive stance with raised forearms, holding a spear in the leading hand;/)
  await page.keyboard.press('Escape')
  await expect(prompt).toBeHidden()

  await page.getByText('Advanced settings', { exact: true }).click()
  await page.getByLabel('Keep the weapon in hand between attacks').uncheck()
  await generate.click()
  await expect(prompt).toHaveValue(/Guard: braced defensive stance with raised forearms; facing left in profile;/)
  await expect(prompt).toHaveValue(/Spear ready: ready stance with the spear pointed forward, holding a spear in the leading hand;/)
  await page.keyboard.press('Escape')
  await expect(prompt).toBeHidden()

  // The hint names every action that carries, and a caster, who holds nothing, shows the box off.
  const keep = page.getByLabel('Keep the weapon in hand between attacks')
  await keep.check()
  await expect(page.getByText(/idle, walk, run, jump, crouch, guard, dodge, hurt, stunned, knocked down and defeated/)).toBeVisible()
  await page.getByRole('switch', { name: 'No weapons — cast spells instead' }).click()
  await expect(keep).toBeDisabled()
  await expect(keep).not.toBeChecked()
  await page.getByRole('switch', { name: 'No weapons — cast spells instead' }).click()
  await expect(keep).toBeChecked()
})

test('a spell effect is asked to build, peak at the release and fade, in solid pixels that take no colour from the background', async ({ page }) => {
  await page.goto('/')
  // The fire mage's flame was drawn in the release frame only.
  const BUILDS = 'A spell effect grows across its action: small at the hands as the gesture begins, larger and brighter in each frame up to the release, and a few last sparks in the frame after. A looping spell shows its effect at full size in every frame.'
  // Asked for a glow, the model drew a see-through one that took on the background's colour: the frost witch's ice
  // came back green on a green background, and purple on a magenta one.
  const SOLID = 'Draw every spell effect as the character is drawn: solid, hard-edged pixels in the effect’s own colours. No soft glow, haze, halo or see-through part, and none of the background colour mixed into it; the background stays flat right up to the effect’s edge.'
  expect(await sheetPrompt(page, ['a801', 'a804'])).toContain(`${BUILDS} ${SOLID}`)
  expect(await sheetPrompt(page, ['a501'], { caster: true })).toContain(`${BUILDS} ${SOLID}`)
  // It stays small and inside its cell, and a sheet without spells is still told to draw no effects.
  expect(await sheetPrompt(page, ['a801'])).toContain('small, attached to the hands or feet and inside that frame’s cell')
  expect(await sheetPrompt(page, ['a801'])).not.toMatch(/faint glow|fading trace/)
  const plain = await sheetPrompt(page, ['a001'])
  expect(plain).not.toContain('A spell effect grows')
  expect(plain).not.toContain('Draw every spell effect')
  expect(plain).toContain('scenery or effects')
})

test('no action asks for a glow, an aura, a beam or a haze, which the sheet’s last line rules out', async ({ page }) => {
  await page.goto('/')
  const soft = await page.evaluate(async () => {
    const { CATALOG } = await import(/* @vite-ignore */ '/src/lib/customActions/catalog.ts')
    return (CATALOG as { id: string; prompt: string; spell?: string }[])
      .filter(action => /glow|aura|halo|haze|shimmer|mist|smoke|beam|of energy|light particles/i.test(`${action.prompt} ${action.spell ?? ''}`)).map(action => action.id)
  })
  expect(soft).toEqual([])
  // The effects are still asked for, in words for solid shapes.
  const magic = await sheetPrompt(page, ['a805', 'a807', 'a808', 'a809', 'a811'])
  for (const words of ['a steady spell at the palms', 'rings of bright sparks rise around the body', 'bright runes gather', 'a spell circle of bright lines', 'a gentle stream of healing sparks']) {
    expect(magic).toContain(words)
  }
  expect(await sheetPrompt(page, ['a806', 'a812'])).toContain('a growing solid orb of magic')
  expect(await sheetPrompt(page, ['a806', 'a812'])).toContain('a burst of bright sparks')
  // A weapon action drawn for a caster is worded the same way.
  const caster = await sheetPrompt(page, ['m204', 'm205', 'm207'], { caster: true })
  for (const words of ['a straight solid bolt of magic', 'trailing an arc of bright sparks', 'sparks gathering at the fists']) expect(caster).toContain(words)
})

test('idle and walk can be asked for in three-quarter view, and the diagonal set holds idle, walk and run both ways', async ({ page }) => {
  await page.goto('/')
  // Run had both diagonals and walk only the far one, so an eight-direction character could not stand still or walk toward the viewer.
  const prompt = await sheetPrompt(page, ['a029', 'a030', 'a031'])
  // Told only that the body is turned halfway, the squire's idle still came back facing the viewer squarely.
  expect(prompt).toMatch(/Row 1 — Idle · down-left: standing idle with gentle breathing: [^\n]*rise one or two pixels[^\n]*; facing down-left in a three-quarter front view, [^\n;]*halfway between facing the viewer and facing left[^\n;]*point toward the lower-left corner[^\n;]*far shoulder[^\n;]*; seamless loop;/)
  // Told only “three-quarter back view”, the squire's idle came back as a side profile with the face showing.
  // Told that the back shows and the face is turned away, it came back once turned and once as a straight back view.
  expect(prompt).toMatch(/Row \d — Idle · up-left: standing idle with gentle breathing: [^\n]*; facing up-left in a three-quarter back view, [^\n;]*halfway between facing away and facing left[^\n;]*feet point away toward the upper-left corner with the heels nearest the viewer[^\n;]*only a cheek and an ear show at the left edge of the head, with no eye[^\n;]*neither the straight back view nor a side profile; seamless loop;/)
  expect(prompt).toMatch(/Row \d — Walk · down-left: walking cycle with alternating steps; facing down-left in a three-quarter front view, [^\n;]*; seamless loop;/)
  // Told where the face, chest and toes point, the idle still came back as the appearance reference's front view: only the head had turned.
  expect(prompt).toMatch(/Row 1 — Idle · down-left: [^\n]*the whole body, not the head alone, is turned halfway[^\n;]*never the straight front view; seamless loop;/)
  const turned = 'A three-quarter row is turned as its mannequins are turned: their toes, and the nose or cheek at the edge of the head, mark the way the whole character faces.'
  const noSuchView = 'Where Reference 2 shows no view at that angle, draw the same character turned to it rather than reusing a front, side or back view.'
  expect(prompt).toContain(`${turned} ${noSuchView}`)
  const unreferenced = await sheetPrompt(page, ['a029'], { noReference: true })
  expect(unreferenced).toContain(turned)
  expect(unreferenced).not.toContain('Reference 2')
  // A sheet of straight views is told nothing about turned rows, and the Max+2 diagonals are told as the basic ones are.
  expect(await sheetPrompt(page, ['a001', 'a002', 'a003'])).not.toContain('three-quarter')
  expect(await sheetPrompt(page, ['m213'])).toContain(turned)
  const set = await page.evaluate(async () => {
    const path = '/src/lib/customActions/catalog.ts'
    const { DIAGONAL_SET, CATALOG_BY_ID } = await import(path)
    return (DIAGONAL_SET as string[]).map(id => {
      const action = CATALOG_BY_ID.get(id)
      return `${action.motion} ${String(action.facingText).includes('front') ? 'front' : String(action.facingText).includes('back') ? 'back' : 'straight'} ${action.frames}`
    })
  })
  expect(set).toEqual(['idle front 6', 'idle back 6', 'walk front 6', 'walk back 6', 'run front 6', 'run back 6'])

  await page.addInitScript(() => localStorage.setItem('spritebook_lang', 'en'))
  await page.goto('/api-image/custom')
  await page.getByRole('button', { name: 'Diagonal (6)' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'actions selected' })).toHaveText('6 actions selected · 36 frames')
  await expect(page.getByRole('button', { name: 'Remove Idle · down-left' })).toBeVisible()
})

/** Where the guide's mannequin has its joints for one frame of an action, in figure heights from the ground point. */
async function guideJoints(page: Page, id: string, frame: number): Promise<Record<string, { x: number; y: number }>> {
  return page.evaluate(async ({ id, frame }) => {
    const paths = ['/src/lib/customActions/catalog.ts', '/src/lib/customActions/poses.ts']
    const [{ CATALOG_BY_ID, viewOf }, { samplePose, poseSkeleton }] = await Promise.all(paths.map(path => import(path)))
    const action = CATALOG_BY_ID.get(id)
    return poseSkeleton(samplePose(action.motion, frame, action.frames, action.loop), viewOf(action))
  }, { id, frame })
}

test('the pose guide draws three-quarter rows turned halfway, not as a side or back view', async ({ page }) => {
  await page.goto('/')
  // The guide drew these rows in pure profile (or from behind) while the text asked for a three-quarter view.
  const across = (joints: Record<string, { x: number; y: number }>) => joints.shoulderF!.x - joints.shoulderB!.x
  const [side, front, back] = [await guideJoints(page, 'a002', 0), await guideJoints(page, 'a001', 0), await guideJoints(page, 'a003', 0)]
  // The straight views are drawn as they always were: no width in profile, the leading side on the left from the front.
  expect(across(side)).toBeCloseTo(0, 5)
  expect(across(front)).toBeCloseTo(-0.18, 5)
  expect(across(back)).toBeCloseTo(0.18, 5)
  for (const id of ['a029', 'a031', 'm212']) {
    // Turned toward the viewer: the near shoulder shows to the right of the far one, about 70% of a front view's width.
    const width = across(await guideJoints(page, id, 0))
    expect(width).toBeGreaterThan(0.1)
    expect(width).toBeLessThan(Math.abs(across(front)))
  }
  for (const id of ['a030', 'm213', 'm214']) {
    // Turned away: the near shoulder shows to the left of the far one.
    const width = across(await guideJoints(page, id, 0))
    expect(width).toBeLessThan(-0.1)
    expect(width).toBeGreaterThan(-Math.abs(across(front)))
  }
  // A three-quarter figure still heads for the left of the picture: a runner leans that way, and a walker strides along it.
  for (const id of ['m212', 'm213']) {
    const runner = await guideJoints(page, id, 0)
    expect(runner.head!.x).toBeLessThan(runner.hip!.x - 0.03)
  }
  const stride = await guideJoints(page, 'a031', 0)
  expect(Math.abs(stride.footF!.x - stride.footB!.x)).toBeGreaterThan(0.08)

  const drawn = await page.evaluate(async () => {
    const paths = ['/src/lib/customActions/catalog.ts', '/src/lib/customActions/jobs.ts']
    const [{ CATALOG_BY_ID }, { planJobs, renderGuide }] = await Promise.all(paths.map(path => import(path)))
    const pixels = async (id: string) => {
      const [plan] = planJobs([{ id, frames: CATALOG_BY_ID.get(id).frames }], 1, false)
      const bitmap = await createImageBitmap(await renderGuide(plan))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0)
      const { data } = ctx.getImageData(0, 0, bitmap.height, bitmap.height)
      // The eye markers are the darkest pixels of a guide, darker than its outline.
      let eyes = 0
      for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 0 && data[i]! <= 30 && data[i + 1]! <= 20) eyes++
      return { text: Array.from(data).join(','), eyes }
    }
    const [quarterFront, quarterBack, profile, back] = await Promise.all(['a029', 'a030', 'a002', 'a003'].map(pixels))
    return {
      frontDiffers: quarterFront!.text !== profile!.text, backDiffers: quarterBack!.text !== back!.text,
      eyes: [quarterFront!.eyes, profile!.eyes, quarterBack!.eyes, back!.eyes],
    }
  })
  expect(drawn.frontDiffers).toBe(true)
  expect(drawn.backDiffers).toBe(true)
  // Two eyes show in a three-quarter front view and one in profile; none from behind, turned or not.
  expect(drawn.eyes[1]).toBeGreaterThan(0)
  expect(drawn.eyes[0]).toBe(drawn.eyes[1]! * 2)
  expect(drawn.eyes[2]).toBe(0)
  expect(drawn.eyes[3]).toBe(0)
})

test('a three-quarter mannequin shows which way it is turned: toes on both feet and a nose or cheek at the edge of the head', async ({ page }) => {
  await page.goto('/')
  // Two eyes on an upright stick body read as a front view, and the squire's idle was drawn facing the viewer squarely.
  const marks = await page.evaluate(async () => {
    const paths = ['/src/lib/maxPoseGuide.ts', '/src/lib/customActions/poses.ts']
    const [{ drawChibiGuideMannequin }, { samplePose, poseSkeleton, GROUND_LINE }] = await Promise.all(paths.map(path => import(path)))
    const cell = 128, below = 16
    const draw = (motion: string, frame: number, view: string) => {
      const canvas = new OffscreenCanvas(cell, cell + below)
      const ctx = canvas.getContext('2d')!
      const skeleton = poseSkeleton(samplePose(motion, frame, 6, true), view)
      drawChibiGuideMannequin(ctx, skeleton, view, 0, 0, cell)
      return { skeleton, data: ctx.getImageData(0, 0, cell, cell + below).data }
    }
    /** The lowest row any frame of a stride paints: feet come down on the ground line, and their toes must still fit under it. */
    const lowestStep = (view: string) => Math.max(...['walk', 'run'].flatMap(motion => [0, 1, 2, 3, 4, 5].map(frame => {
      const { data } = draw(motion, frame, view)
      let lowest = -1
      for (let i = 3; i < data.length; i += 4) if (data[i]! >= 128) lowest = Math.max(lowest, Math.floor(i / 4 / cell))
      return lowest
    })))
    const measure = (view: string) => {
      const { skeleton, data } = draw('idle', 0, view)
      /** How far the rows from `from` to `to` are painted: their leftmost and rightmost columns and their lowest row. */
      const span = (from: number, to: number) => {
        let left = cell, right = -1, bottom = -1
        for (let y = Math.round(from); y < Math.round(to); y++) for (let x = 0; x < cell; x++) {
          if (data[(y * cell + x) * 4 + 3]! < 128) continue
          left = Math.min(left, x); right = Math.max(right, x); bottom = Math.max(bottom, y)
        }
        return { left, right, bottom }
      }
      const ground = cell * GROUND_LINE
      const feet = span(ground - cell * 0.05, cell + below), shins = span(ground - cell * 0.18, ground - cell * 0.1), head = span(0, cell * 0.37)
      const headX = cell / 2 + skeleton.head.x * cell * 0.72
      // The face is the mannequin's light gold and the back of a head its darker gold: how much face shows at the head's left edge.
      let face = 0
      for (let y = 0; y < Math.round(cell * 0.33); y++) for (let x = 0; x < headX - cell * 0.12; x++) if (data[(y * cell + x) * 4 + 3]! >= 128 && data[(y * cell + x) * 4]! > 220) face++
      return { toes: shins.left - feet.left, heels: feet.right - shins.right, nose: (headX - head.left) - (head.right - headX), lowest: Math.max(feet.bottom, lowestStep(view)), face }
    }
    return Object.fromEntries(['down', 'downLeft', 'left', 'upLeft', 'up'].map(view => [view, measure(view)]))
  })
  for (const view of ['downLeft', 'upLeft']) {
    // The toes reach past the shins on the side the figure is turned to, and nothing sticks out behind the heels.
    expect(marks[view]!.toes, view).toBeGreaterThanOrEqual(6)
    expect(marks[view]!.heels, view).toBeLessThanOrEqual(1)
  }
  // The straight views say where they face with their eyes alone, and are drawn as they always were.
  for (const view of ['down', 'left', 'up']) expect(Math.abs(marks[view]!.toes), view).toBeLessThanOrEqual(1)
  // A head turned aside carries a nose on the side it is turned to: plain to see from the front, only its tip from behind.
  expect(marks.downLeft!.nose).toBeGreaterThanOrEqual(4)
  expect(marks.upLeft!.nose).toBeGreaterThanOrEqual(2)
  expect(marks.upLeft!.nose).toBeLessThan(marks.downLeft!.nose)
  for (const view of ['down', 'left', 'up']) expect(Math.abs(marks[view]!.nose), view).toBeLessThanOrEqual(1)
  // Seen from behind the head is all hair; turned halfway, a sliver of face shows at its edge. A straight back view came back without it.
  expect(marks.up!.face).toBe(0)
  expect(marks.upLeft!.face).toBeGreaterThan(20)
  // A foot on the ground line leaves little room below it: toes that point toward the viewer still end inside the cell, standing or in mid-stride.
  for (const view of Object.keys(marks)) expect(marks[view]!.lowest, view).toBeLessThan(128)
})

test('the Max+2 guide draws its three diagonal rows in the view their actions ask for', async ({ page }) => {
  await page.goto('/')
  // The rows were told to run and walk in three-quarter view while their guide drew a plain profile and two plain back views.
  const rows = await page.evaluate(async () => {
    const paths = ['/src/lib/maxPoseGuide.ts', '/src/lib/customActions/poses.ts', '/src/lib/customActions/catalog.ts', '/src/lib/reskinPresets/render.ts']
    const [{ renderMaxPoseGuideCanvas, drawGuideCell }, { samplePose, poseSkeleton }, { CATALOG_BY_ID, viewOf }, { crispAlpha }] = await Promise.all(paths.map(path => import(path)))
    const size = 128
    const guide = renderMaxPoseGuideCanvas(2, false, size) as HTMLCanvasElement
    const cell = (canvas: HTMLCanvasElement, left: number, top: number) => canvas.getContext('2d')!.getImageData(left, top, size, size).data
    /** How many pixels of a guide cell differ from one frame of a motion drawn in a view, on a sheet of the guide's size. */
    const apart = (motion: string, view: string, frame: number, left: number, top: number) => {
      const canvas = document.createElement('canvas')
      canvas.width = guide.width
      canvas.height = guide.height
      drawGuideCell(canvas.getContext('2d')!, poseSkeleton(samplePose(motion, frame, 6, true), view), { view, mirror: false }, left, top, size)
      crispAlpha(canvas)
      const [a, b] = [cell(guide, left, top), cell(canvas, left, top)]
      let count = 0
      for (let i = 0; i < a.length; i += 4) if ([0, 1, 2, 3].some(channel => Math.abs(a[i + channel]! - b[i + channel]!) > 16)) count++
      return count
    }
    return ([[11, 'm212'], [12, 'm213'], [13, 'm214']] as const).flatMap(([row, id]) => [0, 3].map(frame => {
      const action = CATALOG_BY_ID.get(id)
      const left = frame * size, top = row * size
      return { id, frame, view: viewOf(action), fromTurned: apart(action.motion, viewOf(action), frame, left, top), fromStraight: apart(action.motion, action.facing, frame, left, top) }
    }))
  })
  expect(rows.map(row => row.view)).toEqual(['downLeft', 'downLeft', 'upLeft', 'upLeft', 'upLeft', 'upLeft'])
  for (const row of rows) {
    // A browser smooths the edges of a full sheet and of one figure a little differently: a few dozen pixels of 16,384.
    expect(row.fromTurned, `${row.id} frame ${row.frame}`).toBeLessThanOrEqual(48)
    expect(row.fromStraight, `${row.id} frame ${row.frame}`).toBeGreaterThan(400)
  }
})

test('a stunned character is asked to sway from side to side, and its guide tips the head each way', async ({ page }) => {
  await page.goto('/')
  // “Dazed and wobbling” over a guide that barely moved came back as four frames of standing still.
  expect(await sheetPrompt(page, ['a013'])).toMatch(/Row 1 — Stunned: dazed and swaying on the spot: the head and body tip toward one side, then toward the other[^\n]*; facing the viewer; seamless loop;/)
  // Seen from the front, only the tilt of the whole figure moves the head sideways.
  const heads = await Promise.all([0, 1, 2, 3].map(async frame => (await guideJoints(page, 'a013', frame)).head!.x))
  expect(Math.max(...heads) - Math.min(...heads)).toBeGreaterThan(0.1)
  expect(Math.sign(heads[0]!)).toBe(-Math.sign(heads[2]!))
})
