import JSZip from 'jszip'

/**
 * Builds a ZIP of the companion skill (skills/spritebook-local) in the browser.
 * The files come from a build-time virtual module, so the download works without the local backend.
 */
export const SKILL_NAME = 'spritebook-local'
export const SKILL_ZIP_NAME = 'spritebook-local-skill.zip'

/** Fixed timestamp so the same skill files always give the same archive bytes and checksum. */
const ZIP_DATE = new Date(Date.UTC(2026, 0, 1))
const MAX_FILE_BYTES = 8 * 1024 * 1024
const SAFE_PATH = /^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/

export interface SkillPackage {
  blob: Blob
  sha256: string
  files: readonly string[]
}

function checkedPath(path: string): string {
  if (!SAFE_PATH.test(path) || path.split('/').some(part => part === '..' || part === '.')) {
    throw new Error('Unexpected skill file path: ' + path)
  }
  return path
}

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64)
  if (binary.length > MAX_FILE_BYTES) throw new Error('Skill file too large')
  return Uint8Array.from(binary, char => char.charCodeAt(0))
}

export async function sha256Hex(data: Blob | ArrayBuffer): Promise<string> {
  const buffer = data instanceof Blob ? await data.arrayBuffer() : data
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** Collect every skill file under a top-level spritebook-local/ folder and return the archive with its SHA-256. */
export async function buildSkillPackage(): Promise<SkillPackage> {
  const { SKILL_FILES } = await import('virtual:spritebook-skill-files')
  const entries = SKILL_FILES.map(file => [checkedPath(file.path), decodeBase64(file.base64)] as const)
    .slice().sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  if (!entries.some(([path]) => path === 'SKILL.md')) throw new Error('SKILL.md is missing from the skill folder')
  const zip = new JSZip()
  // createFolders: false keeps directory entries (which would carry the current time) out of the archive.
  for (const [path, content] of entries) zip.file(SKILL_NAME + '/' + path, content, { date: ZIP_DATE, createFolders: false })
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 9 }, mimeType: 'application/zip' })
  return { blob, sha256: await sha256Hex(blob), files: entries.map(([path]) => path) }
}
