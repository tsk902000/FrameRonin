// Shared environment folder for world, terrain and Wuxia exports: environment.tscn, its day/night and weather
// script, and the cloud sky shader.
import type JSZip from 'jszip'
import { ENVIRONMENT_GD } from './worldGodotScripts'
import { environmentSceneFor, type EnvironmentSettings } from './worldGodotScene'
import { CLOUD_COVER, cloudHeight, cloudScale, skyShader } from './worldSky'

/** Cloud cover and cloud size the sky and the terrain splat shader share for these settings. */
export function cloudSettings(settings: Pick<EnvironmentSettings, 'span' | 'weather' | 'cloudCover'>): { cover: number; scale: number } {
  return { cover: settings.cloudCover ?? CLOUD_COVER[settings.weather], scale: cloudScale(settings.span) }
}

/** Writes <dir>/environment.tscn, <dir>/environment.gd and <dir>/sky.gdshader. */
export function writeEnvironmentFiles(zip: JSZip, settings: EnvironmentSettings): void {
  const { cover, scale } = cloudSettings(settings)
  zip.file(`${settings.dir}/environment.tscn`, environmentSceneFor(settings))
  zip.file(`${settings.dir}/environment.gd`, ENVIRONMENT_GD)
  zip.file(`${settings.dir}/sky.gdshader`, skyShader(cover, scale, cloudHeight(settings.relief)))
}
