import type { Lang } from '../i18n/locales'

/** Profession presets for Scene Character Draw: everyday work outfits, described plainly and modestly. */
export interface ProfessionPreset {
  id: string
  label: Readonly<Record<Lang, string>>
  brief: string
}

export const STAGE_CAPACITY = 10
export const PROFESSION_CHIP_COUNT = 8

export const PROFESSION_PRESETS: readonly ProfessionPreset[] = [
  { id: 'doctor', label: { zh: '医生', en: 'Doctor', ja: '医師' }, brief: 'A doctor in a knee-length white coat over a pale blue shirt and dark trousers, a stethoscope around the neck.' },
  { id: 'teacher', label: { zh: '教师', en: 'Teacher', ja: '教師' }, brief: 'A teacher in a buttoned cardigan, collared shirt and slacks, holding a book and a piece of chalk.' },
  { id: 'lawyer', label: { zh: '律师', en: 'Lawyer', ja: '弁護士' }, brief: 'A lawyer in a dark business suit and tie, carrying a leather briefcase.' },
  { id: 'chef', label: { zh: '厨师', en: 'Chef', ja: 'シェフ' }, brief: 'A chef in a white double-breasted jacket, checked trousers, apron and tall toque.' },
  { id: 'barista', label: { zh: '咖啡师', en: 'Barista', ja: 'バリスタ' }, brief: 'A barista in a long-sleeved shirt and a brown work apron, holding a coffee cup.' },
  { id: 'firefighter', label: { zh: '消防员', en: 'Firefighter', ja: '消防士' }, brief: 'A firefighter in a full turnout coat and trousers with reflective stripes and a helmet.' },
  { id: 'nurse', label: { zh: '护士', en: 'Nurse', ja: '看護師' }, brief: 'A nurse in loose teal scrubs with trousers and soft shoes, a clipboard in hand.' },
  { id: 'police', label: { zh: '警察', en: 'Police officer', ja: '警察官' }, brief: 'A police officer in a navy uniform shirt, trousers, duty jacket and cap.' },
  { id: 'pilot', label: { zh: '飞行员', en: 'Pilot', ja: 'パイロット' }, brief: 'An airline pilot in a navy uniform jacket with gold stripes, white shirt, trousers and cap.' },
  { id: 'farmer', label: { zh: '农夫', en: 'Farmer', ja: '農家' }, brief: 'A farmer in denim overalls, a plaid shirt, boots and a straw hat, carrying a hoe.' },
  { id: 'librarian', label: { zh: '图书管理员', en: 'Librarian', ja: '司書' }, brief: 'A librarian in a sweater vest, long skirt or trousers and glasses, holding a stack of books.' },
  { id: 'mechanic', label: { zh: '机械师', en: 'Mechanic', ja: '整備士' }, brief: 'A mechanic in grease-stained work coveralls and boots, holding a wrench.' },
  { id: 'scientist', label: { zh: '科学家', en: 'Scientist', ja: '科学者' }, brief: 'A scientist in a lab coat, safety goggles and gloves, holding a flask.' },
  { id: 'gardener', label: { zh: '园丁', en: 'Gardener', ja: '庭師' }, brief: 'A gardener in a canvas apron, long-sleeved shirt, trousers and rubber boots, with pruning shears.' },
  { id: 'postal', label: { zh: '邮递员', en: 'Postal carrier', ja: '郵便配達員' }, brief: 'A postal carrier in a uniform jacket, trousers and cap, with a mail satchel.' },
  { id: 'architect', label: { zh: '建筑师', en: 'Architect', ja: '建築家' }, brief: 'An architect in a smart blazer, shirt and trousers, carrying rolled blueprints.' },
  { id: 'photographer', label: { zh: '摄影师', en: 'Photographer', ja: '写真家' }, brief: 'A photographer in a utility vest, long-sleeved shirt and cargo trousers with a camera.' },
  { id: 'carpenter', label: { zh: '木匠', en: 'Carpenter', ja: '大工' }, brief: 'A carpenter in a work shirt, tool belt, sturdy trousers and boots, holding a hammer.' },
  { id: 'paramedic', label: { zh: '急救员', en: 'Paramedic', ja: '救急隊員' }, brief: 'A paramedic in a high-visibility jacket, uniform trousers and boots, carrying a medical kit.' },
  { id: 'musician', label: { zh: '音乐家', en: 'Musician', ja: '音楽家' }, brief: 'A musician in a dark concert suit, holding a violin.' },
]

/** A random selection of chips; the shuffle button draws a new one. */
export function shuffleProfessions(count = PROFESSION_CHIP_COUNT, random: () => number = Math.random): ProfessionPreset[] {
  const pool = [...PROFESSION_PRESETS]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  return pool.slice(0, count)
}

/** Stage ids after a new character arrives: it enters only while slots are free. */
export function enterStage(stage: readonly string[], id: string): string[] {
  if (stage.includes(id) || stage.length >= STAGE_CAPACITY) return [...stage]
  return [...stage, id]
}
