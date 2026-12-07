import type { CSSProperties, ReactElement } from 'react'
import { Button, Card, Tooltip } from 'antd'
import type { HomeTool, HomeVariant } from './homeTools'

const TOOLTIP_STYLES = { root: { maxWidth: 260 } }

/** Tooltip body: a caption above one or more sample images. */
export function HomeSample({ caption, images }: { caption: string; images: readonly { src: string; alt: string; style: CSSProperties }[] }) {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <span style={{ color: '#fff', fontSize: 12 }}>{caption}</span>
    <div style={{ display: 'flex', gap: 8 }}>{images.map(image => <img key={image.src} src={image.src} alt={image.alt} style={image.style} />)}</div>
  </div>
}

/** Shows `sample` as a tooltip around `child` when there is one. */
function withSample(child: ReactElement, sample: HomeVariant['sample']) {
  return sample ? <Tooltip placement="bottom" title={sample} styles={TOOLTIP_STYLES}>{child}</Tooltip> : child
}

function Variants({ tool, compact }: { tool: HomeTool; compact: boolean }) {
  return <>
    {tool.variants?.map(variant => <span key={variant.label} className="home-variant">{withSample(
      <Button size="small" type={!compact && variant.primary ? 'primary' : 'default'} onClick={variant.open}>{variant.label}</Button>,
      variant.sample,
    )}</span>)}
    {tool.extra}
  </>
}

/** A detailed tile: icon, title, description and any variant buttons. The whole top part opens the tool. */
export function HomeToolTile({ tool }: { tool: HomeTool }) {
  const { Icon } = tool
  const body = <>
    <span className="home-tile-head">
      <Icon aria-hidden className="home-tile-icon" />
      <span className="home-tile-title">{tool.title}</span>
      {tool.badge && <span className="home-tile-badge">{tool.badge}</span>}
    </span>
    {tool.warning && <span className="home-tile-warning">! {tool.warning}</span>}
    {tool.description && <span className="home-tile-desc">{tool.description}</span>}
  </>
  const main = tool.open
    ? <button type="button" className="home-tile-main" aria-label={tool.title} aria-haspopup={tool.opensDialog ? 'dialog' : undefined}
      onClick={tool.open}>{body}</button>
    : <div className="home-tile-main">{body}</div>
  const hasVariants = !!(tool.variants?.length || tool.extra)
  return withSample(<Card className={`home-tile${tool.open ? ' is-openable' : ''}${tool.badge ? ' is-featured' : ''}`} data-home-tool={tool.key}>
    {main}
    {hasVariants && <div className="home-tile-variants"><Variants tool={tool} compact={false} /></div>}
  </Card>, tool.sample)
}

/** A one-line entry for folded groups: the tool's name as a button, followed by its variants. */
export function HomeToolChip({ tool }: { tool: HomeTool }) {
  const main = tool.open
    ? withSample(<Button size="small" className={`home-chip${tool.badge ? ' is-featured' : ''}`} title={tool.sample ? undefined : tool.description}
      aria-haspopup={tool.opensDialog ? 'dialog' : undefined} onClick={tool.open}>{tool.title}</Button>, tool.sample)
    : <span className="home-chip-label">{tool.title}</span>
  if (!tool.variants?.length && !tool.extra) return <span className="home-chip-item" data-home-tool={tool.key}>{main}</span>
  return <span className="home-chip-item home-chip-group" role="group" aria-label={tool.title} data-home-tool={tool.key}>
    {main}
    <Variants tool={tool} compact />
  </span>
}
