import type { Plugin } from 'vite'
import { readdirSync, readFileSync, statSync } from 'fs'
import { join, normalize, relative, sep } from 'path'

/**
 * Exposes the companion skill folder (../skills/frameronin-local) as a lazily loaded virtual
 * module so the Skill page can build its ZIP in the browser, in dev and in production builds.
 */
const VIRTUAL_ID = 'virtual:frameronin-skill-files'
const RESOLVED_ID = '\0' + VIRTUAL_ID
const INCLUDED = /\.(?:md|py|mjs|json|png)$/i
const MAX_TOTAL_BYTES = 16 * 1024 * 1024

function skillDirectory(): string {
  return join(process.cwd(), '..', 'skills', 'frameronin-local')
}

function collect(directory: string, root: string, out: { path: string; base64: string }[], budget: { bytes: number }): void {
  for (const name of readdirSync(directory).sort()) {
    if (name.startsWith('.') || name === '__pycache__') continue
    const full = join(directory, name)
    const stats = statSync(full)
    if (stats.isDirectory()) { collect(full, root, out, budget); continue }
    if (!stats.isFile() || !INCLUDED.test(name)) continue
    budget.bytes += stats.size
    if (budget.bytes > MAX_TOTAL_BYTES) throw new Error('Skill folder exceeds 16 MiB')
    out.push({ path: relative(root, full).split(sep).join('/'), base64: readFileSync(full).toString('base64') })
  }
}

export function skillPackagePlugin(): Plugin {
  return {
    name: 'frameronin-skill-files',
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID
    },
    load(id) {
      if (id !== RESOLVED_ID) return null
      const root = skillDirectory()
      const files: { path: string; base64: string }[] = []
      try { collect(root, root, files, { bytes: 0 }) } catch (error) {
        this.warn('Skill files unavailable: ' + String(error))
      }
      return `export const SKILL_FILES = ${JSON.stringify(files)}`
    },
    configureServer(server) {
      const root = skillDirectory()
      server.watcher.add(root)
      const invalidate = (path: string) => {
        if (!normalize(path).startsWith(normalize(root))) return
        const module = server.moduleGraph.getModuleById(RESOLVED_ID)
        if (module) server.moduleGraph.invalidateModule(module)
      }
      for (const event of ['add', 'change', 'unlink'] as const) server.watcher.on(event, invalidate)
    },
  }
}
