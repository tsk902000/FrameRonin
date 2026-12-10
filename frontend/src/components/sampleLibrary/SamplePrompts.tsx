import { CopyOutlined } from '@ant-design/icons'
import { Button, Typography, message } from 'antd'
import { useLanguage } from '../../i18n/context'
import { fill } from '../../lib/customActions/copy'
import { PROVIDER_NAMES, SAMPLE_COPY, type SampleCopy } from '../../lib/sampleLibrary/copy'
import { sampleUrl, type DrawnSheet } from '../../lib/sampleLibrary/manifest'
import type { SamplePrompts as PromptSet } from '../../lib/sampleLibrary/view'

/**
 * Wording for the guide image a studio sends with every sheet (a pose guide for characters, a layout guide for the
 * asset studios) and for a sheet whose clean-up found nothing to report. `alt` takes the sheet number as `{n}`.
 */
export interface GuideText { alt: string; caption: string; clean: string }

interface Props { id: string; name: string; drawn: boolean; prompts: PromptSet; guide: GuideText }

async function copyText(text: string, copy: SampleCopy): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    void message.success(copy.copied)
  } catch {
    void message.warning(copy.copyFailed)
  }
}

interface PromptProps { title: string; prompt: string; current?: string | null; copyLabel: string; copy: SampleCopy }

/** A prompt as it was sent, with a marker and today's wording when the studio has changed it since. */
function PromptBlock({ title, prompt, current, copyLabel, copy }: PromptProps) {
  const stale = current !== undefined && current !== prompt
  return <div className="sl-prompt">
    {stale && <p className="sl-stale">{copy.stale}</p>}
    <pre tabIndex={0} role="group" aria-label={title}>{prompt}</pre>
    <Button size="small" icon={<CopyOutlined />} onClick={() => void copyText(prompt, copy)}>{copyLabel}</Button>
    {stale && current && <details><summary>{copy.currentPrompt}</summary><pre tabIndex={0} role="group" aria-label={copy.currentPrompt}>{current}</pre></details>}
  </div>
}

function SheetShots({ sheet, n, guide, copy }: { sheet: DrawnSheet; n: number; guide: GuideText; copy: SampleCopy }) {
  const size = fill(copy.rawSize, { w: sheet.width, h: sheet.height })
  return <div className="sl-shots">
    <figure className="sl-shot">
      <img src={sampleUrl(sheet.guide)} alt={fill(guide.alt, { n })} loading="lazy" />
      <figcaption>{guide.caption}</figcaption>
    </figure>
    <figure className="sl-shot">
      <a href={sampleUrl(sheet.raw)} target="_blank" rel="noreferrer" aria-label={fill(copy.raw, { n })}>
        <img src={sampleUrl(sheet.raw)} alt="" width={sheet.width} height={sheet.height} loading="lazy" />
      </a>
      <figcaption>{copy.rawCaption} · {PROVIDER_NAMES[sheet.provider]} · {size}</figcaption>
    </figure>
  </div>
}

/** The prompts behind a sample: a character's appearance reference first, then every sheet with what the agent returned. */
export default function SamplePrompts({ id, name, drawn, prompts, guide }: Props) {
  const { lang } = useLanguage()
  const copy = SAMPLE_COPY[lang]
  const { reference, sheets } = prompts

  return <section id={id} className="sl-prompts" aria-label={fill(copy.prompts, { name })}>
    {!drawn && <Typography.Text type="secondary">{copy.notDrawnHint}</Typography.Text>}
    {reference && <div className="sl-sheet" data-shots="false">
      <div>
        <Typography.Title level={5}>{copy.referencePrompt}</Typography.Title>
        <Typography.Text type="secondary">{copy.referenceHint}</Typography.Text>
      </div>
      <PromptBlock title={copy.referencePrompt} prompt={reference.prompt} current={reference.current} copyLabel={copy.copyReference} copy={copy} />
    </div>}
    {sheets.map((sheet, index) => {
      const n = index + 1
      const notes = sheet.notes ?? []
      return <div key={sheet.key} className="sl-sheet" data-shots={!!sheet.shot}>
        <div>
          <Typography.Title level={5}>{sheet.title}</Typography.Title>
          {sheet.shot && <SheetShots sheet={sheet.shot} n={n} guide={guide} copy={copy} />}
          {sheet.shot && (notes.length ? notes : [guide.clean]).map(note => <p key={note} className="sl-note" data-clean={!notes.length}>{note}</p>)}
        </div>
        <PromptBlock title={sheet.title} prompt={sheet.prompt} current={sheet.current} copyLabel={fill(copy.copySheet, { n })} copy={copy} />
      </div>
    })}
  </section>
}
