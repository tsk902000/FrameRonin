import type { CanvasPreset } from '../../lib/freeImageCanvas'
import CharacterPresetPanel from './CharacterPresetPanel'
import type { ComposerPanelProps } from './composerParts'
import ItemPresetPanel from './ItemPresetPanel'
import MapPresetPanel from './MapPresetPanel'
import UiPresetPanel from './UiPresetPanel'

/** Shows the composer for the selected Free Image preset; the custom preset has none. */
export default function PresetComposer({ preset, ...props }: ComposerPanelProps & { preset: CanvasPreset }) {
  if (preset === 'map') return <MapPresetPanel {...props} />
  if (preset === 'ui') return <UiPresetPanel {...props} />
  if (preset === 'items') return <ItemPresetPanel {...props} />
  if (preset === 'character') return <CharacterPresetPanel {...props} />
  return null
}
