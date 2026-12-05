import { useEffect, useRef, useState } from 'react'
import { Button, Flex, Modal, Radio, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { WorkflowNode } from '../lib/roninProWorkflow'

import type { PreviewSource } from '../lib/workflowEditorOperations'

type Selection = NonNullable<WorkflowNode['complexSelection']>
type Point = { x: number; y: number }
type Contour = { operation: 'add' | 'subtract'; points: Point[] }

export default function WorkflowSelectionEditor({
  value,
  images,
  onSave,
}: {
  value?: Selection
  images: PreviewSource[]
  onSave: (s: Selection) => void
}) {
  const { lang } = useLanguage()
  const l = (en: string, zh: string, ja: string) => ({ en, zh, ja })[lang]
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState('')
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [contours, setContours] = useState<Contour[]>([])
  const [points, setPoints] = useState<Point[]>([])
  const [op, setOp] = useState<'add' | 'subtract'>('add')
  const [error, setError] = useState('')
  const [mask, setMask] = useState<string>()
  const [loadingMask, setLoadingMask] = useState(false)
  const maskRequest = useRef(0)
  const [drawn, setDrawn] = useState<{ size: typeof size; contours: Contour[] }>()
  const ready = drawn?.size === size && drawn?.contours === contours
  const overlay = useRef<HTMLCanvasElement>(null)
  const matched = images.find((i) => i.id === source)
  const [preview, setPreview] = useState('')
  useEffect(() => {
    let live = true
    let url = ''
    ++maskRequest.current
    setLoadingMask(false)
    setPreview('')
    setSize({ w: 0, h: 0 })
    if (open && matched) {
      void matched.load().then(blob => {
        if (!live) return
        url = URL.createObjectURL(blob)
        setPreview(url)
      }).catch(error => { if (live) setError(String(error)) })
    }
    return () => {
      live = false
      ++maskRequest.current
      if (url) URL.revokeObjectURL(url)
    }
  }, [open, matched])
  useEffect(() => {
    if (!open || !size.w || !size.h) return
    let live = true
    async function draw() {
      const c = overlay.current
      const ctx = c?.getContext('2d')
      if (!ctx || !c) return
      ctx.clearRect(0, 0, c.width, c.height)
      if (mask) {
        const img = new Image()
        img.src = mask
        await img.decode()
        if (!live) return
        ctx.drawImage(img, 0, 0)
      }
      for (const contour of contours) {
        ctx.globalCompositeOperation = contour.operation === 'add' ? 'source-over' : 'destination-out'
        ctx.fillStyle = '#278aff'
        ctx.beginPath()
        contour.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
        ctx.closePath()
        ctx.fill()
      }
      ctx.globalCompositeOperation = 'source-over'
      setDrawn({ size, contours })
    }
    void draw().catch((e) => {
      if (live) setError(String(e))
    })
    return () => {
      live = false
    }
  }, [open, size, contours, mask])
  function show() {
    setPoints([])
    setMask(value?.maskPngDataUrl)
    setContours(value?.maskPngDataUrl ? [] : (value?.contours ?? []))
    setSource(images[0]?.id ?? '')
    setSize({ w: 0, h: 0 })
    setError('')
    setOpen(true)
  }
  const canDraw = size.w > 0 && size.h > 0 && size.w * size.h <= 16_000_000
  async function importMask(file: File) {
    const request = ++maskRequest.current
    setLoadingMask(true)
    setError('')
    try {
      const image = await createImageBitmap(file)
      try {
        if (request !== maskRequest.current) return
        if (image.width !== size.w || image.height !== size.h) {
          throw new Error(l('Mask dimensions must match the processed input.',
            '蒙版尺寸须与处理后的输入相同。', 'マスクの寸法は処理後の入力と一致する必要があります。'))
        }
        const canvas = document.createElement('canvas')
        canvas.width = size.w
        canvas.height = size.h
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas unavailable.')
        ctx.drawImage(image, 0, 0)
        const pixels = ctx.getImageData(0, 0, size.w, size.h)
        for (let i = 0; i < pixels.data.length; i += 4) {
          const data = pixels.data
          const dark = (data[i] * 299 + data[i+1] * 587 + data[i+2] * 114) < 128000
          data[i+3] = dark ? data[i+3] : 0
          data[i] = 39
          data[i+1] = 138
          data[i+2] = 255
        }
        ctx.putImageData(pixels, 0, 0)
        setDrawn(undefined)
        setMask(canvas.toDataURL('image/png'))
        setContours([])
        setPoints([])
      } finally {
        image.close()
      }
    } catch (reason) {
      if (request === maskRequest.current) setError(String(reason))
    } finally {
      if (request === maskRequest.current) setLoadingMask(false)
    }
  }
  function save() {
    if (loadingMask || !ready || !canDraw || points.length || !overlay.current || (!contours.length && !mask)) return
    onSave({
      referenceWidth: size.w,
      referenceHeight: size.h,
      ...(mask ? { maskPngDataUrl: overlay.current.toDataURL('image/png') } : { contours }),
    })
    setOpen(false)
  }
  return (
    <>
      <Button size="small" onClick={show}>
        {l('Draw selection', '绘制选区', '選択範囲を描く')}
      </Button>
      <Modal
        open={open}
        onCancel={() => setOpen(false)}
        title={l('Draw selection', '绘制选区', '選択範囲を描く')}
        width={640}
        onOk={save}
        okButtonProps={{
          disabled: loadingMask || !ready || !canDraw || !!points.length || (!contours.length && !mask),
        }}
      >
        <Flex vertical gap={10}>
          {images.length > 0 && (
            <label>
              {l('Reference image', '参考图', '参照画像')}{' '}
              <select
                value={source}
                onChange={(e) => {
                  setSource(e.target.value)
                  setPoints([])
                  setMask(value?.maskPngDataUrl)
                  setContours(value?.maskPngDataUrl ? [] : (value?.contours ?? []))
                  setError('')
                }}
              >
                {images.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!matched && (
            <Typography.Text>
              {l(
                'Add an input image to draw a selection.',
                '请先添加输入图以绘制选区。',
                '入力画像を追加してください。',
              )}
            </Typography.Text>
          )}
          <label>
            {l('Import black/white mask (black selects)', '导入黑白蒙版（黑色为选区）', '白黒マスクを読み込む（黒を選択）')}
            <input type="file" accept="image/png,image/webp,image/jpeg" disabled={!canDraw || loadingMask}
              onChange={event => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (file) void importMask(file)
              }} />
          </label>
          <Radio.Group
            value={op}
            onChange={(e) => setOp(e.target.value)}
            options={[
              { value: 'add', label: l('Add polygon', '添加多边形', '多角形を追加') },
              { value: 'subtract', label: l('Subtract polygon', '减去多边形', '多角形を引く') },
            ]}
          />
          <div
            style={{
              position: 'relative',
              width: '100%',
              background: '#c7c7c7',
              aspectRatio: canDraw ? size.w + '/' + size.h : undefined,
            }}
          >
            {preview && matched && (
              <img
                src={preview}
                alt={matched.name}
                style={{ display: 'block', width: '100%', imageRendering: 'pixelated' }}
                onLoad={(e) => {
                  const { naturalWidth: w, naturalHeight: h } = e.currentTarget
                  if (w * h > 16_000_000) {
                    setSize({ w: 0, h: 0 })
                    setError('The preview exceeds 16 MP.')
                    return
                  }
                  if (value && (w !== value.referenceWidth || h !== value.referenceHeight)) {
                    setError(l('The input dimensions changed. Draw a new selection for this preview.',
                      '输入尺寸已改变，请在预览上重新绘制选区。', '入力寸法が変わりました。新しい選択範囲を描いてください。'))
                    setMask(undefined)
                    setContours([])
                    setPoints([])
                  }
                  setSize({ w, h })
                }}
              />
            )}
            {canDraw && (
              <>
                <canvas
                  ref={overlay}
                  width={size.w}
                  height={size.h}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    opacity: 0.5,
                    imageRendering: 'pixelated',
                  }}
                />
                <svg
                  aria-label={l('Polygon points', '多边形顶点', '多角形の頂点')}
                  viewBox={'0 0 ' + size.w + ' ' + size.h}
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: 'crosshair' }}
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect()
                    setPoints((prev) => [
                      ...prev,
                      {
                        x: Math.round(((e.clientX - r.left) * size.w) / r.width),
                        y: Math.round(((e.clientY - r.top) * size.h) / r.height),
                      },
                    ])
                  }}
                >
                  <polyline
                    points={points.map((p) => p.x + ',' + p.y).join(' ')}
                    fill="none"
                    stroke="#ff7300"
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                  />
                  {points.map((p, i) => (
                    <circle key={i} cx={p.x} cy={p.y} r={Math.max(size.w, size.h) / 200} fill="#ff7300" />
                  ))}
                </svg>
              </>
            )}
          </div>
          <Flex gap={6} wrap="wrap">
            <Button
              disabled={points.length < 3}
              onClick={() => {
                setContours((prev) => [...prev, { operation: op, points }])
                setPoints([])
              }}
            >
              {l('Close polygon', '闭合多边形', '多角形を閉じる')}
            </Button>
            <Button
              disabled={!points.length && !contours.length}
              onClick={() => (points.length ? setPoints(points.slice(0, -1)) : setContours(contours.slice(0, -1)))}
            >
              {l('Undo', '撤销', '元に戻す')}
            </Button>
          </Flex>
          {error && <Typography.Text type="danger">{error}</Typography.Text>}
        </Flex>
      </Modal>
    </>
  )
}
