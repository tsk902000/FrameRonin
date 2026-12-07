// Drifting cloud layer shared by the exported sky and the terrain splat shader (original SpriteBook shader code).
// Both evaluate the same noise in world metres, so the shadows on the ground move with the clouds in the sky.
import type { WorldWeather } from './worldTypes'

/** Group of nodes that take cloud shadow updates from environment.gd (the terrain material script joins it). */
export const CLOUD_SHADOW_GROUP = 'spritebook_cloud_shadow'

/** Default cloud cover (0-1) for each export weather. */
export const CLOUD_COVER: Readonly<Record<WorldWeather, number>> = { clear: 0.35, rain: 0.8, snow: 0.7 }

/** Cloud wind in metres per second (x, z). */
export const CLOUD_WIND: readonly [number, number] = [6, 2.5]
/** Default darkening of the ground under a full cloud at noon. */
export const CLOUD_SHADOW_STRENGTH = 0.35

/** Cloud cells about this many metres across, kept inside a sensible range for very small or very large maps. */
export function cloudScale(span: number): number {
  return 1 / Math.min(420, Math.max(60, span / 5))
}

/** Height of the cloud plane above the world origin in metres. */
export const cloudHeight = (relief: number): number => Math.round(relief + 240)

/**
 * GLSL noise for the clouds: value noise with five octaves, evaluated at world metres. `cloud_density(xz)` is 0 in
 * clear sky and 1 under a full cloud; it needs the uniforms cloud_cover, cloud_scale and cloud_wind.
 */
export const CLOUD_NOISE_GLSL = `float cloud_hash(vec2 p) {
\treturn fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float cloud_noise(vec2 p) {
\tvec2 i = floor(p);
\tvec2 f = fract(p);
\tvec2 u = f * f * (3.0 - 2.0 * f);
\treturn mix(mix(cloud_hash(i), cloud_hash(i + vec2(1.0, 0.0)), u.x), mix(cloud_hash(i + vec2(0.0, 1.0)), cloud_hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

float cloud_density(vec2 xz) {
\tvec2 p = (xz + TIME * cloud_wind) * cloud_scale;
\tfloat v = 0.0;
\tfloat a = 0.5;
\tfor (int k = 0; k < 5; k++) {
\t\tv += a * cloud_noise(p);
\t\tp = p * 2.03 + vec2(17.0, 9.0);
\t\ta *= 0.5;
\t}
\treturn smoothstep(1.0 - cloud_cover, 1.18 - cloud_cover, v);
}`

const glslFloat = (n: number) => Number.isInteger(n) ? n.toFixed(1) : String(Math.round(n * 100000) / 100000)

/** Uniform declarations the cloud noise reads, with export-time defaults. */
export function cloudUniforms(cover: number, scale: number): string[] {
  return [
    `uniform float cloud_cover : hint_range(0.0, 1.0) = ${glslFloat(cover)};`,
    `uniform float cloud_scale = ${glslFloat(scale)};`,
    `uniform vec2 cloud_wind = vec2(${glslFloat(CLOUD_WIND[0])}, ${glslFloat(CLOUD_WIND[1])});`,
  ]
}

/**
 * Sky shader: gradient sky, sun disc and a cloud layer on a plane `cloud_height` metres up. environment.gd sets the
 * colours over the day; the cubemap pass (ambient light) leaves the clouds out so the light does not flicker.
 */
export function skyShader(cover: number, scale: number, height: number): string {
  return `shader_type sky;

// SpriteBook sky: day/night colours from environment.gd, sun disc and drifting clouds.
uniform vec3 sky_top_color : source_color = vec3(0.32, 0.5, 0.78);
uniform vec3 sky_horizon_color : source_color = vec3(0.72, 0.78, 0.84);
uniform vec3 ground_bottom_color : source_color = vec3(0.2, 0.18, 0.16);
uniform vec3 ground_horizon_color : source_color = vec3(0.72, 0.78, 0.84);
uniform vec3 cloud_color : source_color = vec3(0.96, 0.97, 1.0);
uniform vec3 cloud_shade_color : source_color = vec3(0.55, 0.58, 0.66);
uniform float cloud_height = ${glslFloat(height)};
${cloudUniforms(cover, scale).join('\n')}

${CLOUD_NOISE_GLSL}

void sky() {
\tfloat up = EYEDIR.y;
\tvec3 color = mix(sky_horizon_color, sky_top_color, clamp(up * 1.8, 0.0, 1.0));
\tif (up < 0.0) {
\t\tcolor = mix(ground_horizon_color, ground_bottom_color, clamp(-up * 5.0, 0.0, 1.0));
\t}
\tif (LIGHT0_ENABLED) {
\t\tfloat disc = smoothstep(0.9990, 0.9996, dot(EYEDIR, LIGHT0_DIRECTION));
\t\tcolor += LIGHT0_COLOR * min(LIGHT0_ENERGY, 1.0) * disc;
\t}
\tif (up > 0.01 && !AT_CUBEMAP_PASS) {
\t\tvec2 at = POSITION.xz + EYEDIR.xz / up * max(1.0, cloud_height - POSITION.y);
\t\tfloat density = cloud_density(at) * smoothstep(0.01, 0.18, up);
\t\tfloat thick = cloud_density(at + vec2(37.0, -21.0) / max(cloud_scale, 0.00001) * 0.08);
\t\tvec3 cloud = mix(cloud_color, cloud_shade_color, thick * 0.6);
\t\tcolor = mix(color, cloud * mix(0.35, 1.0, clamp(sky_top_color.b * 1.4, 0.0, 1.0)), density * 0.92);
\t}
\tCOLOR = color;
}
`
}

/** Splat shader lines that darken the ground under the clouds (no extra sampler). */
export function cloudShadowUniforms(cover: number, scale: number): string[] {
  return [...cloudUniforms(cover, scale), `uniform float cloud_shadow : hint_range(0.0, 1.0) = ${glslFloat(CLOUD_SHADOW_STRENGTH)};`]
}
