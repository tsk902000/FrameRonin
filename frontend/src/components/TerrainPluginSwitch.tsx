// View switch shared by the Terrain Editor (the local terrain plugin) and the World Generator DLC, as on the
// hosted /terrain-plugin page (entry 17 opens the terrain view first).
import { Segmented } from 'antd'
import { useLanguage } from '../i18n/context'
import type { Lang } from '../i18n/locales'

export type TerrainPluginView = 'terrain' | 'world'

const COPY: Readonly<Record<Lang, { label: string; terrain: string; world: string }>> = {
  en: { label: 'Terrain plugin view', terrain: 'Terrain plugin', world: 'World Generator DLC' },
  zh: { label: '地形插件功能选择', terrain: '地形插件', world: '世界生成器 DLC' },
  ja: { label: '地形プラグインの表示', terrain: '地形プラグイン', world: 'ワールド生成 DLC' },
}

interface Props {
  view: TerrainPluginView
  onSwitch: (view: TerrainPluginView) => void
}

export default function TerrainPluginSwitch({ view, onSwitch }: Props) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  return <Segmented aria-label={c.label} value={view} onChange={value => { if (value !== view) onSwitch(value as TerrainPluginView) }}
    options={[{ value: 'terrain', label: c.terrain }, { value: 'world', label: c.world }]} />
}
