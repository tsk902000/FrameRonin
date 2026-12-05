import { test, expect } from '@playwright/test'
import JSZip from 'jszip'
import { MapArchiveReader } from '../../src/lib/mapRegionArchive'

test('map archive readers enforce individual and cumulative budgets on actual streamed bytes', async () => {
  const zip = new JSZip()
  zip.file('manifest.json', '{"regions":[]}')
  zip.file('layer.bin', new Uint8Array([1,2,3,4,5]))
  const manifest = zip.file('manifest.json')!
  const layer = zip.file('layer.bin')!
  const good = new MapArchiveReader(19)
  expect(await (await good.read(manifest, 14)).text()).toBe('{"regions":[]}')
  expect([...new Uint8Array(await (await good.read(layer, 5)).arrayBuffer())]).toEqual([1,2,3,4,5])
  await expect(new MapArchiveReader(19).read(manifest, 13)).rejects.toThrow('byte limit')
  await expect(new MapArchiveReader(19).read(layer, 4)).rejects.toThrow('byte limit')
  const aggregate = new MapArchiveReader(18)
  await aggregate.read(manifest, 14)
  await expect(aggregate.read(layer, 5)).rejects.toThrow('byte limit')
})
