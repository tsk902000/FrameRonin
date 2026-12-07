/**
 * Shared Octopath Traveler HD-2D art-direction prompt clauses used across sprite sheet,
 * Character Studio, turnaround, starter, and template generators.
 */

/** Core Octopath Traveler HD-2D pixel-art craft (palette, shading, outlines, edge discipline). */
export const OCTOPATH_HD2D_CRAFT =
  'Art style: authentic 16-bit/32-bit HD-2D JRPG pixel art (Octopath Traveler / classic SNES-PS1 console RPG quality), ' +
  'rich muted medieval-fantasy jewel-and-earth palette with hue-shifted 3–4 tone shading (warm directional rim highlights and cool deep-indigo shadows; no neon plastic colors, no pillow-shading), ' +
  'colored dark 1px selective outline (sel-out), deliberate pixel clusters, hard pixel edges, zero anti-aliasing, zero blur, zero smooth painterly gradients, zero 3D render look, and zero mixels.'

/** Authentic Octopath Traveler HD-2D heroic chibi character proportions & facial readability. */
export const OCTOPATH_HD2D_PROPORTIONS =
  'Proportions & face: structured ~2.8-head heroic chibi RPG proportions filling ~82–85% of each cell height (not overly round kawaii chibi, not 7-head realistic), ' +
  'with a clearly readable head and face, crisp 1×2px dark RPG pixel eyes (never oversized blurry anime eyes), distinct hair and costume silhouette, ' +
  'and the exact same face, hair, clothing, colors, and proportions in every frame.'

/** Combined HD-2D sprite sheet art direction + high-resolution clarity instruction. */
export const OCTOPATH_HD2D_SHEET_STYLE =
  `${OCTOPATH_HD2D_CRAFT} ${OCTOPATH_HD2D_PROPORTIONS} ` +
  'Generate at the highest available resolution so every face, eye, and pixel cluster reads sharply.'
