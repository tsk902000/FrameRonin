import { useState } from 'react'
import { Button, Flex } from 'antd'
import { useLanguage } from '../i18n/context'

type Words = [string, string, string]
interface Motion { id: string; name: Words; prompt: Words; direction?: boolean }

const motions: Motion[] = [
  { id: 'slash', name: ['Single slash', '单次斩击', '一回斬り'], direction: true, prompt: [
    'Lean into a single broad swing, follow the arc through, and recover to the opening pose.',
    '先蓄力，沿清晰弧线挥动一次，随势收招并回到初始姿态。', '踏み込んで一度大きく振り、軌道を描いて元の構えに戻る。'] },
  { id: 'combo', name: ['Multi-hit attack', '多段攻击', '連続攻撃'], prompt: [
    'Animate three distinct strikes. Build up the elemental effect between strikes, release it on the third beat, then recover.',
    '连续三次出招。每段之间累积属性特效，第三段释放，最后收势。', '三段の攻撃を描く。段ごとに属性効果を強め、三段目で解放してから構え直す。'] },
  { id: 'idle', name: ['Idle', '待机', '待機'], direction: true, prompt: [
    'Hold the same stance and facing. Show a gentle breathing loop with a slight rise and fall of the shoulders.',
    '站姿与朝向保持不变，以肩部轻微起伏表现循环呼吸。', '同じ向きと立ち姿で、肩を小さく上下させて呼吸を繰り返す。'] },
  { id: 'rear', name: ['Back-facing idle', '背对待机', '背面待機'], prompt: [
    'Keep the back toward the camera for the entire breathing loop. Keep the feet planted and the face out of view.',
    '背对镜头完成一次呼吸循环，双脚不动，全程不露正脸。', '終始カメラに背を向け、足を固定し、顔を見せずに呼吸する。'] },
  { id: 'spin', name: ['Turn in place', '自转多向', 'その場で回転'], prompt: [
    'Rotate through a complete turn on a fixed center, showing the front, side and rear views. Finish facing the original direction.',
    '以固定中心原地转一圈，依次展示正面、侧面和背面，最后回到原朝向。', '同じ中心で一回転し、正面、側面、背面を経て最初の向きに戻る。'] },
  { id: 'stepTurn', name: ['Eight-direction step turn', '迈步转身（八方向）', '足踏み八方向ターン'], prompt: [
    'Alternate planted feet to step through eight equally spaced facings in one full turn. Keep the camera still.',
    '双脚交替支撑，迈步转过等距的八个朝向，镜头固定。', '左右の足を交互に軸にして八方向を一周する。カメラを固定する。'] },
  { id: 'walk', name: ['Biped walk', '双足行走', '二足歩行'], direction: true, prompt: [
    'Walk in place through a complete left and right step. Show heel contact, weight transfer, passing foot and opposite arm swing.',
    '双足原地走完左右各一步，表现脚跟落地、重心转移、摆腿经过和对侧摆臂。', '左右一歩ずつその場で歩く。接地、重心移動、足の通過、逆側の腕振りを描く。'] },
  { id: 'run', name: ['Biped run', '双足奔跑', '二足走行'], direction: true, prompt: [
    'Run in place with alternating push-offs, a short airborne phase and opposite arm drive. Complete one repeatable stride.',
    '原地跑步，交替蹬地，表现短暂腾空和对侧摆臂，完成可循环的步幅。', '交互の蹴り出し、短い滞空、逆側の腕振りを含む一周期の走りを描く。'] },
  { id: 'heavy', name: ['Heavy walk', '重步行走', '重い歩行'], prompt: [
    'Give each step a heavy landing. Lower the body under its weight before pushing up into the next step.',
    '每步沉重落地，身体随重量压低，再推起进入下一步。', '一歩ごとに重く踏み込み、体を沈めてから次の一歩へ押し上げる。'] },
  { id: 'dash', name: ['Dash in place', '原地冲刺', 'その場でダッシュ'], prompt: [
    'Lean forward into a sprint and take long alternating strides while the character stays centered in every frame.',
    '前倾冲刺，双腿交替大步跨出，角色始终位于每帧中心。', '前傾して大股で疾走し、全コマでキャラクターを中央に保つ。'] },
  { id: 'crawl', name: ['Multi-legged crawl', '多足爬行', '多足歩行'], prompt: [
    'Crawl in place. Alternate groups of supporting and swinging legs, leaving the body level throughout the loop.',
    '多足生物原地爬行，支撑腿与摆动腿分组交替，躯干高度平稳。', '支持脚と遊脚の組を交互に切り替え、胴を水平に保ってその場で這う。'] },
  { id: 'sneak', name: ['Sneak', '潜行', '忍び足'], prompt: [
    'Stay low and keep the reference facing. Alternate quiet left and right steps for three cycles without changing position.',
    '压低身体保持参考朝向，左右脚交替，原地轻步潜行三个周期。', '姿勢を低くして元の向きを保ち、静かな左右の歩みをその場で三周期繰り返す。'] },
]
const directions: Words[] = [['Left','左','左'], ['Right','右','右'], ['Toward the camera','朝向镜头','カメラ正面'], ['Away from the camera','背向镜头','カメラに背を向ける']]
const elements: Words[] = [['Lightning','雷电','雷'], ['Fire','火焰','火']]
const swings: Words[] = [['Horizontal','横斩','横斬り'], ['Forward','前斩','前方斬り']]

export default function SequenceMotionLibrary({ apply }: {apply: (prompt: string) => void}) {
  const { lang } = useLanguage()
  const index = { en: 0, zh: 1, ja: 2 }[lang]
  const word = (words: Words) => words[index]
  const [id, setId] = useState(motions[0].id)
  const [direction, setDirection] = useState(0)
  const [element, setElement] = useState(0)
  const [swing, setSwing] = useState(0)
  const motion = motions.find(entry => entry.id === id)!
  const choices = (label: Words, options: Words[], value: number, set: (n: number) => void) =>
    <label>{word(label)} <select aria-label={word(label)} value={value} onChange={e => set(Number(e.target.value))}>
      {options.map((name, i) => <option value={i} key={name[0]}>{word(name)}</option>)}
    </select></label>
  return <details><summary>{word(['Motion prompt library', '动作提示样板', '動作プロンプト集'])} ({motions.length})</summary>
    <Flex gap={8} align="center" wrap>
      <label>{word(['Motion template', '动作样板', '動作テンプレート'])} <select aria-label={word(['Motion template', '动作样板', '動作テンプレート'])} value={id} onChange={e => setId(e.target.value)}>
        {motions.map(entry => <option key={entry.id} value={entry.id}>{word(entry.name)}</option>)}
      </select></label>
      {motion.direction && choices(['Facing','朝向','向き'], directions, direction, setDirection)}
      {id === 'slash' && choices(['Slash type','斩击类型','斬り方'], swings, swing, setSwing)}
      {id === 'combo' && choices(['Element','属性','属性'], elements, element, setElement)}
      <Button onClick={() => apply([
        word(motion.prompt),
        motion.direction && word(['Facing', '朝向', '向き']) + ' · ' + word(directions[direction]),
        id === 'combo' && word(['Element', '属性', '属性']) + ' · ' + word(elements[element]),
        id === 'slash' && word(['Slash type', '斩击类型', '斬り方']) + ' · ' + word(swings[swing]),
      ].filter(Boolean).join('\n'))}>{word(['Use motion prompt', '填入动作样板', 'プロンプトを適用'])}</Button>
    </Flex>
  </details>
}
