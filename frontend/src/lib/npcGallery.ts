// Gallery helpers: a mock "draw 10" over the user's own library (no currency,
// no publisher assets) and browser speech for an NPC's dialogue line.

export type Stars = 3 | 4 | 5
export interface DrawResult<T> { item: T; stars: Stars }

const FIVE_STAR = 0.1
const FOUR_STAR = 0.4

/** Picks ten entries (with repeats when the library is smaller) and rolls a rarity for each; at least one is 4★ or better. */
export function drawTen<T>(items: readonly T[], random: () => number = Math.random): DrawResult<T>[] {
  if (!items.length) return []
  const pool = [...items]
  const picks = Array.from({ length: 10 }, () => {
    if (items.length < 10) return items[Math.floor(random() * items.length) % items.length]
    const index = Math.floor(random() * pool.length) % pool.length
    return pool.splice(index, 1)[0]
  })
  const results = picks.map(item => {
    const roll = random()
    const stars: Stars = roll < FIVE_STAR ? 5 : roll < FOUR_STAR ? 4 : 3
    return { item, stars }
  })
  return results.some(result => result.stars >= 4)
    ? results
    : results.map((result, index) => index === results.length - 1 ? { ...result, stars: 4 as const } : result)
}

/** Speaks a line with the browser's speech synthesis. Returns false when unavailable. */
export function speakLine(text: string, lang: string): boolean {
  try {
    const synth = window.speechSynthesis
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined' || !text.trim()) return false
    const utterance = new SpeechSynthesisUtterance(text)
    if (lang) utterance.lang = lang
    synth.cancel()
    synth.speak(utterance)
    return true
  } catch {
    return false
  }
}
