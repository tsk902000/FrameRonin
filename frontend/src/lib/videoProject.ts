import { loadClip, loadSound, release, validate, type Clip, type Sound, type Title, type Overlay } from './videoTimeline'

export const resolutions = [640,1280,1920] as const
function describe(file: File) { return {name:file.name,type:file.type,size:file.size} }

export function saveTimeline(clips: Clip[], sound: Sound | null, titles: Title[], width: number, overlays: Overlay[] = [], voiceover: Sound | null = null) {
  validate(clips,overlays)
  const manifest = {format:voiceover ? 'ronincut-3' : overlays.length ? 'ronincut-2' : 'ronincut-1',width,titles,
    voiceover:voiceover ? {...describe(voiceover.file),volume:voiceover.volume,offset:voiceover.offset} : undefined,
    overlays:(overlays.length || voiceover) ? overlays.map(o=>({...describe(o.file),start:o.start,end:o.end,x:o.x,y:o.y,sizePercent:o.size})) : undefined,clips:clips.map(c=>({
    ...describe(c.file), start:c.start,end:c.end,effect:c.effect,caption:c.caption,transition:c.transition
  })),sound:sound && {...describe(sound.file),volume:sound.volume,offset:sound.offset}}
  const header = new TextEncoder().encode(JSON.stringify(manifest))
  const prefix = new DataView(new ArrayBuffer(4))
  prefix.setUint32(0,header.byteLength)
  return new Blob([prefix.buffer,header,...clips.map(c=>c.file),...(sound ? [sound.file] : []),...overlays.map(o=>o.file),...(voiceover ? [voiceover.file] : [])])
}

const invalid = () => new Error('Invalid RoninCut project.')
const bounded = (v: unknown,min:number,max:number) => typeof v==='number' && Number.isFinite(v) && v>=min && v<=max
export async function openTimeline(project: File) {
  if (project.size<5 || project.size>449*1024*1024) throw invalid()
  const length = new DataView(await project.slice(0,4).arrayBuffer()).getUint32(0)
  let offset = 4+length
  if (length>128*1024 || offset>project.size) throw invalid()
  const m = JSON.parse(await project.slice(4,offset).text())
  if (!['ronincut-1','ronincut-2','ronincut-3'].includes(m?.format) || !resolutions.includes(m.width) || !Array.isArray(m.clips) || m.clips.length>24 ||
      !Array.isArray(m.titles) || m.titles.length>32) throw invalid()
  const layers = m.format==='ronincut-1' ? [] : m.overlays
  if (!Array.isArray(layers) || layers.length>8) throw invalid()
  const titles: Title[] = m.titles.map((t:Title) => {
    if (!t || typeof t.text!=='string' || t.text.length>140 || !bounded(t.start,0,120) || !bounded(t.end,t.start+0.001,120)) throw invalid()
    return {id:crypto.randomUUID(),text:t.text,start:t.start,end:t.end}
  })
  function media(d: ReturnType<typeof describe>) {
    if (!d || typeof d.name!=='string' || typeof d.type!=='string' || !Number.isSafeInteger(d.size) ||
        d.size<=0 || d.size>96*1024*1024 || offset+d.size>project.size) throw invalid()
    const blob = project.slice(offset,offset+d.size,d.type)
    offset+=d.size
    return new File([blob],d.name,{type:d.type})
  }
  const clips: Clip[] = []
  const overlays: Overlay[] = []
  let sound: Sound | null = null
  let voiceover: Sound | null = null
  async function readSound(d: ReturnType<typeof describe> & {offset:number; volume:number}) {
    if (!d || !bounded(d.offset,0,120) || !bounded(d.volume,0,1)) throw invalid()
    return {...await loadSound(media(d)),offset:d.offset,volume:d.volume}
  }
  try {
    for (const d of m.clips) {
      if (!d || !bounded(d.start,0,600) || !bounded(d.end,0,600) || !['none','sepia','grayscale'].includes(d.effect) ||
          typeof d.caption!=='string' || d.caption.length>140 || typeof d.transition!=='boolean') throw invalid()
      const clip = await loadClip(media(d))
      clips.push({...clip,start:d.start,end:d.end,effect:d.effect,caption:d.caption,transition:d.transition})
      validate(clips)
    }
    if (m.sound!==null) sound = await readSound(m.sound)
    for (const d of layers) {
      if (!d || !bounded(d.start,0,120) || !bounded(d.end,0,120) || !bounded(d.x,0,100) ||
        !bounded(d.y,0,100) || !bounded(d.sizePercent,1,100)) throw invalid()
      const clip = await loadClip(media(d))
      overlays.push({...clip,start:d.start,end:d.end,x:d.x,y:d.y,size:d.sizePercent})
      validate(clips,overlays)
    }
    if (m.format==='ronincut-3') voiceover = await readSound(m.voiceover)
    if (offset!==project.size) throw invalid()
    return {clips,sound,voiceover,titles,overlays,width:Number(m.width)}
  } catch (e) { [...clips,...overlays].forEach(c=>release(c.source)); if (sound) release(sound.source); if (voiceover) release(voiceover.source); throw e }
}
