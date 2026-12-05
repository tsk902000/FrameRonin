import { Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'

const motions = [
  {
    en: 'Fishing and gathering', zh: '钓鱼与采集', ja: '釣りと採集',
    description: {
      en: 'Row 1, fishing. Lift the rod, cast the line, pause, reel in a catch, and return to the starting stance. Row 2, gathering. Reach toward a low plant, pick a berry, place it in a pouch, and stand up.',
      zh: '第一行钓鱼：抬竿、抛线、等待、收线，然后回到起始姿势。第二行采集：俯身伸手、摘下浆果、放进袋子，然后站起。',
      ja: '1行目は釣り。竿を上げ、糸を投げ、待ち、釣り上げて元の姿勢に戻る。2行目は採集。かがんで実を摘み、袋に入れて立ち上がる。',
    },
  },
  {
    en: 'Mining and woodcutting', zh: '挖矿与砍树', ja: '採掘と伐採',
    description: {
      en: 'Row 1, mining. Raise a pickaxe, swing down toward a low rock, recoil and recover. Row 2, woodcutting. Grip an axe, turn the torso, swing sideways against a trunk, then recover. Keep the feet anchored throughout both rows.',
      zh: '第一行挖矿：高举矿镐，向下敲击岩石，反弹并复位。第二行砍树：握住斧头、转身侧劈树干，然后复位。两行动作都保持脚底基准一致。',
      ja: '1行目は採掘。つるはしを上げ、低い岩に振り下ろし、反動を受けて構え直す。2行目は伐採。斧を構え、体をひねって幹に振り、元に戻る。足の位置は両方で揃える。',
    },
  },
] as const

export default function GatheringMotions({ onSelect }: { onSelect: (description: string) => void }) {
  const { lang } = useLanguage()
  return <Flex gap={8} wrap>{motions.map(motion =>
    <Button key={motion.en} onClick={() => onSelect(motion.description[lang])}>{motion[lang]}</Button>,
  )}</Flex>
}
