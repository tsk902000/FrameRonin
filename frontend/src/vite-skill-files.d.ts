declare module 'virtual:frameronin-skill-files' {
  /** Files of skills/frameronin-local, read by skillPackagePlugin at dev or build time. */
  export const SKILL_FILES: readonly { path: string; base64: string }[]
}
