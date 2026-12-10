import type { Lang } from '../../i18n/locales'

export type GodotKind = 'layered' | 'composite'

/** Labels used inside the exported Godot scenes, in the language the project was exported from. */
export const GODOT_TEXT: Record<Lang, Record<string, string>> = {
  en: {
    controls_hint: 'W/A/S/D move · hold Shift to run · J/K/L/U/I/O/P/H then 1–0 play actions · [ / ] switch weapon',
    settings: 'Key settings', to_preview: 'Animation preview', to_controls: 'Keyboard play', press_key: 'Press a key…',
    pause: 'Pause', play: 'Play', replay: 'Replay', show_weapon: 'Show weapon', weapon: 'Weapon: ',
    move_up: 'Move up', move_left: 'Move left', move_down: 'Move down', move_right: 'Move right', sprint: 'Run',
    weapon_prev: 'Previous weapon', weapon_next: 'Next weapon',
  },
  zh: {
    controls_hint: 'W/A/S/D 移动 · 按住 Shift 奔跑 · J/K/L/U/I/O/P/H 及 1–0 播放动作 · [ / ] 切换武器',
    settings: '按键设置', to_preview: '动画预览', to_controls: '键盘操作', press_key: '请按一个键…',
    pause: '暂停', play: '播放', replay: '重播', show_weapon: '显示武器', weapon: '武器：',
    move_up: '向上移动', move_left: '向左移动', move_down: '向下移动', move_right: '向右移动', sprint: '奔跑',
    weapon_prev: '上一把武器', weapon_next: '下一把武器',
  },
  ja: {
    controls_hint: 'W/A/S/D 移動 · Shift 長押しで走る · J/K/L/U/I/O/P/H と 1–0 で動作 · [ / ] で武器切替',
    settings: 'キー設定', to_preview: 'アニメーション確認', to_controls: 'キーボード操作', press_key: 'キーを押してください…',
    pause: '一時停止', play: '再生', replay: 'もう一度', show_weapon: '武器を表示', weapon: '武器：',
    move_up: '上へ移動', move_left: '左へ移動', move_down: '下へ移動', move_right: '右へ移動', sprint: '走る',
    weapon_prev: '前の武器', weapon_next: '次の武器',
  },
}

const README: Record<Lang, { title: Record<GodotKind, string>; body: string[]; layered: string[]; max: string }> = {
  en: {
    title: { layered: 'SpriteBook One Image Custom · layered Godot 4 project', composite: 'SpriteBook One Image Custom · composite Godot 4 project' },
    body: [
      'Open project.godot in Godot 4.3 or later and press F5.',
      'controls.tscn: W/A/S/D move, hold Shift to run, J/K/L/U/I/O/P/H play the first eight actions and 1–0 the next ten. [ and ] switch weapon appearances. Key settings rebinds every key and saves it to user://spritebook_controls.cfg.',
      'preview.tscn: choose any action, pause, replay and zoom. The two scenes link to each other.',
      'character.tscn is reusable: call $Character.play(&"action_name"). Action names, frame rectangles and timing are listed in actions.json.',
      'Right-facing movement mirrors the left-facing animations. Two movement keys together move diagonally: when the sheet has three-quarter rows (down-left, up-left) they are played, mirrored for down-right and up-right; when it has none, the left-facing row is played instead. A run the sheet has no row for is walked. In actions.json, each action’s view says which way its row is drawn (down, left, up, down_left or up_left).',
    ],
    layered: [
      'Layers: CharacterBack (the generated character), Weapon (one SpriteFrames per weapon appearance, see weapons/) and CharacterFront (the hand that covers the weapon handle).',
      'CharacterBack drives playback; Weapon and CharacterFront follow its frame and progress every frame. Set weapon_visible = false to hide the weapon.',
    ],
    max: 'max-plus-one/ holds the One Image Max+1 sheet. It provides walking and running when the selection has no locomotion actions.',
  },
  zh: {
    title: { layered: 'SpriteBook 一图自定义 · Godot 4 分层工程', composite: 'SpriteBook 一图自定义 · Godot 4 合成工程' },
    body: [
      '用 Godot 4.3 或更新版本打开 project.godot，按 F5 运行。',
      'controls.tscn：W/A/S/D 移动，按住 Shift 奔跑；J/K/L/U/I/O/P/H 播放前八个动作，1–0 播放之后的十个动作；[ 和 ] 切换武器外观。「按键设置」可重新绑定所有按键，并保存到 user://spritebook_controls.cfg。',
      'preview.tscn：选择任意动作，暂停、重播与缩放。两个场景可以互相切换。',
      'character.tscn 可直接放入自己的场景：调用 $Character.play(&"动作名")。动作名、帧坐标与时长见 actions.json。',
      '向右移动时会镜像朝左的动画。同时按两个方向键可斜向移动：图集中有斜向行（左下、左上）时播放这些行，右下、右上由它们镜像而来；没有斜向行时改用朝左的行。图集中没有奔跑行时改为行走。actions.json 中每个动作的 view 标明该行的绘制朝向（down、left、up、down_left 或 up_left）。',
    ],
    layered: [
      '分层：CharacterBack（生成的角色）、Weapon（每个武器外观一份 SpriteFrames，见 weapons/）、CharacterFront（覆盖在武器握柄上的手）。',
      'CharacterBack 负责播放计时，Weapon 与 CharacterFront 每帧跟随其帧号与进度。设置 weapon_visible = false 可隐藏武器。',
    ],
    max: 'max-plus-one/ 为一图 Max+1 图集；所选动作没有行走、奔跑时由它提供移动动画。',
  },
  ja: {
    title: { layered: 'SpriteBook 一枚絵カスタム · Godot 4 レイヤープロジェクト', composite: 'SpriteBook 一枚絵カスタム · Godot 4 合成プロジェクト' },
    body: [
      'Godot 4.3 以降で project.godot を開き、F5 で実行します。',
      'controls.tscn：W/A/S/D で移動、Shift 長押しで走ります。J/K/L/U/I/O/P/H で最初の 8 動作、1–0 で続く 10 動作を再生し、[ と ] で武器の外見を切り替えます。キー設定で全キーを変更でき、user://spritebook_controls.cfg に保存されます。',
      'preview.tscn：動作を選び、一時停止・再生・拡大縮小ができます。2 つのシーンは相互に切り替えられます。',
      'character.tscn は自分のシーンに配置できます。$Character.play(&"動作名") で再生します。動作名・座標・時間は actions.json を参照してください。',
      '右向きの移動は左向きアニメーションを反転して表示します。移動キーを 2 つ同時に押すと斜めに移動します。シートに斜め向きの行（左下・左上）があればそれを再生し、右下・右上は反転して表示します。ない場合は左向きの行を使います。走りの行がない場合は歩行で代用します。actions.json の各動作の view は、その行が描かれた向き（down・left・up・down_left・up_left）を示します。',
    ],
    layered: [
      'レイヤー：CharacterBack（生成したキャラクター）、Weapon（武器の外見ごとの SpriteFrames、weapons/ を参照）、CharacterFront（柄を握る手）。',
      'CharacterBack が再生時間を管理し、Weapon と CharacterFront は毎フレーム同じコマと進行度に合わせます。weapon_visible = false で武器を隠せます。',
    ],
    max: 'max-plus-one/ は一枚絵 Max+1 シートです。選択に歩行・走りがない場合の移動アニメーションに使います。',
  },
}

export function godotReadme(lang: Lang, kind: GodotKind, hasMax: boolean): string {
  const copy = README[lang]
  return [copy.title[kind], '', ...copy.body, ...(kind === 'layered' ? copy.layered : []), ...(hasMax ? [copy.max] : []), ''].join('\n')
}
