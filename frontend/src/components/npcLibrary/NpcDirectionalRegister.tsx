import { useState } from 'react'
import { Button, Flex, Input, Typography, message } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import { guessClipMap, isNpcRole, newNpcEntry, NPC_ROLES, uniqueNpcId, type NpcRole } from '../../lib/npcLibrary'
import { listNpcIds, saveNpcRecords } from '../../lib/npcLibraryStore'
import {
  DEFAULT_DIRECTIONAL_OPTIONS, DIRECTIONAL_CELL_SIZES, DIRECTIONAL_FRAME_LIMITS, packDirectionalSheet, type DirectionalSource,
} from '../../lib/npcDirectionalSheet'
import { errorText, npcCopy } from './npcCopy'

interface Props {
  /** Builds the sources when the user registers, so large frames are decoded only then. */
  sources: () => readonly DirectionalSource[]
  /** Animated sources offer a frames-per-clip limit; still views are one frame each. */
  animated: boolean
  defaultName: string
  /** Library pack folder and category of the new entry. */
  pack: string
  disabled?: boolean
}

const COPY: Record<Lang, {
  heading: string; animatedHelp: string; stillHelp: string; cell: string; frames: string
  saved: (name: string, clips: number, mode: number) => string
}> = {
  en: {
    heading: 'NPC library',
    animatedHelp: 'Packs the finished actions into one sprite sheet with 4- or 8-direction clip sets (walk_down, run_up_left…). A missing side plays the opposite side mirrored, in the NPC studio and in Godot exports.',
    stillHelp: 'Registers each direction view as a one-frame idle clip (idle_down, idle_up_left…) in a 4- or 8-direction set.',
    cell: 'Cell size (px)', frames: 'Frames per clip',
    saved: (name, clips, mode) => `Saved “${name}”: ${clips} clips, ${mode} directions. Open it from NPC plugin (entry 18).`,
  },
  zh: {
    heading: 'NPC 资源库',
    animatedHelp: '把已完成的动作打包成一张精灵图，并生成 4 / 8 方向动作组（walk_down、run_up_left…）。缺少的一侧在 NPC 工作室预览和 Godot 导出中镜像播放另一侧。',
    stillHelp: '把每个方向视图登记为单帧待机动作（idle_down、idle_up_left…），组成 4 / 8 方向动作组。',
    cell: '格子尺寸（像素）', frames: '每个动作帧数',
    saved: (name, clips, mode) => `已保存“${name}”：${clips} 个动作，${mode} 方向组。可在 NPC 插件（第 18 项）中打开。`,
  },
  ja: {
    heading: 'NPC ライブラリ',
    animatedHelp: '完了したアクションを 1 枚のスプライトシートにまとめ、4 / 8 方向のクリップセット（walk_down、run_up_left…）を作ります。足りない側は NPC スタジオのプレビューと Godot 出力で反対側を反転して再生します。',
    stillHelp: '各方向のビューを 1 フレームの待機クリップ（idle_down、idle_up_left…）として 4 / 8 方向セットに登録します。',
    cell: 'セルサイズ（px）', frames: 'クリップあたりのフレーム数',
    saved: (name, clips, mode) => `「${name}」を保存しました：${clips} クリップ、${mode} 方向セット。NPC プラグイン（18 番）で開けます。`,
  },
}

/** Hands per-direction results (Action Pack, Perfect Eight Directions) to the NPC library as one directional NPC. */
export default function NpcDirectionalRegister({ sources, animated, defaultName, pack, disabled }: Props) {
  const { lang } = useLanguage()
  const copy = npcCopy[lang], local = COPY[lang]
  const [name, setName] = useState('')
  const [role, setRole] = useState<NpcRole>('talker')
  const [cell, setCell] = useState<number>(DEFAULT_DIRECTIONAL_OPTIONS.cell)
  const [maxFrames, setMaxFrames] = useState<number>(DEFAULT_DIRECTIONAL_OPTIONS.maxFrames)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  async function register() {
    setBusy(true)
    setStatus('')
    try {
      const sheet = await packDirectionalSheet(sources(), { cell, maxFrames: animated ? maxFrames : 1 })
      const displayName = (name.trim() || defaultName).slice(0, 64)
      const id = uniqueNpcId(displayName, await listNpcIds())
      const names = Object.keys(sheet.clips)
      const npc = newNpcEntry({
        id, displayName, role, sheet: { width: sheet.width, height: sheet.height }, clips: sheet.clips, clipMap: guessClipMap(names),
        directions: sheet.directions, pivot: sheet.pivot, meta: { style: 'directional', category: pack },
        generation: { source: 'import', prompt: '', references: 0, createdAt: new Date().toISOString() },
      })
      await saveNpcRecords([{ npc, pack, sprite: new File([sheet.sprite], 'sprite.png', { type: 'image/png' }), savedAt: Date.now() }])
      const text = local.saved(displayName, names.length, sheet.directions.mode)
      setStatus(text)
      message.success(text)
    } catch (error) {
      message.error(`${copy.registerFailed}: ${errorText(error)}`)
    } finally {
      setBusy(false)
    }
  }

  return <Flex vertical gap={6} align="start" style={{ width: '100%' }}>
    <Typography.Text strong>{local.heading}</Typography.Text>
    <Typography.Text type="secondary">{animated ? local.animatedHelp : local.stillHelp}</Typography.Text>
    <Flex gap={8} wrap="wrap" align="center">
      <Input aria-label={copy.registerName} placeholder={defaultName} value={name} maxLength={64} style={{ width: 180 }}
        disabled={busy || disabled} onChange={event => setName(event.target.value)} />
      <select aria-label={copy.registerRole} value={role} disabled={busy || disabled}
        onChange={event => { if (isNpcRole(event.target.value)) setRole(event.target.value) }}>
        {NPC_ROLES.map(value => <option key={value} value={value}>{copy.roles[value]}</option>)}
      </select>
      <label>{local.cell} <select aria-label={local.cell} value={cell} disabled={busy || disabled} onChange={event => setCell(Number(event.target.value))}>
        {DIRECTIONAL_CELL_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
      </select></label>
      {animated && <label>{local.frames} <select aria-label={local.frames} value={maxFrames} disabled={busy || disabled} onChange={event => setMaxFrames(Number(event.target.value))}>
        {DIRECTIONAL_FRAME_LIMITS.map(limit => <option key={limit} value={limit}>{limit}</option>)}
      </select></label>}
      <Button loading={busy} disabled={disabled} onClick={() => void register()}>{copy.register}</Button>
    </Flex>
    {status && <Typography.Text role="status" type="success">{status}</Typography.Text>}
  </Flex>
}
