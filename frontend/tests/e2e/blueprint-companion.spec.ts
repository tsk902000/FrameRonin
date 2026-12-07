import { execFile } from 'node:child_process'
import { open, readFile, readdir, rmdir, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'

test('companion executes a saved graph and writes a portable filtered copy', async ({ page }, info) => {
  // Three companion runs, each bundling the engine and launching a browser.
  test.setTimeout(90000)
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
  const args = [join(repo, 'skills/spritebook-local/scripts/blueprint.mjs'),
    '--repo', repo, '--graph', graphFile, '--input', inputFile, '--output', output]
  const env = { ...process.env, SPRITEBOOK_E2E_BROWSER_CHANNEL: info.project.use.channel }
  await promisify(execFile)(process.execPath, args, { env })
  const saved = await readFile(join(output, 'workflow.json'), 'utf8')
  expect(saved).not.toContain('private-fixture-field')
  expect(saved).not.toContain('private.invalid')
  expect(JSON.parse(saved).nodes.map((node: { id: string }) => node.id)).toEqual(graph.nodes.map((node: { id: string }) => node.id))
  const [png] = (await readdir(output)).filter(name => name.endsWith('.png'))
  const status = JSON.parse(await readFile(join(output,'status.json'),'utf8'))
  expect(status.state).toBe('complete')
  expect(status.outputs.map((o: {name:string}) => o.name)).toEqual([png])
  const raw = await readFile(join(output, png))
  expect([raw.readUInt32BE(16), raw.readUInt32BE(20)]).toEqual([128, 128])
  await expect(promisify(execFile)(process.execPath, args, { env })).rejects.toThrow()
  expect(await readFile(join(output, png))).toEqual(raw)
  await unlink(join(output, png))
  await unlink(join(output, 'workflow.json'))
  await rmdir(join(output, '.renders'))
  await writeFile(join(output, 'status.json'), JSON.stringify({...status, state:'running', outputs:[]}))
  await promisify(execFile)(process.execPath,[...args,'--resume'],{env})
  expect(await readFile(join(output,'workflow.json'),'utf8')).toBe(saved)
  expect(await readFile(join(output,png))).toEqual(raw)
})
test('companion sends composition and the selected ordered reference to the chosen renderer', async ({ page }, info) => {
  test.setTimeout(90000)
  const repo = resolve(info.file, '../../../..')
  const runner = info.outputPath('blueprint.mjs')
  await writeFile(runner, await readFile(join(repo, 'skills/spritebook-local/scripts/blueprint.mjs')))
  // frontend/package.json declares "type": "module"; give the CommonJS renderer double its own scope.
  await writeFile(info.outputPath('package.json'), JSON.stringify({ type: 'commonjs' }))
  // Run a local renderer double with Node. It records the real command-line files.
  await writeFile(info.outputPath('render.py'), `
    const fs = require('node:fs'), path = require('node:path'), args = process.argv.slice(2)
    const val = key => args[args.indexOf(key) + 1]
    const reference = fs.readFileSync(val('--reference'))
    const call = {
      agent: val('--agent'), prompt: fs.readFileSync(val('--prompt-file'), 'utf8'), reference: reference.toString('base64')
    }
    fs.appendFileSync(process.env.BLUEPRINT_CAPTURE, JSON.stringify(call) + '\\n')
    if (process.env.FAIL_SECOND && call.prompt === 'Refine.') process.exit(23)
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
    {id:'refine',type:'apiImageGenerate',apiImage:{prompt:'Refine.',imageToImage:true,referenceMode:'connection'}},
  ], edges:[{source:'input',target:'generate'},{source:'generate',target:'refine'}]}
  await writeFile(graphFile,JSON.stringify(graph))
  const capture = info.outputPath('capture.json')
  const args = [runner,'--repo',repo,'--graph',graphFile,'--input',sources[0],'--input',sources[1],'--output',info.outputPath('out'),'--agent','claude','--python',process.execPath]
  const env = {...process.env, BLUEPRINT_CAPTURE:capture, SPRITEBOOK_E2E_BROWSER_CHANNEL:info.project.use.channel}
  await promisify(execFile)(process.execPath,args,{env})
  const calls = await readFile(capture,'utf8')
  expect(calls.trim().split('\n').map(s => JSON.parse(s))).toEqual([{
    agent:'claude',prompt:'Paint the reference.\n\nRequested image composition: aspect ratio 3:2, resolution 4K.',reference:refs[1],
  }, {agent:'claude',prompt:'Refine.',reference:refs[1]}])
  const result = join(info.outputPath('out'), '001-second.png')
  const original = await readFile(result)
  await unlink(result)
  await promisify(execFile)(process.execPath,[...args,'--resume'],{env})
  expect(await readFile(capture,'utf8')).toBe(calls)
  expect(await readFile(result)).toEqual(original)
  await writeFile(sources[1],Buffer.from(refs[0],'base64'))
  await expect(promisify(execFile)(process.execPath,[...args,'--resume'],{env})).rejects.toThrow(/inputs differ/)
  await writeFile(sources[1],Buffer.from(refs[1],'base64'))
  const failArgs = args.map(arg => arg === info.outputPath('out') ? info.outputPath('failed') : arg)
  await expect(promisify(execFile)(process.execPath,failArgs,{env:{...env,FAIL_SECOND:'1'}})).rejects.toThrow(/after dispatch/)
  const failed = JSON.parse(await readFile(join(info.outputPath('failed'),'status.json'),'utf8'))
  expect(failed.state).toBe('failed')
  expect(failed.renders.map((r: {status:string}) => r.status)).toEqual(['complete','dispatched'])
  const failedCalls = await readFile(capture,'utf8')
  await expect(promisify(execFile)(process.execPath,[...failArgs,'--resume'],{env})).rejects.toThrow(/unresolved dispatch/)
  expect(await readFile(capture,'utf8')).toBe(failedCalls)
})

test('blueprint preflight checks file counts, graph size and cumulative image bytes before browser launch', async ({}, info) => {
  const repo = resolve(info.file, '../../../..')
  const graph = info.outputPath('graph.json')
  const args = [join(repo,'skills/spritebook-local/scripts/blueprint.mjs'),'--repo',repo,'--graph',graph,'--output',info.outputPath('out')]
  const run = (extra: string[]) => promisify(execFile)(process.execPath,[...args,...extra])
  await expect(run(Array.from({length:65},() => ['--input','missing.png']).flat())).rejects.toThrow(/Maximum 64 input/)
  const handle = await open(graph,'w')
  try { await handle.truncate(4 * 1024 ** 2 + 1) } finally { await handle.close() }
  await expect(run([])).rejects.toThrow(/size limit exceeded/)
  await writeFile(graph,'{}')
  const image = info.outputPath('large.png')
  const blob = await open(image,'w')
  try { await blob.truncate(20 * 1024 ** 2) } finally { await blob.close() }
  await expect(run(Array.from({length:4},() => ['--input',image]).flat())).rejects.toThrow(/Maximum 64 MiB/)
})
