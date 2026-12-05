import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Flex, InputNumber, Select, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { AgentImageImportError, useAgentImageGenerator } from '../agentImage/context'
import { fitsTileCanvas, tileLayout, projectTiles, type TileSampling } from '../lib/isometricTiles'
import { decodeBoundedRaster } from '../lib/rasterDimensions'

export default function RoninProIsometric() {
  const { t } = useLanguage()
  const { openGenerator } = useAgentImageGenerator()
  const [source, setSource] = useState<{ image: ImageBitmap; url: string; name: string }>()
  const [side, setSide] = useState<number | null>(32)
  const [columns, setColumns] = useState<number | null>(1)
  const [sampling, setSampling] = useState<TileSampling>('nearest')
  const [error, setError] = useState('')
  const [result, setResult] = useState('')
  const revision = useRef(0)
  const inputRevision = useRef(0)
  function resetResult() {
    revision.current++
    setResult('')
    setError('')
  }
  async function selectFile(file: File) {
    const id = ++inputRevision.current
    try {
      const image = await decodeBoundedRaster(file, 30 * 1024 * 1024, 8 * 1024 * 1024)
      if (inputRevision.current !== id || !fitsTileCanvas(image.width, image.height)) {
        image.close()
        if (inputRevision.current === id) setError('isoLimit')
        return false
      }
      resetResult()
      setSource({ image, url: URL.createObjectURL(file), name: file.name })
      return true
    } catch {
      if (inputRevision.current === id) setError('errImageLoad')
      return false
    }
  }
  useEffect(() => () => {
    if (source) { source.image.close(); URL.revokeObjectURL(source.url) }
  }, [source])
  useEffect(() => () => { if (result) URL.revokeObjectURL(result) }, [result])
  useEffect(() => () => { revision.current++; inputRevision.current++ }, [])
  let layout: ReturnType<typeof tileLayout> | undefined
  let validation = ''
  if (source) {
    try { layout = tileLayout(source.image.width, source.image.height, side ?? 0, columns ?? 0) }
    catch (e) { validation = (e as Error).message }
  }
  async function convert() {
    if (!source || !side || !columns || !layout) return
    const id = ++revision.current
    try {
      const canvas = document.createElement('canvas')
      canvas.width = source.image.width
      canvas.height = source.image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(source.image, 0, 0)
      const pixels = projectTiles(ctx.getImageData(0, 0, canvas.width, canvas.height), side, columns, sampling)
      canvas.width = pixels.width
      canvas.height = pixels.height
      ctx.putImageData(pixels, 0, 0)
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
      if (!blob) throw new Error()
      if (revision.current === id) setResult(URL.createObjectURL(blob))
    } catch { if (revision.current === id) setError('errExport') }
  }
  const preview = { maxWidth: '100%', maxHeight: 360, objectFit: 'contain', imageRendering: 'pixelated', alignSelf: 'flex-start' } as const
  return <Flex vertical gap={12}>
    <Typography.Title level={4}>{t('isoTitle')}</Typography.Title>
    <label>{t('isoSource')} <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
      const value = e.target.files?.[0]
      if (value) void selectFile(value)
      e.target.value = ''
    }} /></label>
    <Button style={{ alignSelf: 'flex-start' }} onClick={() => openGenerator({
      title: t('isoSource'), initialPrompt: t('isoPrompt'),
      onUseImage: async file => {
        if (!await selectFile(file)) throw new AgentImageImportError(t('errImageLoad') + ' ' + t('isoLimit'))
        return true
      },
    })}>{t('isoCli')}</Button>
    {source && <img src={source.url} alt={t('isoSource')} style={preview} />}
    <Flex wrap gap={12}>
      <label>{t('isoSide')} <InputNumber aria-label={t('isoSide')} min={1} precision={0} value={side} onChange={v => { resetResult(); setSide(v) }} /></label>
      <label>{t('isoColumns')} <InputNumber aria-label={t('isoColumns')} min={1} precision={0} value={columns} onChange={v => { resetResult(); setColumns(v) }} /></label>
      <label>{t('isoSampling')} <Select aria-label={t('isoSampling')} value={sampling} onChange={v => { resetResult(); setSampling(v) }} options={(['nearest','linear'] as const).map(value => ({ value, label: t(value === 'nearest' ? 'isoNearest' : 'isoLinear') }))} /></label>
    </Flex>
    {source && layout && side && <span>{t('isoSource')} {source.image.width} × {source.image.height} ({layout.sourceColumns} × {source.image.height / side}) → {layout.outputWidth} × {layout.outputHeight} px</span>}
    {(error || validation) && <Alert type="error" title={t(error || validation)} />}
    <Button type="primary" style={{ alignSelf: 'flex-start' }} disabled={!layout} onClick={convert}>{t('isoConvert')}</Button>
    {result && <><img src={result} alt={t('isoTitle')} style={preview} /><a href={result} download={source?.name.replace(/\.[^.]+$/, '') + '-isometric.png'}>{t('downloadPng')}</a></>}
  </Flex>
}
