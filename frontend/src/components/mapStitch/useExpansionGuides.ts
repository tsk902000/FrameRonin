import { useState } from 'react'
import { message } from 'antd'
import { guidedTemplate, layoutGuidePrompt, type LayoutGuide } from '../../lib/mapLayoutGuide'
import type { TileKey } from '../../lib/mapStitchCore'
import { createTileTemplate, type StitchModel } from '../../lib/mapStitchExport'
import { fill } from './copy'
import type { PlanningCopy } from './planningCopy'

/** Frames whose template would exceed this many pixels are planned without a background picture. */
const MAX_TEMPLATE_PIXELS = 32 * 1024 * 1024
const MAX_REFERENCE_BYTES = 20 * 1024 * 1024

export interface GuideEditing {
  key: TileKey
  /** Tile width / height in pixels. */
  aspect: number
  /** The frame's overlap template, shown under the sketch. */
  template: File | null
}

interface GuideStore { owner: string; guides: Partial<Record<TileKey, LayoutGuide>> }

/** Layout guides drawn on empty frames before they are generated. Guides belong to the loaded main image and reset with it. */
export function useExpansionGuides(model: StitchModel | null, copy: PlanningCopy) {
  const owner = model?.source.url ?? ''
  const [store, setStore] = useState<GuideStore>({ owner: '', guides: {} })
  const [editing, setEditing] = useState<GuideEditing | null>(null)
  const guides = store.owner === owner ? store.guides : {}

  const guideFor = (key: TileKey): LayoutGuide | null => guides[key] ?? null

  const open = async (key: TileKey) => {
    const tile = model?.tiles[key]
    if (!model || !tile) return
    let template: File | null = null
    try {
      template = await createTileTemplate(model, key, MAX_TEMPLATE_PIXELS)
    } catch (error) {
      message.warning(fill(copy.templateFailed, { error: error instanceof Error ? error.message : String(error) }))
    }
    setEditing({ key, aspect: (tile.w * model.source.width) / Math.max(1, tile.h * model.source.height), template })
  }

  const save = (key: TileKey, guide: LayoutGuide | null) => {
    const next = { ...guides }
    if (guide) next[key] = guide
    else delete next[key]
    setStore({ owner, guides: next })
    setEditing(null)
    if (guide) message.success(fill(copy.guideSaved, { key }))
    else if (guides[key]) message.info(fill(copy.guideRemoved, { key }))
  }

  return { guides, editing, guideFor, open, save, cancel: () => setEditing(null) }
}

export interface SingleTileReferences {
  references: File[]
  /** The frame had painted overlap from finished neighbours. */
  hasTemplate: boolean
  /** Prompt lines for the guide, empty without one. */
  guide: string
}

/**
 * References for generating one frame by hand: its overlap template (with the layout guide painted underneath) first,
 * then the style sheet. Templates over the size limits are left out.
 */
export async function singleTileReferences(model: StitchModel, key: TileKey, guide: LayoutGuide | null, styleSheet: File | null): Promise<SingleTileReferences> {
  const tile = model.tiles[key]
  const template = await createTileTemplate(model, key, MAX_TEMPLATE_PIXELS)
  const width = Math.round(tile.w * model.source.width), height = Math.round(tile.h * model.source.height)
  const canvas = guide && width * height <= MAX_TEMPLATE_PIXELS
    ? await guidedTemplate(template, guide, width, height, `tile_${key.replace(',', '_')}_layout_template.png`)
    : template
  const usable = canvas && canvas.size <= MAX_REFERENCE_BYTES ? canvas : null
  const guideLine = usable && guide ? layoutGuidePrompt(guide, { phase: 'expansion', imageName: 'The first reference', aspect: width / Math.max(1, height) }) : ''
  return { references: [...(usable ? [usable] : []), ...(styleSheet ? [styleSheet] : [])], hasTemplate: Boolean(usable && template), guide: guideLine }
}
