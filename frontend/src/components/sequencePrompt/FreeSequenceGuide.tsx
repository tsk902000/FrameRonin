import { useState } from 'react'
import { QuestionCircleOutlined } from '@ant-design/icons'
import { Button, Modal, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { GUIDE_COPY } from './guideCopy'

/** "Guide" button that opens the chaptered Free Sequence usage guide. */
export default function FreeSequenceGuide() {
  const { lang } = useLanguage()
  const [open, setOpen] = useState(false)
  const copy = GUIDE_COPY[lang]
  return <>
    <Button size="small" icon={<QuestionCircleOutlined />} onClick={() => setOpen(true)}>{copy.open}</Button>
    <Modal open={open} title={copy.title} onCancel={() => setOpen(false)} width="min(760px, calc(100vw - 32px))"
      footer={<Button type="primary" onClick={() => setOpen(false)}>{copy.close}</Button>}>
      <Typography.Paragraph>{copy.intro}</Typography.Paragraph>
      <nav aria-label={copy.title}>
        <ol style={{ paddingInlineStart: 20, columns: '2 220px', margin: '0 0 12px' }}>
          {copy.chapters.map((chapter, index) => <li key={chapter.title}><a href={`#fs-guide-${index}`}>{chapter.title.replace(/^\d+ · /, '')}</a></li>)}
        </ol>
      </nav>
      <div style={{ maxHeight: '60vh', overflowY: 'auto' }}>
        {copy.chapters.map((chapter, index) => <section key={chapter.title} id={`fs-guide-${index}`} aria-labelledby={`fs-guide-${index}-title`}>
          <Typography.Title level={5} id={`fs-guide-${index}-title`}>{chapter.title}</Typography.Title>
          <ul style={{ paddingInlineStart: 20 }}>
            {chapter.points.map(point => <li key={point}><Typography.Text>{point}</Typography.Text></li>)}
          </ul>
        </section>)}
      </div>
    </Modal>
  </>
}
