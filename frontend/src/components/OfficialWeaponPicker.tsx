import { useState } from 'react'
import { Button, Flex, Input } from 'antd'
import { useLanguage } from '../i18n/context'
import weaponIds from '../../../skills/spritebook-local/assets/equipment/weapon-ids.json'

const weaponUrl = (id: number) => `https://frameronin.com/weapon-presets/weapon-${id}.png?v=light-gray`
const perPage = 24

export default function OfficialWeaponPicker({ disabled, selected, choose }: {
  disabled: boolean
  selected?: number
  choose: (id: number, url: string) => void
}) {
  const { lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const [page, setPage] = useState(0)
  const matches = weaponIds.filter(id => String(id).includes(filter.trim()))
  const pages = Math.ceil(matches.length / perPage)
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{l('Publisher weapon silhouettes', '官方预设武器剪影', '公式武器シルエット')} ({weaponIds.length})</summary>
    {open && <Flex vertical gap={8}>
      <label>{l('Search weapon number', '搜索武器编号', '武器番号を検索')}
        <Input value={filter} inputMode="numeric" onChange={e => { setFilter(e.target.value); setPage(0) }} />
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 4, width: 'min(640px, 80vw)' }}>
        {matches.slice(page * perPage, (page + 1) * perPage).map(id => <Button key={id} disabled={disabled}
          aria-label={l('Weapon', '武器', '武器') + ' ' + id} aria-pressed={id === selected} onClick={() => choose(id, weaponUrl(id))} style={{ height: 'auto' }}>
          <span><img src={weaponUrl(id)} alt="" crossOrigin="anonymous" referrerPolicy="no-referrer" loading="lazy"
            style={{ display: 'block', width: 48, height: 48, objectFit: 'contain', imageRendering: 'pixelated', background: '#353535' }} />{id}</span>
        </Button>)}
      </div>
      <Flex gap={8} align="center">
        <Button disabled={page === 0} onClick={() => setPage(page - 1)}>{l('Previous', '上一页', '前へ')}</Button>
        <span aria-live="polite">{matches.length ? `${page + 1} / ${pages}` : l('No matches', '无匹配项', '該当なし')}</span>
        <Button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>{l('Next', '下一页', '次へ')}</Button>
      </Flex>
    </Flex>}
  </details>
}
