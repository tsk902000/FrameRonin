import type { ChangeEvent, RefObject } from 'react'
import type { MapStitchCopy } from './copy'

type InputRef = RefObject<HTMLInputElement | null>

interface MapStitchFileInputsProps {
  copy: MapStitchCopy
  sourceRef: InputRef
  tileRef: InputRef
  godotRef: InputRef
  settingsRef: InputRef
  appendRef: InputRef
  stateRef: InputRef
  onSource: (file: File | null) => void
  onTile: (file: File | null) => void
  onGodot: (file: File | null) => void
  onSettings: (file: File | null) => void
  onAppend: (file: File | null) => void
  onState: (file: File | null) => void
}

/** Pass the chosen file on and clear the input, so choosing the same file again fires another change. */
function pick(event: ChangeEvent<HTMLInputElement>, handler: (file: File | null) => void): void {
  handler(event.target.files?.[0] ?? null)
  event.currentTarget.value = ''
}

/**
 * Hidden file inputs behind the Map Stitch buttons. The source input stays first and the state input last:
 * the state input is the only one that accepts "application/zip".
 */
export default function MapStitchFileInputs({
  copy, sourceRef, tileRef, godotRef, settingsRef, appendRef, stateRef, onSource, onTile, onGodot, onSettings, onAppend, onState,
}: MapStitchFileInputsProps) {
  return (
    <>
      <input ref={sourceRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => pick(event, onSource)} />
      <input ref={tileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={event => pick(event, onTile)} />
      {/* Extension-only accept lists keep the state input the single "application/zip" input on the page. */}
      <input ref={godotRef} type="file" accept=".zip,.json" hidden aria-label={copy.loadGodot} onChange={event => pick(event, onGodot)} />
      <input ref={settingsRef} type="file" accept="application/json,.json" hidden aria-label={copy.settingsImport} onChange={event => pick(event, onSettings)} />
      <input ref={appendRef} type="file" accept=".zip,.json" hidden aria-label={copy.appendLoad} onChange={event => pick(event, onAppend)} />
      <input ref={stateRef} type="file" accept="application/zip,application/x-zip-compressed,application/json,.zip,.json" hidden aria-label={copy.loadState}
        onChange={event => pick(event, onState)} />
    </>
  )
}
