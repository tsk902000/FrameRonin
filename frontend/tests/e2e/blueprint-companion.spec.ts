import { execFile } from 'node:child_process'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'

test('companion executes a saved graph and writes a portable filtered copy', async ({ page }, info) => {
  const repo = resolve(info.file, '../../../..')
  const graph = JSON.parse(await readFile(join(repo, 'frontend/tests/fixtures/blueprint-v13/batch-clean.json'), 'utf8'))
  graph.nodes[0].apiKey = 'private-fixture-field'
  graph.endpoint = 'https://private.invalid'
  const graphFile = info.outputPath('input.json')
  const inputFile = info.outputPath('character.png')
  const output = info.outputPath('output')
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 8
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'green'
    ctx.fillRect(0, 0, 8, 8)
    ctx.fillStyle = 'red'
    ctx.fillRect(2, 2, 4, 4)
    return canvas.toDataURL().split(',')[1]
  })
  await writeFile(inputFile, Buffer.from(image, 'base64'))
  await writeFile(graphFile, JSON.stringify(graph))
  const args = [join(repo, 'skills/frameronin-local/scripts/blueprint.mjs'),
    '--repo', repo, '--graph', graphFile, '--input', inputFile, '--output', output]
  const env = { ...process.env, FRAMERONIN_E2E_BROWSER_CHANNEL: info.project.use.channel }
  await promisify(execFile)(process.execPath, args, { env })
  const saved = await readFile(join(output, 'workflow.json'), 'utf8')
  expect(saved).not.toContain('private-fixture-field')
  expect(saved).not.toContain('private.invalid')
  expect(JSON.parse(saved).nodes.map((node: { id: string }) => node.id)).toEqual(graph.nodes.map((node: { id: string }) => node.id))
  const [png] = (await readdir(output)).filter(name => name.endsWith('.png'))
  const raw = await readFile(join(output, png))
  expect([raw.readUInt32BE(16), raw.readUInt32BE(20)]).toEqual([128, 128])
  await expect(promisify(execFile)(process.execPath, args, { env })).rejects.toThrow()
  expect(await readFile(join(output, png))).toEqual(raw)
})
test('companion sends composition and the selected ordered reference to the chosen renderer', async ({ page }, info) => {
  const repo = resolve(info.file, '../../../..')
  const runner = info.outputPath('blueprint.mjs')
  await writeFile(runner, await readFile(join(repo, 'skills/frameronin-local/scripts/blueprint.mjs')))
  // Run a local renderer double with Node. It records the real command-line files.
  await writeFile(info.outputPath('render.py'), `
    const fs = require('node:fs'), path = require('node:path'), args = process.argv.slice(2)
    const val = key => args[args.indexOf(key) + 1]
    const reference = fs.readFileSync(val('--reference'))
    fs.writeFileSync(process.env.BLUEPRINT_CAPTURE, JSON.stringify({
      agent: val('--agent'), prompt: fs.readFileSync(val('--prompt-file'), 'utf8'), reference: reference.toString('base64')
    }))
    fs.mkdirSync(val('--output'))
    fs.writeFileSync(path.join(val('--output'), 'original.png'), reference)
  `)
  const refs = await page.evaluate(() => ['red','blue'].map(color => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color; ctx.fillRect(0,0,4,4)
    return canvas.toDataURL().split(',')[1]
  }))
  const sources = [info.outputPath('first.png'),info.outputPath('second.png')]
  await Promise.all(refs.map((image,i)=>writeFile(sources[i],Buffer.from(image,'base64'))))
  const graphFile = info.outputPath('graph.json')
  const graph = {version:13, nodes:[
    {id:'input',type:'workflowInputImage',params:{imageIndex:2}},
    {id:'generate',type:'apiImageGenerate',apiImage:{prompt:'Paint the reference.',model:'hosted-fixture',aspectRatio:'3:2',imageSize:'4K',imageToImage:true,referenceMode:'connection'}},
  ], edges:[{source:'input',target:'generate'}]}
  await writeFile(graphFile,JSON.stringify(graph))
  const capture = info.outputPath('capture.json')
  const args = [runner,'--repo',repo,'--graph',graphFile,'--input',sources[0],'--input',sources[1],'--output',info.outputPath('out'),'--agent','claude','--python',process.execPath]
  const env = {...process.env, BLUEPRINT_CAPTURE:capture, FRAMERONIN_E2E_BROWSER_CHANNEL:info.project.use.channel}
  await promisify(execFile)(process.execPath,args,{env})
  expect(JSON.parse(await readFile(capture,'utf8'))).toEqual({
    agent:'claude',prompt:'Paint the reference.\n\nRequested image composition: aspect ratio 3:2, resolution 4K.',reference:refs[1],
  })
})
