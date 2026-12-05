import { useAgentImageGenerator } from '../agentImage/context'
import { useLanguage } from '../i18n/context'
import { findTemplate, findTemplateByGeminiUrl } from './templateCatalog'

function spriteSheet(description: string, layout: string): string {
  return `${description} ${layout}\n\nReturn one transparent PNG. Use equal cells with clear gutters, consistent scale and anchor points, crisp pixel edges, and no text, guides, or decorative border.`
}

/** Ladder-climb strip that extends the side-view Zombie B1 sheet (8 × 4 cells of 32 × 64). */
export const zombieB1Climb = spriteSheet(
  'Create a ladder-climb strip for the original side-view Zombie B1 enemy: the same hunched zombie in a torn work outfit, stylised and non-graphic. If a Zombie B1 sheet is attached, copy its character, palette, outline weight and pixel scale exactly.',
  'Use one row of eight tall cells, each 32 × 64 logical pixels like the Zombie B1 sheet. Show the zombie from behind, climbing in place: reach up with the left hand and raise the right knee, pass through the centre pose, then reach with the right hand and raise the left knee, so frame 8 loops into frame 1. Keep the feet on one rung baseline and draw the whole body with visible hands and feet. Leave the ladder out so the strip can be placed over a separate ladder tile.',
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
