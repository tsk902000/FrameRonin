import { ArrowRightOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useLanguage } from '../../i18n/context'
import type { HomeSelect } from './appMode'

const COPY = {
  en: {
    title: 'Start here', recommended: 'Sharpest sprites',
    character: 'Create a character', characterText: 'Describe it and check one reference image. Every action you pick is then drawn from that reference a few at a time, so each sprite gets more detail than a one-image sheet.',
    steps: ['Describe', 'Review the reference', 'Pick actions and generate'], characterGo: 'Open Character Studio',
    sheet: 'One-image HD-2D sheet', sheetText: 'Fastest: a whole layout in one generation, with less detail per sprite.', sheetGo: 'Open HD-2D sheets', sheetMax: 'Max+1 / Max+2 layouts',
    clean: 'Clean up sprites', cleanText: 'Remove backgrounds, split and align a sheet, or pull frames out of a video.', cleanMatte: 'Remove background', cleanSheet: 'Adjust a sheet', cleanVideo: 'Frames from video',
    map: 'Build a map', mapText: 'Stitch and extend a map with layers and collision, paint tiles or sculpt terrain.', mapStitch: 'Stitch a map', mapTiles: 'Paint tiles', mapTerrain: 'Sculpt terrain',
    assets: 'Weapons, objects, effects and backgrounds', assetsText: 'Pick from large catalogues or describe your own. Each studio generates in small batches and cuts every sprite out on transparency, in the same style as your characters. Background Studio makes layered scrolling backgrounds.',
    assetsWeapon: 'Weapon Studio', assetsObject: 'Object Studio', assetsEffect: 'Effect Studio', assetsBackground: 'Background Studio',
  },
  zh: {
    title: '从这里开始', recommended: '精灵图最清晰',
    character: '创建角色', characterText: '描述角色并确认一张参考图。之后你挑选的每个动作都按这张参考图分批生成，每个精灵图都比一图出全套更清晰。',
    steps: ['描述角色', '确认参考图', '挑选动作并生成'], characterGo: '打开角色工作室',
    sheet: '一图 HD-2D 动作图', sheetText: '最快：一次生成整套布局，但每个精灵图的细节较少。', sheetGo: '打开 HD-2D 动作图', sheetMax: 'Max+1 / Max+2 布局',
    clean: '清理精灵图', cleanText: '去除背景、切分并对齐图集，或从视频中提取帧。', cleanMatte: '去除背景', cleanSheet: '调整图集', cleanVideo: '视频取帧',
    map: '制作地图', mapText: '拼接并扩展地图（含图层与碰撞），绘制瓦片或雕刻地形。', mapStitch: '拼接地图', mapTiles: '绘制瓦片', mapTerrain: '雕刻地形',
    assets: '武器、物件、特效与背景', assetsText: '从大型目录中挑选或自行描述。每个工作室都分小批生成，并把每个精灵抠成透明背景，画风与你的角色一致。背景工作室可制作分层滚动背景。',
    assetsWeapon: '武器工作室', assetsObject: '物件工作室', assetsEffect: '特效工作室', assetsBackground: '背景工作室',
  },
  ja: {
    title: 'ここから始める', recommended: '最も鮮明なスプライト',
    character: 'キャラクターを作る', characterText: 'キャラクターを説明し、参照画像を 1 枚確認します。選んだ動作はその参照画像から数動作ずつ生成されるので、1 枚にまとめるより各スプライトが鮮明になります。',
    steps: ['説明する', '参照画像を確認', '動作を選んで生成'], characterGo: 'キャラクタースタジオを開く',
    sheet: '1 枚絵 HD-2D シート', sheetText: '最速：レイアウト全体を 1 回で生成。スプライトごとの細部は少なめです。', sheetGo: 'HD-2D シートを開く', sheetMax: 'Max+1 / Max+2 レイアウト',
    clean: 'スプライトを整える', cleanText: '背景を除去し、シートを分割・整列、または動画からフレームを取り出します。', cleanMatte: '背景を除去', cleanSheet: 'シートを調整', cleanVideo: '動画からフレーム',
    map: 'マップを作る', mapText: 'レイヤーと衝突付きでマップを結合・拡張、タイルを塗る、地形を造形します。', mapStitch: 'マップを結合', mapTiles: 'タイルを塗る', mapTerrain: '地形を造形',
    assets: '武器・オブジェクト・エフェクト・背景', assetsText: '大きなカタログから選ぶか、自分で説明します。どのスタジオも少しずつ生成し、すべてのスプライトをキャラクターと同じ画風で透明背景に切り抜きます。背景スタジオでは多重スクロール背景を作れます。',
    assetsWeapon: '武器スタジオ', assetsObject: 'オブジェクトスタジオ', assetsEffect: 'エフェクトスタジオ', assetsBackground: '背景スタジオ',
  },
} as const

/** Four common jobs at the top of the standard home, led by the batch character workflow. */
export default function HomeStart({ onSelect }: { onSelect: HomeSelect }) {
  const { lang } = useLanguage()
  const copy = COPY[lang]
  return <section className="home-start" aria-labelledby="home-start-title">
    <h2 id="home-start-title" className="home-start-title">{copy.title}</h2>
    <div className="home-start-grid">
      <article className="home-start-card is-primary">
        <span className="home-start-kicker">{copy.recommended}</span>
        <h3>{copy.character}</h3>
        <p>{copy.characterText}</p>
        <ol className="home-start-steps">{copy.steps.map(step => <li key={step}>{step}</li>)}</ol>
        <div className="home-start-actions">
          <Button type="primary" size="large" icon={<ArrowRightOutlined />} iconPlacement="end" onClick={() => onSelect('customActions')}>{copy.characterGo}</Button>
        </div>
      </article>
      <article className="home-start-card">
        <h3>{copy.assets}</h3>
        <p>{copy.assetsText}</p>
        <div className="home-start-actions">
          <Button onClick={() => onSelect('weaponStudio')}>{copy.assetsWeapon}</Button>
          <Button onClick={() => onSelect('objectStudio')}>{copy.assetsObject}</Button>
          <Button onClick={() => onSelect('effectStudio')}>{copy.assetsEffect}</Button>
          <Button onClick={() => onSelect('backgroundStudio')}>{copy.assetsBackground}</Button>
        </div>
      </article>
      <article className="home-start-card">
        <h3>{copy.sheet}</h3>
        <p>{copy.sheetText}</p>
        <div className="home-start-actions">
          <Button onClick={() => onSelect('hd2d')}>{copy.sheetGo}</Button>
          <Button onClick={() => onSelect('hd2d', 'max1')}>{copy.sheetMax}</Button>
        </div>
      </article>
      <article className="home-start-card">
        <h3>{copy.clean}</h3>
        <p>{copy.cleanText}</p>
        <div className="home-start-actions">
          <Button onClick={() => onSelect('matte')}>{copy.cleanMatte}</Button>
          <Button onClick={() => onSelect('spriteadjust')}>{copy.cleanSheet}</Button>
          <Button onClick={() => onSelect('video')}>{copy.cleanVideo}</Button>
        </div>
      </article>
      <article className="home-start-card">
        <h3>{copy.map}</h3>
        <p>{copy.mapText}</p>
        <div className="home-start-actions">
          <Button onClick={() => onSelect('mapStitch2')}>{copy.mapStitch}</Button>
          <Button onClick={() => onSelect('tileMap')}>{copy.mapTiles}</Button>
          <Button onClick={() => onSelect('terrainEditor')}>{copy.mapTerrain}</Button>
        </div>
      </article>
    </div>
  </section>
}
