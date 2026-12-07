declare module 'virtual:spritebook-skill-files' {
  /** Files of skills/spritebook-local, read by skillPackagePlugin at dev or build time. */
  export const SKILL_FILES: readonly { path: string; base64: string }[]
}
