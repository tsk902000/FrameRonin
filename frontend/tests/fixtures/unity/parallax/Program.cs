// Runs SpriteBookParallax (the component Background Studio exports for Unity) against the stand-in classes of
// Stubs.cs and checks its camera maths: where the background hangs, how far each layer has slid, that its copies
// cover the view, the drift, and what it leaves alone. parallax-studio.spec.ts copies the exported script beside
// this file and runs the project when SPRITEBOOK_DOTNET is set. It does not replace opening the package in Unity.
using System;
using System.Reflection;
using UnityEngine;

static class Program
{
    static int failures = 0;
    static void Check(bool ok, string what) { if (!ok) { failures++; Console.WriteLine("FAIL " + what); } }
    static bool Near(float a, double b) => Math.Abs(a - b) < 0.01;
    static double Shift(double camera, double speed, double drifted, double width) { double s = (camera * speed - drifted) % width; return s < 0 ? s + width : s; }

    static SpriteBookParallax Build(float[] widths, float[] speeds, float[] drifts, float[] tops)
    {
        var parallax = new SpriteBookParallax { transform = new Transform() };
        parallax.layers = new SpriteBookParallax.Layer[widths.Length];
        for (int i = 0; i < widths.Length; i++)
        {
            var row = new Transform(); row.SetParent(parallax.transform);
            var tile = new Transform { localPosition = new Vector3(0, -tops[i], 0) }; tile.SetParent(row);
            parallax.layers[i] = new SpriteBookParallax.Layer { tile = new SpriteRenderer { transform = tile, name = "Tile" }, width = widths[i], speed = speeds[i], drift = drifts[i] };
        }
        return parallax;
    }

    static void Main()
    {
        MethodInfo update = typeof(SpriteBookParallax).GetMethod("LateUpdate", BindingFlags.Instance | BindingFlags.NonPublic);
        float[] widths = { 1080f, 864f, 300f }, speeds = { 0.05f, 0.45f, 1.3f }, drifts = { 0f, 0f, 0f }, tops = { 0f, 0f, 200f };
        // View of 480 x 270 px shown by cameras of three sizes: 1 unit per pixel, half a unit per pixel, and 16 pixels per unit.
        foreach (float unitsPerPixel in new[] { 1f, 0.5f, 1f / 16f })
        {
            var parallax = Build(widths, speeds, drifts, tops);
            var cam = new Camera { transform = new Transform(), orthographicSize = 135f * unitsPerPixel, aspect = 480f / 270f };
            Camera.main = cam;
            float viewWidth = 480f * unitsPerPixel, viewHeight = 270f * unitsPerPixel;
            foreach (float leftPx in new[] { 0f, 130f, -30f, 1000f, 12345.5f })
            {
                float left = leftPx * unitsPerPixel, top = 40f;
                cam.transform.position = new Vector3(left + viewWidth / 2f, top - viewHeight / 2f, -10f);
                update.Invoke(parallax, null);
                string at = $"scale {unitsPerPixel} camera {leftPx}";
                Check(Near(parallax.transform.position.x, left) && Near(parallax.transform.position.y, top), at + ": hangs from the view's top left");
                Check(Near(parallax.transform.lossyScale.x, unitsPerPixel), at + ": scaled to the camera's height");
                for (int i = 0; i < widths.Length; i++)
                {
                    var layer = parallax.layers[i];
                    Transform row = layer.tile.transform.parent;
                    double shift = Shift(leftPx, speeds[i], 0, widths[i]);
                    Check(Math.Abs(row.position.x - (left - shift * unitsPerPixel)) < 0.02 * Math.Max(1, Math.Abs(leftPx) / 1000), at + $" layer {i}: slid by {shift} px, got {(left - row.position.x) / unitsPerPixel}");
                    float first = row.children[0].position.x, last = row.children[row.childCount - 1].position.x + widths[i] * unitsPerPixel;
                    Check(first <= left + 0.01f && last >= left + viewWidth - 0.01f, at + $" layer {i}: {row.childCount} copies cover the view ({first}..{last} over {left}..{left + viewWidth})");
                    Check(Near(row.children[row.childCount - 1].position.y, top - tops[i] * unitsPerPixel), at + $" layer {i}: every copy hangs {tops[i]} px below the top");
                    for (int k = 1; k < row.childCount; k++) Check(Near(row.children[k].localPosition.x - row.children[k - 1].localPosition.x, widths[i]), at + $" layer {i}: copies sit one width apart");
                }
            }
            Check(parallax.layers[2].tile.transform.parent.childCount == 3, $"scale {unitsPerPixel}: a 300 px layer needs 3 copies for a 480 px view, has {parallax.layers[2].tile.transform.parent.childCount}");
            Check(parallax.layers[0].tile.transform.parent.childCount == 2, $"scale {unitsPerPixel}: a 1080 px layer needs 2 copies, has {parallax.layers[0].tile.transform.parent.childCount}");
        }
        // Drift: a layer that follows nothing and drifts 4 px/s to the left has slid 2 px left after half a second.
        {
            var parallax = Build(new[] { 500f }, new[] { 0f }, new[] { -4f }, new[] { 0f });
            var cam = new Camera { transform = new Transform(), orthographicSize = 135f, aspect = 480f / 270f };
            Camera.main = cam;
            cam.transform.position = new Vector3(240f, -135f, -10f);
            Time.deltaTime = 0.5f;
            update.Invoke(parallax, null);
            Transform row = parallax.layers[0].tile.transform.parent;
            Check(Near(row.position.x, -Shift(0, 0, -2, 500)), $"drift: slid {-row.position.x} px left, expected {Shift(0, 0, -2, 500)}");
            update.Invoke(parallax, null);
            Check(Near(row.position.x, -4f), $"drift: 4 px after a second, got {-row.position.x}");
            Time.deltaTime = 0f;
        }
        // Fit To Camera off keeps the object's own scale; a perspective camera and a missing camera are left alone.
        {
            var parallax = Build(new[] { 500f }, new[] { 1f }, new[] { 0f }, new[] { 0f });
            parallax.fitToCamera = false;
            parallax.transform.localScale = Vector3.one * 0.25f;
            var cam = new Camera { transform = new Transform(), orthographicSize = 135f, aspect = 480f / 270f };
            Camera.main = cam;
            cam.transform.position = new Vector3(100f + 240f, -135f, -10f);
            update.Invoke(parallax, null);
            Transform row = parallax.layers[0].tile.transform.parent;
            Check(Near(parallax.transform.lossyScale.x, 0.25), "own scale kept");
            Check(Near(row.position.x, 100 - Shift(100 / 0.25, 1, 0, 500) * 0.25), $"own scale: row at {row.position.x}");
            Check(row.childCount == 5, $"own scale: a 125-unit layer needs 5 copies for a 480-unit view, has {row.childCount}");
            cam.orthographic = false;
            cam.transform.position = new Vector3(9999f, 0f, 0f);
            float before = row.position.x;
            update.Invoke(parallax, null);
            Check(Near(row.position.x, before), "a perspective camera is left alone");
            Camera.main = null;
            update.Invoke(parallax, null);
            Check(Near(row.position.x, before), "no camera: nothing moves");
        }
        Console.WriteLine(failures == 0 ? "ALL CHECKS PASSED" : failures + " CHECKS FAILED");
        Environment.Exit(failures == 0 ? 0 : 1);
    }
}
