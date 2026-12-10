#!/usr/bin/env node
/**
 * Fills the Sample Library (public/samples): runs every recipe of src/lib/sampleLibrary/recipes.ts (characters),
 * turnaroundRecipes.ts (characters seen from every side), assetRecipes.ts (weapons, objects, effects) and
 * backgroundRecipes.ts (scrolling backgrounds) through the studios' own prompts, guides and clean-up, drawing with a
 * local image agent, and records the exact prompt beside each image.
 *
 * Run from frontend/ while the app (npm run dev) and the local image-agent bridge are up:
 *   SPRITEBOOK_IMAGE_AGENT_TOKEN=<token> node scripts/generate-samples.mjs [options]
 *     --url=http://127.0.0.1:5173   where the app is served
 *     --provider=codex              codex, antigravity or claude
 *     --only=id,id                  recipes to run (default: all)
 *     --parallel=2                  recipes drawn at once (keep within the bridge's concurrency)
 *     --force                       draw everything again
 *     --force-sheets                draw the sheets again, keep a character's appearance reference
 *     --stale                       draw again only what was drawn from a prompt the studio has since changed
 *
 * The agent's original images are kept in .samples-raw/ (not committed). A second run reuses them, so a change to
 * the clean-up can be checked without drawing again; the library always shows the prompt that made each image.
 */
import { chromium } from '@playwright/test'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC_DIR = join(ROOT, 'public', 'samples')
const RAW_DIR = join(ROOT, '.samples-raw')
const MANIFEST = join(PUBLIC_DIR, 'manifest.json')
const PROVIDERS = ['codex', 'antigravity', 'claude']
const RAW_PREVIEW_EDGE = 1600
/** A turnaround card shows three cells of at most 176 px to a row, on screens of up to twice that density. */
const GRID_PREVIEW_EDGE = 1056
const REFERENCE_PREVIEW_EDGE = 1024
const QUOTA_STATUS = 429
const DRAW_ATTEMPTS = 2
const LOOPBACK_HOSTS = ['127.0.0.1', 'localhost', '[::1]']
const EMPTY_MANIFEST = { format: 'spritebook-sample-library', version: 1, samples: [] }
/** A recipe id names a folder, so it is held to plain lowercase words. */
const RECIPE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/
const RENAME_ATTEMPTS = 6
const HELD_DELAY_MS = 150
const HELD_CODES = ['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY']
const REMOVE = { recursive: true, force: true, maxRetries: RENAME_ATTEMPTS, retryDelay: HELD_DELAY_MS }

class QuotaError extends Error {}

/** The page is handed the bridge token, so it must be the app on this machine and nothing else. */
function localUrl(value) {
  let url
  try { url = new URL(value) } catch { throw new Error(`--url is not a URL: ${value}`) }
  if (!LOOPBACK_HOSTS.includes(url.hostname)) throw new Error('--url must be on this machine (127.0.0.1, localhost or [::1]).')
  return url.href
}

function readOptions(argv) {
  const flags = Object.fromEntries(argv.filter(arg => arg.startsWith('--')).map(arg => {
    const split = arg.indexOf('=')
    return split < 0 ? [arg.slice(2), 'true'] : [arg.slice(2, split), arg.slice(split + 1)]
  }))
  const provider = flags.provider ?? 'codex'
  if (!PROVIDERS.includes(provider)) throw new Error(`--provider must be one of ${PROVIDERS.join(', ')}.`)
  const token = process.env.SPRITEBOOK_IMAGE_AGENT_TOKEN ?? ''
  if (token.length < 32) throw new Error('Set SPRITEBOOK_IMAGE_AGENT_TOKEN to the token the local bridge was started with.')
  return {
    url: localUrl(flags.url ?? 'http://127.0.0.1:5173'), provider, token,
    only: flags.only ? flags.only.split(',').filter(Boolean) : null,
    parallel: Math.max(1, Math.min(4, Number(flags.parallel ?? 2) || 1)),
    forceReference: flags.force === 'true',
    forceSheets: flags.force === 'true' || flags['force-sheets'] === 'true',
    stale: flags.stale === 'true',
  }
}

const sha256 = buffer => createHash('sha256').update(buffer).digest('hex')

/**
 * An agent's image from an earlier run with its record, or null when either is missing or unreadable, the record
 * lacks its prompt, or the two do not belong together (a run that stopped between writing them).
 */
async function readCached(imagePath, metaPath) {
  if (!existsSync(imagePath) || !existsSync(metaPath)) return null
  let meta
  try { meta = JSON.parse(await readFile(metaPath, 'utf8')) } catch { return null }
  if (typeof meta?.prompt !== 'string' || !PROVIDERS.includes(meta.provider)) return null
  const image = await readFile(imagePath)
  // A record from before images were fingerprinted has no hash and is taken as it stands.
  return meta.sha256 && meta.sha256 !== sha256(image) ? null : { image, meta }
}

/** The manifest so far. Only a missing file starts an empty one: a manifest that cannot be read must not be overwritten. */
async function readManifest() {
  let text
  try { text = await readFile(MANIFEST, 'utf8') } catch (error) {
    if (error.code === 'ENOENT') return { ...EMPTY_MANIFEST }
    throw error
  }
  let manifest
  try { manifest = JSON.parse(text) } catch {
    throw new Error(`${MANIFEST} is not valid JSON. Repair or delete it, then run again.`)
  }
  if (manifest?.format !== EMPTY_MANIFEST.format || manifest.version !== EMPTY_MANIFEST.version || !Array.isArray(manifest.samples)) {
    throw new Error(`${MANIFEST} is not a version ${EMPTY_MANIFEST.version} sample manifest. Repair or delete it, then run again.`)
  }
  return manifest
}

/**
 * Renames, trying again when the target is briefly held: on Windows the dev server, a virus scanner or the indexer
 * can keep a file or folder open for a moment after it was written or removed.
 */
async function renameHeld(from, to) {
  for (let attempt = 1; ; attempt++) {
    try { return await rename(from, to) } catch (error) {
      if (attempt === RENAME_ATTEMPTS || !HELD_CODES.includes(error.code)) throw error
      await new Promise(resolve => setTimeout(resolve, HELD_DELAY_MS * attempt))
    }
  }
}

/**
 * Writes the manifest whole or not at all: to a second file first, then over the old one. Windows refuses to replace
 * a file another program has open (the dev server kept the manifest open for the length of a run), so a manifest
 * that stays held is written where it is instead: the samples are published by then, and a list that leaves them
 * out is the worse failure.
 */
async function writeManifest(manifest) {
  const draft = `${MANIFEST}.tmp`, text = JSON.stringify(manifest, null, 2) + '\n'
  await writeFile(draft, text)
  try { await renameHeld(draft, MANIFEST) } catch (error) {
    if (!HELD_CODES.includes(error.code)) throw error
    await writeFile(MANIFEST, text)
    await rm(draft, { force: true })
  }
}

/**
 * The manifest as the run goes on. Workers finish at different times, so their updates are written one after
 * another. A sample is listed here as soon as its files are published, so a write that fails is made good by the
 * next one, or by `save` at the end of the run.
 */
function openLedger(manifest, recipes) {
  const order = sample => recipes.findIndex(item => item.id === sample.id)
  let current = manifest, saved = true, writes = Promise.resolve()
  const write = () => {
    const writing = current
    return writeManifest(writing).then(() => { saved = writing === current })
  }
  return {
    /** Lists a finished sample. A failed write is reported for this sample and does not hold up those that follow. */
    record(entry) {
      current = { ...current, samples: [...current.samples.filter(sample => sample.id !== entry.id), entry].sort((a, b) => order(a) - order(b)) }
      saved = false
      writes = writes.catch(() => {}).then(write)
      return writes.catch(error => {
        throw new Error(`its files are in place, but the manifest could not be written (${error.message}). Run again: nothing is drawn twice.`)
      })
    },
    /** Writes whatever an earlier failure left unwritten. */
    async save() {
      await writes.catch(() => {})
      if (!saved) await write()
    },
  }
}

/** Helpers the page needs to pass images to and from this script. */
async function installHelpers(page) {
  await page.evaluate(() => {
    const toBase64 = blob => new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
    const toFile = async (base64, name, type = 'image/png') =>
      new File([await (await fetch(`data:${type};base64,${base64}`)).blob()], name, { type })
    const toWebp = async (blob, maxEdge) => {
      const bitmap = await createImageBitmap(blob)
      const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
      const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      return canvas.convertToBlob({ type: 'image/webp', quality: 0.9 })
    }
    window.__samples = { toBase64, toFile, toWebp, state: null }
  })
}

/**
 * Plans the recipe with the planner the Sample Library page uses (Character Studio's own batches and prompts) and
 * keeps the plan in the page for the later steps.
 */
function planCharacter(page, recipe) {
  return page.evaluate(async recipe => {
    const { renderGuide } = await import('/src/lib/customActions/jobs.ts')
    const { planRecipe } = await import('/src/lib/sampleLibrary/prompts.ts')
    const plan = planRecipe(recipe)
    const guides = await Promise.all(plan.plans.map(job => renderGuide(job)))
    window.__samples.state = { rows: plan.rows, plans: plan.plans, guides, pieces: [], reference: null }
    return {
      rows: plan.rows,
      referencePrompt: plan.referencePrompt,
      sheets: await Promise.all(plan.plans.map(async (job, index) => ({
        rows: job.rows.map(row => row.id), prompt: plan.prompts[index], guide: await window.__samples.toBase64(guides[index]),
      }))),
    }
  }, recipe)
}

/** Asks the agent for one image. `sheet` is the plan index whose pose guide and reference go with the request. */
function drawInPage(page, request) {
  return page.evaluate(async ({ provider, token, prompt, sheet }) => {
    const { generateAgentImage } = await import('/src/api.ts')
    const state = window.__samples.state
    // A character sheet goes with its pose guide and the appearance reference; an asset sheet with its layout guide.
    const references = sheet === null ? undefined : [state.guides[sheet], state.reference].filter(Boolean)
    try {
      return { png: await window.__samples.toBase64(await generateAgentImage(provider, prompt, token, undefined, references)) }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error), status: error?.status ?? 0 }
    }
  }, request)
}

/**
 * The guide that went to the agent with a kept image. It is kept beside the image, so the library goes on showing
 * what was sent after the studio's guide changes. An image from before guides were kept takes today's guide, which is
 * then kept for it.
 */
async function sentGuide(guidePath, guide) {
  if (!guide) return undefined
  if (existsSync(guidePath)) return (await readFile(guidePath)).toString('base64')
  await writeFile(guidePath, Buffer.from(guide, 'base64'))
  return guide
}

/**
 * Returns the agent's image for `name`, drawing it unless an earlier run already has it, with the guide (`guide`,
 * base64, when the sheet has one) that was sent with it. An image kept for other actions (`rows`, after a recipe
 * changed) is not this sheet and is drawn again; with `stale`, so is an image drawn from a prompt the studio no
 * longer writes.
 */
async function cachedDraw(page, rawDir, name, request, { force, stale, rows = [], guide }) {
  const imagePath = join(rawDir, `${name}.png`), metaPath = join(rawDir, `${name}.json`), guidePath = join(rawDir, `${name}-guide.png`)
  const cached = force ? null : await readCached(imagePath, metaPath)
  if (cached) {
    const { image, meta } = cached
    const sameSheet = (meta.rows ?? rows).join() === rows.join()
    if (sameSheet && (!stale || meta.prompt === request.prompt)) {
      return { png: image.toString('base64'), meta, reused: true, guide: await sentGuide(guidePath, guide) }
    }
  }
  let failure = ''
  for (let attempt = 1; attempt <= DRAW_ATTEMPTS; attempt++) {
    const started = Date.now()
    const result = await drawInPage(page, request)
    if (result.png) {
      const image = Buffer.from(result.png, 'base64')
      const meta = {
        prompt: request.prompt, provider: request.provider, rows, generatedAt: new Date().toISOString(),
        seconds: Math.round((Date.now() - started) / 1000), sha256: sha256(image),
      }
      // The record first: if the run stops before the image follows, the hash tells the next run they do not match.
      await writeFile(metaPath, JSON.stringify(meta, null, 2))
      if (guide) await writeFile(guidePath, Buffer.from(guide, 'base64'))
      await writeFile(imagePath, image)
      return { png: result.png, meta, reused: false, guide }
    }
    failure = result.error ?? 'the agent returned no image'
    if (result.status === QUOTA_STATUS) throw new QuotaError(failure)
    console.warn(`  ${name}: attempt ${attempt} failed (${result.status}): ${failure}`)
  }
  throw new Error(`${name}: ${failure}`)
}

function useReference(page, png) {
  return page.evaluate(async ({ png, edge }) => {
    const { compressReference } = await import('/src/lib/customActions/reference.ts')
    const raw = await window.__samples.toFile(png, 'reference.png')
    window.__samples.state.reference = await compressReference(raw)
    return window.__samples.toBase64(await window.__samples.toWebp(raw, edge))
  }, { png, edge: REFERENCE_PREVIEW_EDGE })
}

/** Cleans one generated sheet the way Character Studio does and reports what the clean-up found. */
function processCharacterSheet(page, index, png, studio) {
  return page.evaluate(async ({ index, png, studio, edge }) => {
    const { processActionSheet } = await import('/src/lib/customActions/pipeline.ts')
    const { faceSideViews } = await import('/src/lib/customActions/facing.ts')
    const state = window.__samples.state
    const plan = state.plans[index]
    const raw = await window.__samples.toFile(png, `sheet-${index + 1}.png`)
    const bitmap = await createImageBitmap(raw)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    const cleanup = { keyBackground: true, aiCutout: false, background: studio.background }
    const { file, aspectWarning, report } = await processActionSheet(raw, plan, studio.cell, cleanup, new AbortController().signal)
    // As in the studio, the facing check is a correction on top of a usable sheet: if it cannot run, the sheet stays as cleaned.
    const faced = await faceSideViews(file, plan.rows, studio.cell, state.reference)
      .catch(error => ({ file, mirrored: [], facingError: error instanceof Error ? error.message : String(error) }))
    state.pieces[index] = { plan, file: faced.file }
    return {
      ...size, facingError: faced.facingError,
      preview: await window.__samples.toBase64(await window.__samples.toWebp(raw, edge)),
      notes: {
        missing: (report?.missing ?? []).map(item => item.name),
        short: (report?.short ?? []).map(item => ({ id: item.name, found: item.found, expected: item.expected })),
        mirrored: faced.mirrored, aspect: aspectWarning,
      },
    }
  }, { index, png, studio, edge: RAW_PREVIEW_EDGE })
}

function assemble(page, cell) {
  return page.evaluate(async cell => {
    const { assembleAtlas } = await import('/src/lib/customActions/jobs.ts')
    const state = window.__samples.state
    return window.__samples.toBase64(await assembleAtlas(state.rows, cell, state.pieces.filter(Boolean)))
  }, cell)
}

/**
 * Plans a weapon, object or effect recipe with the planner the Sample Library page uses (the studio's own entries,
 * sheets and prompts), renders each sheet's layout guide and keeps the plan in the page for the later steps.
 */
function planAssets(page, recipe) {
  return page.evaluate(async recipe => {
    const { planAssetRecipe } = await import('/src/lib/sampleLibrary/prompts.ts')
    const { renderLayoutGuide } = await import('/src/lib/assetStudio/guide.ts')
    const plan = planAssetRecipe(recipe)
    const guides = await Promise.all(plan.plans.map(batch => renderLayoutGuide(recipe.kind, batch, plan.settings)))
    window.__samples.state = { kind: recipe.kind, rows: plan.rows, plans: plan.plans, settings: plan.settings, unit: plan.unit, guides, pieces: [], reference: null }
    return {
      sheets: await Promise.all(plan.plans.map(async (batch, index) => ({
        rows: batch.rows.map(row => row.id), prompt: plan.prompts[index], guide: await window.__samples.toBase64(guides[index]),
      }))),
    }
  }, recipe)
}

/** Cleans one generated sheet the way its asset studio does and reports what the clean-up found. */
function processAssetSheet(page, index, png) {
  return page.evaluate(async ({ index, png, edge }) => {
    const { batchLayout, processSheet } = await import('/src/lib/assetStudio/process.ts')
    const { outputCell } = await import('/src/lib/assetStudio/plan.ts')
    const state = window.__samples.state
    const { kind, settings, unit } = state
    const plan = state.plans[index]
    const raw = await window.__samples.toFile(png, `sheet-${index + 1}.png`)
    const bitmap = await createImageBitmap(raw)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    const { file, report } = await processSheet(kind, raw, plan, batchLayout(kind, plan, unit, settings.relative), settings.background)
      .catch(error => { throw new Error(`the clean-up could not use sheet ${index + 1} (${error instanceof Error ? error.message : error})`) })
    state.pieces[index] = { plan, file, cell: outputCell(kind, plan.rows, unit) }
    return {
      ...size, preview: await window.__samples.toBase64(await window.__samples.toWebp(raw, edge)),
      notes: { missing: report.missing.map(item => ({ id: plan.rows[item.row].id, frame: item.frame })), aspect: report.aspect, screen: report.screen },
    }
  }, { index, png, edge: RAW_PREVIEW_EDGE })
}

/** Builds the sample's one sheet from its cleaned pieces, as the studio's result does, with each entry's place in it. */
function assembleAssets(page) {
  return page.evaluate(async () => {
    const { assembleSheet } = await import('/src/lib/assetStudio/process.ts')
    const { outputCell, sheetGrid } = await import('/src/lib/assetStudio/plan.ts')
    const { DEFAULT_FPS } = await import('/src/lib/assetStudio/results.ts')
    const { kind, rows, unit, pieces } = window.__samples.state
    const cell = outputCell(kind, rows, unit), grid = sheetGrid(kind, rows)
    const sheet = await assembleSheet(kind, rows, grid, cell, pieces.filter(Boolean))
    return {
      sheet: await window.__samples.toBase64(sheet), cell, columns: grid.columns, fps: DEFAULT_FPS[kind],
      rows: rows.map((row, index) => ({ id: row.id, frames: row.frames, at: grid.starts[index] })),
    }
  })
}

/**
 * Plans a background recipe with the planner the Sample Library page uses (Background Studio's own layers and
 * prompt), renders the sheet's layout guide and keeps the plan in the page for the later steps.
 */
function planBackground(page, recipe) {
  return page.evaluate(async recipe => {
    const { planBackgroundRecipe } = await import('/src/lib/sampleLibrary/prompts.ts')
    const { renderParallaxGuide } = await import('/src/lib/parallax/guide.ts')
    const plan = planBackgroundRecipe(recipe)
    const guide = await renderParallaxGuide(plan.layers, plan.settings)
    window.__samples.state = { layers: plan.layers, settings: plan.settings, view: plan.view, guides: [guide], reference: null, cut: null }
    return { view: plan.view, sheets: [{ rows: plan.layers.map(layer => layer.id), prompt: plan.prompt, guide: await window.__samples.toBase64(guide) }] }
  }, recipe)
}

/**
 * Cuts the generated sheet into its layers the way Background Studio does, builds the studio's result from them
 * (every layer set to repeat the way that suits it) and reports what the clean-up found.
 */
function processBackgroundSheet(page, png) {
  return page.evaluate(async ({ png, edge }) => {
    const { readSheet } = await import('/src/lib/parallax/process.ts')
    const { buildResult, joinedLayers } = await import('/src/lib/parallax/results.ts')
    const { toBase64, toFile, toWebp, state } = window.__samples
    const { layers, settings, view } = state
    const raw = await toFile(png, 'sheet-1.png')
    const bitmap = await createImageBitmap(raw)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    const cut = await readSheet(raw, layers.map(layer => layer.kind), view[1], settings.background)
      .catch(error => { throw new Error(`the clean-up could not use the sheet (${error instanceof Error ? error.message : error})`) })
    const result = await buildResult('sample', view, layers.map((layer, index) => ({
      label: layer.label, slug: layer.slug, kind: layer.kind, speed: layer.speed, drift: layer.drift, image: cut.layers[index],
    })))
    state.cut = { result, images: joinedLayers(result, cut.layers).map(joined => joined.image) }
    return {
      ...size, preview: await toBase64(await toWebp(raw, edge)),
      notes: { empty: cut.report.empty.map(index => layers[index].id), solid: cut.report.solid.map(index => layers[index].id) },
    }
  }, { png, edge: RAW_PREVIEW_EDGE })
}

/** The sample's layers as they repeat, back to front, and all of them in one picture, as the studio's result exports them. */
function assembleBackground(page) {
  return page.evaluate(async () => {
    const { drawnLayers } = await import('/src/lib/parallax/exports.ts')
    const { flatCanvas } = await import('/src/lib/parallax/view.ts')
    const { encodePng } = await import('/src/lib/imageFileInput.ts')
    const { canvasFile } = await import('/src/lib/spriteCanvas.ts')
    const { toBase64, state } = window.__samples
    const { result, images } = state.cut
    return {
      layers: await Promise.all(images.map(async (image, index) => ({
        id: state.layers[index].id, width: image.width, height: image.height, wrap: result.layers[index].wrap, png: await toBase64(await encodePng(image)),
      }))),
      flat: await toBase64(await canvasFile(flatCanvas(drawnLayers(result, images), state.view), 'flat.png')),
    }
  })
}

/**
 * Plans a turnaround recipe with the planner the Sample Library page uses (Character Turnaround's own grid and
 * prompt), renders the mannequin guide the studio sends with it and keeps the plan in the page for the later steps.
 */
function planTurnaround(page, recipe) {
  return page.evaluate(async recipe => {
    const { planTurnaroundRecipe } = await import('/src/lib/sampleLibrary/prompts.ts')
    const { renderDirectionPoseGuide } = await import('/src/lib/perfectDirections.ts')
    const plan = planTurnaroundRecipe(recipe)
    const guide = await renderDirectionPoseGuide(plan.pass)
    window.__samples.state = { options: plan.options, pass: plan.pass, guides: [guide], reference: null, grid: null }
    return { sheets: [{ rows: plan.pass.slots.filter(Boolean), prompt: plan.prompt, guide: await window.__samples.toBase64(guide) }] }
  }, recipe)
}

/**
 * Cuts the generated sheet into its directions and assembles the grid the way Character Turnaround does. The studio
 * refuses a sheet with an empty direction, so such a sheet fails the recipe here too: there is no grid to show.
 */
function processTurnaroundSheet(page, png) {
  return page.evaluate(async ({ png, edge }) => {
    const { buildBasicGrid, MissingDirectionsError } = await import('/src/lib/perfectDirections.ts')
    const { loadCanvas } = await import('/src/lib/spriteCanvas.ts')
    const { toBase64, toFile, toWebp, state } = window.__samples
    const raw = await toFile(png, 'sheet-1.png')
    const sheet = await loadCanvas(raw)
    try {
      state.grid = buildBasicGrid([sheet], [state.pass], state.options, null)
    } catch (error) {
      if (!(error instanceof MissingDirectionsError)) throw error
      throw new Error(`the cut-out found no figure facing ${error.slots.join(', ')}. Draw the sheet again with --force-sheets.`)
    }
    return { width: sheet.width, height: sheet.height, preview: await toBase64(await toWebp(raw, edge)), notes: {} }
  }, { png, edge: RAW_PREVIEW_EDGE })
}

/** The grid the studio assembled, every direction cut out in its square cell, and a lighter copy for the page to show. */
function assembleTurnaround(page) {
  return page.evaluate(async edge => {
    const { canvasFile } = await import('/src/lib/spriteCanvas.ts')
    const { toBase64, toWebp, state } = window.__samples
    const grid = await canvasFile(state.grid.canvas, 'grid.png')
    return { grid: await toBase64(grid), preview: await toBase64(await toWebp(grid, edge)) }
  }, GRID_PREVIEW_EDGE)
}

/**
 * Moves a published folder aside. A folder cannot move while another program has one of its files open, and no wait
 * outlasts a download the dev server never finished: the draft is dropped, the earlier sample stays as it was, and
 * the error says what holds it.
 */
async function stepAside(outDir, old, draft) {
  try { await renameHeld(outDir, old) } catch (error) {
    await rm(draft, REMOVE).catch(left => console.warn(`  ${draft} could not be removed yet (${left.message})`))
    if (!HELD_CODES.includes(error.code)) throw error
    throw new Error(`a file in ${outDir} is held open by another program, often the dev server after a page load was cut short. `
      + 'The earlier sample is untouched: restart that program and run again.', { cause: error })
  }
}

/**
 * Replaces a sample's public folder with `files` (name to base64), so no image of an earlier run is left behind. The
 * files are written beside the folder first and swapped in at the end: the old folder steps aside, the new one takes
 * its place, and only then is the old one removed. If the swap fails the old folder is put back, so the sample the
 * manifest lists is missing only for the moment of the swap.
 */
async function publish(id, files) {
  const outDir = join(PUBLIC_DIR, id), draft = join(PUBLIC_DIR, `${id}.tmp`), old = join(PUBLIC_DIR, `${id}.old.tmp`)
  await rm(draft, REMOVE)
  // A folder that stepped aside in an earlier run and could not be put back is the sample's only copy: it goes back first.
  if (existsSync(old) && !existsSync(outDir)) await renameHeld(old, outDir)
  await rm(old, REMOVE)
  await mkdir(draft, { recursive: true })
  await Promise.all([...files].map(([name, base64]) => writeFile(join(draft, name), Buffer.from(base64, 'base64'))))
  const replaces = existsSync(outDir)
  if (replaces) await stepAside(outDir, old, draft)
  try { await renameHeld(draft, outDir) } catch (error) {
    // The failure to report is the swap's; an old folder that cannot be put back is said as well, not instead.
    if (replaces) await renameHeld(old, outDir).catch(restore => console.warn(`  ${id}: the earlier sample is left in ${old} (${restore.message})`))
    throw error
  }
  // The sample is in place. A folder that is still held is no failure of the sample: the next run removes it.
  await rm(old, REMOVE).catch(error => console.warn(`  ${id}: ${old} could not be removed yet (${error.message})`))
}

/**
 * Draws and cleans every sheet of a plan, in order. Each sheet's guide and the agent's image (as a preview) are added
 * to `files`; the manifest records come back. `clean(index, png)` runs the studio's clean-up on one sheet.
 */
async function drawSheets(page, recipe, plan, options, files, { force, clean }) {
  const rawDir = join(RAW_DIR, recipe.id)
  const sheets = []
  for (const [index, sheet] of plan.sheets.entries()) {
    const name = `sheet-${index + 1}`
    const drawn = await cachedDraw(page, rawDir, name,
      { provider: options.provider, token: options.token, prompt: sheet.prompt, sheet: index }, { force, stale: options.stale, rows: sheet.rows, guide: sheet.guide })
    console.log(`  ${recipe.id}: ${name} ${drawn.reused ? 'reused' : `drawn in ${drawn.meta.seconds}s`}`)
    const processed = await clean(index, drawn.png)
    if (processed.facingError) console.warn(`  ${recipe.id}: ${name} facing check did not run: ${processed.facingError}`)
    files.set(`${name}-guide.png`, drawn.guide)
    files.set(`${name}-raw.webp`, processed.preview)
    sheets.push({
      prompt: drawn.meta.prompt, provider: drawn.meta.provider, rows: sheet.rows,
      guide: `${recipe.id}/${name}-guide.png`, raw: `${recipe.id}/${name}-raw.webp`,
      width: processed.width, height: processed.height, notes: processed.notes,
    })
  }
  return sheets
}

/** Draws one character: its appearance reference, then every action sheet with that reference. */
async function runCharacter(page, recipe, options, files) {
  const plan = await planCharacter(page, recipe)
  const { studio } = options
  const reference = await cachedDraw(page, join(RAW_DIR, recipe.id), 'reference',
    { provider: options.provider, token: options.token, prompt: plan.referencePrompt, sheet: null }, { force: options.forceReference, stale: options.stale })
  console.log(`  ${recipe.id}: reference ${reference.reused ? 'reused' : `drawn in ${reference.meta.seconds}s`}`)
  files.set('reference.webp', await useReference(page, reference.png))
  // A reference drawn again makes the old sheets a different character, so they are drawn again too.
  const sheets = await drawSheets(page, recipe, plan, options, files,
    { force: options.forceSheets || !reference.reused, clean: (index, png) => processCharacterSheet(page, index, png, studio) })
  files.set('atlas.png', await assemble(page, studio.cell))
  return {
    cell: studio.cell, fps: studio.fps, rows: plan.rows, atlas: `${recipe.id}/atlas.png`,
    reference: { prompt: reference.meta.prompt, provider: reference.meta.provider, image: `${recipe.id}/reference.webp` },
    sheets,
  }
}

/** Draws one set of weapons, objects or effects: every sheet with its layout guide, then the sample's one sheet. */
async function runAssets(page, recipe, options, files) {
  const plan = await planAssets(page, recipe)
  const sheets = await drawSheets(page, recipe, plan, options, files, { force: options.forceSheets, clean: (index, png) => processAssetSheet(page, index, png) })
  const { sheet, ...built } = await assembleAssets(page)
  files.set('sheet.png', sheet)
  return { ...built, sheet: `${recipe.id}/sheet.png`, sheets }
}

/** Draws one scrolling background: its one sheet with the layout guide, then every layer cut from it and the flat picture. */
async function runBackground(page, recipe, options, files) {
  const plan = await planBackground(page, recipe)
  const sheets = await drawSheets(page, recipe, plan, options, files, { force: options.forceSheets, clean: (_, png) => processBackgroundSheet(page, png) })
  const built = await assembleBackground(page)
  const layers = built.layers.map(({ png, ...layer }, index) => {
    files.set(`layer-${index + 1}.png`, png)
    return { ...layer, image: `${recipe.id}/layer-${index + 1}.png` }
  })
  files.set('flat.png', built.flat)
  return { view: plan.view, layers, flat: `${recipe.id}/flat.png`, sheets }
}

/** Draws one turnaround: its one sheet with the mannequin guide, then the grid of every direction cut from it. */
async function runTurnaround(page, recipe, options, files) {
  const plan = await planTurnaround(page, recipe)
  const sheets = await drawSheets(page, recipe, plan, options, files, { force: options.forceSheets, clean: (_, png) => processTurnaroundSheet(page, png) })
  const built = await assembleTurnaround(page)
  files.set('grid.png', built.grid)
  files.set('grid.webp', built.preview)
  return { grid: `${recipe.id}/grid.png`, preview: `${recipe.id}/grid.webp`, sheets }
}

/** What draws each kind of recipe; weapons, objects and effects share one path. */
const RUNNERS = { character: runCharacter, turnaround: runTurnaround, background: runBackground }

/**
 * Draws one recipe. Its public files are written only once every sheet is drawn and cleaned, so a run that stops
 * half-way leaves the sample as it was, matching its manifest entry.
 */
async function runRecipe(page, recipe, options) {
  if (!RECIPE_ID.test(recipe.id)) throw new Error(`Recipe id ${JSON.stringify(recipe.id)} cannot name a folder.`)
  await mkdir(join(RAW_DIR, recipe.id), { recursive: true })
  const files = new Map()
  const drawn = await (RUNNERS[recipe.kind] ?? runAssets)(page, recipe, options, files)
  await publish(recipe.id, files)
  return { id: recipe.id, kind: recipe.kind, generatedAt: new Date().toISOString(), ...drawn }
}

/** Draws recipes from the run's queue on one page until it is empty or the agent reports a limit. */
async function draw(page, run) {
  for (let recipe = run.queue.shift(); recipe && !run.stopped; recipe = run.queue.shift()) {
    try {
      await run.ledger.record(await runRecipe(page, recipe, run.options))
      console.log(`✓ ${recipe.id}`)
    } catch (error) {
      run.failed++
      console.error(`✗ ${recipe.id}: ${error instanceof Error ? error.message : error}`)
      if (error instanceof QuotaError) run.stopped = true
    }
  }
}

/** One page drawing recipes from the queue. A page that cannot be set up is reported; the other workers go on. */
async function worker(browser, run) {
  const page = await browser.newPage()
  try {
    await page.goto(run.options.url)
    await installHelpers(page)
    await draw(page, run)
  } catch (error) {
    run.failed++
    console.error(`✗ worker: ${error instanceof Error ? error.message : error}`)
  } finally {
    await page.close().catch(() => {})
  }
}

/** Every recipe the app knows in library order, characters first and backgrounds last, with the studio settings the character samples are drawn at. */
async function readRecipes(browser, url) {
  const page = await browser.newPage()
  try {
    await page.goto(url)
    return await page.evaluate(async () => ({
      recipes: [
        ...(await import('/src/lib/sampleLibrary/recipes.ts')).SAMPLE_RECIPES,
        ...(await import('/src/lib/sampleLibrary/turnaroundRecipes.ts')).TURNAROUND_RECIPES,
        ...(await import('/src/lib/sampleLibrary/assetRecipes.ts')).ASSET_RECIPES,
        ...(await import('/src/lib/sampleLibrary/backgroundRecipes.ts')).BACKGROUND_RECIPES,
      ],
      studio: (await import('/src/lib/sampleLibrary/prompts.ts')).SAMPLE_STUDIO,
    }))
  } finally {
    await page.close().catch(() => {})
  }
}

async function main() {
  const options = readOptions(process.argv.slice(2))
  await mkdir(PUBLIC_DIR, { recursive: true })
  const manifest = await readManifest()
  const browser = await chromium.launch({ channel: process.env.SPRITEBOOK_E2E_BROWSER_CHANNEL })
  // The workers share the queue, the manifest and the tally; `stopped` ends the run when the agent reports a limit.
  const run = { options, queue: [], ledger: null, failed: 0, stopped: false }
  try {
    const { recipes, studio } = await readRecipes(browser, options.url)
    const unknown = (options.only ?? []).filter(id => !recipes.some(recipe => recipe.id === id))
    if (unknown.length) throw new Error(`Unknown recipes: ${unknown.join(', ')}`)
    run.options = { ...options, studio }
    run.queue = recipes.filter(recipe => !options.only || options.only.includes(recipe.id))
    run.ledger = openLedger(manifest, recipes)
    console.log(`Drawing ${run.queue.length} recipes with ${options.provider}, ${options.parallel} at a time.`)
    await Promise.all(Array.from({ length: Math.min(options.parallel, run.queue.length) }, () => worker(browser, run)))
    if (run.stopped) console.error('Stopped: the image agent reported a quota or capacity limit. Run again later; finished images are kept.')
  } finally {
    await browser.close()
    await run.ledger?.save().catch(error => {
      run.failed++
      console.error(`✗ manifest: ${error instanceof Error ? error.message : error}`)
    })
  }
  process.exitCode = run.failed ? 1 : 0
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
