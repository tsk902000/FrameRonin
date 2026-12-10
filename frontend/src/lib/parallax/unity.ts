/**
 * Unity export of a background: a `.unitypackage` with one point-filtered sprite per layer, a prefab that holds them
 * back to front, and the SpriteBookParallax component that moves them with the camera.
 */
import type { Lang } from '../../i18n/locales'
import { encodePng } from '../imageFileInput'
import { tarMember } from '../mapRegionUnity'
import { monoScriptMeta, prefabMeta, spriteTextureMeta, textAssetMeta, unityNumber, writePrefab, type PrefabNode } from '../unityPrefab'
import { BEHIND_ORDER, FRONT_ORDER, exportName, layerFile, layerOrders } from './exports'
import type { ParallaxResult } from './results'

export const PARALLAX_SCRIPT_GUID = '5b70c4a2e9d14f3c8a6b1d2e3f405162'
export const PARALLAX_SCRIPT_PATH = 'Assets/SpriteBook/Scripts/SpriteBookParallax.cs'

/**
 * Runtime component (original SpriteBook C#). It hangs the background from the top left corner of the camera's view,
 * slides every layer by the same rule as the studio's preview and Godot's Parallax2D, and adds copies of a layer
 * until the view is covered.
 */
export const PARALLAX_SCRIPT = `using UnityEngine;

/// <summary>
/// Scrolling background layers exported by SpriteBook's Background Studio.
/// Each layer follows a share of the camera's travel (0 stays fixed on screen, 1 moves with the world), repeats
/// sideways across the view and may drift on its own.
/// </summary>
[DisallowMultipleComponent]
public class SpriteBookParallax : MonoBehaviour
{
    [System.Serializable]
    public class Layer
    {
        [Tooltip("The first copy of the layer. Further copies are added beside it until the view is covered.")]
        public SpriteRenderer tile;
        [Tooltip("Pixels after which the layer repeats.")]
        public float width = 1f;
        [Tooltip("Share of the camera's travel the layer follows: 0 stays fixed on screen, 1 moves with the world.")]
        public float speed;
        [Tooltip("Movement of its own in pixels per second, to the right when positive.")]
        public float drift;
        [System.NonSerialized] public float drifted;
    }

    [Tooltip("Camera the background follows. The main camera when empty.")]
    public Camera target;
    [Tooltip("Height in pixels of the view the layers were made for.")]
    public float viewHeight = 270f;
    [Tooltip("Scale the background so it fills the camera's height. Turn off to keep this object's own scale.")]
    public bool fitToCamera = true;
    public Layer[] layers = new Layer[0];

    void LateUpdate()
    {
        Camera cam = target != null ? target : Camera.main;
        if (cam == null || !cam.orthographic || viewHeight <= 0f) return;
        float height = cam.orthographicSize * 2f;
        float width = height * cam.aspect;
        if (fitToCamera) transform.localScale = Vector3.one * (height / viewHeight);
        float scale = transform.lossyScale.x;
        if (scale <= 0f) return;
        Vector3 centre = cam.transform.position;
        float left = centre.x - width / 2f;
        // The background hangs from the top left corner of the view.
        transform.position = new Vector3(left, centre.y + height / 2f, transform.position.z);
        foreach (Layer layer in layers)
        {
            if (layer.tile == null || layer.width <= 0f) continue;
            layer.drifted += layer.drift * Time.deltaTime;
            Transform row = layer.tile.transform.parent;
            // How far the layer has slid to the left, in pixels.
            float shift = Mathf.Repeat(left / scale * layer.speed - layer.drifted, layer.width);
            row.localPosition = new Vector3(-shift, row.localPosition.y, row.localPosition.z);
            Cover(layer, row, Mathf.CeilToInt(width / scale / layer.width) + 1);
        }
    }

    static void Cover(Layer layer, Transform row, int copies)
    {
        Vector3 first = layer.tile.transform.localPosition;
        for (int i = row.childCount; i < copies; i++)
        {
            SpriteRenderer copy = Instantiate(layer.tile, row);
            copy.name = layer.tile.name;
            copy.transform.localPosition = new Vector3(first.x + layer.width * i, first.y, first.z);
        }
    }
}
`

const NOTE: Readonly<Record<Lang, string>> = {
  en: 'Import the package and drag {name}.prefab into a scene with an orthographic camera. The SpriteBookParallax component follows the main camera (or the one set as Target), slides each layer at its own speed, repeats it across the view and, with Fit To Camera on, scales the background to the camera’s height. Layers behind the game use sorting orders from {behind}; layers in front of it from {front}. Speed, drift and width of every layer can be changed on the component.',
  zh: '导入此包后，将 {name}.prefab 拖入带有正交相机的场景。SpriteBookParallax 组件会跟随主相机（或在 Target 中指定的相机），让每个图层以各自的速度移动并在画面内重复；开启 Fit To Camera 时，背景会缩放到相机的高度。位于游戏后方的图层排序值从 {behind} 开始，位于前方的从 {front} 开始。每个图层的速度、漂移和宽度都可以在组件上修改。',
  ja: 'パッケージをインポートし、{name}.prefab を平行投影カメラのあるシーンへドラッグしてください。SpriteBookParallax コンポーネントがメインカメラ（または Target に指定したカメラ）に追従し、各レイヤーをそれぞれの速度で動かして画面内に繰り返し、Fit To Camera がオンのときは背景をカメラの高さに合わせて拡大縮小します。ゲームの奥のレイヤーの並び順は {behind} から、手前のレイヤーは {front} から始まります。各レイヤーの速度・ドリフト・幅はコンポーネントで変更できます。',
}

const utf8 = new TextEncoder()
const newGuid = () => crypto.randomUUID().replaceAll('-', '')

/**
 * The package and the folder it imports into (`Assets/SpriteBook/<name>`). `images` holds every layer as it repeats.
 * Sprites are one pixel per unit with their pivot at the top left, so a layer's place in the prefab is in pixels.
 */
export async function unityParallaxPackage(result: ParallaxResult, images: readonly ImageData[], lang: Lang): Promise<{ blob: Blob; folder: string }> {
  const name = exportName(result)
  const folder = `Assets/SpriteBook/${name}`
  const chunks: BlobPart[] = []
  const add = (guid: string, path: string, data: Uint8Array<ArrayBuffer>, meta: string) => {
    chunks.push(...tarMember(`${guid}/pathname`, utf8.encode(path)), ...tarMember(`${guid}/asset`, data), ...tarMember(`${guid}/asset.meta`, utf8.encode(meta)))
  }
  const orders = layerOrders(result)
  const tiles: PrefabNode[] = []
  for (const [index, image] of images.entries()) {
    const guid = newGuid()
    add(guid, `${folder}/${layerFile(result, index)}`, new Uint8Array(await (await encodePng(image)).arrayBuffer()), spriteTextureMeta(guid))
    // Unity's y axis points up, so a layer whose top lies below the view's top hangs at a negative y.
    tiles.push({ name: 'Tile', x: 0, y: image.height - result.view[1], sprite: { guid, order: orders[index]! }, children: [] })
  }
  const root: PrefabNode = {
    name, x: 0, y: 0,
    behaviour: {
      scriptGuid: PARALLAX_SCRIPT_GUID, enabled: true,
      fields: renderer => [
        '  target: {fileID: 0}', `  viewHeight: ${unityNumber(result.view[1])}`, '  fitToCamera: 1', '  layers:',
        ...result.layers.flatMap((layer, index) => [
          `  - tile: {fileID: ${renderer(tiles[index]!)}}`, `    width: ${unityNumber(images[index]!.width)}`,
          `    speed: ${unityNumber(layer.speed)}`, `    drift: ${unityNumber(layer.drift)}`,
        ]),
      ],
    },
    children: result.layers.map((layer, index) => ({ name: layer.slug, x: 0, y: 0, children: [tiles[index]!] })),
  }
  const prefabGuid = newGuid(), noteGuid = newGuid()
  add(prefabGuid, `${folder}/${name}.prefab`, utf8.encode(writePrefab(root)), prefabMeta(prefabGuid))
  const note = NOTE[lang].replace('{name}', name).replace('{behind}', String(BEHIND_ORDER)).replace('{front}', String(FRONT_ORDER))
  add(noteGuid, `${folder}/README.txt`, utf8.encode(note + '\n'), textAssetMeta(noteGuid))
  add(PARALLAX_SCRIPT_GUID, PARALLAX_SCRIPT_PATH, utf8.encode(PARALLAX_SCRIPT), monoScriptMeta(PARALLAX_SCRIPT_GUID))
  chunks.push(new Uint8Array(1024))
  const blob = await new Response(new Blob(chunks).stream().pipeThrough(new CompressionStream('gzip'))).blob()
  return { blob, folder }
}
