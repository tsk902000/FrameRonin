import { Button, Space, Tooltip, Typography } from 'antd'
import { useLanguage } from '../../i18n/context'
import { WORKFLOW_SKILL_TEMPLATES } from '../../lib/workflowSkillTemplates'
import { workflowUiCopy } from './workflowUiCopy'

interface TemplateMenuProps {
  loadingId: string | null
  onLoad: (id: string, url: string) => void
}

/** "Templates" group in the preset menu: nine original starter blueprints with one-line descriptions. */
export default function WorkflowTemplateMenu({ loadingId, onLoad }: TemplateMenuProps) {
  const { lang } = useLanguage()
  const copy = workflowUiCopy[lang]
  return (
    <Space direction="vertical" size={6} style={{ marginTop: 8, width: '100%' }}>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.templatesHint}</Typography.Text>
      <Space wrap>
        {WORKFLOW_SKILL_TEMPLATES.map(template => (
          <Tooltip key={template.id} title={template.description[lang]}>
            <Button loading={loadingId === template.id} onClick={() => onLoad(template.id, template.url)}>
              {template.label[lang]}
            </Button>
          </Tooltip>
        ))}
      </Space>
    </Space>
  )
}
