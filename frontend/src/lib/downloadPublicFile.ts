export async function downloadPublicFile(url: string, signal: AbortSignal, limit: number, name: string, type: string): Promise<File> {
  const response = await fetch(url, { credentials: 'omit', redirect: 'error', signal })
  if (!response.ok || !response.body) throw new Error('download')
  if (Number(response.headers.get('Content-Length')) > limit) {
    await response.body.cancel()
    throw new Error('size')
  }
  const reader = response.body.getReader()
  const chunks: BlobPart[] = []
  let received = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      if (received > limit) {
        await reader.cancel()
        throw new Error('size')
      }
      chunks.push(new Uint8Array(value))
    }
  } finally { reader.releaseLock() }
  return new File(chunks, name, { type })
}
