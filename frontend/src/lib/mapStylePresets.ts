import type { Lang } from '../i18n/locales'
import type { MapView } from './mapView'

/** Locally written map type and world style presets for the beginner map generator and auto expansion. */

type Localized = Record<Lang, string>

export interface MapTypePreset {
  id: string
  label: Localized
  description: Localized
  content: string
}

export interface MapStylePreset {
  id: string
  label: Localized
  summary: Localized
  medium: string
  style: string
  atmosphere: string
  setting: string
  forcedView?: MapView
}

/** Frames for a first map: landscape, square and portrait. */
export const mapAspects = ['16:9', '1:1', '9:16', '4:3', '3:4'] as const
export type MapAspect = (typeof mapAspects)[number]

export function isMapAspect(value: unknown): value is MapAspect {
  return typeof value === 'string' && (mapAspects as readonly string[]).includes(value)
}

export const mapTypePresets: readonly MapTypePreset[] = [
  { id: 'village', label: { zh: '村庄小镇', en: 'Village', ja: '村と小さな町' }, description: { zh: '农舍、石板小巷与集市广场', en: 'Cottages, lanes and a market square', ja: '民家、路地と市場の広場' }, content: 'a small village with cottages, narrow cobbled lanes, fenced gardens and a market square at its heart' },
  { id: 'forest', label: { zh: '森林原野', en: 'Forest', ja: '森と野原' }, description: { zh: '林间小路、空地与小溪', en: 'Woodland trails, clearings and a creek', ja: '林道、空き地と小川' }, content: 'a forest and meadow area with winding dirt trails, sunny clearings, a shallow creek and scattered boulders' },
  { id: 'city', label: { zh: '城市街区', en: 'City district', ja: '市街地' }, description: { zh: '街区、道路与公共广场', en: 'Blocks, streets and plazas', ja: '街区、道路と広場' }, content: 'a city district with building blocks, crossing streets, sidewalks and a public plaza' },
  { id: 'dungeon', label: { zh: '地牢遗迹', en: 'Dungeon ruins', ja: 'ダンジョン遺跡' }, description: { zh: '石室、走廊与坍塌废墟', en: 'Chambers, corridors and collapsed walls', ja: '石室、通路と崩れた遺構' }, content: 'dungeon ruins of connected stone chambers, narrow corridors, broken pillars and collapsed walls' },
  { id: 'coast', label: { zh: '海岸港口', en: 'Coast harbour', ja: '海岸の港' }, description: { zh: '海滩、栈桥与渔港', en: 'Beach, piers and a fishing harbour', ja: '砂浜、桟橋と漁港' }, content: 'a coastal harbour with a sandy shoreline, wooden piers, moored boats and dockside warehouses' },
  { id: 'mountain', label: { zh: '山地峡谷', en: 'Mountain canyon', ja: '山岳と峡谷' }, description: { zh: '山道、峭壁与吊桥', en: 'Switchbacks, cliffs and a rope bridge', ja: '山道、断崖と吊り橋' }, content: 'a mountain canyon with switchback paths, rocky cliffs, a rope bridge over a ravine and sparse pines' },
]

export const mapStylePresets: readonly MapStylePreset[] = [
  { id: 'wasteland', label: { zh: '末日废土', en: 'Wasteland', ja: '終末の荒野' }, summary: { zh: '锈蚀废墟 · 荒原公路', en: 'Rusted ruins, desert highways', ja: '錆びた廃墟・荒野の道' }, medium: 'detailed pixel art', style: 'gritty retro-futurist RPG look', atmosphere: 'dusty, sun-bleached and abandoned mood', setting: 'post-apocalyptic wasteland of rusted machines and makeshift shelters' },
  { id: 'y2k-metropolis', label: { zh: '千禧未来都市', en: 'Y2K metropolis', ja: 'ミレニアム未来都市' }, summary: { zh: '半透明科技 · 乐观未来', en: 'Translucent tech, optimistic future', ja: '半透明テック・楽観的な未来' }, medium: 'glossy pixel art', style: 'Y2K chrome-and-translucent design language', atmosphere: 'bright, optimistic turn-of-the-millennium mood', setting: 'futuristic metropolis as imagined around the year 2000' },
  { id: 'modern-city', label: { zh: '现代都市', en: 'Modern city', ja: '現代都市' }, summary: { zh: '当代建筑 · 干净明亮', en: 'Contemporary, clean and bright', ja: '現代建築・明るく清潔' }, medium: 'clean high-resolution pixel art', style: 'modern HD-2D look', atmosphere: 'fresh daytime urban mood', setting: 'present-day city' },
  { id: 'cyberpunk', label: { zh: '赛博朋克', en: 'Cyberpunk', ja: 'サイバーパンク' }, summary: { zh: '霓虹夜色 · 高密度街区', en: 'Neon nights, dense blocks', ja: 'ネオンの夜・密集街区' }, medium: 'neon-lit pixel art', style: 'cyberpunk HD-2D look', atmosphere: 'rain-slick night with neon reflections', setting: 'high-tech megacity' },
  { id: 'ancient-china', label: { zh: '中国古代', en: 'Ancient China', ja: '古代中国' }, summary: { zh: '城郭街市 · 青瓦白墙', en: 'Walled towns, tiled roofs', ja: '城郭都市・瓦屋根' }, medium: 'pixel art with brush-painting textures', style: 'classical Chinese landscape-painting influence', atmosphere: 'calm and dignified dynastic mood', setting: 'ancient Chinese walled towns and countryside' },
  { id: 'xianxia', label: { zh: '修仙仙境', en: 'Xianxia realm', ja: '仙侠の世界' }, summary: { zh: '仙山宗门 · 灵泉洞府', en: 'Sect halls, spirit springs', ja: '宗門の殿堂・霊泉' }, medium: 'ethereal pixel art', style: 'xianxia ink-and-jade fantasy look', atmosphere: 'luminous, spiritual mood', setting: 'immortal-cultivation world of sect temples, jade terraces and spirit springs' },
  { id: 'classic-fantasy', label: { zh: '经典奇幻', en: 'Classic fantasy', ja: '王道ファンタジー' }, summary: { zh: '剑与魔法 · 明快色彩', en: 'Swords and sorcery, bright colours', ja: '剣と魔法・明るい色彩' }, medium: 'handcrafted 16-bit era pixel art', style: 'classic console JRPG look', atmosphere: 'cheerful adventure mood', setting: 'medieval fantasy kingdom' },
  { id: 'ocean-industry', label: { zh: '海洋工业', en: 'Ocean industry', ja: '海洋工業' }, summary: { zh: '海上平台 · 钢铁码头', en: 'Sea platforms, steel docks', ja: '海上施設・鋼鉄の埠頭' }, medium: 'detailed pixel art', style: 'industrial HD-2D look', atmosphere: 'salt-weathered, windswept maritime mood', setting: 'ocean industry of rigs, docks, pipelines and island facilities' },
  { id: 'dark-fantasy', label: { zh: '暗黑奇幻', en: 'Dark fantasy', ja: 'ダークファンタジー' }, summary: { zh: '写实质感 · 45° 等距', en: 'Realistic AAA look, 45° isometric', ja: 'リアル質感・45° アイソメ' }, medium: 'realistic AAA game environment painting', style: 'dark action-RPG isometric level art', atmosphere: 'grim, moody medieval mood with dramatic shadows', setting: 'dark fantasy realm', forcedView: 'angled45' },
]

const cameraWording: Record<MapView, string> = {
  topdown: 'Camera: straight top-down orthographic view looking directly at the ground. Roofs and treetops are seen from above; no building facade faces the camera; no horizon and no vanishing point.',
  angled45: 'Camera: 45-degree isometric orthographic view with no perspective distortion. Parallel lines stay parallel, every structure shares the same isometric angle, and there is no horizon or sky.',
  sideScroll: 'Camera: flat side-on orthographic elevation, as in a side-scrolling platformer. The ground runs horizontally across the frame, only the front faces of structures are visible, nothing recedes into depth and there is no vanishing point.',
}

const aspectWording: Record<MapAspect, string> = {
  '16:9': 'Landscape 16:9 composition at 4K resolution (3840 × 2160).',
  '1:1': 'Square 1:1 composition at 4K resolution (4096 × 4096).',
  '9:16': 'Portrait 9:16 composition at 4K resolution (2160 × 3840): the map is taller than it is wide.',
  '4:3': 'Landscape 4:3 composition at 4K resolution (3840 × 2880).',
  '3:4': 'Portrait 3:4 composition at 4K resolution (2880 × 3840): the map is taller than it is wide.',
}

export interface BeginnerMapRequest {
  typeId: string
  styleId: string
  view: MapView
  aspect: MapAspect
  details: string
}

export function findMapType(id: string): MapTypePreset | undefined {
  return mapTypePresets.find(preset => preset.id === id)
}

export function findMapStyle(id: string): MapStylePreset | undefined {
  return mapStylePresets.find(preset => preset.id === id)
}

/** Returns an error key when the request cannot be generated, otherwise null. */
export function beginnerRequestProblem(request: BeginnerMapRequest): 'missingType' | 'missingStyle' | 'viewLocked' | null {
  if (!findMapType(request.typeId)) return 'missingType'
  const style = findMapStyle(request.styleId)
  if (!style) return 'missingStyle'
  if (style.forcedView && style.forcedView !== request.view) return 'viewLocked'
  return null
}

export function styleSentence(style: MapStylePreset): string {
  return `Art direction: ${style.medium}, ${style.style}, ${style.atmosphere}, set in a ${style.setting}.`
}

export function beginnerMapPrompt(request: BeginnerMapRequest): string {
  const type = findMapType(request.typeId)
  const style = findMapStyle(request.styleId)
  if (!type || !style) throw new Error('Choose a map type and an art style.')
  return [
    `Create one complete, playable game map of ${type.content}.`,
    styleSentence(style),
    cameraWording[request.view],
    aspectWording[request.aspect],
    'Fill the whole frame edge to edge with the environment: no empty borders, no floating island, no sky, no haze, no vignette or darkened corners.',
    'Environment only: no characters, creatures, text, UI, icons, frames or watermark. Crisp, high-resolution details with clear outlines.',
    request.details.trim() ? `Extra details: ${request.details.trim()}` : '',
  ].filter(Boolean).join('\n')
}

export function cameraSentence(view: MapView): string {
  return cameraWording[view]
}

export function aspectSentence(aspect: MapAspect): string {
  return aspectWording[aspect]
}
