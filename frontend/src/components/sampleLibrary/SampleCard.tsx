import { useId, useMemo, useState } from 'react'
import { ArrowRightOutlined, DownloadOutlined } from '@ant-design/icons'
import { App, Button, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { Lang } from '../../i18n/locales'
import { ASSET_COPY } from '../../lib/assetStudio/copy'
import { fill } from '../../lib/customActions/copy'
import { DEFAULT_VIEW } from '../../lib/parallax/types'
import { recipeLayers } from '../../lib/sampleLibrary/backgroundRecipes'
import { PROVIDER_NAMES, SAMPLE_COPY, type SampleCopy } from '../../lib/sampleLibrary/copy'
import { sampleUrl } from '../../lib/sampleLibrary/manifest'
import { recipeView } from '../../lib/sampleLibrary/prompts'
import {
  DIRECTION_ARROWS, compasses, recipeDirections, sampleNumber, samplePrompts, sceneName, studioTitle, type SampleItem, type SampleKind,
} from '../../lib/sampleLibrary/view'
import AssetStage from './AssetStage'
import BackgroundStage from './BackgroundStage'
import CharacterStage from './CharacterStage'
import { loadIntoStudio, studioHoldsOwnSetup } from './sampleHandoff'
import SamplePrompts, { type GuideText } from './SamplePrompts'
import TurnaroundStage from './TurnaroundStage'

interface Props { item: SampleItem; onOpenStudio: (kind: SampleKind) => void }

/** What sets a request apart: a character's directions, a turnaround's direction count, an asset set's view, a background's view size and layers. */
function RequestChips({ item, copy }: { item: SampleItem; copy: SampleCopy }) {
  const { lang } = useLanguage()
  if (item.kind === 'character') {
    return <>
      {recipeDirections(item.recipe).map(direction => <span key={direction} className="sl-chip">{DIRECTION_ARROWS[direction]} {copy[direction]}</span>)}
      {compasses(item.recipe.actions.map(id => ({ id }))).length > 0 && <span className="sl-chip">{copy.compass}</span>}
      {item.recipe.caster && <span className="sl-chip">{copy.caster}</span>}
    </>
  }
  const studio = <span className="sl-chip">{studioTitle(item.kind, lang)}</span>
  if (item.kind === 'turnaround') return <>{studio}<span className="sl-chip">{fill(copy.directionCount, { n: item.recipe.count })}</span></>
  if (item.kind === 'background') {
    const [width, height] = item.entry?.view ?? DEFAULT_VIEW
    return <>
      {studio}
      <span className="sl-chip">{fill(copy.rawSize, { w: width, h: height })}</span>
      <span className="sl-chip">{fill(copy.layerCount, { n: recipeLayers(item.recipe, lang).length })}</span>
    </>
  }
  return <>
    {studio}
    <span className="sl-chip">{ASSET_COPY[lang].views[recipeView(item.recipe)] ?? recipeView(item.recipe)}</span>
    {item.recipe.relative && <span className="sl-chip">{copy.toScale}</span>}
  </>
}

function SampleChips({ item, copy }: { item: SampleItem; copy: SampleCopy }) {
  const { lang } = useLanguage()
  const { entry } = item
  const drawnBy = entry ? [...(entry.kind === 'character' ? [entry.reference.provider] : []), ...entry.sheets.map(sheet => sheet.provider)] : []
  return <div className="sl-chips">
    {entry
      ? <span className="sl-chip" data-kind="drawn">{copy.drawnWith} {[...new Set(drawnBy)].map(provider => <b key={provider}>{PROVIDER_NAMES[provider]}</b>)}
        <time dateTime={entry.generatedAt}>{new Date(entry.generatedAt).toLocaleDateString(lang)}</time></span>
      : <span className="sl-chip" data-kind="pending">{copy.notDrawn}</span>}
    <RequestChips item={item} copy={copy} />
  </div>
}

/** What was typed into the studio: a character's description, the theme of a set of assets, or a background's scene and theme. */
function requestText(item: SampleItem, copy: SampleCopy, lang: Lang): string {
  if (item.kind === 'character' || item.kind === 'turnaround') return item.recipe.description
  const { theme } = item.recipe
  if (item.kind !== 'background') return theme ? fill(copy.theme, { theme }) : copy.noTheme
  return `${fill(copy.scene, { scene: sceneName(item.recipe, lang) })} · ${theme ? fill(copy.theme, { theme }) : copy.noLayerTheme}`
}

/** The picture a drawn sample offers for download, and what the link is called. */
function downloadOf(item: SampleItem, copy: SampleCopy): { image: string; label: string } | undefined {
  const { entry } = item
  if (!entry) return undefined
  if (entry.kind === 'character') return { image: entry.atlas, label: copy.downloadAtlas }
  if (entry.kind === 'turnaround') return { image: entry.grid, label: copy.downloadGrid }
  return entry.kind === 'background' ? { image: entry.flat, label: copy.downloadFlat } : { image: entry.sheet, label: copy.downloadAtlas }
}

function Stage({ item, name, copy }: { item: SampleItem; name: string; copy: SampleCopy }) {
  if (item.kind === 'character') return <CharacterStage item={item} copy={copy} />
  if (item.kind === 'turnaround') return <TurnaroundStage item={item} name={name} copy={copy} />
  return item.kind === 'background' ? <BackgroundStage item={item} name={name} copy={copy} /> : <AssetStage item={item} copy={copy} />
}

/** How a sample's prompts panel words its guide and a sheet with nothing to report: characters and turnarounds are sent a pose guide, the rest a layout guide. */
function guideText(kind: SampleKind, copy: SampleCopy): GuideText {
  if (kind === 'character') return { alt: copy.guide, caption: copy.guideCaption, clean: copy.noteClean }
  if (kind === 'turnaround') return { alt: copy.guide, caption: copy.guideCaption, clean: copy.noteCleanTurnaround }
  return { alt: copy.layoutGuide, caption: copy.layoutGuideCaption, clean: kind === 'background' ? copy.noteCleanBackground : copy.noteCleanAsset }
}

/** Hands a sample to its studio and opens it, asking first when the studio holds a setup of the user's own. */
function useHandOff(item: SampleItem, studio: string, onOpenStudio: (kind: SampleKind) => void) {
  const { lang } = useLanguage()
  const copy = SAMPLE_COPY[lang]
  const { message, modal } = App.useApp()
  const [busy, setBusy] = useState(false)
  // A recipe that cannot be planned is loaded nowhere: the studio is left as it was.
  const failed = () => void message.error(fill(copy.handoffError, { studio }))

  async function load() {
    setBusy(true)
    try {
      if (!await loadIntoStudio(item, lang)) void message.warning(copy.handoffFailed)
      onOpenStudio(item.kind)
    } catch { failed() } finally { setBusy(false) }
  }

  function open() {
    try {
      if (!studioHoldsOwnSetup(item.kind)) return void load()
    } catch { return failed() }
    modal.confirm({
      title: fill(copy.replaceTitle, { studio }), content: fill(copy.replaceBody, { studio }), okText: copy.replaceOk, cancelText: copy.replaceCancel, onOk: load,
    })
  }
  return { busy, open }
}

/** One sample: what a studio drew (a character in motion or seen from every side, a set of weapons, objects or effects, or a scrolling background) and the prompts that drew it. */
export default function SampleCard({ item, onOpenStudio }: Props) {
  const { lang } = useLanguage()
  const copy = SAMPLE_COPY[lang]
  const { recipe, entry } = item
  const name = recipe.names[lang]
  const studio = studioTitle(item.kind, lang)
  const promptsId = useId()
  const handOff = useHandOff(item, studio, onOpenStudio)
  const [open, setOpen] = useState(false)
  const prompts = useMemo(() => open ? samplePrompts(item, copy, lang) : null, [open, item, copy, lang])
  const download = downloadOf(item, copy)

  return <li className="sl-plate" data-sample={recipe.id} data-kind={item.kind} data-drawn={!!entry}>
    {item.kind === 'character' && item.entry && <figure className="sl-ref">
      <img src={sampleUrl(item.entry.reference.image)} alt={fill(copy.reference, { name })} loading="lazy" />
      <figcaption>{copy.referencePrompt}</figcaption>
    </figure>}
    <div className="sl-body">
      <span className="sl-no" aria-hidden="true">{String(sampleNumber(recipe.id)).padStart(2, '0')}</span>
      <Typography.Title level={4}>{name}</Typography.Title>
      <SampleChips item={item} copy={copy} />
      <p className="sl-desc">{requestText(item, copy, lang)}</p>
      <Stage item={item} name={name} copy={copy} />
      <div className="sl-actions">
        <Button aria-expanded={open} aria-controls={open ? promptsId : undefined} onClick={() => setOpen(value => !value)}>{open ? copy.hidePrompts : copy.showPrompts}</Button>
        <Button type="primary" ghost icon={<ArrowRightOutlined />} iconPlacement="end" loading={handOff.busy} onClick={handOff.open}>{fill(copy.useInStudio, { studio })}</Button>
        {download && <Button type="text" icon={<DownloadOutlined />} href={sampleUrl(download.image)} download={`${recipe.id}.png`}>{download.label}</Button>}
      </div>
    </div>
    {prompts && <SamplePrompts id={promptsId} name={name} drawn={!!entry} prompts={prompts} guide={guideText(item.kind, copy)} />}
  </li>
}
