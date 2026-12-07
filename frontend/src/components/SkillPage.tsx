import { useEffect, useState } from 'react'
import { ArrowLeftOutlined, CopyOutlined, DownloadOutlined } from '@ant-design/icons'
import { Alert, Button, Card, Flex, Spin, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { buildSkillPackage, SKILL_ZIP_NAME, type SkillPackage } from '../lib/skillPackage'
import { SKILL_CLIENTS, SKILL_COMMANDS, SKILL_PROMPTS, SKILL_RUNTIME, type SkillClient } from './skillPageData'

const { Title, Paragraph, Text } = Typography

const COPY = {
  en: { title: 'SpriteBook local skill', intro: 'Install the companion skill into your coding agent so it can drive the local renderer, batch production and the browser workbenches.', back: 'Back to home', version: 'Version', files: 'Files', size: 'Archive size', zip: 'Download skill ZIP', sha: 'Download SHA-256', building: 'Preparing the skill archive…', failed: 'The skill archive could not be built.', install: 'Install', windows: 'Windows', unix: 'macOS / Linux', project: 'Project folder', docs: 'Official skill documentation', runtime: 'Runtime', commands: 'Command line', prompts: 'Example prompts', copy: 'Copy', copied: 'Copied', copyFailed: 'Select the text to copy it.' },
  zh: { title: 'SpriteBook 本地技能', intro: '把配套技能安装到编程代理中，使其能调用本地渲染、批量生产与浏览器工作台。', back: '返回首页', version: '版本', files: '文件数', size: '压缩包大小', zip: '下载技能 ZIP', sha: '下载 SHA-256', building: '正在准备技能压缩包…', failed: '无法生成技能压缩包。', install: '安装', windows: 'Windows', unix: 'macOS / Linux', project: '项目目录', docs: '官方技能文档', runtime: '运行环境', commands: '命令行', prompts: '示例提示词', copy: '复制', copied: '已复制', copyFailed: '请选中文字后复制。' },
  ja: { title: 'SpriteBook ローカルスキル', intro: 'コーディングエージェントに付属スキルを入れると、ローカル描画・一括制作・ブラウザー作業台を操作できます。', back: 'ホームに戻る', version: 'バージョン', files: 'ファイル数', size: 'ZIP サイズ', zip: 'スキル ZIP を保存', sha: 'SHA-256 を保存', building: 'スキルの ZIP を準備中…', failed: 'スキルの ZIP を作成できませんでした。', install: 'インストール', windows: 'Windows', unix: 'macOS / Linux', project: 'プロジェクト', docs: '公式スキルドキュメント', runtime: '実行環境', commands: 'コマンドライン', prompts: 'プロンプト例', copy: 'コピー', copied: 'コピーしました', copyFailed: 'テキストを選択してコピーしてください。' },
} as const
type Copy = (typeof COPY)[keyof typeof COPY]

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function CopyButton({ text, label, copy }: { text: string; label: string; copy: Copy }) {
  const [state, setState] = useState('')
  return <Flex gap={6} align="center">
    <Button size="small" icon={<CopyOutlined aria-hidden="true" />} aria-label={copy.copy + ' · ' + label} onClick={async () => {
      try { await navigator.clipboard.writeText(text); setState(copy.copied) } catch { setState(copy.copyFailed) }
    }}>{copy.copy}</Button>
    {state && <span role="status" style={{ fontSize: 12 }}>{state}</span>}
  </Flex>
}

function ClientCard({ client, copy }: { client: SkillClient; copy: Copy }) {
  const { lang } = useLanguage()
  const rows: [string, string][] = [[copy.windows, client.windowsDir], [copy.unix, client.unixDir], [copy.project, client.projectDir]]
  return <Card size="small" title={client.name} data-skill-client={client.id}>
    <dl style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 10px', margin: '0 0 8px' }}>
      {rows.map(([label, value]) => [<dt key={label + 't'}>{label}</dt>, <dd key={label + 'd'} style={{ margin: 0 }}><code>{value}</code></dd>])}
    </dl>
    <ol style={{ paddingInlineStart: 20, margin: '0 0 8px' }}>{client.steps.map(step => <li key={step.en}>{step[lang]}</li>)}</ol>
    <a href={client.docs} target="_blank" rel="noopener noreferrer">{copy.docs}</a>
  </Card>
}

export default function SkillPage({ onBack }: { onBack: () => void }) {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  const [pack, setPack] = useState<SkillPackage>()
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    buildSkillPackage().then(result => { if (live) setPack(result) })
      .catch((cause: unknown) => { if (live) setError(cause instanceof Error ? cause.message : String(cause)) })
    return () => { live = false }
  }, [])
  return <Card>
    <Button type="text" icon={<ArrowLeftOutlined />} onClick={onBack}>{copy.back}</Button>
    <Title level={3} style={{ marginTop: 8 }}>{copy.title}</Title>
    <Paragraph type="secondary">{copy.intro}</Paragraph>
    <section aria-label={copy.zip} style={{ marginBottom: 20 }}>
      {error && <Alert type="error" showIcon title={copy.failed} description={error} />}
      {!pack && !error && <Flex gap={8} align="center"><Spin size="small" /><span>{copy.building}</span></Flex>}
      {pack && <Flex vertical gap={8}>
        <Text>{copy.version}: <strong>local-{pack.sha256.slice(0, 8)}</strong> · {copy.files}: {pack.files.length} · {copy.size}: {(pack.blob.size / 1024).toFixed(1)} KiB</Text>
        <Text>SHA-256: <code data-skill-sha256>{pack.sha256}</code></Text>
        <Flex gap={8} wrap="wrap">
          <Button type="primary" icon={<DownloadOutlined />} onClick={() => save(pack.blob, SKILL_ZIP_NAME)}>{copy.zip}</Button>
          <Button icon={<DownloadOutlined />} onClick={() => save(new Blob([`${pack.sha256}  ${SKILL_ZIP_NAME}\n`], { type: 'text/plain' }), SKILL_ZIP_NAME + '.sha256')}>{copy.sha}</Button>
        </Flex>
      </Flex>}
    </section>
    <Title level={4}>{copy.install}</Title>
    <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', marginBottom: 20 }}>
      {SKILL_CLIENTS.map(client => <ClientCard key={client.id} client={client} copy={copy} />)}
    </div>
    <Title level={4}>{copy.runtime}</Title>
    <ul>{SKILL_RUNTIME.map(note => <li key={note.en}>{note[lang]}</li>)}</ul>
    <Title level={4}>{copy.commands}</Title>
    <Flex vertical gap={6} style={{ marginBottom: 20 }}>
      {SKILL_COMMANDS.map(command => <Flex key={command} gap={8} align="center" wrap="wrap">
        <code style={{ flex: 1, minWidth: 260, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{command}</code>
        <CopyButton text={command} label={command} copy={copy} />
      </Flex>)}
    </Flex>
    <Title level={4}>{copy.prompts}</Title>
    {SKILL_PROMPTS.map(group => <section key={group.id} aria-labelledby={'skill-prompts-' + group.id} style={{ marginBottom: 14 }}>
      <Title level={5} id={'skill-prompts-' + group.id}>{group.title[lang]}</Title>
      <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 6 }}>
        {group.prompts.map(prompt => <li key={prompt.en} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', justifyContent: 'space-between',
          borderLeft: '3px solid #b55233', padding: '4px 8px', background: 'rgba(255,253,248,0.6)' }}>
          <span>{prompt[lang]}</span><CopyButton text={prompt[lang]} label={prompt[lang].slice(0, 40)} copy={copy} />
        </li>)}
      </ul>
    </section>)}
  </Card>
}
