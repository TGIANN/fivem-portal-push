import type { AddressInfo } from 'net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { refuse, startMcpHttp } from '../src/main/mcp/http'
import { createMcpServer, type McpBackend } from '../src/main/mcp/tools'

const token = 'test-token-123'

describe('refuse', () => {
  const ok = { host: '127.0.0.1:47823', authorization: `Bearer ${token}` }
  const check = (headers: Record<string, string>, url = '/mcp') => refuse({ headers, url }, 47823, token)

  it('lets a local request with the token in', () => {
    expect(check(ok)).toBeNull()
    expect(check({ ...ok, host: 'localhost:47823' })).toBeNull()
  })
  it('refuses a missing or wrong token', () => {
    expect(check({ host: ok.host })?.status).toBe(401)
    expect(check({ ...ok, authorization: 'Bearer nope' })?.status).toBe(401)
  })
  it('refuses any browser page', () => {
    expect(check({ ...ok, origin: 'http://127.0.0.1:47823' })?.status).toBe(403)
  })
  it('refuses another host name pointed at this PC', () => {
    expect(check({ ...ok, host: 'evil.example:47823' })?.status).toBe(403)
    expect(check({ ...ok, host: '127.0.0.1:80' })?.status).toBe(403)
  })
  it('refuses other paths', () => {
    expect(check(ok, '/other')?.status).toBe(404)
  })
})

describe('HTTP endpoint', () => {
  const backend = { listScripts: async () => [{ name: 'tgiann-hud' }] } as unknown as McpBackend
  let server: Awaited<ReturnType<typeof startMcpHttp>>
  let port = 0

  beforeAll(async () => {
    // Port 0 picks a free one; the Host check then needs the real port, so start once to learn it.
    const probe = await startMcpHttp({ port: 0, token: () => token, server: () => createMcpServer(backend, 'test') })
    port = (probe.address() as AddressInfo).port
    await new Promise((r) => probe.close(r))
    server = await startMcpHttp({ port, token: () => token, server: () => createMcpServer(backend, 'test') })
  })
  afterAll(() => new Promise((r) => server.close(r)))

  const rpc = (body: unknown, headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}`, ...headers },
      body: JSON.stringify(body)
    })

  it('answers initialize and a tool call with the token', async () => {
    const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } })
    expect(init.status).toBe(200)
    expect((await init.json()).result.serverInfo.name).toBe('fivem-portal-push')
    const call = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_scripts', arguments: {} } })
    expect(call.status).toBe(200)
    expect((await call.json()).result.content[0].text).toContain('tgiann-hud')
  })

  it('refuses a request without the token', async () => {
    const res = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { authorization: '' })
    expect(res.status).toBe(401)
  })

  it('refuses a request from a browser page', async () => {
    const res = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { origin: 'https://example.com' })
    expect(res.status).toBe(403)
  })
})
