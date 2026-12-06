import { useState } from 'react'
import { message } from 'antd'
import type { Lang } from '../../i18n/locales'
import { downloadBlob, getBaseName, safeFilename } from '../../lib/mapStitchCore'
import type { StitchModel } from '../../lib/mapStitchExport'
import { MapPsdError, stitchedLayerPng, stitchedLayersZip, stitchedPsd, type PsdFailure } from '../../lib/mapStitchLayerExport'
import type { StitchLayer } from '../../lib/mapTileLayers'
import { fill, type MapStitchCopy } from './copy'

interface DownloadCopy {
  layerPng: string
  allLayers: string
  allLayersHint: string
  pngDone: string
  zipDone: string
  psdDone: string
  noLayer: string
  failed: string
  psd: Record<PsdFailure, string>
}

const downloadCopy: Record<Lang, DownloadCopy> = {
  zh: {
    layerPng: '下载{layer}PNG',
    allLayers: '下载全部图层PNG（ZIP）',
    allLayersHint: '每个有图片的图层各拼接成一张 PNG，打包下载',
    pngDone: '{layer}拼接 PNG 已下载',
    zipDone: '图层 PNG 压缩包已下载（{n} 层）',
    psdDone: 'PSD 已下载',
    noLayer: '{layer}还没有任何图片，无法导出',
    failed: '导出失败：{error}',
    psd: {
      empty: '没有可导出的图层',
      tooWide: 'PSD 的边长不能超过 30000 像素，请缩小扩展范围后再导出',
      tooLarge: 'PSD 过大，浏览器无法生成（图层像素超过 1 GB 或文件超过 2 GB）。请缩小扩展范围或卸载不需要的图层后再导出',
      memory: '浏览器内存不足，无法生成 PSD。请关闭其他占用内存的页面，或缩小地图后重试',
    },
  },
  en: {
    layerPng: 'Download {layer} PNG',
    allLayers: 'All layers PNG (ZIP)',
    allLayersHint: 'Stitches every layer that has images into its own PNG and zips them',
    pngDone: '{layer} stitched PNG downloaded.',
    zipDone: 'Layer PNG archive downloaded ({n} layers).',
    psdDone: 'PSD downloaded.',
    noLayer: 'The {layer} layer has no images to export yet.',
    failed: 'Export failed: {error}',
    psd: {
      empty: 'There are no layers to export.',
      tooWide: 'A PSD side cannot exceed 30000 px. Expand less, then export again.',
      tooLarge: 'The PSD is too large to build in the browser (over 1 GB of layer pixels or a 2 GB file). Expand less or unload layers you do not need, then export again.',
      memory: 'The browser ran out of memory while building the PSD. Close other heavy pages or reduce the map, then retry.',
    },
  },
  ja: {
    layerPng: '{layer}PNG をダウンロード',
    allLayers: '全レイヤー PNG（ZIP）',
    allLayersHint: '画像のあるレイヤーごとに 1 枚の PNG へつなぎ、ZIP にまとめます',
    pngDone: '{layer}の結合 PNG をダウンロードしました。',
    zipDone: 'レイヤー PNG の ZIP をダウンロードしました（{n} レイヤー）。',
    psdDone: 'PSD をダウンロードしました。',
    noLayer: '{layer}にはまだ書き出せる画像がありません。',
    failed: '書き出しに失敗しました：{error}',
    psd: {
      empty: '書き出せるレイヤーがありません。',
      tooWide: 'PSD の一辺は 30000 px までです。拡張範囲を減らしてから書き出してください。',
      tooLarge: 'PSD が大きすぎてブラウザーで作成できません（レイヤーの画素が 1 GB 超、またはファイルが 2 GB 超）。拡張範囲を減らすか不要なレイヤーを外してから書き出してください。',
      memory: 'PSD の作成中にブラウザのメモリが不足しました。重いページを閉じるか地図を小さくして再試行してください。',
    },
  },
}

export interface StitchDownloadLabels { layerPng: string; allLayers: string; allLayersHint: string }

interface DownloadOptions {
  model: StitchModel | null
  activeLayer: StitchLayer
  lang: Lang
  copy: MapStitchCopy
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Stitched PNG (active layer), all-layers ZIP and layered PSD downloads for the Map Stitch toolbar. */
export function useStitchDownloads({ model, activeLayer, lang, copy }: DownloadOptions) {
  const [downloading, setDownloading] = useState(false)
  const text = downloadCopy[lang]
  const layerName = copy.layer[activeLayer]
  const labels: StitchDownloadLabels = { layerPng: fill(text.layerPng, { layer: layerName }), allLayers: text.allLayers, allLayersHint: text.allLayersHint }

  const guarded = async (work: (current: StitchModel, base: string) => Promise<void>) => {
    if (!model || downloading) return
    setDownloading(true)
    try {
      await work(model, safeFilename(getBaseName(model.source.file)))
    } catch (error) {
      message.error(error instanceof MapPsdError ? text.psd[error.reason] : fill(text.failed, { error: errorText(error) }))
    } finally {
      setDownloading(false)
    }
  }

  const downloadLayerPng = () => guarded(async (current, base) => {
    const png = await stitchedLayerPng(current, activeLayer)
    if (!png) {
      message.warning(fill(text.noLayer, { layer: layerName }))
      return
    }
    downloadBlob(png, activeLayer === 'overall' ? `${base}_stitched.png` : `${base}_stitched_${activeLayer}.png`)
    message.success(fill(text.pngDone, { layer: layerName }))
  })

  const downloadAllLayers = () => guarded(async (current, base) => {
    const result = await stitchedLayersZip(current, `${base}_stitched`)
    if (!result) throw new MapPsdError('empty')
    downloadBlob(result.blob, `${base}_layers_png.zip`)
    message.success(fill(text.zipDone, { n: result.layers.length }))
  })

  const downloadPsd = () => guarded(async (current, base) => {
    downloadBlob(await stitchedPsd(current, activeLayer), `${base}_stitched.psd`)
    message.success(text.psdDone)
  })

  return { downloading, labels, downloadLayerPng, downloadAllLayers, downloadPsd }
}
