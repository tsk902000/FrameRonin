import { useRef } from 'react'
import { CloseOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Input, Typography } from 'antd'
import type { Lang } from '../../i18n/locales'
import { STYLE_TEXT_LIMIT } from '../../lib/mapStyleInference'
import MapStyleInference, { type StyleSourceOption } from './MapStyleInference'
import { planningCopy } from './planningCopy'
import './mapLayout.css'

const { Text } = Typography
export const MAX_OUTSIDE_STYLE_IMAGES = 3

export interface OutsideStyleImage { id: string; url: string; name: string }

interface MapQueueStyleProps {
  lang: Lang
  disabled: boolean
  styleText: string
  onStyleText: (text: string) => void
  token: string
  sources: readonly StyleSourceOption[]
  outside: readonly OutsideStyleImage[]
  onAddOutside: (files: File[]) => void
  onRemoveOutside: (id: string) => void
}

/** Free-text style description, its inference from a picture, and style reference pictures from outside the map. */
export default function MapQueueStyle(props: MapQueueStyleProps) {
  const copy = planningCopy[props.lang]
  const fileRef = useRef<HTMLInputElement>(null)
  return (
    <>
      <label>{copy.styleText}
        <Input.TextArea aria-label={copy.styleText} placeholder={copy.stylePlaceholder} disabled={props.disabled} rows={3} maxLength={STYLE_TEXT_LIMIT} showCount
          value={props.styleText} onChange={event => props.onStyleText(event.target.value.slice(0, STYLE_TEXT_LIMIT))} />
      </label>
      <details>
        <summary>{copy.inferStyle}</summary>
        <MapStyleInference lang={props.lang} token={props.token} sources={props.sources} disabled={props.disabled}
          onResult={text => props.onStyleText(text.slice(0, STYLE_TEXT_LIMIT))} />
      </details>
      <fieldset className="map-style-refs">
        <legend>{copy.styleUploads}</legend>
        <div className="map-style-uploads">
          {props.outside.map(image => (
            <span key={image.id} className="map-style-ref" title={image.name}>
              <img src={image.url} alt={image.name} />
              <Button size="small" type="text" icon={<CloseOutlined />} aria-label={`${copy.removeStyleImage} ${image.name}`} disabled={props.disabled}
                onClick={() => props.onRemoveOutside(image.id)} />
            </span>
          ))}
          <Button icon={<PlusOutlined />} disabled={props.disabled || props.outside.length >= MAX_OUTSIDE_STYLE_IMAGES} onClick={() => fileRef.current?.click()}>
            {copy.addStyleImage}
          </Button>
          <input ref={fileRef} type="file" hidden multiple accept="image/png,image/jpeg,image/webp" aria-label={copy.addStyleImage}
            onChange={event => {
              const files = [...(event.target.files ?? [])]
              event.currentTarget.value = ''
              if (files.length) props.onAddOutside(files)
            }} />
        </div>
        <Text type="secondary">{copy.styleUploadHint}</Text>
      </fieldset>
    </>
  )
}
