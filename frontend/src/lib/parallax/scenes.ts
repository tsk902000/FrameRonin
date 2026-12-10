import type { Lang } from '../../i18n/locales'
import { DEFAULT_BACKGROUND, GREEN_BACKGROUND, type ScreenColour } from './prompt'
import type { LayerKind, LayerSpec } from './types'

type Names = Readonly<Record<Lang, string>>

interface Role {
  slug: string
  names: Names
  kind: LayerKind
  rise: number
  speed: number
  drift: number
}

/** The parts a layered background is usually made of, back to front, with how each one moves. */
export const ROLES = {
  back: { slug: 'backdrop', names: { en: 'Backdrop', zh: '背景', ja: '背景' }, kind: 'fill', rise: 1, speed: 0.05, drift: 0 },
  clouds: { slug: 'clouds', names: { en: 'Clouds', zh: '云层', ja: '雲' }, kind: 'float', rise: 0.5, speed: 0.1, drift: -4 },
  far: { slug: 'far', names: { en: 'Far', zh: '远景', ja: '遠景' }, kind: 'ground', rise: 0.6, speed: 0.2, drift: 0 },
  mid: { slug: 'middle', names: { en: 'Middle', zh: '中景', ja: '中景' }, kind: 'ground', rise: 0.45, speed: 0.45, drift: 0 },
  near: { slug: 'near', names: { en: 'Near', zh: '近景', ja: '近景' }, kind: 'ground', rise: 0.3, speed: 0.75, drift: 0 },
  front: { slug: 'foreground', names: { en: 'Foreground', zh: '前景', ja: '前景' }, kind: 'ground', rise: 0.2, speed: 1.3, drift: 0 },
} as const satisfies Record<string, Role>
export type RoleId = keyof typeof ROLES

/** The four layers every scene preset describes. */
const SCENE_ROLES = ['back', 'far', 'mid', 'near'] as const

type SceneRow = readonly [id: string, en: string, zh: string, ja: string, back: string, far: string, mid: string, near: string]

const SCENE_ROWS: readonly SceneRow[] = [
  ['forest', 'Forest', '森林', '森',
    'a soft daytime sky, pale blue at the top fading to a warm haze near the horizon, with a few small clouds',
    'distant rolling forested hills in hazy blue-green',
    'a continuous line of tall pine and broadleaf treetops in mid green',
    'dense dark undergrowth: bushes, ferns, tall grass and mossy fallen logs'],
  ['mountains', 'Mountains', '群山', '山岳',
    'a crisp blue alpine sky with thin streaks of cloud',
    'a range of jagged snow-capped peaks in pale blue',
    'rocky ridges with scattered dark pines',
    'a grassy alpine slope with boulders and small wildflowers'],
  ['grassland', 'Grassland', '草原', '草原',
    'a wide bright sky with large soft cumulus clouds low on the horizon',
    'low distant hills in pale green and blue',
    'gentle meadows with clumps of round trees and a few fences',
    'tall grass, reeds and wildflowers'],
  ['desert', 'Desert', '沙漠', '砂漠',
    'a hot pale sky shading from washed-out blue to sandy yellow near the horizon',
    'distant mesas and buttes in faded orange',
    'rolling sand dunes with sharp wind-cut ridges',
    'a sand ridge with cacti, dry shrubs and weathered rocks'],
  ['snow', 'Snowfield', '雪原', '雪原',
    'an overcast pale winter sky with a light haze of falling snow',
    'a white mountain range with blue shadows',
    'a snow-covered pine forest',
    'snowdrifts, frosted bushes and low bare shrubs'],
  ['coast', 'Coast', '海岸', '海岸',
    'a bright seaside sky with tall cumulus clouds',
    'the open sea up to a flat horizon, with small distant islands',
    'sea cliffs and a headland covered in palm trees',
    'a sandy beach with rocks, driftwood and tufts of grass'],
  ['village', 'Village', '村庄', '村',
    'a warm late-afternoon sky, golden near the horizon',
    'gentle hills with patchwork fields and a windmill',
    'village rooftops, chimneys, a church spire and round trees',
    'wooden fences, hedges and hay bales'],
  ['city', 'City at night', '夜晚都市', '夜の都市',
    'a deep blue and purple night sky with small stars and a soft glow at the horizon',
    'a distant skyline of skyscrapers with tiny lit windows',
    'mid-rise buildings with neon signs and rooftop water tanks',
    'low rooftops with antennas, railings and power lines'],
  ['castle', 'Castle ruins', '城堡遗迹', '城跡',
    'a dramatic dusk sky with purple and orange clouds',
    'a distant castle on a hill above a dark forest',
    'ruined stone walls, broken arches and leaning towers',
    'fallen pillars, ivy-covered stone blocks and an iron fence'],
  ['swamp', 'Swamp', '沼泽', '沼地',
    'a murky green-grey sky thick with fog',
    'pale grey-green silhouettes of dead trees',
    'mangrove trees draped with moss',
    'reeds, cattails and twisted roots rising from dark water'],
  ['volcano', 'Volcano', '火山', '火山',
    'a smoky red and orange sky with dark ash clouds',
    'volcano cones with glowing craters and thin lava trails',
    'scorched black rock ridges crossed by streams of lava',
    'cracked basalt with glowing fissures and charred stumps'],
  ['cave', 'Cave', '洞穴', '洞窟',
    'a dark cave wall receding into blackness, with faint blue glowing crystals',
    'distant stalagmite formations in dim blue',
    'rock columns and stalagmites with small glowing mushrooms',
    'dark jagged rocks close to the viewer'],
  ['dungeon', 'Dungeon', '地下城', 'ダンジョン',
    'a dark stone brick wall with deep shadows and a few barred windows',
    'rows of stone arches and pillars receding into darkness',
    'thick pillars with lit torches and chains fixed to them',
    'rubble, barrels and broken crates in near silhouette'],
  ['skyIslands', 'Sky islands', '浮空岛', '浮遊島',
    'a bright high-altitude sky, deep blue at the top and pale near the bottom',
    'a distant sea of clouds with tiny rock islands resting on it',
    'rock islands with trees and thin waterfalls, resting on a bank of cloud',
    'a large billowing cumulus cloud bank'],
  ['underwater', 'Underwater', '海底', '海中',
    'deep blue water, lighter towards the top, with soft rays of light coming down',
    'distant reef silhouettes in dark blue',
    'coral formations and swaying kelp',
    'seabed rocks with seaweed, anemones and shells'],
  ['space', 'Space', '太空', '宇宙',
    'a black starfield with a faint purple and blue nebula',
    'a distant mountain range on an alien moon, lit from the side in grey-blue',
    'cratered ridges with domes and antenna towers',
    'large dark rocks and crystal outcrops close to the viewer'],
]

/**
 * Scenes painted in purples, pinks and reds. A magenta screen blends into those, so the model's outlines cannot be told
 * from the screen; none of these scenes has greenery, so they stand on green. Every other scene keeps magenta.
 */
const GREEN_SCREEN_SCENES: ReadonlySet<string> = new Set(['city', 'volcano', 'space'])

export interface Scene {
  id: string
  names: Names
  prompts: Readonly<Record<typeof SCENE_ROLES[number], string>>
  /** The colour behind the scene's cut-out layers: one its palette stays away from. */
  screen: ScreenColour
}

export const SCENES: readonly Scene[] = SCENE_ROWS.map(([id, en, zh, ja, back, far, mid, near]) => ({
  id, names: { en, zh, ja }, prompts: { back, far, mid, near }, screen: GREEN_SCREEN_SCENES.has(id) ? GREEN_BACKGROUND : DEFAULT_BACKGROUND,
}))

/** What the two optional layers show when a scene does not say. */
const EXTRA_PROMPTS = {
  clouds: 'a scattering of small and medium puffy clouds with flat bases, lit from above',
  front: 'large dark shapes very close to the viewer: grass tufts, leaves and rocks in near silhouette',
} as const

function roleLayer(role: RoleId, prompt: string, lang: Lang, id: string = role): LayerSpec {
  const { slug, names, kind, rise, speed, drift } = ROLES[role]
  return { id, label: names[lang], slug, kind, prompt, rise, speed, drift }
}

/** A scene preset by its id; an unknown id gives the first one. */
function sceneOf(sceneId: string): Scene {
  return SCENES.find(item => item.id === sceneId) ?? SCENES[0]!
}

/** The four layers of a scene preset, back to front; an unknown scene gives the first one. */
export function sceneLayers(sceneId: string, lang: Lang): LayerSpec[] {
  const scene = sceneOf(sceneId)
  return SCENE_ROLES.map(role => roleLayer(role, scene.prompts[role], lang))
}

/** The screen colour a scene preset brings; an unknown scene gives the first one's. */
export function sceneScreen(sceneId: string): ScreenColour {
  return sceneOf(sceneId).screen
}

/** An id based on `base` that no layer uses yet. */
function freeId(base: string, layers: readonly LayerSpec[]): string {
  const taken = new Set(layers.map(layer => layer.id))
  if (!taken.has(base)) return base
  for (let count = 2; ; count++) if (!taken.has(`${base}-${count}`)) return `${base}-${count}`
}

/** The layers with drifting clouds added behind the far layer, or a foreground added in front of everything. */
export function withExtraLayer(layers: readonly LayerSpec[], role: 'clouds' | 'front', lang: Lang): LayerSpec[] {
  const layer = roleLayer(role, EXTRA_PROMPTS[role], lang, freeId(role, layers))
  if (role === 'front') return [...layers, layer]
  // Clouds sit just in front of the backdrops, so everything on the ground covers them.
  const at = layers.reduce((last, item, index) => item.kind === 'fill' ? index + 1 : last, 0)
  return [...layers.slice(0, at), layer, ...layers.slice(at)]
}

/** The layers with an empty standing layer added in front, for the user to describe. */
export function withCustomLayer(layers: readonly LayerSpec[], label: string): LayerSpec[] {
  // Its speed lies between the last layer's and the world's, so it reads as nearer than what is behind it.
  const behind = layers.at(-1)?.speed ?? 0
  const speed = Math.round(Math.min(1, behind + (1 - Math.min(1, behind)) / 2) * 100) / 100
  return [...layers, { id: freeId('custom', layers), label, slug: '', kind: 'ground', prompt: '', rise: 0.4, speed, drift: 0 }]
}
