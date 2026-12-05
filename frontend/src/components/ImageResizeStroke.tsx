import { useEffect, useRef, useState } from 'react'
import { Button, Col, ColorPicker, Divider, InputNumber, message, Row, Slider, Space, Tooltip, Typography } from 'antd'
import { DownloadOutlined, EditOutlined, InboxOutlined } from '@ant-design/icons'
import { Checkbox } from 'antd'
import { Upload } from 'antd'
import type { UploadFile } from 'antd'
import { useLanguage } from '../i18n/context'
import { IMAGE_UPLOAD_ACCEPT, IMAGE_UPLOAD_MAX_MB } from '../config/imageUpload'
import { formatError } from '../i18n/locales'
import StashableImage from './StashableImage'
import StashDropZone from './StashDropZone'
import {
  applyChromaKey,
  applyChromaKeyContiguousFromTopLeft,
  applyInnerStroke,
  cropImageBlob,
  extendImageBottom,
  getTopLeftPixelColor,
  processAncientCostumeAllActions,
  resizeImageToBlob,
} from './ParamsStep/utils'
import { removeDetectedGeminiWatermark } from '../lib/geminiWatermarkDetect'
import { oneImageAllActionsAdvanced } from '../lib/oneImageAdvanced'
import ImageCropEditor from './ImageResizeStroke/ImageCropEditor'

const { Dragger } = Upload
const { Text } = Typography

const IMAGE_ALLOWED = IMAGE_UPLOAD_ACCEPT
const IMAGE_MAX_MB = IMAGE_UPLOAD_MAX_MB
const ADVANCED_COPY = {
  zh: { label: '一图全动作处理（高级）', done: '高级全动作处理完成', hint: '去水印（不预先缩放）→ 左上连通域抠图（容差 150）→ 像素引擎默认管线 → 每格 1 像素 → 右侧与底部各裁 4 像素' },
  en: { label: 'One image all actions (advanced)', done: 'Advanced all-actions processing finished', hint: 'Watermark removal (no prior scaling) → contiguous top-left matte (tolerance 150) → Pixel Engine defaults → one pixel per cell → trim 4 px from the right and bottom' },
  ja: { label: '一枚全アクション処理（高度）', done: '高度な全アクション処理が完了しました', hint: '透かし除去（事前縮小なし）→ 左上から連続する背景除去（許容値 150）→ ピクセルエンジン既定 → 1 セル 1 ピクセル → 右と下を 4 px 切り取り' },
} as const

export interface ImageResizeStrokeProps {
  /** 将当前生成预览（Blob）转入精细处理子模块 */
  onSendToFineProcess?: (blob: Blob, suggestedFilename: string) => void
}

export default function ImageResizeStroke({ onSendToFineProcess }: ImageResizeStrokeProps = {}) {
  const { t, lang } = useLanguage()
  const [file, setFile] = useState<File | null>(null)
  const [originalUrl, setOriginalUrl] = useState<string | null>(null)
  const [originalSize, setOriginalSize] = useState<{ w: number; h: number } | null>(null)
  const [cropRegion, setCropRegion] = useState({ left: 0, top: 0, right: 0, bottom: 0 })
  const [bgColor, setBgColor] = useState('#ffffff')
  const [matteTolerance, setMatteTolerance] = useState(40)
  const [matteFeather, setMatteFeather] = useState(5)
  const [enableMatte, setEnableMatte] = useState(false)
  const [pickingColor, setPickingColor] = useState(false)
  const [mattePreviewUrl, setMattePreviewUrl] = useState<string | null>(null)
  const [matteLoading, setMatteLoading] = useState(false)
  const [targetW, setTargetW] = useState(256)
  const [targetH, setTargetH] = useState(256)
  const [keepAspect, setKeepAspect] = useState(true)
  const [pixelated, setPixelated] = useState(true)
  const [strokeWidth, setStrokeWidth] = useState(0)
  const [strokeColor, setStrokeColor] = useState('#000000')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null)
  const [loading, setLoading] = useState(false)
  const [extendLoading, setExtendLoading] = useState(false)
  const [oneClickLoading, setOneClickLoading] = useState(false)
  const [oneClickAllActionsLoading, setOneClickAllActionsLoading] = useState(false)
  const [ancientCostumeLoading, setAncientCostumeLoading] = useState(false)
  const [advancedLoading, setAdvancedLoading] = useState(false)

  const oneClickBusy =
    oneClickLoading ||
    oneClickAllActionsLoading ||
    ancientCostumeLoading ||
    advancedLoading

  const croppedW = originalSize ? Math.max(1, originalSize.w - cropRegion.left - cropRegion.right) : 0
  const croppedH = originalSize ? Math.max(1, originalSize.h - cropRegion.top - cropRegion.bottom) : 0
  const aspectRatio = croppedW > 0 && croppedH > 0 ? croppedH / croppedW : 1

  useEffect(() => {
    if (croppedW > 0 && croppedH > 0) {
      setTargetW(croppedW)
      setTargetH(croppedH)
    }
  }, [croppedW, croppedH])

  const handleFile = (f: File | null) => {
    if (originalUrl) URL.revokeObjectURL(originalUrl)
    setFile(f)
    setOriginalUrl(null)
    setOriginalSize(null)
    setMattePreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old)
      return null
    })
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old)
      return null
    })
    setPreviewBlob(null)
    setCropRegion({ left: 0, top: 0, right: 0, bottom: 0 })
    if (f) {
      const url = URL.createObjectURL(f)
      setOriginalUrl(url)
      const img = new Image()
      img.onload = () => {
        setOriginalSize({ w: img.width, h: img.height })
      }
      img.src = url
    }
  }

  const urlsRef = useRef({ originalUrl: null as string | null, previewUrl: null as string | null, mattePreviewUrl: null as string | null })
  urlsRef.current = { originalUrl, previewUrl, mattePreviewUrl }
  useEffect(
    () => () => {
      if (urlsRef.current.originalUrl) URL.revokeObjectURL(urlsRef.current.originalUrl)
      if (urlsRef.current.previewUrl) URL.revokeObjectURL(urlsRef.current.previewUrl)
      if (urlsRef.current.mattePreviewUrl) URL.revokeObjectURL(urlsRef.current.mattePreviewUrl)
    },
    []
  )

  const handlePickColor = (r: number, g: number, b: number) => {
    setBgColor(`#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`)
    setEnableMatte(true)
    setPickingColor(false)
    message.success(t('pickedBgColor', { color: [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('') }))
  }

  const runMattePreview = async () => {
    if (!file || !bgColor) return
    const m = bgColor.match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i)
    if (!m) return
    setMatteLoading(true)
    try {
      let blob = await file.arrayBuffer().then((b) => new Blob([b]))
      blob = await cropImageBlob(blob, cropRegion)
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(r.result as string)
        r.onerror = () => reject(new Error('ERR_IMAGE_LOAD'))
        r.readAsDataURL(blob)
      })
      const bgR = parseInt(m[1], 16)
      const bgG = parseInt(m[2], 16)
      const bgB = parseInt(m[3], 16)
      const { dataUrl: matteDataUrl } = await applyChromaKey(dataUrl, bgR, bgG, bgB, matteTolerance, matteFeather)
      const matteBlob = await fetch(matteDataUrl).then((r) => r.blob())
      setMattePreviewUrl((old) => {
        if (old) URL.revokeObjectURL(old)
        return URL.createObjectURL(matteBlob)
      })
      message.success(t('matteSuccess', { n: 1 }))
    } catch (e) {
      message.error(t('matteFailed') + ': ' + formatError(e, t))
    } finally {
      setMatteLoading(false)
    }
  }

  const handleTargetWChange = (w: number) => {
    setTargetW(w)
    if (keepAspect && aspectRatio > 0) {
      setTargetH(Math.round(w * aspectRatio))
    }
  }

  const handleTargetHChange = (h: number) => {
    setTargetH(h)
    if (keepAspect && aspectRatio > 0) {
      setTargetW(Math.round(h / aspectRatio))
    }
  }

  const applyPreview = async () => {
    if (!file) return
    setLoading(true)
    try {
      let blob = await file.arrayBuffer().then((b) => new Blob([b]))
      blob = await cropImageBlob(blob, cropRegion)
      if (enableMatte && bgColor) {
        const m = bgColor.match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i)
        if (m) {
          const bgR = parseInt(m[1], 16)
          const bgG = parseInt(m[2], 16)
          const bgB = parseInt(m[3], 16)
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const r = new FileReader()
            r.onload = () => resolve(r.result as string)
            r.onerror = () => reject(new Error('ERR_IMAGE_LOAD'))
            r.readAsDataURL(blob)
          })
          const { dataUrl: matteDataUrl } = await applyChromaKey(
            dataUrl,
            bgR,
            bgG,
            bgB,
            matteTolerance,
            matteFeather
          )
          blob = await fetch(matteDataUrl).then((r) => r.blob())
        }
      }
      blob = await resizeImageToBlob(blob, targetW, targetH, keepAspect, pixelated)
      if (strokeWidth > 0) {
        blob = await applyInnerStroke(blob, strokeWidth, strokeColor)
      }
      setPreviewBlob(blob)
      setPreviewUrl((old) => {
        if (old) URL.revokeObjectURL(old)
        return URL.createObjectURL(blob)
      })
      message.success(strokeWidth > 0 ? t('applyStrokeSuccess') : t('imgResizeSuccess'))
    } catch (e) {
      message.error(t('exportFailed') + ': ' + formatError(e, t))
    } finally {
      setLoading(false)
    }
  }

  const download = () => {
    if (!previewBlob) return
    const url = URL.createObjectURL(previewBlob)
    const a = document.createElement('a')
    a.href = url
    a.download = (file?.name?.replace(/\.[^.]+$/, '') || 'output') + '_resized.png'
    a.click()
    URL.revokeObjectURL(url)
    message.success(t('downloadStarted'))
  }

  const handleExtendBottom = async () => {
    if (!previewBlob) return
    setExtendLoading(true)
    try {
      const blob = await extendImageBottom(previewBlob, 48)
      setPreviewBlob(blob)
      setPreviewUrl((old) => {
        if (old) URL.revokeObjectURL(old)
        return URL.createObjectURL(blob)
      })
      message.success(t('imgExtendBottomSuccess'))
    } catch (e) {
      message.error(t('exportFailed') + ': ' + formatError(e, t))
    } finally {
      setExtendLoading(false)
    }
  }

  const handleOneClickProcess = async () => {
    if (!file) return
    setOneClickLoading(true)
    setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return null })
    setPreviewBlob(null)
    try {
      let blob = await file.arrayBuffer().then((b) => new Blob([b]))
      blob = await removeDetectedGeminiWatermark(blob)
      const { r, g, b } = await getTopLeftPixelColor(blob)
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r2 = new FileReader()
        r2.onload = () => resolve(r2.result as string)
        r2.onerror = () => reject(new Error('ERR_READ'))
        r2.readAsDataURL(blob)
      })
      const { dataUrl: matteDataUrl } = await applyChromaKeyContiguousFromTopLeft(dataUrl, r, g, b, 80, 5)
      blob = await fetch(matteDataUrl).then((res) => res.blob())
      blob = await resizeImageToBlob(blob, 144, 144, false, true)
      blob = await extendImageBottom(blob, 48)
      setPreviewBlob(blob)
      setPreviewUrl(URL.createObjectURL(blob))
      message.success(t('imgOneClickSuccess'))
    } catch (e) {
      message.error(t('exportFailed') + ': ' + formatError(e, t))
    } finally {
      setOneClickLoading(false)
    }
  }

  const handleOneClickAllActionsProcess = async () => {
    if (!file) return
    setOneClickAllActionsLoading(true)
    setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return null })
    setPreviewBlob(null)
    try {
      let blob = await file.arrayBuffer().then((b) => new Blob([b]))
      blob = await removeDetectedGeminiWatermark(blob)
      blob = await resizeImageToBlob(blob, 256, 256, false, true)
      const { r, g, b } = await getTopLeftPixelColor(blob)
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r2 = new FileReader()
        r2.onload = () => resolve(r2.result as string)
        r2.onerror = () => reject(new Error('ERR_READ'))
        r2.readAsDataURL(blob)
      })
      const { dataUrl: matteDataUrl } = await applyChromaKeyContiguousFromTopLeft(dataUrl, r, g, b, 80, 5)
      blob = await fetch(matteDataUrl).then((res) => res.blob())
      blob = await cropImageBlob(blob, { left: 0, top: 0, right: 4, bottom: 4 })
      setPreviewBlob(blob)
      setPreviewUrl(URL.createObjectURL(blob))
      message.success(t('imgOneClickAllActionsSuccess'))
    } catch (e) {
      message.error(t('exportFailed') + ': ' + formatError(e, t))
    } finally {
      setOneClickAllActionsLoading(false)
    }
  }

  const handleOneClickAdvancedProcess = async () => {
    if (!file) return
    setAdvancedLoading(true)
    setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return null })
    setPreviewBlob(null)
    try {
      const blob = await oneImageAllActionsAdvanced(file)
      setPreviewBlob(blob)
      setPreviewUrl(URL.createObjectURL(blob))
      message.success(ADVANCED_COPY[lang].done)
    } catch (e) {
      message.error(t('exportFailed') + ': ' + formatError(e, t))
    } finally {
      setAdvancedLoading(false)
    }
  }

  const handleAncientCostumeProcess = async () => {
    if (!file) return
    setAncientCostumeLoading(true)
    setPreviewUrl((old) => { if (old) URL.revokeObjectURL(old); return null })
    setPreviewBlob(null)
    try {
      let blob = await file.arrayBuffer().then((b) => new Blob([b]))
      blob = await removeDetectedGeminiWatermark(blob)
      blob = await resizeImageToBlob(blob, 256, 256, false, true)
      const { r, g, b } = await getTopLeftPixelColor(blob)
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r2 = new FileReader()
        r2.onload = () => resolve(r2.result as string)
        r2.onerror = () => reject(new Error('ERR_READ'))
        r2.readAsDataURL(blob)
      })
      const { dataUrl: matteDataUrl } = await applyChromaKeyContiguousFromTopLeft(dataUrl, r, g, b, 80, 5)
      blob = await fetch(matteDataUrl).then((res) => res.blob())
      blob = await processAncientCostumeAllActions(blob)
      setPreviewBlob(blob)
      setPreviewUrl(URL.createObjectURL(blob))
      message.success(t('imgAncientCostumeSuccess'))
    } catch (e) {
      message.error(t('exportFailed') + ': ' + formatError(e, t))
    } finally {
      setAncientCostumeLoading(false)
    }
  }

  const hasCrop = Object.values(cropRegion).some(edge => edge !== 0)

  return (
    <Space direction="vertical" size="large" style={{ width: '100%', paddingTop: 8 }}>
      <StashDropZone
        onStashDrop={(f) => handleFile(f)}
        maxSizeMB={IMAGE_MAX_MB}
        onSizeError={() => message.error(t('imageSizeError'))}
      >
        <Dragger
          name="file"
          multiple={false}
          accept={IMAGE_ALLOWED.join(',')}
          maxCount={1}
          fileList={file ? [{ uid: '1', name: file.name, size: file.size } as UploadFile] : []}
          beforeUpload={(f) => {
            const ext = '.' + (f.name.split('.').pop() || '').toLowerCase()
            if (!IMAGE_ALLOWED.includes(ext)) {
              message.error(t('imageFormatError'))
              return Upload.LIST_IGNORE
            }
            if (f.size > IMAGE_MAX_MB * 1024 * 1024) {
              message.error(t('imageSizeError'))
              return Upload.LIST_IGNORE
            }
            handleFile(f)
            return false
          }}
          onRemove={() => handleFile(null)}
          style={{ padding: 48 }}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined style={{ fontSize: 64, color: '#b55233' }} />
          </p>
          <p className="ant-upload-text">{t('imageUploadHint')}</p>
          <p className="ant-upload-hint">{t('imageFormats')}</p>
        </Dragger>
      </StashDropZone>

      {file && (
        <div style={{ marginTop: 16 }}>
          <Space wrap size="middle" align="start">
            <div>
              <Button
                type="primary"
                size="large"
                loading={oneClickLoading}
                onClick={handleOneClickProcess}
                disabled={oneClickBusy && !oneClickLoading}
                style={{ minWidth: 140 }}
              >
                {t('imgOneClickProcess')}
              </Button>
            </div>
            <div>
              <Button
                type="primary"
                size="large"
                loading={oneClickAllActionsLoading}
                onClick={handleOneClickAllActionsProcess}
                disabled={oneClickBusy && !oneClickAllActionsLoading}
                style={{ minWidth: 140 }}
              >
                {t('imgOneClickAllActionsProcess')}
              </Button>
            </div>
            <div>
              <Tooltip title={ADVANCED_COPY[lang].hint}>
                <Button
                  type="primary"
                  size="large"
                  loading={advancedLoading}
                  onClick={handleOneClickAdvancedProcess}
                  disabled={oneClickBusy && !advancedLoading}
                  style={{ minWidth: 140 }}
                >
                  {ADVANCED_COPY[lang].label}
                </Button>
              </Tooltip>
            </div>
            <div>
              <Button
                type="primary"
                size="large"
                loading={ancientCostumeLoading}
                onClick={handleAncientCostumeProcess}
                disabled={oneClickBusy && !ancientCostumeLoading}
                style={{ minWidth: 140 }}
              >
                {t('imgAncientCostumeProcess')}
              </Button>
            </div>
          </Space>
        </div>
      )}

      {file && originalUrl && originalSize && (
        <>
          <Divider style={{ margin: '16px 0' }} />
          <Text strong style={{ display: 'block', marginBottom: 8 }}>{t('imgOriginalPreview')}</Text>
          <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
            {t('imgOriginalSize')}: {originalSize.w} × {originalSize.h}
          </Text>
          <Row gutter={24} align="top">
            <Col xs={24} md={14}>
              <ImageCropEditor
                imageUrl={originalUrl}
                imageSize={originalSize}
                cropRegion={cropRegion}
                onChange={setCropRegion}
                onPickColor={handlePickColor}
                pickingColor={pickingColor}
              />
              <Space style={{ marginTop: 8 }} wrap>
                <Button size="small" type={pickingColor ? 'primary' : 'default'} onClick={() => setPickingColor(!pickingColor)}>
                  {t('imgPickColorHint')}
                </Button>
                {hasCrop && (
                  <Button size="small" onClick={() => setCropRegion({ left: 0, top: 0, right: 0, bottom: 0 })}>
                    {t('resetCrop')}
                  </Button>
                )}
              </Space>
            </Col>
            <Col xs={24} md={10}>
              <Text strong style={{ display: 'block', marginBottom: 8 }}>{t('imgCropSection')}</Text>
              <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                {t('imgCropHint')}
              </Text>
              <Row gutter={8}>
                <Col span={12}>
                  <InputNumber
                    aria-label={t('left')}
                    min={-16384} precision={0}
                    max={originalSize.w - Math.max(0, cropRegion.right) - 1}
                    value={cropRegion.left}
                    onChange={(v) => setCropRegion((r) => ({ ...r, left: v ?? 0 }))}
                    addonBefore={t('left')}
                    style={{ width: '100%', marginBottom: 8 }}
                  />
                </Col>
                <Col span={12}>
                  <InputNumber
                    aria-label={t('right')}
                    min={-16384} precision={0}
                    max={originalSize.w - Math.max(0, cropRegion.left) - 1}
                    value={cropRegion.right}
                    onChange={(v) => setCropRegion((r) => ({ ...r, right: v ?? 0 }))}
                    addonBefore={t('right')}
                    style={{ width: '100%', marginBottom: 8 }}
                  />
                </Col>
                <Col span={12}>
                  <InputNumber
                    aria-label={t('top')}
                    min={-16384} precision={0}
                    max={originalSize.h - Math.max(0, cropRegion.bottom) - 1}
                    value={cropRegion.top}
                    onChange={(v) => setCropRegion((r) => ({ ...r, top: v ?? 0 }))}
                    addonBefore={t('top')}
                    style={{ width: '100%', marginBottom: 8 }}
                  />
                </Col>
                <Col span={12}>
                  <InputNumber
                    aria-label={t('bottom')}
                    min={-16384} precision={0}
                    max={originalSize.h - Math.max(0, cropRegion.top) - 1}
                    value={cropRegion.bottom}
                    onChange={(v) => setCropRegion((r) => ({ ...r, bottom: v ?? 0 }))}
                    addonBefore={t('bottom')}
                    style={{ width: '100%', marginBottom: 8 }}
                  />
                </Col>
              </Row>
              {hasCrop && (
                <Text type="secondary" style={{ fontSize: 12 }}>
                  {t('cropResultSize')}: {croppedW} × {croppedH}
                </Text>
              )}
            </Col>
          </Row>

          <Divider style={{ margin: '20px 0 16px' }} />
          <Text strong style={{ display: 'block', marginBottom: 8 }}>{t('imgMatteSection')}</Text>
          <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
            {t('imgMatteHint')}
          </Text>
          <Space wrap align="center">
            <Checkbox checked={enableMatte} onChange={(e) => setEnableMatte(e.target.checked)}>
              {t('imgEnableMatte')}
            </Checkbox>
            <ColorPicker
              value={bgColor}
              onChange={(_: unknown, hex: string) => setBgColor(hex || '#ffffff')}
              showText
            />
            <Text type="secondary">{t('tolerance')}:</Text>
            <Slider min={1} max={100} value={matteTolerance} onChange={setMatteTolerance} style={{ width: 100 }} />
            <Text type="secondary">{t('featherEdge')}:</Text>
            <Slider min={0} max={30} value={matteFeather} onChange={setMatteFeather} style={{ width: 100 }} />
            <Button type="primary" loading={matteLoading} onClick={runMattePreview} disabled={!enableMatte}>
              {t('imgRunMatte')}
            </Button>
          </Space>
          {mattePreviewUrl && (
            <>
              <Text strong style={{ display: 'block', marginTop: 16, marginBottom: 8 }}>{t('imgMattePreview')}</Text>
              <div
                style={{
                  padding: 16,
                  background: 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px',
                  borderRadius: 8,
                  border: '1px solid #9a8b78',
                  display: 'inline-block',
                }}
              >
                <img
                  src={mattePreviewUrl}
                  alt={t('imgMattePreview')}
                  style={{ maxWidth: '100%', maxHeight: 300, display: 'block', imageRendering: 'pixelated' }}
                />
              </div>
            </>
          )}

          <Divider style={{ margin: '20px 0 16px' }} />
          <Text strong style={{ display: 'block', marginBottom: 12 }}>{t('customSize')}</Text>
          <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
            {t('aspectHint')}
          </Text>
          <Space wrap>
            <InputNumber
              min={16}
              max={4096}
              value={targetW}
              onChange={(v) => handleTargetWChange(v ?? 256)}
              addonBefore={t('width')}
              style={{ width: 120 }}
            />
            <InputNumber
              min={16}
              max={4096}
              value={targetH}
              onChange={(v) => handleTargetHChange(v ?? 256)}
              addonBefore={t('height')}
              style={{ width: 120 }}
            />
          </Space>
          <Space style={{ marginTop: 8 }} wrap>
            <Button size="small" type={keepAspect ? 'primary' : 'default'} onClick={() => setKeepAspect(true)}>
              {t('imgKeepAspect')}
            </Button>
            <Button size="small" type={!keepAspect ? 'primary' : 'default'} onClick={() => setKeepAspect(false)}>
              {t('imgStretch')}
            </Button>
            <Checkbox checked={pixelated} onChange={(e) => setPixelated(e.target.checked)}>
              {t('imgPixelated')}
            </Checkbox>
          </Space>

          <Divider style={{ margin: '20px 0 16px' }} />
          <Text strong style={{ display: 'block', marginBottom: 8 }}>{t('imgStrokeSection')}</Text>
          <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
            {t('imgStrokeHint')}
          </Text>
          <Space wrap align="center">
            <Text type="secondary">{t('strokeWidth')}:</Text>
            <Slider min={0} max={20} value={strokeWidth} onChange={setStrokeWidth} style={{ width: 120 }} />
            <Text type="secondary">{strokeWidth}</Text>
            <ColorPicker
              value={strokeColor}
              onChange={(_: unknown, hex: string) => setStrokeColor(hex || '#000000')}
              showText
            />
          </Space>

          <Button type="primary" icon={<DownloadOutlined />} onClick={applyPreview} loading={loading}>
            {t('imgApplyPreview')}
          </Button>

          {previewUrl && (
            <>
              <Divider style={{ margin: '24px 0 16px' }} />
              <Text strong style={{ display: 'block', marginBottom: 12 }}>{t('imgPreview')}</Text>
              <div
                style={{
                  padding: 16,
                  background: 'repeating-conic-gradient(#c9bfb0 0% 25%, #e4dbcf 0% 50%) 50% / 16px 16px',
                  borderRadius: 8,
                  border: '1px solid #9a8b78',
                  display: 'inline-block',
                }}
              >
                <StashableImage
                  src={previewUrl}
                  alt={t('imgPreview')}
                  style={{ maxWidth: '100%', maxHeight: 400, display: 'block', imageRendering: 'pixelated' }}
                />
              </div>
              <div style={{ marginTop: 12 }}>
                <Space>
                  <Button type="primary" loading={extendLoading} onClick={handleExtendBottom}>
                    {t('imgExtendBottom')}
                  </Button>
                  <Button type="primary" icon={<DownloadOutlined />} onClick={download}>
                    {t('imgDownload')}
                  </Button>
                  {onSendToFineProcess && previewBlob && (
                    <Button
                      type="default"
                      icon={<EditOutlined />}
                      onClick={() => {
                        const base = (file?.name?.replace(/\.[^.]+$/, '') || 'output') + '_for_fine.png'
                        onSendToFineProcess(previewBlob, base)
                        message.success(t('imgSendToFineProcessDone'))
                      }}
                    >
                      {t('imgSendToFineProcess')}
                    </Button>
                  )}
                </Space>
              </div>
            </>
          )}
        </>
      )}
    </Space>
  )
}
