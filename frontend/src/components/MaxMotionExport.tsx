import { useMemo } from 'react'
import { useLanguage } from '../i18n/context'
import { maxMotionData } from '../lib/maxMotion'
import Hd2dGodotExport from './Hd2dGodotExport'
import NpcMotionEditor from './NpcMotionEditor'

export default function MaxMotionExport({ file, url, columns, rows }: {
  file: File; url: string; columns: number; rows: readonly string[]
}) {
  const { lang } = useLanguage()
  const width = columns * 64
  const height = rows.length * 64
  const template = useMemo(() => maxMotionData(width, height), [width, height])
  const label = { en: 'Use standard Max action map', zh: '使用标准 Max 动作表', ja: 'Max 標準アクション表を使う' }[lang]
  return <NpcMotionEditor file={file} url={url} width={width} height={height} preset={{ label, data: template }}>
    <Hd2dGodotExport file={file} columns={columns} rows={rows} manifest preview={{ url, width, height }} />
  </NpcMotionEditor>
}
