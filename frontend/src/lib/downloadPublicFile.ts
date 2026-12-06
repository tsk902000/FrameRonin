export async function downloadPublicFile(url: string, signal: AbortSignal, limit: number, name: string, type: string): Promise<File> {
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal })
  const blob = await readBoundedBlob(response, limit)
  return new File([blob], name, { type })
}

export async function readBoundedBlob(response: Response, limit: number): Promise<Blob> {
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
  return new Blob(chunks, { type: response.headers.get('Content-Type')?.split(';')[0] ?? '' })
}
