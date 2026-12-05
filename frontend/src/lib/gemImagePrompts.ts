import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { findTemplate, findTemplateByGeminiUrl } from './templateCatalog'

function spriteSheet(description: string, layout: string): string {
  return `${description} ${layout}\n\nReturn one transparent PNG. Use equal cells with clear gutters, consistent scale and anchor points, crisp pixel edges, and no text, guides, or decorative border.`
}

export const zombieB1Climb = spriteSheet(
  'Create an original top-down pixel zombie enemy with a hunched posture and a simple torn outfit.',
  'Use three columns and four action rows. Rows 1–3 show walking down, right and up. Row 4 shows a back-facing ladder climb: reach with the left hand and raise the right knee, transfer weight through the center pose, then reach with the right hand and raise the left knee. Keep this cycle in place for looping. Draw the whole body with visible hands and feet. Keep the character on transparency for compositing over a separate ladder tile.',
)

export function useGemImagePreset(): (geminiUrl: string, labelKey: string) => void {
  const { openGenerator } = useAgentImageGenerator()
  const { t } = useLanguage()

  return (geminiUrl: string, labelKey: string) => {
    const template = findTemplateByGeminiUrl(geminiUrl)
    openGenerator({ title: t(labelKey), geminiUrl, ...(template ? { templateId: template.id } : {}) })
  }
}

/** Opens the template settings dialog for any catalogue template, including the API-only ones. */
export function useApiTemplateLauncher(): (templateId: string) => void {
  const { openGenerator } = useAgentImageGenerator()
  const { lang } = useLanguage()

  return (templateId: string) => {
    const template = findTemplate(templateId)
    if (template) openGenerator({ templateId, title: template.title[lang], geminiUrl: template.geminiUrl })
  }
}
