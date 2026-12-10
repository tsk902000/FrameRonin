// Minimal stand-ins for the Unity classes SpriteBookParallax uses, with real transform maths (position and scale, no rotation).
using System;
using System.Collections.Generic;
namespace UnityEngine
{
    public struct Vector3
    {
        public float x, y, z;
        public Vector3(float x, float y, float z) { this.x = x; this.y = y; this.z = z; }
        public static Vector3 one => new Vector3(1, 1, 1);
        public static Vector3 operator *(Vector3 a, float b) => new Vector3(a.x * b, a.y * b, a.z * b);
        public static Vector3 operator +(Vector3 a, Vector3 b) => new Vector3(a.x + b.x, a.y + b.y, a.z + b.z);
        public static Vector3 operator -(Vector3 a, Vector3 b) => new Vector3(a.x - b.x, a.y - b.y, a.z - b.z);
    }
    public class Object
    {
        public string name = "";
        public static T Instantiate<T>(T original, Transform parent) where T : Component, new()
        {
            var transform = new Transform { localPosition = original.transform.localPosition, name = original.name };
            transform.SetParent(parent);
            return new T { transform = transform, name = original.name };
        }
    }
    public class Component : Object { public Transform transform; }
    public class Behaviour : Component { }
    public class MonoBehaviour : Behaviour { }
    public class SpriteRenderer : Component { }
    public class Camera : Component
    {
        public static Camera main;
        public bool orthographic = true;
        public float orthographicSize = 5f, aspect = 16f / 9f;
    }
    public class Transform : Component
    {
        public Transform parent;
        public readonly List<Transform> children = new List<Transform>();
        public Vector3 localPosition, localScale = Vector3.one;
        public Transform() { transform = this; }
        public int childCount => children.Count;
        public void SetParent(Transform next) { parent = next; next.children.Add(this); }
        public Vector3 lossyScale => parent == null ? localScale : new Vector3(parent.lossyScale.x * localScale.x, parent.lossyScale.y * localScale.y, parent.lossyScale.z * localScale.z);
        public Vector3 position
        {
            get
            {
                if (parent == null) return localPosition;
                Vector3 s = parent.lossyScale;
                return parent.position + new Vector3(localPosition.x * s.x, localPosition.y * s.y, localPosition.z * s.z);
            }
            set
            {
                if (parent == null) { localPosition = value; return; }
                Vector3 s = parent.lossyScale, d = value - parent.position;
                localPosition = new Vector3(d.x / s.x, d.y / s.y, d.z / s.z);
            }
        }
    }
    public static class Mathf
    {
        public static float Repeat(float t, float length) => Math.Clamp(t - (float)Math.Floor(t / length) * length, 0f, length);
        public static int CeilToInt(float f) => (int)Math.Ceiling(f);
    }
    public static class Time { public static float deltaTime = 0f; }
    [AttributeUsage(AttributeTargets.All)] public class TooltipAttribute : Attribute { public TooltipAttribute(string text) { } }
    [AttributeUsage(AttributeTargets.All)] public class DisallowMultipleComponent : Attribute { }
}
