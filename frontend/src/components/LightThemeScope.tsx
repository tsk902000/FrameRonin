import type { ReactNode } from 'react'
import { ConfigProvider, type ThemeConfig } from 'antd'
import { siteThemeConfig } from '../config/siteThemes'

/** The wasteland light tokens, not merged with a dark outer theme. */
const LIGHT_THEME: ThemeConfig = { ...siteThemeConfig('wasteland'), inherit: false }

export interface LightThemeScopeProps {
  /** True while a dark site theme is active; otherwise the children render unchanged. */
  active: boolean
  children: ReactNode
}

/**
 * Keeps a module that paints its own light (paper) surfaces readable under a dark site theme: its antd controls and
 * inherited text switch back to the light wasteland colours instead of light-on-light.
 */
export default function LightThemeScope({ active, children }: LightThemeScopeProps) {
  if (!active) return children
  return (
    <ConfigProvider theme={LIGHT_THEME}>
      <div className="fr-light-scope">{children}</div>
    </ConfigProvider>
  )
}
