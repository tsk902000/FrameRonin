import type { Plugin } from 'vite'
import { execFileSync } from 'child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'fs'
import { join, normalize, relative, resolve, sep } from 'path'

/**
 * Exposes the companion skill folder (../skills/spritebook-local) as a lazily loaded virtual
 * module so the Skill page can build its ZIP in the browser, in dev and in production builds.
 * Only files tracked by git are bundled, so untracked or ignored local files (generated outputs,
 * configs holding keys) never ship in a build.
 */
const VIRTUAL_ID = 'virtual:spritebook-skill-files'
const RESOLVED_ID = '\0' + VIRTUAL_ID
const INCLUDED = /\.(?:md|py|mjs|json|png)$/i
const MAX_TOTAL_BYTES = 16 * 1024 * 1024

interface SkillFile { path: string; base64: string }

function skillDirectory(root: string): string {
  return resolve(root, '..', 'skills', 'spritebook-local')
}

/** Paths (relative to the skill folder, with forward slashes) of the files git tracks there; undefined without git. */
function trackedPaths(directory: string): string[] | undefined {
  try {
    const listing = execFileSync('git', ['ls-files', '-z', '--', '.'], {
      cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true,
    })
    return listing.split('\0').filter(Boolean)
  } catch {
    return undefined
  }
}

/** Every file on disk, for a source tree without git metadata (an exported archive holds only released files). */
function scannedPaths(directory: string, root = directory): string[] {
  return readdirSync(directory).sort().flatMap(name => {
    const full = join(directory, name)
    const stats = statSync(full)
    if (stats.isDirectory()) return scannedPaths(full, root)
    return stats.isFile() ? [relative(root, full).split(sep).join('/')] : []
  })
}

function hiddenPath(path: string): boolean {
  return path.split('/').some(part => part.startsWith('.') || part === '__pycache__')
}

function readSkillFiles(directory: string, warn: (message: string) => void): SkillFile[] {
  if (!existsSync(directory)) return []
  let paths = trackedPaths(directory)
  if (!paths) {
    warn('The skill folder is not in a git checkout (or git is unavailable), so every skill file on disk is bundled')
    paths = scannedPaths(directory)
  }
  const files: SkillFile[] = []
  let bytes = 0
  for (const path of paths.filter(path => INCLUDED.test(path) && !hiddenPath(path)).sort()) {
    const full = join(directory, ...path.split('/'))
    // A tracked file deleted from the working tree is skipped rather than failing the build.
    const stats = existsSync(full) ? statSync(full) : undefined
    if (!stats?.isFile()) continue
    bytes += stats.size
    if (bytes > MAX_TOTAL_BYTES) throw new Error('Skill folder exceeds 16 MiB')
    files.push({ path, base64: readFileSync(full).toString('base64') })
  }
  return files
}

export function skillPackagePlugin(): Plugin {
  let directory = skillDirectory(process.cwd())
  let isBuild = false
  return {
    name: 'spritebook-skill-files',
    configResolved(config) {
      directory = skillDirectory(config.root)
      isBuild = config.command === 'build'
    },
    resolveId(id) {
      if (id === VIRTUAL_ID) return RESOLVED_ID
    },
    load(id) {
      if (id !== RESOLVED_ID) return null
      // A production build must not ship a Skill page whose download fails; the dev server only warns.
      const fail = (message: string) => (isBuild ? this.error(message) : this.warn(message))
      let files: SkillFile[] = []
      try {
        files = readSkillFiles(directory, message => this.warn(message))
      } catch (error) {
        fail('Skill files unavailable: ' + String(error))
      }
      if (!files.some(file => file.path === 'SKILL.md')) fail(`SKILL.md is missing from ${directory} (or not tracked by git)`)
      return `export const SKILL_FILES = ${JSON.stringify(files)}`
    },
    configureServer(server) {
      server.watcher.add(directory)
      const invalidate = (path: string) => {
        if (!normalize(path).startsWith(normalize(directory))) return
        const module = server.moduleGraph.getModuleById(RESOLVED_ID)
        if (module) server.moduleGraph.invalidateModule(module)
      }
      for (const event of ['add', 'change', 'unlink'] as const) server.watcher.on(event, invalidate)
    },
  }
}
