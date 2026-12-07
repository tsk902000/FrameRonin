import { useState } from 'react'
import { homeKeys } from '../config/featureDestinations'
import { useLanguage } from '../i18n/context'
import { shortcutLabel } from './periodicHomeData'

const SHORTCUT_GUIDE_KEY = 'home-shortcut-guide-collapsed'

const COPY = {
  en: { title: 'Home shortcuts', hint: 'Press a key on the home page to open a tool. Press B inside a tool to come back.', show: 'Show shortcuts', hide: 'Hide shortcuts' },
  zh: { title: '首页快捷键', hint: '在首页按下按键即可打开对应工具；在工具内按 B 返回首页。', show: '展开快捷键', hide: '收起快捷键' },
  ja: { title: 'ホームのショートカット', hint: 'ホームでキーを押すとツールが開きます。ツール内で B を押すとホームに戻ります。', show: 'ショートカットを表示', hide: 'ショートカットを隠す' },
} as const

/** Folded unless the visitor opened it before, so the tools sit higher on the home page. */
function readCollapsed(): boolean {
  try { return localStorage.getItem(SHORTCUT_GUIDE_KEY) !== '0' } catch { return true }
}

export default function HomeShortcutGuide() {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  const [collapsed, setCollapsed] = useState(readCollapsed)
  function toggle() {
    const next = !collapsed
    setCollapsed(next)
    try { localStorage.setItem(SHORTCUT_GUIDE_KEY, next ? '1' : '0') } catch { /* Only this page load remembers it. */ }
  }
  return <aside aria-labelledby="home-shortcut-guide-title" style={{
    border: '1px solid rgba(61, 52, 40, 0.25)', borderRadius: 6, padding: '8px 12px', marginBottom: 12,
    background: 'rgba(255, 253, 248, 0.6)',
  }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <strong id="home-shortcut-guide-title">{copy.title}</strong>
      <button type="button" aria-expanded={!collapsed} aria-controls="home-shortcut-guide-list" onClick={toggle}
        style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', textDecoration: 'underline' }}>
        {collapsed ? copy.show : copy.hide}
      </button>
    </div>
    <div id="home-shortcut-guide-list" hidden={collapsed}>
      <p style={{ margin: '4px 0 6px', fontSize: 12, opacity: 0.8 }}>{copy.hint}</p>
      <ul style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', listStyle: 'none', margin: 0, padding: 0 }}>
        {Object.entries(homeKeys).map(([code, destination]) => <li key={code} style={{ fontSize: 13 }}>
          <kbd style={{ fontFamily: 'monospace', border: '1px solid #9a8b78', borderBottomWidth: 2, borderRadius: 3, padding: '0 5px', marginRight: 5 }}>
            {code.slice(3)}
          </kbd>{shortcutLabel(destination, lang)}
        </li>)}
      </ul>
    </div>
  </aside>
}
