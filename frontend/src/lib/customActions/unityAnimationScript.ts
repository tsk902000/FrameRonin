/**
 * Original Unity editor script shipped in the Character Studio Unity package. When a `*.spritebook.json` clip list is
 * imported it builds one AnimationClip per action from the sliced sprites (`<clip>_<frame>`) and an Animator
 * Controller with a state per clip, using Unity's public editor API. "Assets > SpriteBook > Build Animations"
 * rebuilds them by hand.
 */
export const UNITY_ANIMATION_SCRIPT_GUID = '7d3c1f8e2b6a4e09a5c4d2f1e8b7a603'

export const UNITY_ANIMATION_SCRIPT = `#if UNITY_EDITOR
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;

namespace SpriteBook.Editor
{
    /// <summary>Builds animation clips and an Animator Controller for a SpriteBook character export.</summary>
    public sealed class SpriteBookAnimationBuilder : AssetPostprocessor
    {
        private const string ExportSuffix = ".spritebook.json";

        [System.Serializable]
        private sealed class ClipInfo
        {
            public string name = "";
            public int frames = 0;
            public bool loop = false;
        }

        [System.Serializable]
        private sealed class ExportInfo
        {
            public string texture = "";
            public float fps = 8f;
            public ClipInfo[] clips = new ClipInfo[0];
        }

        /// <summary>
        /// The script arrives in the same package as the sprites, so it compiles after they import. Once it loads it builds
        /// every export that has no controller yet.
        /// </summary>
        [InitializeOnLoadMethod]
        private static void BuildPending()
        {
            EditorApplication.delayCall += () =>
            {
                foreach (var id in AssetDatabase.FindAssets("spritebook t:TextAsset"))
                {
                    var path = AssetDatabase.GUIDToAssetPath(id);
                    if (path.EndsWith(ExportSuffix)) Build(path, true);
                }
            };
        }

        private static void OnPostprocessAllAssets(string[] imported, string[] deleted, string[] moved, string[] movedFrom)
        {
            var exports = imported.Where(path => path.EndsWith(ExportSuffix)).ToArray();
            if (exports.Length == 0) return;
            // The sliced texture may finish importing after the clip list, so build once the import is complete.
            EditorApplication.delayCall += () =>
            {
                foreach (var path in exports) Build(path, false);
            };
        }

        [MenuItem("Assets/SpriteBook/Build Animations", true)]
        private static bool CanBuildSelected()
        {
            return Selection.activeObject != null && AssetDatabase.GetAssetPath(Selection.activeObject).EndsWith(ExportSuffix);
        }

        [MenuItem("Assets/SpriteBook/Build Animations")]
        private static void BuildSelected()
        {
            Build(AssetDatabase.GetAssetPath(Selection.activeObject), false);
        }

        /// <summary>
        /// Creates or refreshes the clips and the controller next to the clip list at <paramref name="exportPath"/>;
        /// with <paramref name="onlyIfMissing"/> an export that already has its controller is left alone.
        /// </summary>
        public static void Build(string exportPath, bool onlyIfMissing)
        {
            var export = JsonUtility.FromJson<ExportInfo>(File.ReadAllText(exportPath));
            if (export == null || export.clips == null || export.clips.Length == 0) return;
            var folder = Path.GetDirectoryName(exportPath).Replace('\\\\', '/');
            var controllerPath = folder + "/" + Path.GetFileNameWithoutExtension(export.texture) + ".controller";
            if (onlyIfMissing && File.Exists(controllerPath)) return;
            var texturePath = folder + "/" + export.texture;
            var sprites = AssetDatabase.LoadAllAssetsAtPath(texturePath).OfType<Sprite>().ToDictionary(sprite => sprite.name);
            if (sprites.Count == 0)
            {
                Debug.LogWarning("SpriteBook: no sprites in " + texturePath + " yet. Use Assets > SpriteBook > Build Animations after it imports.");
                return;
            }

            var controller = AssetDatabase.LoadAssetAtPath<AnimatorController>(controllerPath);
            if (controller == null) controller = AnimatorController.CreateAnimatorControllerAtPath(controllerPath);
            var machine = controller.layers[0].stateMachine;
            var fps = export.fps > 0 ? export.fps : 8f;

            foreach (var info in export.clips)
            {
                var frames = Enumerable.Range(0, info.frames)
                    .Select(index => sprites.TryGetValue(info.name + "_" + index, out var sprite) ? sprite : null)
                    .Where(sprite => sprite != null)
                    .ToArray();
                if (frames.Length == 0) continue;

                var clip = BuildClip(info, frames, fps);
                var clipPath = folder + "/" + info.name + ".anim";
                var existing = AssetDatabase.LoadAssetAtPath<AnimationClip>(clipPath);
                if (existing != null)
                {
                    EditorUtility.CopySerialized(clip, existing);
                    clip = existing;
                }
                else
                {
                    AssetDatabase.CreateAsset(clip, clipPath);
                }

                var state = machine.states.Select(child => child.state).FirstOrDefault(item => item.name == info.name);
                if (state == null) state = machine.AddState(info.name);
                state.motion = clip;
            }

            EditorUtility.SetDirty(controller);
            AssetDatabase.SaveAssets();
        }

        private static AnimationClip BuildClip(ClipInfo info, Sprite[] frames, float fps)
        {
            var clip = new AnimationClip { name = info.name, frameRate = fps };
            var binding = EditorCurveBinding.PPtrCurve(string.Empty, typeof(SpriteRenderer), "m_Sprite");
            var keys = new ObjectReferenceKeyframe[frames.Length + 1];
            for (var index = 0; index < frames.Length; index++)
            {
                keys[index] = new ObjectReferenceKeyframe { time = index / fps, value = frames[index] };
            }
            // A closing key holds the last frame for its full duration.
            keys[frames.Length] = new ObjectReferenceKeyframe { time = frames.Length / fps, value = frames[frames.Length - 1] };
            AnimationUtility.SetObjectReferenceCurve(clip, binding, keys);
            var settings = AnimationUtility.GetAnimationClipSettings(clip);
            settings.loopTime = info.loop;
            AnimationUtility.SetAnimationClipSettings(clip, settings);
            return clip;
        }
    }
}
#endif
`
