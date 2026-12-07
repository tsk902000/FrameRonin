import { useState } from 'react'
import { Alert, Button, Checkbox, Divider, Flex, Input, Modal, Radio, Select, Space, Tag, Typography } from 'antd'
import { ApiOutlined, CheckCircleOutlined, ReloadOutlined } from '@ant-design/icons'
import { useAgentImageSession } from '../agentImage/context'
import {
  RECHARGE_ASPECT_RATIOS,
  RECHARGE_GENERATOR_TAB,
  RECHARGE_IMAGE_SIZES,
  RECHARGE_MODELS,
  queryRechargeBalance,
  type RechargeAspectRatio,
  type RechargeImageSize,
  type RechargeModel,
  type RechargeRoute,
} from '../agentImage/rechargeClient'
import { browserImageModels, browserKeyOwner } from '../agentImage/browserImage'
import { getImageAgents } from '../api'
import { useLanguage } from '../i18n/context'

const { Text, Paragraph } = Typography

const COPY = {
  zh: {
    title: '全局 API 设置',
    mode: 'API 模式',
    modeRecharge: '代充模式',
    modeLocal: '本地智能体',
    modeBrowser: '浏览器 API',
    apiKey: '代充 API Key',
    apiKeyPlaceholder: '粘贴 sk-... 代充密钥（仅保存在当前会话内存）',
    route: '线路选择',
    domestic: '国内线路（免魔法 · grsai.dakka.com.cn）',
    global: '海外线路（grsaiapi.com）',
    activate: '激活 API',
    model: '默认模型',
    modelHint: '2.1 为标准高性价比模型；Pro 消耗 1.5 倍额度。',
    size: '默认分辨率',
    ratio: '默认比例',
    localToken: '本地桥接令牌（Local connection token）',
    localTokenHint: '本地后端代理（代充查询 / 代充生图 / 本地 CLI）需要此令牌；留空则仅使用浏览器直连模式。',
    connectLocal: '检测本地连接',
    connected: '本地桥接已连接',
    checkBalance: '查询次数',
    balanceText: (n: number) => `剩余次数：${n}`,
    browserHint: '浏览器直连 Google Gemini 或 HiAi Seedream 5.5，密钥仅保存在内存中，刷新清除。',
    statusActive: '代充 API 已激活',
    statusInactive: '未激活代充',
    close: '完成',
  },
  en: {
    title: 'Global API Settings',
    mode: 'API Mode',
    modeRecharge: 'Recharge Mode (代充模式)',
    modeLocal: 'Local Agent CLI',
    modeBrowser: 'Browser API',
    apiKey: 'Recharge API Key',
    apiKeyPlaceholder: 'Paste sk-... recharge key (kept in memory only)',
    route: 'Line / Route',
    domestic: 'Domestic line (免魔法 · grsai.dakka.com.cn)',
    global: 'Global line (grsaiapi.com)',
    activate: 'Activate API',
    model: 'Default Model',
    modelHint: 'nano-banana-2.1 is the standard choice; Pro uses 1.5x credits.',
    size: 'Default Resolution',
    ratio: 'Default Aspect Ratio',
    localToken: 'Local connection token',
    localTokenHint: 'Required by the local backend bridge for Recharge proxy, credit balance lookup, and local CLIs.',
    connectLocal: 'Test local bridge',
    connected: 'Local bridge connected',
    checkBalance: 'Check credits',
    balanceText: (n: number) => `Remaining uses: ${n}`,
    browserHint: 'Calls Google Gemini or HiAi Seedream 5.5 directly from the browser. Keys stay in memory only.',
    statusActive: 'Recharge API Active',
    statusInactive: 'Recharge Inactive',
    close: 'Done',
  },
  ja: {
    title: 'グローバル API 設定',
    mode: 'API モード',
    modeRecharge: 'チャージモード (代充模式)',
    modeLocal: 'ローカルエージェント',
    modeBrowser: 'ブラウザ API',
    apiKey: 'チャージ API キー',
    apiKeyPlaceholder: 'sk-... キーを貼り付け（メモリ内のみ保持）',
    route: '回線',
    domestic: '中国国内回線（grsai.dakka.com.cn）',
    global: '海外回線（grsaiapi.com）',
    activate: 'API を有効化',
    model: '既定モデル',
    modelHint: 'nano-banana-2.1 が標準です。Pro は 1.5 倍消費します。',
    size: '既定解像度',
    ratio: '既定アスペクト比',
    localToken: 'ローカル接続トークン',
    localTokenHint: 'ローカルバックエンド経由のチャージ生成・残高照会・CLI 連携に必要です。',
    connectLocal: '接続テスト',
    connected: 'ローカルブリッジ接続済み',
    checkBalance: '残高照会',
    balanceText: (n: number) => `残り回数: ${n}`,
    browserHint: 'ブラウザから Google Gemini / HiAi Seedream 5.5 を直接呼び出します。',
    statusActive: 'チャージ API 有効',
    statusInactive: 'チャージ無効',
    close: '完了',
  },
} as const

export default function GlobalApiSettingsModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { lang } = useLanguage()
  const c = COPY[lang]
  const {
    recharge,
    setRecharge,
    connection,
    setConnection,
    browserKeys,
    setBrowserKeys,
    model,
    setModel,
  } = useAgentImageSession()
  const [checkingBalance, setCheckingBalance] = useState(false)
  const [checkingLocal, setCheckingLocal] = useState(false)
  const [statusError, setStatusError] = useState('')
  const [statusOk, setStatusOk] = useState('')

  async function handleCheckBalance() {
    setStatusError('')
    setStatusOk('')
    setCheckingBalance(true)
    try {
      const credits = await queryRechargeBalance(recharge.apiKey, connection.token)
      setRecharge(prev => ({ ...prev, credits }))
      setStatusOk(c.balanceText(credits))
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err))
    } finally {
      setCheckingBalance(false)
    }
  }

  async function handleConnectLocal() {
    setStatusError('')
    setStatusOk('')
    setCheckingLocal(true)
    try {
      const agents = await getImageAgents(connection.token.trim())
      setConnection(prev => ({ ...prev, agents }))
      setStatusOk(c.connected)
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : String(err))
    } finally {
      setCheckingLocal(false)
    }
  }

  const owner = browserKeyOwner(model)

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={
        <Space>
          <ApiOutlined />
          <span>{c.title}</span>
          {recharge.activated && recharge.apiKey.trim() ? (
            <Tag color="success" icon={<CheckCircleOutlined />}>{c.statusActive}</Tag>
          ) : (
            <Tag>{c.statusInactive}</Tag>
          )}
        </Space>
      }
      width={620}
      zIndex={2300}
      footer={
        <Button type="primary" onClick={onClose}>
          {c.close}
        </Button>
      }
    >
      <Flex vertical gap={14}>
        <div>
          <Text strong style={{ display: 'block', marginBottom: 6 }}>{c.mode}</Text>
          <Radio.Group
            optionType="button"
            buttonStyle="solid"
            value={recharge.mode}
            onChange={e => setRecharge(prev => ({ ...prev, mode: e.target.value }))}
            options={[
              { value: 'local', label: c.modeLocal },
              { value: 'browser', label: c.modeBrowser },
              { value: 'recharge', label: c.modeRecharge },
            ]}
          />
        </div>

        {recharge.mode === 'recharge' && (
          <Flex vertical gap={12}>
            <div>
              <Text strong style={{ display: 'block', marginBottom: 4 }}>{c.apiKey}</Text>
              <Input.Password
                autoComplete="off"
                placeholder={c.apiKeyPlaceholder}
                value={recharge.apiKey}
                onChange={e => {
                  const apiKey = e.target.value
                  setRecharge(prev => ({ ...prev, apiKey, credits: null }))
                  setStatusError('')
                }}
              />
            </div>

            <div>
              <Text strong style={{ display: 'block', marginBottom: 4 }}>{c.route}</Text>
              <Radio.Group
                value={recharge.route}
                onChange={e => setRecharge(prev => ({ ...prev, route: e.target.value as RechargeRoute }))}
                options={[
                  { value: 'domestic', label: c.domestic },
                  { value: 'global', label: c.global },
                ]}
              />
            </div>

            <Checkbox
              checked={recharge.activated}
              onChange={e => setRecharge(prev => ({ ...prev, activated: e.target.checked }))}
            >
              <strong>{c.activate}</strong>
            </Checkbox>

            <Flex gap={12} wrap="wrap">
              <div style={{ minWidth: 180 }}>
                <Text strong style={{ display: 'block', marginBottom: 4 }}>{c.model}</Text>
                <Select<RechargeModel>
                  style={{ width: '100%' }}
                  value={recharge.model}
                  onChange={value => setRecharge(prev => ({ ...prev, model: value }))}
                  options={RECHARGE_MODELS.map(m => ({
                    value: m,
                    label: m === 'nano-banana-pro' ? `${m} (1.5x)` : m,
                  }))}
                />
              </div>
              {RECHARGE_GENERATOR_TAB && (
                <>
                  <div style={{ minWidth: 110 }}>
                    <Text strong style={{ display: 'block', marginBottom: 4 }}>{c.size}</Text>
                    <Select<RechargeImageSize>
                      style={{ width: '100%' }}
                      value={recharge.imageSize}
                      onChange={value => setRecharge(prev => ({ ...prev, imageSize: value }))}
                      options={RECHARGE_IMAGE_SIZES.map(s => ({ value: s, label: s }))}
                    />
                  </div>
                  <div style={{ minWidth: 110 }}>
                    <Text strong style={{ display: 'block', marginBottom: 4 }}>{c.ratio}</Text>
                    <Select<RechargeAspectRatio>
                      style={{ width: '100%' }}
                      value={recharge.aspectRatio}
                      onChange={value => setRecharge(prev => ({ ...prev, aspectRatio: value }))}
                      options={RECHARGE_ASPECT_RATIOS.map(r => ({ value: r, label: r }))}
                    />
                  </div>
                </>
              )}
            </Flex>
            <Text type="secondary" style={{ fontSize: 12 }}>{c.modelHint}</Text>

            <Flex gap={8} align="center" wrap="wrap">
              <Button
                icon={<ReloadOutlined />}
                loading={checkingBalance}
                disabled={!recharge.apiKey.trim() || !connection.token.trim()}
                onClick={() => void handleCheckBalance()}
              >
                {c.checkBalance}
              </Button>
              {recharge.credits !== null && (
                <Tag color="blue">{c.balanceText(recharge.credits)}</Tag>
              )}
            </Flex>
          </Flex>
        )}

        {recharge.mode === 'browser' && (
          <Flex vertical gap={10}>
            <Paragraph type="secondary" style={{ marginBottom: 0 }}>{c.browserHint}</Paragraph>
            <div>
              <Text strong style={{ display: 'block', marginBottom: 4 }}>{c.model}</Text>
              <Select
                style={{ width: 260 }}
                value={model}
                onChange={setModel}
                options={browserImageModels.map(value => ({
                  value,
                  label: browserKeyOwner(value) === 'hiai' ? 'HiAi · Seedream 5.5' : value,
                }))}
              />
            </div>
            <div>
              <Text strong style={{ display: 'block', marginBottom: 4 }}>
                {owner === 'hiai' ? 'HiAi API Key' : 'Google Gemini API Key'}
              </Text>
              <Input.Password
                autoComplete="off"
                value={browserKeys[owner]}
                onChange={e => setBrowserKeys(prev => ({ ...prev, [owner]: e.target.value }))}
              />
            </div>
          </Flex>
        )}

        <Divider style={{ margin: '4px 0' }} />

        <div>
          <Text strong style={{ display: 'block', marginBottom: 4 }}>{c.localToken}</Text>
          <Flex gap={8}>
            <Input.Password
              autoComplete="off"
              value={connection.token}
              onChange={e => {
                setConnection({ token: e.target.value, agents: null })
                setStatusError('')
              }}
            />
            <Button
              loading={checkingLocal}
              disabled={!connection.token.trim()}
              onClick={() => void handleConnectLocal()}
            >
              {c.connectLocal}
            </Button>
          </Flex>
          <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
            {c.localTokenHint}
          </Text>
        </div>

        {statusOk && <Alert type="success" showIcon title={statusOk} />}
        {statusError && <Alert type="error" showIcon title={statusError} />}
      </Flex>
    </Modal>
  )
}
