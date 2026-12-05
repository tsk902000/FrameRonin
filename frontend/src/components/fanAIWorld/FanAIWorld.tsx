import { useCallback, useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { Button, Card, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { FAN_GAME_TEXT, fill, type FanGameText } from '../../lib/fanAIWorld/copy'
import type { FanWorldSnapshot } from '../../lib/fanAIWorld/snapshot'
import type { FanLang } from '../../lib/fanAIWorld/types'
import { useStudioCredentials } from '../../lib/modelStudio'
import InfiniteMapScene from '../infiniteMap/InfiniteMapScene'
import { isTextEntryTarget } from '../infiniteMap/infiniteMapWorldLayer'
import FanWorldBattle, { FanWorldEvents } from './FanWorldBattle'
import FanWorldDialogue from './FanWorldDialogue'
import FanWorldInspector from './FanWorldInspector'
import FanWorldLlmPanel from './FanWorldLlmPanel'
import FanWorldRoster from './FanWorldRoster'
import { DIALOGUE_RANGE, FanWorldController } from './fanWorldController'
import { FAN_UI_COPY, type FanUiCopy } from './fanWorldUiCopy'
import { useFanDialogue, type FanDialogueState } from './useFanDialogue'
import { useFanRoster, type FanRosterState } from './useFanRoster'
import { llmReady, useFanLlmSettings, useFanWorldLlm } from './useFanWorldLlm'
import './fanAIWorld.css'

const WORLD_SEED = 0x46414e31

interface Props {
  onBack: () => void
  onOpenScenePlayground: () => void
}

interface SideTab { key: string; label: string; children: ReactNode }

/** A wrapping tab bar: the side column is too narrow for antd's single-row overflow tabs. */
function SideTabs({ tabs, active, onChange }: { tabs: SideTab[]; active: string; onChange: (key: string) => void }) {
  const current = tabs.find(tab => tab.key === active) ?? tabs[0]
  return (
    <>
      <div role="tablist" className="fan-world-tabs">
        {tabs.map(tab => (
          <button key={tab.key} type="button" role="tab" id={`fan-tab-${tab.key}`} aria-selected={tab.key === current.key}
            aria-controls="fan-tab-panel" onClick={() => onChange(tab.key)}>{tab.label}</button>
        ))}
      </div>
      <div role="tabpanel" id="fan-tab-panel" aria-labelledby={`fan-tab-${current.key}`}>{current.children}</div>
    </>
  )
}

/** F greets, X toggles playing dead, G is held for medkits; ignored while typing. */
function useWorldKeys(controller: FanWorldController, onGreet: () => void): void {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTextEntryTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'KeyG') controller.setHoldG(true)
      if (e.repeat) return
      if (e.code === 'KeyF') onGreet()
      if (e.code === 'KeyX') controller.toggleFeign()
    }
    const up = (e: KeyboardEvent) => { if (e.code === 'KeyG') controller.setHoldG(false) }
    const release = () => controller.setHoldG(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
      release()
    }
  }, [controller, onGreet])
}

/** The world controller for this page, its latest snapshot and the copy for the current language. */
function useWorldController(lang: FanLang) {
  const copy = FAN_UI_COPY[lang]
  const text = FAN_GAME_TEXT[lang]
  const [controller] = useState(() => new FanWorldController(WORLD_SEED, text, copy))
  const [snapshot, setSnapshot] = useState<FanWorldSnapshot | null>(null)
  useEffect(() => controller.subscribe(setSnapshot), [controller])
  useEffect(() => { controller.setText(text, copy) }, [controller, text, copy])
  return { controller, snapshot, copy, text }
}

/** Ends the conversation, with a notice, once the partner walks out of talking range. */
function usePartnerWatch(controller: FanWorldController, dialogue: FanDialogueState, onLeft: (notice: string) => void, copy: FanUiCopy): void {
  const { partnerId, partnerName, close } = dialogue
  useEffect(() => {
    if (!partnerId) return
    return controller.subscribe(() => {
      if (controller.partnerDistance(partnerId) <= DIALOGUE_RANGE) return
      close()
      onLeft(fill(copy.partnerLeft, { name: partnerName }))
    })
  }, [controller, partnerId, partnerName, close, onLeft, copy])
}

interface WorldTabsInput {
  controller: FanWorldController
  snapshot: FanWorldSnapshot | null
  roster: FanRosterState
  llmPanel: ComponentProps<typeof FanWorldLlmPanel>
  dialogue: FanDialogueState
  notice: string
  copy: FanUiCopy
  text: FanGameText
}

function worldTabs({ controller, snapshot, roster, llmPanel, dialogue, notice, copy, text }: WorldTabsInput): SideTab[] {
  return [
    { key: 'roster', label: copy.tabRoster, children: <FanWorldRoster state={roster} npcs={snapshot?.npcs ?? []} copy={copy} /> },
    { key: 'llm', label: copy.tabLlm, children: <FanWorldLlmPanel {...llmPanel} /> },
    { key: 'dialogue', label: copy.tabDialogue, children: <FanWorldDialogue dialogue={dialogue} notice={notice} playerName={text.playerName} copy={copy} /> },
    { key: 'inspector', label: copy.tabInspector, children: <FanWorldInspector inspection={snapshot?.nearest ?? null} pinned={!!dialogue.partnerId} copy={copy} /> },
    {
      key: 'battle', label: copy.tabBattle,
      children: <FanWorldBattle br={snapshot?.br ?? null} running={!!snapshot} onStart={() => controller.startBattle()} onStop={() => controller.stopBattle()} copy={copy} text={text} />,
    },
    { key: 'events', label: copy.tabEvents, children: <FanWorldEvents events={snapshot?.events ?? []} copy={copy} /> },
  ]
}

interface HeaderProps { copy: FanUiCopy; sliders: boolean; onToggleSliders: () => void; onOpenScenePlayground: () => void }

function WorldHeader({ copy, sliders, onToggleSliders, onOpenScenePlayground }: HeaderProps) {
  return (
    <Flex justify="space-between" align="center" wrap="wrap" gap={8}>
      <Typography.Title level={3} style={{ margin: 0 }}>{copy.title}</Typography.Title>
      <Flex gap={8} wrap="wrap">
        <Button size="small" onClick={onToggleSliders}>{sliders ? copy.hideSliders : copy.showSliders}</Button>
        <Button size="small" onClick={onOpenScenePlayground}>{copy.openScenePlayground}</Button>
      </Flex>
    </Flex>
  )
}

interface StageProps {
  controller: FanWorldController
  snapshot: FanWorldSnapshot | null
  sliders: boolean
  copy: FanUiCopy
  onAcceptOffer: (npcId: string) => void
}

function WorldStage({ controller, snapshot, sliders, copy, onAcceptOffer }: StageProps) {
  const offer = snapshot?.offer
  return (
    <div className="fan-world-stage" role="region" tabIndex={0} aria-label={copy.canvasLabel}>
      {offer && (
        <Flex className="fan-world-offer" role="status" data-testid="fan-world-offer" gap={8} align="center" wrap="wrap">
          <Typography.Text>{offer.text}</Typography.Text>
          <Button size="small" type="primary" onClick={() => onAcceptOffer(offer.npcId)}>{copy.offerAccept}</Button>
        </Flex>
      )}
      <InfiniteMapScene layer={controller} sliders={sliders} />
      <Typography.Text strong className="fan-world-keys">{copy.keys}</Typography.Text>
      {snapshot && (
        <Typography.Text type="secondary" data-testid="fan-world-status">
          {fill(copy.status, { clock: snapshot.clock, wood: snapshot.townWood, n: snapshot.npcs.filter(npc => npc.status === 'active').length })}
        </Typography.Text>
      )}
    </div>
  )
}

export default function FanAIWorld({ onBack, onOpenScenePlayground }: Props) {
  const { lang, t } = useLanguage()
  const { controller, snapshot, copy, text } = useWorldController(lang)
  const [sliders, setSliders] = useState(false)
  const [tab, setTab] = useState('roster')
  const [notice, setNotice] = useState('')
  const [settings, setSettings] = useFanLlmSettings()
  const [credentials, setCredentials] = useStudioCredentials()
  const roster = useFanRoster(controller, lang)
  const llm = useFanWorldLlm(controller, settings, credentials, lang, copy)
  const dialogue = useFanDialogue(controller, settings, credentials, lang, copy, llm)
  const { start: startDialogue } = dialogue
  usePartnerWatch(controller, dialogue, setNotice, copy)

  const greet = useCallback(() => {
    const npc = controller.nearestForGreeting()
    setTab('dialogue')
    if (!npc) { setNotice(copy.tooFar); return }
    setNotice('')
    startDialogue(npc.profile.id)
  }, [controller, copy, startDialogue])
  useWorldKeys(controller, greet)
  const acceptOffer = useCallback((npcId: string) => {
    setTab('dialogue')
    setNotice('')
    startDialogue(npcId)
  }, [startDialogue])

  const llmPanel = { settings, onChange: setSettings, credentials, setCredentials, ready: llmReady(settings, credentials), llm, copy }
  const tabs = worldTabs({ controller, snapshot, roster, llmPanel, dialogue, notice, copy, text })
  return (
    <Card className="fan-world">
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>{t('backToHome')}</Button>
      <WorldHeader copy={copy} sliders={sliders} onToggleSliders={() => setSliders(value => !value)} onOpenScenePlayground={onOpenScenePlayground} />
      <Typography.Paragraph type="secondary" style={{ marginTop: 6 }}>{copy.intro}</Typography.Paragraph>
      <div className="fan-world-layout">
        <WorldStage controller={controller} snapshot={snapshot} sliders={sliders} copy={copy} onAcceptOffer={acceptOffer} />
        <aside className="fan-world-side">
          <SideTabs tabs={tabs} active={tab} onChange={setTab} />
        </aside>
      </div>
    </Card>
  )
}
