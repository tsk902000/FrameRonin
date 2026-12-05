import { useState } from 'react'
import { Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { publisherAssetUrl } from '../lib/templateReferences'
import { templateText } from './templateUiText'

/** Shows a publisher preview from frameronin.com only after the user opens it; nothing is bundled. */
export default function TemplatePublisherPreview({ path, title }: { path: string; title: string }) {
  const { lang } = useLanguage()
  const text = templateText(lang)
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{title} · {text.previewPublisher}</summary>
      {open && <div style={{ marginTop: 6 }}>
        <img src={publisherAssetUrl(path)} alt={title} referrerPolicy="no-referrer" loading="lazy"
          style={{ display: 'block', maxWidth: 256, maxHeight: 256, imageRendering: 'pixelated' }} />
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>{text.sourceNote}</Typography.Text>
      </div>}
    </details>
  )
}
