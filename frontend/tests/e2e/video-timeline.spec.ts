import { expect, test } from '@playwright/test'

// Validate the actual encoded artifact in the browser that produced it.
test('encodes two trimmed shots and independently delayed music and voiceover into playable media', async ({page}) => {
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const modulePath = '/src/lib/videoTimeline.ts'
    const timeline: typeof import('../../src/lib/videoTimeline') = await import(modulePath)
    async function shot(color: string) {
      const c = document.createElement('canvas'); c.width=80; c.height=45
      const ctx=c.getContext('2d')!
      ctx.fillStyle=color; ctx.fillRect(0,0,80,45)
      const png = await new Promise<Blob>(resolve=>c.toBlob(b=>resolve(b!)))
      const clip = await timeline.loadClip(new File([png],color+'.png',{type:'image/png'}))
      return {...clip,start:1,end:1.65}
    }
    const red=await shot('#ff0000'), blue=await shot('#0000ff')
    const tone = new ArrayBuffer(44+16000)
    const wav = new DataView(tone)
    const tag = (offset:number,value:string)=>{for(let i=0;i<value.length;i++)wav.setUint8(offset+i,value.charCodeAt(i))}
    tag(0,'RIFF');wav.setUint32(4,tone.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ')
    wav.setUint32(16,16,true);wav.setUint16(20,1,true);wav.setUint16(22,1,true)
    wav.setUint32(24,8000,true);wav.setUint32(28,16000,true);wav.setUint16(32,2,true);wav.setUint16(34,16,true)
    tag(36,'data');wav.setUint32(40,16000,true)
    for(let i=0;i<8000;i++)wav.setInt16(44+2*i,Math.sin(i*Math.PI/10)*16000,true)
    const sound = await timeline.loadSound(new File([tone],'tone.wav',{type:'audio/wav'}))
    sound.offset=0.55; sound.volume=0.5
    for(let i=0;i<8000;i++)wav.setInt16(44+2*i,Math.sin(i*Math.PI/5)*16000,true)
    const voiceover=await timeline.loadSound(new File([tone],'voice.wav',{type:'audio/wav'}))
    voiceover.offset=0.15; voiceover.volume=0.25
    const canvas = document.createElement('canvas')
    const path='/src/lib/videoProject.ts'
    const projects:typeof import('../../src/lib/videoProject')=await import(path)
    blue.transition=true
    const titles=[{id:'test',text:'Title',start:0.4,end:0.8}]
    const legacy=await projects.openTimeline(new File([projects.saveTimeline([red],sound,[],640)],'legacy.ronincut'))
    const legacyMusic=legacy.sound?.name==='tone.wav' && legacy.voiceover===null
    const restored=await projects.openTimeline(new File([projects.saveTimeline([red,blue],sound,titles,1920,[],voiceover)],'test.ronincut'))
    canvas.width=restored.width;canvas.height=restored.width*9/16
    const mime=timeline.recordingType()!
    await timeline.still(canvas,restored.clips,0.5,()=>true,restored.titles)
    const titlePixels=canvas.getContext('2d')!.getImageData(0,canvas.height*0.38,canvas.width,canvas.height*0.15).data
    const whiteTitle=titlePixels.some((v,i)=>i%4===1 && v>240)
    const blob = (await timeline.playTimeline(canvas,restored.clips,restored.sound,0,new AbortController().signal,()=>{},mime,restored.titles,[],restored.voiceover))!
    const video=document.createElement('video')
    const loaded=new Promise<void>((resolve,reject)=>{video.onloadeddata=()=>resolve();video.onerror=()=>reject(Error('Output video could not be decoded'))})
    video.src=URL.createObjectURL(blob)
    await loaded
    const pixel=async(t:number)=>{
      const seeked=new Promise<void>(resolve=>video.onseeked=()=>resolve())
      video.currentTime=t;await seeked
      const ctx=canvas.getContext('2d')!
      ctx.drawImage(video,0,0)
      return Array.from(ctx.getImageData(320,180,1,1).data)
    }
    const first=await pixel(0.24),second=await pixel(1.15),cut=await pixel(0.65)
    const context=new AudioContext()
    const samples=await context.decodeAudioData(await blob.arrayBuffer())
    const channel=samples.getChannelData(0)
    function amplitude(time:number,frequency:number) {
      const window=channel.subarray(time*samples.sampleRate,(time+0.1)*samples.sampleRate)
      let cosine=0,sine=0
      window.forEach((value,i)=>{
        const phase=2*Math.PI*i*frequency/samples.sampleRate
        cosine+=value*Math.cos(phase);sine+=value*Math.sin(phase)
      })
      return 2*Math.hypot(cosine,sine)/window.length
    }
    const earlyMusic=amplitude(0.35,400),earlyVoice=amplitude(0.35,800)
    const mixedMusic=amplitude(0.85,400),mixedVoice=amplitude(0.85,800)
    // Import an exported video and trim it across the cut to verify video-source rendering.
    const reloaded=await timeline.loadClip(new File([blob],'cut.mp4',{type:blob.type.split(';')[0]}))
    reloaded.start=1.13
    await timeline.still(canvas,[reloaded],0,()=>true)
    const trimmed=Array.from(canvas.getContext('2d')!.getImageData(320,180,1,1).data)
    for(const clip of [red,blue,reloaded]) timeline.release(clip.source)
    for (const c of [...legacy.clips,...restored.clips]) timeline.release(c.source)
    for (const track of [legacy.sound,restored.sound,restored.voiceover,sound,voiceover]) if (track) timeline.release(track.source)
    URL.revokeObjectURL(video.src)
    await context.close()
    return {mime,cut,whiteTitle,width:video.videoWidth,height:video.videoHeight,duration:video.duration,first,second,trimmed,legacyMusic,earlyMusic,earlyVoice,mixedMusic,mixedVoice}
  })
  expect(result.whiteTitle).toBe(true)
  expect([result.width,result.height]).toEqual([1920,1080])
  expect(Math.max(...result.cut.slice(0,3))).toBeLessThan(135)
  expect(result.mime).toContain('video/mp4')
  expect(result.duration).toBeGreaterThan(1.1)
  expect(result.duration).toBeLessThan(1.65)
  expect(result.first[0]).toBeGreaterThan(200)
  expect(result.second[2]).toBeGreaterThan(200)
  expect(result.trimmed[2]).toBeGreaterThan(200)
  expect(result.legacyMusic).toBe(true)
  expect(result.earlyMusic).toBeLessThan(0.01)
  expect(result.earlyVoice).toBeGreaterThan(0.04)
  expect(result.mixedVoice).toBeGreaterThan(0.04)
  expect(result.mixedMusic/result.mixedVoice).toBeCloseTo(2,0)
})

test('edits clip order, trims, effect and captions and preserves the timeline on import failure', async ({page}) => {
  await page.addInitScript(()=>localStorage.setItem('frameronin_lang','en'))
  await page.goto('/')
  await page.locator('.migration-notice-secondary').click()
  await page.getByText('Video Timeline',{exact:true}).click()
  const png = await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=c.height=8
    const ctx=c.getContext('2d')!;ctx.fillStyle='red';ctx.fillRect(0,0,8,8)
    return c.toDataURL().split(',')[1]
  })
  const fixture=(name:string)=>({name,mimeType:'image/png',buffer:Buffer.from(png,'base64')})
  const input=page.getByLabel('Add clips')
  await input.setInputFiles([fixture('A.png'),fixture('B.png')])
  await page.getByLabel('Playhead').fill('0.5')
  await page.getByRole('button',{name:'Later',exact:true}).click()
  await expect(page.getByRole('button',{name:'2. A.png',exact:true})).toBeVisible()
  await expect(page.getByLabel('Playhead')).toHaveValue('3.5')
  await page.getByLabel('Out (s)').fill('1.5')
  await page.getByLabel('Out (s)').press('Enter')
  await page.getByLabel('Caption').fill('Opening shot')
  await page.getByLabel('Effect').selectOption('grayscale')
  await page.getByLabel('Playhead').fill('4')
  await expect.poll(()=>page.locator('canvas').evaluate(c=>Array.from(c.getContext('2d')!.getImageData(320,180,1,1).data).slice(0,3))).toEqual([54,54,54])
  await input.setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('broken')})
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByLabel('Caption')).toHaveValue('Opening shot')
  await expect(page.getByRole('button',{name:'2. A.png',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'Add title'}).click()
  await page.getByLabel('Overlay text').fill('Restored opening')
  await page.getByLabel('Fade through black').check()
  await page.getByLabel('Resolution').selectOption('1280')
  const save=page.waitForEvent('download')
  await page.getByRole('button',{name:'Save project'}).click()
  const projectPath=(await (await save).path())!
  await page.getByRole('button',{name:'Remove title'}).click()
  await page.getByLabel('Open project').setInputFiles(projectPath)
  await expect(page.getByLabel('Overlay text')).toHaveValue('Restored opening')
  await page.getByRole('button',{name:'2. A.png',exact:true}).click()
  await expect(page.getByLabel('Fade through black')).toBeChecked()
  await expect(page.getByLabel('Resolution')).toHaveValue('1280')
  const download=page.waitForEvent('download')
  await page.getByRole('button',{name:/Export (MP4|WebM)/}).click()
  expect((await download).suggestedFilename()).toMatch(/^ronincut\.(mp4|webm)$/)
})
