import type { MotionData } from './npcMotion'

import standard from '../../../skills/spritebook-local/assets/hd2d/max-layouts.json'

function sequences(width: number, height: number) {
  const layout = Object.values(standard.layouts).find(item => item.width === width && item.height === height)
  if (!layout) throw new Error('Expected a complete Max+1 or Max+2 atlas')
  return layout.clips
}

const CLIP_HINTS: Record<string, { full: string; unarmed: string }> = {
  // Max+1
  '待机': { full: 'Idle breathing cycle facing down', unarmed: 'Idle breathing cycle facing down' },
  '攻击': { full: 'Attack wind-up, strike, and recovery facing left', unarmed: 'Unarmed / magic-casting attack wind-up, strike, and recovery facing left' },
  '使用道具': { full: 'Raise and use item facing down', unarmed: 'Raise and use item facing down' },
  '休息': { full: 'Resting animation facing down', unarmed: 'Resting animation facing down' },
  '奔跑 · 朝下': { full: 'Running cycle facing down (toward viewer)', unarmed: 'Running cycle facing down (toward viewer)' },
  '奔跑 · 朝左': { full: 'Running cycle facing left (side profile)', unarmed: 'Running cycle facing left (side profile)' },
  '奔跑 · 朝上': { full: 'Running cycle facing up (seen from behind)', unarmed: 'Running cycle facing up (seen from behind)' },
  '行走 · 朝下': { full: 'Walking cycle facing down (toward viewer)', unarmed: 'Walking cycle facing down (toward viewer)' },
  '行走 · 朝左': { full: 'Walking cycle facing left (side profile)', unarmed: 'Walking cycle facing left (side profile)' },
  '行走 · 朝上': { full: 'Walking cycle facing up (seen from behind)', unarmed: 'Walking cycle facing up (seen from behind)' },
  '受伤': { full: 'Hurt recoil pose facing left', unarmed: 'Hurt recoil pose facing left' },
  '眩晕': { full: 'Stunned dizzy pose facing down', unarmed: 'Stunned dizzy pose facing down' },
  '防御': { full: 'Defensive guard brace facing left', unarmed: 'Defensive guard brace facing left' },
  '疲惫': { full: 'Exhausted hunched pose facing down', unarmed: 'Exhausted hunched pose facing down' },
  '开心眨眼': { full: 'Happy blinking pose facing down', unarmed: 'Happy blinking pose facing down' },
  '站立 · 朝下': { full: 'Neutral standing pose facing down', unarmed: 'Neutral standing pose facing down' },
  '站立闭眼 · 朝下': { full: 'Standing with closed eyes facing down', unarmed: 'Standing with closed eyes facing down' },
  '站立 · 朝上': { full: 'Neutral standing pose facing up (back view)', unarmed: 'Neutral standing pose facing up (back view)' },
  '跳跃 · 朝下': { full: 'Mid-air jump pose facing down', unarmed: 'Mid-air jump pose facing down' },
  '跳跃 · 朝上': { full: 'Mid-air jump pose facing up (back view)', unarmed: 'Mid-air jump pose facing up (back view)' },
  '休息姿态一': { full: 'Relaxed rest pose 1 facing down', unarmed: 'Relaxed rest pose 1 facing down' },
  '休息姿态二': { full: 'Relaxed rest pose 2 facing down', unarmed: 'Relaxed rest pose 2 facing down' },
  '休息姿态二闭眼': { full: 'Relaxed rest pose 2 eyes closed facing down', unarmed: 'Relaxed rest pose 2 eyes closed facing down' },
  '休息姿态三闭眼': { full: 'Relaxed rest pose 3 eyes closed facing down', unarmed: 'Relaxed rest pose 3 eyes closed facing down' },
  '休息姿态一闭眼': { full: 'Relaxed rest pose 1 eyes closed facing down', unarmed: 'Relaxed rest pose 1 eyes closed facing down' },
  '坐姿': { full: 'Sitting upright pose facing down', unarmed: 'Sitting upright pose facing down' },
  '席地而坐': { full: 'Sitting cross-legged on ground facing down', unarmed: 'Sitting cross-legged on ground facing down' },
  '说话一': { full: 'Talking gesture pose 1 facing down', unarmed: 'Talking gesture pose 1 facing down' },
  '说话二': { full: 'Talking gesture pose 2 facing down', unarmed: 'Talking gesture pose 2 facing down' },
  '倒地': { full: 'Knocked down lying on ground', unarmed: 'Knocked down lying on ground' },
  // Max+2
  '弓箭攻击': { full: 'Bow ranged shot attack facing left', unarmed: 'Ranged aimed spell/projectile cast facing left (bow-draw stance, no weapon)' },
  '匕首攻击': { full: 'Fast dagger twin-stab attack facing left', unarmed: 'Fast close-range double palm/bolt strike facing left (no weapon)' },
  '重锤攻击': { full: 'Heavy overhead hammer slam attack facing left', unarmed: 'Heavy overhead two-handed magic slam attack facing left (no weapon)' },
  '长枪攻击': { full: 'Long forward spear thrust attack facing left', unarmed: 'Forward lunging magic beam/thrust attack facing left (no weapon)' },
  '长剑攻击': { full: 'Wide horizontal longsword slash facing left', unarmed: 'Wide horizontal sweeping energy/arc attack facing left (no weapon)' },
  '闪避': { full: 'Forward dodge roll / evasive dash facing left', unarmed: 'Forward dodge roll / evasive dash facing left' },
  '斧头准备': { full: 'Heavy axe combat-ready breathing stance facing left', unarmed: 'Heavy power-charge combat-ready stance facing left (no weapon)' },
  '弓箭准备': { full: 'Bow combat-ready stance facing left', unarmed: 'Ranged aim combat-ready stance facing left (no weapon)' },
  '匕首准备': { full: 'Low agile dagger combat-ready stance facing left', unarmed: 'Low agile combat-ready stance facing left (no weapon)' },
  '长枪准备': { full: 'Spear combat-ready stance facing left', unarmed: 'Channeling combat-ready stance facing left (no weapon)' },
  '长剑准备': { full: 'Sword combat-ready stance facing left', unarmed: 'Balanced combat-ready stance facing left (no weapon)' },
  '奔跑 · 左下': { full: 'Diagonal running cycle facing down-left (3/4 front-left)', unarmed: 'Diagonal running cycle facing down-left (3/4 front-left)' },
  '奔跑 · 左上': { full: 'Diagonal running cycle facing up-left (3/4 back-left)', unarmed: 'Diagonal running cycle facing up-left (3/4 back-left)' },
  '行走 · 左上': { full: 'Diagonal walking cycle facing up-left (3/4 back-left)', unarmed: 'Diagonal walking cycle facing up-left (3/4 back-left)' },
}

export function maxMotionPrompt(width: number, height: number, noWeapons = false) {
  const positions = sequences(width, height).map(({ name, row, column, count }) => {
    const hint = CLIP_HINTS[name]
    const detail = hint ? (noWeapons ? hint.unarmed : hint.full) : name
    const range = count === 1 ? `column ${column + 1}` : `columns ${column + 1}–${column + count}`
    return `row ${row + 1}, ${range}: ${detail} (${name})`
  })
  return ['Use this standard Max animation layout (1-based grid coordinates; leave all unlisted trailing cells completely empty).', ...positions].join('\n')
}

export function maxMotionData(width: number, height: number): MotionData {
  return {
    version: 1, image: { file: 'character.png', width, height }, pivot: standard.pivot,
    animations: sequences(width, height).map(({ name, row, column, count }) => ({
      label: name, name, fps: standard.fps, loop: count > 1,
      frames: Array.from({ length: count }, (_, i) => ({
        x: (column + i) * standard.cellSize, y: row * standard.cellSize, width: standard.cellSize, height: standard.cellSize, duration: 1 / standard.fps,
      })),
    })),
  }
}
