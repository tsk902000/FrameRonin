import { useState } from 'react'
import { Button, Card, Flex, Modal, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import type { Lang } from '../i18n/locales'
import PublisherAssets from './PublisherAssets'

const catalogue = 'https://frameronin.com/recharge-resources'
const origin = catalogue + '/'
const localize = (en: string, zh: string, ja: string) => ({ en, zh, ja })
type Text = Record<Lang, string>
type Action = 'download' | 'exclusive' | 'quark' | 'github' | 'source'
interface Resource { name: Text; description: Text; spec: string; cover: string; href: string; action: Action }
const resources: Resource[] = [
  { name: localize('Godot multi-property shaders', 'Godot 多属性 Shader', 'Godot マルチプロパティシェーダー'),
    description: localize('Elemental and environmental effects with HD, HD2D and pixel previews.', '元素与场景特效源码，可预览高清、HD2D 和像素效果。', '元素・環境エフェクトを HD、HD2D、ピクセル表示で確認できます。'),
    spec: 'Godot 4 · 282 VFX · ZIP 9.5 MB', cover: 'starflame-vfx/starflame-runtime-cover-v2.webp', href: origin + 'starflame-vfx/VFX_Lightweight_Godot4_2026-10-27.zip', action: 'download' },
  { name: localize('Godot battle effects library', 'Godot 战斗特效库', 'Godot バトルエフェクト集'),
    description: localize('Combat particles, materials, shaders and a playable Godot example. Available with eligible publisher top-ups.', '包含战斗粒子、材质、着色器与可运行示例。官网代充专享。', '戦闘用パーティクル、マテリアル、シェーダーと実行例。公式サイトの代理チャージ対象者向けです。'),
    spec: 'Godot 4 · 894 VFX · ZIP 95.5 MB', cover: 'battle-effects/battle-effects-runtime-cover.webp', href: catalogue + '#rr-slot-02', action: 'exclusive' },
  { name: localize('Chocolate Factory', '巧克力工厂', 'チョコレート工場'),
    description: localize('A free map-stitching example with candy buildings and chocolate rivers.', '用糖果建筑、巧克力河流和甜点地形练习拼图。无需代充。', 'お菓子の建物とチョコレートの川を使った無料のマップ結合例です。'),
    spec: 'Quark', cover: 'chocolate-factory/chocolate-factory-map.png', href: 'https://pan.quark.cn/s/6d5c03b13f38', action: 'quark' },
  { name: localize('Misty Forest', '迷雾森林', '霧の森'),
    description: localize('A free map-stitching example with woodland paths, streams and wooden bridges.', '以林间小径、溪流和木桥练习地图拼接。无需代充。', '林道、小川、木橋をつないだ無料のマップ結合例です。'),
    spec: 'Quark', cover: 'misty-forest/misty-forest-map.png', href: 'https://pan.quark.cn/s/b10c1f0433d3', action: 'quark' },
  { name: localize('Ronin VFX plugin', 'Ronin VFX 特效插件', 'Ronin VFX プラグイン'),
    description: localize('Compose up to eight effect layers with 16 motion types and 24 finished presets.', '可叠加八层特效，包含 16 种运动方式和 24 套成品。', '最大8層のエフェクトを合成。16種の動きと24種のプリセットを収録。'),
    spec: 'Godot 4.7.1 · v1.13.0 · 296 VFX · ZIP 15.6 MB', cover: 'ronin-vfx/ronin-vfx-editor-cover-v4.png', href: origin + 'ronin-vfx/ronin-vfx-1.13.0-lite.zip', action: 'download' },
  { name: localize('Ancient village NPC pack', '古代村庄 NPC 包', '古代の村 NPC パック'),
    description: localize('Animated pixel NPCs include a village elder, villagers, an innkeeper and a shopkeeper.', '含村长、村民、客栈老板与店主的多动作像素序列帧。', '村長や村人、宿屋、商人のアクションを収録したピクセル素材です。'),
    spec: '103 PNG · ZIP 10.2 MB', cover: 'ancient-village-npc/ancient-village-npc-cover.svg', href: origin + 'ancient-village-npc/ancient-village-npc-pack.zip', action: 'download' },
  { name: localize('PixelFX Godot effects library', 'PixelFX Godot 像素特效库', 'PixelFX Godot ピクセルエフェクト集'),
    description: localize('Recolor fire, explosions, spells and weather effects, then export sprite sheets.', '火焰、爆炸、魔法及天气特效支持换色与导出精灵图。', '炎、爆発、魔法、天候の色を変えてスプライトシートを書き出せます。'),
    spec: 'Godot 4 · 244 VFX · GDScript', cover: 'pixelfx-godot/pixelfx-montage.gif', href: 'https://github.com/winkidney/pixelfx-godot', action: 'github' },
  { name: localize('Four-model DNF character comparison', '四模型实测 · DNF 风格角色', '4モデル比較・DNF 風キャラクター'),
    description: localize('Four playable Godot projects built from the same character frames and prompt.', '四个模型使用同一组角色帧与提示词制作可操控的 Godot 角色。', '同じキャラクターフレームと指示を使い、4つのモデルが操作可能な Godot 作品を制作。'),
    spec: 'Godot 4.7 · RAR 5.8 MB', cover: 'dnf-model-comparison/golden-eye-cover.webp', href: origin + 'dnf-model-comparison/tdnf.rar', action: 'source' },
]
const actionLabels = {
  download: localize('Download publisher ZIP', '下载官方 ZIP', '公式 ZIP を保存'),
  exclusive: localize('Check publisher access', '前往官网查看领取资格', '公式サイトで利用条件を確認'),
  quark: localize('Open Quark share', '打开夸克网盘', 'Quark の共有ページを開く'),
  github: localize('Open GitHub project', '打开 GitHub 项目', 'GitHub プロジェクトを開く'),
  source: localize('Download project archive', '下载工程源码', 'プロジェクトを保存'),
}
const models = [
  { name: 'Antihydrogen', image: 'antihydrogen', file: 'antihydrogendnftest.rar', details: localize('Switch between single- and dual-blade combos, cancel skills and juggle a training dummy.', '支持单双刀连击、技能取消、浮空追击和假人训练。', '一刀・二刀コンボ、スキルキャンセル、空中追撃、ダミーとの練習に対応。') },
  { name: 'Codex Astra 6.2', image: 'codex-astra', file: 'codexastra62udnfn.rar', details: localize('A coordinated pixel scene and HUD accompany a training dummy with a manual counterattack.', '场景与界面风格统一，可手动触发木桩反击练习格挡。', '統一感のある背景と HUD に加え、手動で反撃するダミーで防御を練習できます。') },
  { name: 'DeepSeek (DS41F)', image: 'deepseek', file: 'ds41fdnftest.rar', details: localize('An approaching opponent tests spacing, dashing, throws and knockdown recovery.', '主动接近的对手可用于练习走位、冲刺、投掷和倒地恢复。', '接近する相手に対して間合い、ダッシュ、投げ、ダウン復帰を試せます。') },
  { name: 'Hunyuan (HY4)', image: 'hunyuan', file: 'hy4DNFCharacter.rar', details: localize('An inspector displays the active action, animation frame and height above the ground.', '面板显示当前动作、动画帧和离地高度，可用于检查序列帧。', 'パネルには現在のアクション、フレーム、地面からの高さが表示されます。') },
]
function externalLink(href: string, label: string) {
  return <a href={href} target="_blank" rel="noopener noreferrer">{label}</a>
}

export default function ResourceLibrary({ onBack }: { onBack: () => void }) {
  const { lang } = useLanguage()
  const [preview, setPreview] = useState<Resource>()
  const [compare, setCompare] = useState(false)
  const l = (en: string, zh: string, ja: string) => localize(en, zh, ja)[lang]
  return <section style={{ maxWidth: 1120, margin: 'auto', padding: 16 }}>
    <Flex justify="space-between" align="center"><Button onClick={onBack}>{l('Back', '返回', '戻る')}</Button>
      {externalLink(catalogue, l('Official resource centre', '官方资源中心', '公式リソースセンター'))}</Flex>
    <Typography.Title level={2}>{l('Free assets', '免费素材', '無料素材')}</Typography.Title>
    <PublisherAssets />
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(270px, 100%), 1fr))', gap: 12 }}>
      {resources.map(item => <article key={item.cover}><Card style={{ height: '100%' }}>
        <h3>{item.name[lang]}</h3><p>{item.description[lang]}</p><p>{item.spec}</p>
        {item.action === 'github' && <p>{externalLink('https://space.bilibili.com/257282/', l('Creator · 擦玻璃的阿毛', '作者 · 擦玻璃的阿毛', '作者 · 擦玻璃的阿毛'))}</p>}
        <Flex gap={12} align="center" wrap="wrap"><Button onClick={() => setPreview(item)}>{l('Preview', '预览', 'プレビュー')}</Button>
          {item.action === 'source' && <Button onClick={() => setCompare(true)}>{l('Compare four models', '查看四模型对比', '4モデルを比較')}</Button>}
          {externalLink(item.href, actionLabels[item.action][lang])}</Flex>
      </Card></article>)}
    </div>
    {preview && <Modal open title={preview.name[lang]} onCancel={() => setPreview(undefined)} footer={null} width={760}>
      <img src={origin + preview.cover} alt={preview.name[lang]} style={{ width: '100%', height: 'auto' }} />
      {externalLink(preview.href, actionLabels[preview.action][lang])}
    </Modal>}
    {compare && <Modal open title={resources[7].name[lang]} onCancel={() => setCompare(false)} footer={null} width={850}>
      <p>{l('The publisher tested movement, jumping and basic hits in all four projects. It preferred Antihydrogen for combat transitions and feedback, and singled out Codex Astra for its scene and interface.', '发布方验证了四个工程的移动、跳跃和普攻命中，推荐 Antihydrogen 的动作衔接与战斗反馈，并肯定 Codex Astra 的场景和界面。', '公開元は4作品で移動、ジャンプ、通常攻撃の命中を確認。戦闘のつながりと手応えは Antihydrogen、背景と UI は Codex Astra を評価しています。')}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(230px, 100%), 1fr))', gap: 16 }}>
        {models.map(model => <div key={model.name}><h3>{model.name}</h3>
          <img loading="lazy" src={origin + 'dnf-model-comparison/' + model.image + '.webp'} alt={model.name} style={{ width: '100%' }} />
          <p>{model.details[lang]}</p><code>{model.file}</code>
        </div>)}
      </div>
      <p>{l('Extract the main RAR and each project archive, import its project.godot into Godot and press F5. The projects declare Godot 4.7. The publisher tested with 4.6.3.', '解压总包及各工程压缩包，在 Godot 中导入对应的 project.godot，按 F5 运行。工程声明为 Godot 4.7，发布方使用 4.6.3 验证。', '総合 RAR と各作品のアーカイブを展開し、Godot で project.godot をインポートして F5 で実行します。指定バージョンは 4.7、公開元の検証環境は 4.6.3 です。')}</p>
      {externalLink(resources[7].href, actionLabels.source[lang])}
    </Modal>}
  </section>
}
