import { expect, test } from '@playwright/test'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { localMatteGate } from '../../localMatteProxy'

test('the Vite matte proxy uses its immediate socket peer, host and origin', () => {
  const check = (address:string, path='/api/local-matte', host='localhost:5173', origin='http://localhost:5173') => {
    const req = {url:path, socket:{remoteAddress:address}, headers:{host,origin,'x-forwarded-for':'127.0.0.1'}} as IncomingMessage
    const res = {statusCode:0,setHeader() {},end() {}} as unknown as ServerResponse
    let forwarded = false
    localMatteGate(req, res, () => { forwarded = true })
    return forwarded ? 'forwarded' : res.statusCode
  }
  for (const local of ['127.0.0.1','::1','::ffff:127.0.0.1','::ffff:7f00:1']) {
    expect(check(local)).toBe('forwarded')
  }
  for (const remote of ['192.0.2.45','::ffff:192.0.2.45','2001:db8::12']) {
    for (const path of ['/api/local-matte','/api/local-matte/?mode=status','/api/local%2Dmatte']) {
      expect(check(remote,path)).toBe(403)
    }
  }
  expect(check('127.0.0.1','/api/local-matte','example.org')).toBe(403)
  expect(check('127.0.0.1','/api/local-matte','localhost','https://example.org')).toBe(403)
  expect(check('192.0.2.45','/api/version')).toBe('forwarded')
})
