import { useRef, useState } from 'react'
import { AppstoreOutlined } from '@ant-design/icons'
import { Button, Checkbox, Drawer, Flex, Tag, Typography, message } from 'antd'
import { useLanguage } from '../i18n/context'
import { CATALOG_BY_ID, DIAGONAL_SET, MAGIC_SET, MAX_PLUS_ONE_COVERED, MAX_PLUS_TWO_SET, MOVEMENT_SET } from '../lib/customActions/catalog'
import { CUSTOM_COPY, fill } from '../lib/customActions/copy'
import { MAX_SELECTED, totalFrames } from '../lib/customActions/jobs'
import { addActions, toggleAction, type SelectedAction } from '../lib/customActions/selection'
import CustomActionsCatalog from './CustomActionsCatalog'
import CustomActionsFavorites from './CustomActionsFavorites'

/** Catalogue drawer width limits, and the gap kept between it and the steps column. */
const DRAWER_MIN = 520
const DRAWER_MAX = 880
const DRAWER_GAP = 16

interface Props {
  choices: SelectedAction[]
  onChange: (choices: SelectedAction[]) => void
  maxPlusOne: boolean
  onMaxPlusOne: (value: boolean) => void
}

/** The Actions step: ready-made sets, the chosen actions as chips, and the full catalogue in a side drawer. */
export default function CustomActionsPicked({ choices, onChange, maxPlusOne, onMaxPlusOne }: Props) {
  const { lang } = useLanguage()
  const copy = CUSTOM_COPY[lang]
  const [browsing, setBrowsing] = useState(false)
  const [drawerWidth, setDrawerWidth] = useState(DRAWER_MAX)
  const root = useRef<HTMLDivElement>(null)
  const effective = choices.filter(choice => !maxPlusOne || !MAX_PLUS_ONE_COVERED.has(choice.id))

  /** The drawer takes the room right of the steps column, so the chosen actions stay in view while picking. */
  function openCatalogue() {
    const steps = root.current?.closest('.ca-steps')?.getBoundingClientRect()
    const room = window.innerWidth - (steps?.right ?? 0) - DRAWER_GAP
    setDrawerWidth(Math.min(window.innerWidth, Math.max(DRAWER_MIN, Math.min(DRAWER_MAX, room))))
    setBrowsing(true)
  }

  function add(ids: readonly string[]) {
    const next = addActions(choices, ids)
    if (next.dropped) void message.warning(fill(copy.limit, { n: MAX_SELECTED }))
    onChange(next.choices)
  }

  return <div ref={root} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <Flex gap={6} wrap align="center">
      <Typography.Text type="secondary">{copy.addSet}</Typography.Text>
      <Button size="small" onClick={() => add(MAX_PLUS_TWO_SET)}>{copy.addMax2}</Button>
      <Button size="small" onClick={() => add(MOVEMENT_SET)}>{copy.addMovement}</Button>
      <Button size="small" onClick={() => add(DIAGONAL_SET)}>{copy.addDiagonal}</Button>
      <Button size="small" onClick={() => add(MAGIC_SET)}>{copy.addMagic}</Button>
    </Flex>
    <Flex gap={8} wrap align="center">
      <Typography.Text strong role="status">{fill(copy.selected, { n: effective.length, frames: totalFrames(effective) })}</Typography.Text>
      <Button type="link" size="small" disabled={!choices.length} onClick={() => onChange([])}>{copy.clear}</Button>
    </Flex>
    {choices.length ? <div className="ca-picked">
      {choices.map(choice => {
        const name = CATALOG_BY_ID.get(choice.id)?.names[lang] ?? choice.id
        const covered = maxPlusOne && MAX_PLUS_ONE_COVERED.has(choice.id)
        return <Tag key={choice.id} closable color={covered ? undefined : 'orange'} title={covered ? copy.inMax : undefined}
          closeIcon={<span role="button" aria-label={fill(copy.removeAction, { name })}>×</span>} onClose={event => { event.preventDefault(); onChange(toggleAction(choices, choice.id)) }}>
          {name} · {choice.frames}
        </Tag>
      })}
    </div> : <Typography.Text type="secondary">{copy.noActions}</Typography.Text>}
    <Checkbox checked={maxPlusOne} onChange={event => onMaxPlusOne(event.target.checked)}>{copy.maxPlusOne}</Checkbox>
    <Button icon={<AppstoreOutlined />} onClick={openCatalogue}>{copy.browse}</Button>
    {/* No mask: the steps beside the drawer stay usable while picking. */}
    <Drawer open={browsing} onClose={() => setBrowsing(false)} title={copy.selection} size={drawerWidth} mask={false}>
      <CustomActionsCatalog choices={choices} onChange={onChange} maxPlusOne={maxPlusOne} />
      <CustomActionsFavorites choices={choices} onLoad={onChange} />
    </Drawer>
  </div>
}
