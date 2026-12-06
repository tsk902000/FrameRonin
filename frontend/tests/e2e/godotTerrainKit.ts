// Helpers for the headless Godot checks of the FrameRonin Terrain add-on and the run-time terrain scripts
// (terrain-addon-layers.spec.ts, terrain-runtime-save.spec.ts): run Godot, unpack exports, import projects and run
// the test-only editor plugin. Not a spec file.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import type JSZip from 'jszip'
import { expect } from '@playwright/test'
import { GODOT_ADDON_DIRS, type GodotAddonFiles, type GodotAddonId } from '../../src/lib/godotAddons'

export const GODOT = process.env.FRAMERONIN_GODOT ?? ''
export const GODOT_TIMEOUT_MS = 300_000
const GODOT_ERRORS = /SCRIPT ERROR|SHADER ERROR|Parse Error|Compile Error/
const SELFTEST_PLUGIN = 'res://addons/addon_selftest/plugin.cfg'

export const hasGodot = (): boolean => !!GODOT && existsSync(GODOT)
/** The end of a Godot log, enough to show a failure without flooding the report. */
export const tail = (output: string): string => output.slice(-6000)

export interface GodotRun { code: number; output: string }

export function runGodot(args: string[]): Promise<GodotRun> {
  return new Promise(done => execFile(GODOT, args, { timeout: GODOT_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) =>
    done({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, output: `${stdout}\n${stderr}` })))
}

/** Fails with the first Godot script or shader error of a log and what follows it. */
export function expectNoGodotErrors(output: string, label: string): void {
  const at = output.search(GODOT_ERRORS)
  expect(at < 0 ? '' : output.slice(at, at + 3000), label).toBe('')
}

/** Writes every file of a ZIP below `dir`, refusing entries that would land outside it. */
export async function extractZip(zip: JSZip, dir: string): Promise<void> {
  const root = resolve(dir)
  for (const file of Object.values(zip.files)) {
    const target = resolve(root, file.name)
    if (!target.startsWith(root)) throw new Error('Unsafe path in ZIP: ' + file.name)
    if (file.dir) continue
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, await file.async('nodebuffer'))
  }
}

/** The bundled files of one FrameRonin add-on, read from the source folder. */
export async function readAddon(id: GodotAddonId): Promise<GodotAddonFiles> {
  const dir = join('src/lib/godotAddons', GODOT_ADDON_DIRS[id])
  const names = await readdir(dir)
  return Object.fromEntries(await Promise.all(names.map(async name => [name, await readFile(join(dir, name), 'utf8')] as const)))
}

export async function importProject(dir: string, label: string): Promise<void> {
  const imported = await runGodot(['--headless', '--path', dir, '--import'])
  expectNoGodotErrors(imported.output, `${label} import`)
  expect(imported.code, `${label} import: ${tail(imported.output)}`).toBe(0)
}

/** Runs a SceneTree script (res://<script>) headless and expects its "<marker>: OK" line and no errors. */
export async function runScript(dir: string, script: string, marker: string, label: string): Promise<GodotRun> {
  const run = await runGodot(['--headless', '--path', dir, '--script', `res://${script}`])
  expect(tail(run.output), label).toContain(`${marker}: OK`)
  expectNoGodotErrors(run.output, label)
  expect(run.code, `${label}: ${tail(run.output)}`).toBe(0)
  return run
}

/** Adds the test-only editor plugin, imports the project, then runs the editor with the self-test task. */
export async function runEditorSelftest(dir: string, config: Record<string, unknown>, label: string): Promise<void> {
  await cp('tests/fixtures/godot/addon_selftest', join(dir, 'addons', 'addon_selftest'), { recursive: true })
  const project = await readFile(join(dir, 'project.godot'), 'utf8')
  await writeFile(join(dir, 'project.godot'), project.replace(/enabled=PackedStringArray\(([^)]*)\)/, (_, list: string) => `enabled=PackedStringArray(${list}, "${SELFTEST_PLUGIN}")`))
  await importProject(dir, label)
  await writeFile(join(dir, 'selftest.json'), JSON.stringify(config))
  const run = await runGodot(['--headless', '--editor', '--path', dir])
  expect(tail(run.output), label).toContain('Add-on editor self-test: OK')
  expectNoGodotErrors(run.output, label)
  expect(run.code, `${label}: ${tail(run.output)}`).toBe(0)
}

/** Deterministic random numbers (for the web plant brush in fixtures). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
}
