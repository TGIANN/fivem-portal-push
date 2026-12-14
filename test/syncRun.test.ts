import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// A fake GitHub: gists in memory, the API answered by a stubbed fetch.
const userData = mkdtempSync(join(tmpdir(), 'sync-'))
vi.mock('electron', () => ({ app: { getPath: () => userData, getVersion: () => '0.0.0', isPackaged: true }, shell: { openExternal: vi.fn() } }))

let config: Record<string, unknown> = {}
const applied: { settings: Record<string, unknown>; backup: boolean }[] = []
vi.mock('../src/main/store', () => ({
  getConfig: () => ({ ...config, secrets: { apiKey: true, botToken: false, webhookUrl: false } }),
  applySynced: (settings: Record<string, unknown>, backup: boolean) => {
    applied.push({ settings, backup })
    config = settings
    return config
  },
  onConfigSaved: () => undefined
}))
vi.mock('../src/main/secrets', () => ({ getSecret: (n: string) => (n === 'githubToken' ? 'gho_test' : null), setSecret: vi.fn() }))

const file = 'fivem-portal-push-settings.json'
let gists: Record<string, string> = {}
const calls: string[] = []
vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
  const method = init.method ?? 'GET'
  if (url === 'https://github.com/login/device/code') return new Response(JSON.stringify({ device_code: 'd', user_code: 'ABCD-1234', verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 5 }))
  if (url === 'https://github.com/login/oauth/access_token') return new Response(JSON.stringify({ access_token: 'gho_test' }))
  const path = url.replace('https://api.github.com', '')
  calls.push(`${method} ${path}`)
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
  if (path === '/user') return json({ login: 'someone' })
  if (path.startsWith('/gists?')) return json(Object.entries(gists).map(([id, content]) => ({ id, files: { [file]: { content } } })))
  if (method === 'POST' && path === '/gists') {
    const body = JSON.parse(String(init.body))
    expect(body.public).toBe(false)
    gists.g1 = body.files[file].content
    return json({ id: 'g1', files: {} })
  }
  const id = path.split('/')[2]
  if (method === 'PATCH') {
    gists[id] = JSON.parse(String(init.body)).files[file].content
    return json({ id, files: {} })
  }
  return json({ id, files: { [file]: { content: gists[id] } } })
})

const remote = (id = 'g1') => JSON.parse(gists[id]).settings

async function freshPc(settings: Record<string, unknown>) {
  vi.resetModules()
  const { rmSync } = await import('fs')
  rmSync(join(userData, 'sync.json'), { force: true })
  config = settings
  applied.length = 0
  calls.length = 0
  const sync = await import('../src/main/sync')
  return sync
}

/** Signs in through the device flow, past its five-second wait, and runs the first sync. */
async function login(sync: Awaited<ReturnType<typeof freshPc>>): Promise<void> {
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  const done = sync.startLogin()
  await vi.advanceTimersByTimeAsync(5000)
  vi.useRealTimers()
  await done
}

beforeEach(() => {
  gists = {}
})

describe('settings sync', () => {
  it('the first PC creates a secret gist with its settings, without the secret flags', async () => {
    const sync = await freshPc({ roots: ['C:/a'], mappings: { s: 1 } })
    await login(sync)
    expect(calls).toContain('POST /gists')
    expect(remote()).toEqual({ roots: ['C:/a'], mappings: { s: 1 } })
    expect(applied).toEqual([])
  })

  it('a second PC takes the settings on GitHub and keeps a backup', async () => {
    gists.g1 = JSON.stringify({ format: 1, updatedAt: '', settings: { roots: ['C:/a'], mappings: { s: 1 } } })
    const sync = await freshPc({ roots: ['D:/b'], mappings: {} })
    await login(sync)
    expect(applied).toEqual([{ settings: { roots: ['C:/a'], mappings: { s: 1 } }, backup: true }])
    expect(calls.some((c) => c.startsWith('PATCH'))).toBe(false)
  })

  it('after that, a change here goes up and a change there comes down', async () => {
    gists.g1 = JSON.stringify({ format: 1, updatedAt: '', settings: { mappings: { s: 1 } } })
    const sync = await freshPc({ mappings: { s: 1 } })
    await login(sync)

    config = { mappings: { s: 1, here: 2 } }
    gists.g1 = JSON.stringify({ format: 1, updatedAt: '', settings: { mappings: { s: 1, there: 3 } } })
    await sync.syncNow()
    expect(remote()).toEqual({ mappings: { s: 1, here: 2, there: 3 } })
    expect(applied.at(-1)).toEqual({ settings: { mappings: { s: 1, here: 2, there: 3 } }, backup: false })
  })

  it('refuses settings saved in a newer format', async () => {
    gists.g1 = JSON.stringify({ format: 2, settings: {} })
    const sync = await freshPc({})
    await login(sync)
    expect(sync.syncState().error).toMatch(/newer version/)
    expect(applied).toEqual([])
  })
})
