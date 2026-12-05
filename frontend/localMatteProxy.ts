import type { IncomingMessage, ServerResponse } from 'node:http'
import { BlockList, isIP } from 'node:net'
import type { Plugin } from 'vite'

const loopback = new BlockList()
loopback.addSubnet('127.0.0.0', 8)
loopback.addAddress('::1', 'ipv6')
const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/i
const localOrigin = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]+)?$/i

export function localMatteGate(req: IncomingMessage, res: ServerResponse, next: () => void) {
  // Match the path Vite forwards after removing /api, including encoded paths.
  const raw = req.url?.split('?', 1)[0] ?? ''
  if (!raw.startsWith('/api')) return next()
  let path: string
  try {
    path = new URL('http://localhost/' + decodeURIComponent(raw.slice(4)).replace(/^\/+/, '')).pathname
  } catch {
    res.statusCode = 400
    res.end('Invalid API path.')
    return
  }
  if (path.replace(/\/+$/,'') !== '/local-matte') return next()
  const address = req.socket.remoteAddress ?? ''
  const family = isIP(address)
  if (!family || !loopback.check(address, family === 6 ? 'ipv6' : 'ipv4') ||
      !localHost.test(req.headers.host ?? '') || (req.headers.origin !== undefined && !localOrigin.test(req.headers.origin))) {
    res.statusCode = 403
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({detail:'Local AI requires the native loopback API and Vite.'}))
    return
  }
  next()
}

export const localMatteProxy: Plugin = {
  name:'local-matte-loopback',
  configureServer(server) { server.middlewares.use(localMatteGate) },
  configurePreviewServer(server) { server.middlewares.use(localMatteGate) },
}
