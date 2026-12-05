import { Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'

const motions = [
  {
    columns: 6, rows: 2,
    en: 'Fishing and gathering', zh: '钓鱼与采集', ja: '釣りと採集',
    description: {
      en: 'Row 1, fishing. Lift the rod, cast the line, pause, reel in a catch, and return to the starting stance. Row 2, gathering. Reach toward a low plant, pick a berry, place it in a pouch, and stand up.',
      zh: '第一行钓鱼：抬竿、抛线、等待、收线，然后回到起始姿势。第二行采集：俯身伸手、摘下浆果、放进袋子，然后站起。',
      ja: '1行目は釣り。竿を上げ、糸を投げ、待ち、釣り上げて元の姿勢に戻る。2行目は採集。かがんで実を摘み、袋に入れて立ち上がる。',
    },
  },
  {
    columns: 6, rows: 2,
    en: 'Mining and woodcutting', zh: '挖矿与砍树', ja: '採掘と伐採',
    description: {
      en: 'Row 1, mining. Raise a pickaxe, swing down toward a low rock, recoil and recover. Row 2, woodcutting. Grip an axe, turn the torso, swing sideways against a trunk, then recover. Keep the feet anchored throughout both rows.',
      zh: '第一行挖矿：高举矿镐，向下敲击岩石，反弹并复位。第二行砍树：握住斧头、转身侧劈树干，然后复位。两行动作都保持脚底基准一致。',
      ja: '1行目は採掘。つるはしを上げ、低い岩に振り下ろし、反動を受けて構え直す。2行目は伐採。斧を構え、体をひねって幹に振り、元に戻る。足の位置は両方で揃える。',
    },
  },
  {
    columns: 4, rows: 8,
    en: 'Eight attacks', zh: '一图八项攻击', ja: '8種の攻撃',
    description: {
      en: 'Animate eight different game attacks, one move per row: jab, sweep, overhead strike, lunge, spinning strike, rising strike, downward strike, and counter. Show anticipation, action, follow-through and recovery in four frames.',
      zh: '每行一种游戏攻击：刺击、横扫、劈击、突进、旋击、上挑、下砸、反击。每行四帧，依次为蓄势、出招、随动、收势。',
      ja: '各行に異なる攻撃を配置する。突き、横払い、振り下ろし、踏み込み、回転攻撃、打ち上げ、叩きつけ、反撃。各行は予備動作、攻撃、振り抜き、復帰の4コマ。',
    },
  },
] as const

export default function GatheringMotions({ onSelect }: { onSelect: (description: string, columns: number, rows: number) => void }) {
  const { lang } = useLanguage()
  return <Flex gap={8} wrap>{motions.map(motion =>
    <Button key={motion.en} onClick={() => onSelect(motion.description[lang], motion.columns, motion.rows)}>{motion[lang]}</Button>,
  )}</Flex>
}
