/** Component-local strings for the original mannequin presets and their stage export in Quick Reskin. */
import type { ReskinLang } from './copy'

export interface PresetCopy {
  summary: string
  help: string
  preset: string
  add: string
  download: string
  previewAlt: string
  geometry: (columns: number, rows: number, width: number, height: number, frames: number) => string
  stage: (width: number, height: number) => string
  effects: string
  stageTitle: string
  stageHelp: (width: number, height: number) => string
  stageDownload: string
  stagePreview: string
  stageFor: (name: string, scale: number) => string
}

export const presetCopy: Record<ReskinLang, PresetCopy> = {
  en: {
    summary: 'Original mannequin presets',
    help: 'Procedurally drawn gold mannequin sheets in the fixed preset layouts. Add one as a source, describe the new character, and reskin every frame.',
    preset: 'Mannequin preset',
    add: 'Add mannequin preset',
    download: 'Download preset sheets (ZIP)',
    previewAlt: 'Mannequin preset preview',
    geometry: (columns, rows, width, height, frames) => `${columns} × ${rows} cells of ${width} × ${height} px · ${frames} frames`,
    stage: (width, height) => `Frames return to a ${width} × ${height} px stage layout after the reskin.`,
    effects: 'A separate effect layer (line, bobber, ripples, splashes, sparkles) is added on the stage.',
    stageTitle: 'Preset stage export',
    stageHelp: (width, height) => `Places the reskinned frames back into the ${width} × ${height} px layout (scaled with the reskin) and keeps the effect layer separate.`,
    stageDownload: 'Download stage sheets (ZIP)',
    stagePreview: 'Preview stage',
    stageFor: (name, scale) => `${name} · ${scale}×`,
  },
  zh: {
    summary: '原创人偶预设',
    help: '按固定预设布局程序绘制的金色人偶图集。添加为素材后填写新角色描述，即可为每一帧换皮。',
    preset: '人偶预设',
    add: '添加人偶预设',
    download: '下载预设图集（ZIP）',
    previewAlt: '人偶预设预览',
    geometry: (columns, rows, width, height, frames) => `${columns} × ${rows} 格，每格 ${width} × ${height} 像素 · ${frames} 帧`,
    stage: (width, height) => `换皮后可把各帧放回 ${width} × ${height} 像素的舞台布局。`,
    effects: '舞台上另附独立特效层（鱼线、浮漂、水波、水花、闪光）。',
    stageTitle: '预设舞台导出',
    stageHelp: (width, height) => `把换皮后的帧放回 ${width} × ${height} 像素布局（随换皮倍率缩放），特效层单独保留。`,
    stageDownload: '下载舞台图集（ZIP）',
    stagePreview: '预览舞台',
    stageFor: (name, scale) => `${name} · ${scale} 倍`,
  },
  ja: {
    summary: 'オリジナル人形プリセット',
    help: '固定プリセットの配置で描いた金色の人形シートです。素材として追加し、新しいキャラクターを記述すると全コマを着せ替えます。',
    preset: '人形プリセット',
    add: '人形プリセットを追加',
    download: 'プリセットシートを保存（ZIP）',
    previewAlt: '人形プリセットのプレビュー',
    geometry: (columns, rows, width, height, frames) => `${columns} × ${rows} マス、各 ${width} × ${height} px · ${frames} コマ`,
    stage: (width, height) => `着せ替え後、各コマを ${width} × ${height} px のステージ配置に戻せます。`,
    effects: 'ステージには別レイヤーのエフェクト（釣り糸・浮き・波紋・水しぶき・きらめき）が付きます。',
    stageTitle: 'プリセットのステージ書き出し',
    stageHelp: (width, height) => `着せ替えたコマを ${width} × ${height} px の配置に戻し（着せ替えの倍率で拡大）、エフェクトは別レイヤーのまま残します。`,
    stageDownload: 'ステージシートを保存（ZIP）',
    stagePreview: 'ステージをプレビュー',
    stageFor: (name, scale) => `${name} · ${scale} 倍`,
  },
}
