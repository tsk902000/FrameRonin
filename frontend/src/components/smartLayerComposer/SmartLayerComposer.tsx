import { Button, Col, Flex, Row, Typography, Upload } from 'antd'
import { ArrowLeftOutlined, FolderOpenOutlined } from '@ant-design/icons'
import { useLanguage } from '../../i18n/context'
import { composerCopy } from './composerCopy'
import ExportPanel from './ExportPanel'
import PreviewPanel from './PreviewPanel'
import { AssetPanel, CharacterPanel } from './SourcePanels'
import TransformPanel from './TransformPanel'
import { useLayerComposer } from './useLayerComposer'

const ZIP_ACCEPT = '.zip,application/zip,application/x-zip-compressed'

/**
 * Smart Layer Composer: character sheet frames + per-frame weapon/effect layers + occlusion,
 * exported as layer sheets, composite, layer_composer.json, Godot scenes or a weapon library.
 */
export default function SmartLayerComposer({ onBack, backLabel }: { onBack?: () => void; backLabel?: string }) {
  const { lang } = useLanguage()
  const copy = composerCopy[lang]
  const c = useLayerComposer(copy)
  return (
    <Flex vertical gap={16} style={{ width: '100%' }}>
      {onBack && <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack} style={{ alignSelf: 'start' }}>{backLabel}</Button>}
      <Flex justify="space-between" align="start" gap={12} wrap="wrap">
        <div style={{ maxWidth: 820 }}>
          <Typography.Title level={4} style={{ margin: 0 }}>{copy.title}</Typography.Title>
          <Typography.Paragraph type="secondary" style={{ margin: '6px 0 0' }}>{copy.intro}</Typography.Paragraph>
        </div>
        <Flex vertical align="end" gap={4}>
          <Upload accept={ZIP_ACCEPT} showUploadList={false} beforeUpload={file => { void c.loadProject(file); return false }}>
            <Button icon={<FolderOpenOutlined />} loading={c.busy === 'project'}>{copy.loadProject}</Button>
          </Upload>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{copy.projectHint}</Typography.Text>
        </Flex>
      </Flex>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}><CharacterPanel c={c} copy={copy} /></Col>
        <Col xs={24} lg={8}><AssetPanel c={c} copy={copy} kind="weapon" /></Col>
        <Col xs={24} lg={8}><AssetPanel c={c} copy={copy} kind="effect" /></Col>
      </Row>
      <Row gutter={[16, 16]} align="top">
        <Col xs={24} xl={15}><PreviewPanel c={c} copy={copy} /></Col>
        <Col xs={24} xl={9}><TransformPanel c={c} copy={copy} /></Col>
      </Row>
      <ExportPanel c={c} copy={copy} />
    </Flex>
  )
}
