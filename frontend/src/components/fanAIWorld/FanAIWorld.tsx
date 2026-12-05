import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { Button, Card, Flex, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { FAN_GAME_TEXT, fill } from '../../lib/fanAIWorld/copy'
import type { FanWorldSnapshot } from '../../lib/fanAIWorld/snapshot'
import { useStudioCredentials } from '../../lib/modelStudio'
import InfiniteMapScene from '../infiniteMap/InfiniteMapScene'
import FanWorldBattle, { FanWorldEvents } from './FanWorldBattle'
import FanWorldDialogue from './FanWorldDialogue'
import FanWorldInspector from './FanWorldInspector'
import FanWorldLlmPanel from './FanWorldLlmPanel'
import FanWorldRoster from './FanWorldRoster'
import { DIALOGUE_RANGE, FanWorldController } from './fanWorldController'
import { FAN_UI_COPY } from './fanWorldUiCopy'
import { useFanDialogue } from './useFanDialogue'
import { useFanRoster } from './useFanRoster'
import { llmReady, useFanLlmSettings, useFanWorldLlm } from './useFanWorldLlm'
import './fanAIWorld.css'

const WORLD_SEED = 0x46414e31

interface Props {
  onBack: () => void
  onOpenScenePlayground: () => void
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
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
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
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

export default function FanAIWorld({ onBack, onOpenScenePlayground }: Props) {
  const { lang, t } = useLanguage()
  const copy = FAN_UI_COPY[lang]
  const text = FAN_GAME_TEXT[lang]
  const [controller] = useState(() => new FanWorldController(WORLD_SEED, text, copy))
  const [snapshot, setSnapshot] = useState<FanWorldSnapshot | null>(null)
  const [sliders, setSliders] = useState(false)
  const [tab, setTab] = useState('roster')
  const [notice, setNotice] = useState('')
  const [settings, setSettings] = useFanLlmSettings()
  const [credentials, setCredentials] = useStudioCredentials()
  const roster = useFanRoster(controller, lang)
  const llm = useFanWorldLlm(controller, settings, credentials, lang, copy)
  const dialogue = useFanDialogue(controller, settings, credentials, lang, copy, llm)
  const { start: startDialogue, close: closeDialogue, partnerId, partnerName } = dialogue

  useEffect(() => controller.subscribe(setSnapshot), [controller])
  useEffect(() => { controller.setText(text, copy) }, [controller, text, copy])
  useEffect(() => {
    if (!partnerId) return
    return controller.subscribe(() => {
      if (controller.partnerDistance(partnerId) <= DIALOGUE_RANGE) return
      closeDialogue()
      setNotice(fill(copy.partnerLeft, { name: partnerName }))
    })
  }, [controller, partnerId, partnerName, closeDialogue, copy])

  const greet = useCallback(() => {
    const npc = controller.nearestForGreeting()
    setTab('dialogue')
    if (!npc) { setNotice(copy.tooFar); return }
    setNotice('')
    startDialogue(npc.profile.id)
  }, [controller, copy, startDialogue])
  useWorldKeys(controller, greet)

  const ready = llmReady(settings, credentials)
  const tabs: SideTab[] = [
    { key: 'roster', label: copy.tabRoster, children: <FanWorldRoster state={roster} npcs={snapshot?.npcs ?? []} copy={copy} /> },
    { key: 'llm', label: copy.tabLlm, children: <FanWorldLlmPanel settings={settings} onChange={setSettings} credentials={credentials} setCredentials={setCredentials} ready={ready} llm={llm} copy={copy} /> },
    { key: 'dialogue', label: copy.tabDialogue, children: <FanWorldDialogue dialogue={dialogue} notice={notice} playerName={text.playerName} copy={copy} /> },
    { key: 'inspector', label: copy.tabInspector, children: <FanWorldInspector inspection={snapshot?.nearest ?? null} pinned={!!partnerId} copy={copy} /> },
    {
      key: 'battle', label: copy.tabBattle,
      children: <FanWorldBattle br={snapshot?.br ?? null} running={!!snapshot} onStart={() => controller.startBattle()} onStop={() => controller.stopBattle()} copy={copy} text={text} />,
    },
    { key: 'events', label: copy.tabEvents, children: <FanWorldEvents events={snapshot?.events ?? []} copy={copy} /> },
  ]

  return (
    <Card className="fan-world">
      <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>{t('backToHome')}</Button>
      <Flex justify="space-between" align="center" wrap="wrap" gap={8}>
        <Typography.Title level={3} style={{ margin: 0 }}>{copy.title}</Typography.Title>
        <Flex gap={8} wrap="wrap">
          <Button size="small" onClick={() => setSliders(value => !value)}>{sliders ? copy.hideSliders : copy.showSliders}</Button>
          <Button size="small" onClick={onOpenScenePlayground}>{copy.openScenePlayground}</Button>
        </Flex>
      </Flex>
      <Typography.Paragraph type="secondary" style={{ marginTop: 6 }}>{copy.intro}</Typography.Paragraph>
      <div className="fan-world-layout">
        <div className="fan-world-stage" role="region" tabIndex={0} aria-label={copy.canvasLabel}>
          <InfiniteMapScene layer={controller} sliders={sliders} />
          <Typography.Text strong className="fan-world-keys">{copy.keys}</Typography.Text>
          {snapshot && (
            <Typography.Text type="secondary" data-testid="fan-world-status">
              {fill(copy.status, { clock: snapshot.clock, wood: snapshot.townWood, n: snapshot.npcs.filter(npc => npc.status === 'active').length })}
            </Typography.Text>
          )}
        </div>
        <aside className="fan-world-side">
          <SideTabs tabs={tabs} active={tab} onChange={setTab} />
        </aside>
      </div>
    </Card>
  )
}
