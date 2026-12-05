import { Button, Typography } from 'antd'
import { useLanguage } from '../i18n/context'
import { useApiTemplateLauncher, useGemImagePreset } from '../lib/gemImagePrompts'
import { findTemplate } from '../lib/templateCatalog'
import CharacterActionTemplates from './CharacterActionTemplates'
import TemplatePublisherPreview from './TemplatePublisherPreview'
import {
  GEM_8DIR_TOPDOWN_URL,
  GEM_HORIZONTAL_CHAR_URL,
  GEM_HORSE_RIDING_URL,
  GEM_ONE_IMAGE_ALL_ACTIONS_2_URL,
  GEM_ONE_IMAGE_ALL_ACTIONS_URL,
  GEM_V4TX3_URL,
} from '../lib/gemPixelUrls'

const { Text } = Typography

const HORIZONTAL_CHAR_GIFS = ['h2s1 (1).gif', 'h2s1 (2).gif', 'h2s1 (3).gif', 'h2s1 (4).gif', 'h2s1 (5).gif']
const D8S_TOPDOWN_GIFS = ['d8s (1).gif', 'd8s (2).gif', 'd8s (3).gif', 'd8s (4).gif', 'd8s (5).gif']

const V4TX3_GIFS = ['A2M_row1.gif', 'A2M_row3.gif', 'row_01.gif', 'row_02.gif', 'row_03.gif', 'row_04.gif', 'row_05.gif', 'jump.gif', 'attack.gif', 'spr.gif']

const OTF_ALL_ACTIONS_GIFS = ['otf-1.gif', 'otf-2.gif', 'otf-3.gif', 'otf-4.gif', 'otf-5.gif', 'otf-6.gif']
const OTF_ALL_ACTIONS_2_GIFS = [
  'fullchar/qf2-1.gif',
  'fullchar/qf2-2.gif',
  'fullchar/qf2-3.gif',
  'fullchar/qf2-4.gif',
  'fullchar/qf2-5.gif',
]

export default function NanobananaFullChar() {
  const { t, lang } = useLanguage()
  const openPreset = useGemImagePreset()
  const openTemplate = useApiTemplateLauncher()
  const eightIdle = findTemplate('topdown-8dir-idle')
  const previews = ['xianxia-dazuo', 'one-image-shooting'].map(id => findTemplate(id)).filter(item => item?.publisherPreview)

  return (
    <>
      <Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
        {t('nanobananaFullCharHint')}
      </Text>
      <CharacterActionTemplates />
      <div style={{ marginBottom: 24 }}>
        {eightIdle && <Button type="primary" onClick={() => openTemplate(eightIdle.id)}>{eightIdle.title[lang]}</Button>}
        <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12 }}>
          {{ en: 'One square sheet: eight facing rows with an idle loop and a walk cycle in each.', zh: '一张方图：八个朝向各一行，每行包含待机循环与行走。', ja: '1枚の正方形シート：8方向の各行に待機ループと歩行を配置します。' }[lang]}
        </Text>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 8 }}>
          {previews.map(item => item && <TemplatePublisherPreview key={item.id} path={item.publisherPreview!} title={item.title[lang]} />)}
        </div>
      </div>
      <div>
        <Button
          type="primary"
          onClick={() => openPreset(GEM_V4TX3_URL, 'nanobananaFullCharBtn1')}
        >
          {t('nanobananaFullCharBtn1')}
        </Button>
        <Text type="secondary" style={{ display: 'block', marginTop: 4, fontSize: 12 }}>
          {t('nanobananaFullCharBtn1Note')}
        </Text>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${V4TX3_GIFS.length}, 1fr)`, gap: 8, marginTop: 8, width: '100%' }}>
          {V4TX3_GIFS.map((name) => (
            <img
              key={name}
              src={`${import.meta.env.BASE_URL}${name}`}
              alt={name}
              style={{ width: '100%', aspectRatio: 1, objectFit: 'contain', imageRendering: 'pixelated', border: '1px solid rgba(0,0,0,0.1)' }}
            />
          ))}
        </div>
      </div>
      <div style={{ marginTop: 24 }}>
        <Button type="primary" onClick={() => openPreset(GEM_HORIZONTAL_CHAR_URL, 'nanobananaFullCharBtn2')}>
          {t('nanobananaFullCharBtn2')}
        </Button>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${HORIZONTAL_CHAR_GIFS.length}, 1fr)`, gap: 8, marginTop: 8, width: '100%' }}>
          {HORIZONTAL_CHAR_GIFS.map((name) => (
            <img
              key={name}
              src={`${import.meta.env.BASE_URL}${encodeURI(name)}`}
              alt={name}
              style={{ width: '100%', aspectRatio: 1, objectFit: 'contain', imageRendering: 'pixelated', border: '1px solid rgba(0,0,0,0.1)' }}
            />
          ))}
        </div>
      </div>
      <div style={{ marginTop: 24 }}>
        <Button type="primary" onClick={() => openPreset(GEM_8DIR_TOPDOWN_URL, 'nanobananaFullCharBtn3')}>
          {t('nanobananaFullCharBtn3')}
        </Button>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${D8S_TOPDOWN_GIFS.length}, 1fr)`, gap: 8, marginTop: 8, width: '100%' }}>
          {D8S_TOPDOWN_GIFS.map((name) => (
            <img
              key={name}
              src={`${import.meta.env.BASE_URL}${encodeURI(name)}`}
              alt={name}
              style={{ width: '100%', aspectRatio: 1, objectFit: 'contain', imageRendering: 'pixelated', border: '1px solid rgba(0,0,0,0.1)' }}
            />
          ))}
        </div>
      </div>
      <div style={{ marginTop: 24 }}>
        <Button type="primary" onClick={() => openPreset(GEM_HORSE_RIDING_URL, 'nanobananaFullCharBtn4')}>
          {t('nanobananaFullCharBtn4')}
        </Button>
        <div style={{ marginTop: 8, width: '100%', maxWidth: 200 }}>
          <img
            src={`${import.meta.env.BASE_URL}ride.gif`}
            alt="ride"
            style={{ width: '100%', objectFit: 'contain', imageRendering: 'pixelated', border: '1px solid rgba(0,0,0,0.1)' }}
          />
        </div>
      </div>
      <div style={{ marginTop: 24 }}>
        <Button
          type="primary"
          onClick={() => openPreset(GEM_ONE_IMAGE_ALL_ACTIONS_URL, 'nanobananaFullCharBtn5')}
        >
          {t('nanobananaFullCharBtn5')}
        </Button>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${OTF_ALL_ACTIONS_GIFS.length}, 1fr)`, gap: 8, marginTop: 8, width: '100%' }}>
          {OTF_ALL_ACTIONS_GIFS.map((name) => (
            <img
              key={name}
              src={`${import.meta.env.BASE_URL}${name}`}
              alt={name}
              style={{ width: '100%', aspectRatio: 1, objectFit: 'contain', imageRendering: 'pixelated', border: '1px solid rgba(0,0,0,0.1)' }}
            />
          ))}
        </div>
        <div style={{ marginTop: 12 }}>
          <Button
            type="primary"
            onClick={() => openPreset(GEM_ONE_IMAGE_ALL_ACTIONS_2_URL, 'nanobananaFullCharBtn6')}
          >
            {t('nanobananaFullCharBtn6')}
          </Button>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${OTF_ALL_ACTIONS_2_GIFS.length}, 1fr)`, gap: 8, marginTop: 8, width: '100%' }}>
            {OTF_ALL_ACTIONS_2_GIFS.map((name) => (
              <img
                key={name}
                src={`${import.meta.env.BASE_URL}${name}`}
                alt={name}
                style={{ width: '100%', aspectRatio: 1, objectFit: 'contain', imageRendering: 'pixelated', border: '1px solid rgba(0,0,0,0.1)' }}
              />
            ))}
          </div>
        </div>
      </div>
    </>
  )
}

