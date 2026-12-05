import { Tabs } from 'antd'
import { useLanguage } from '../../i18n/context'
import LayerComposer from '../LayerComposer'
import SmartLayerComposer from './SmartLayerComposer'

const TABS = {
  smart: { en: 'Smart Layer Composer', zh: '智能图层合成', ja: 'スマートレイヤー合成' },
  psd: { en: 'PSD / raster composer', zh: 'PSD / 栅格图层合成', ja: 'PSD / ラスター合成' },
  back: { en: 'Back to home', zh: '返回首页', ja: 'ホームへ戻る' },
}

/** Home tile 27: the sheet-based Smart Layer Composer first, the PSD/raster composer as a second tab. */
export default function LayerComposerHub({ onBack }: { onBack: () => void }) {
  const { lang } = useLanguage()
  return (
    <Tabs
      defaultActiveKey="smart"
      items={[
        { key: 'smart', label: TABS.smart[lang], children: <SmartLayerComposer onBack={onBack} backLabel={TABS.back[lang]} /> },
        // Rendered up front so its canvas settings exist as soon as the page opens.
        { key: 'psd', label: TABS.psd[lang], forceRender: true, children: <LayerComposer onBack={onBack} /> },
      ]}
    />
  )
}
