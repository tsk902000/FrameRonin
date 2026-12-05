import { useLanguage } from '../../i18n/context'
import { cardText, type CardTextKey } from '../../i18n/freeImageCards'

export function useCardText(): (key: CardTextKey) => string {
  const { lang } = useLanguage()
  return key => cardText(lang, key)
}
