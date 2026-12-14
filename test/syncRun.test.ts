import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The real store on a temp folder, and a fake GitHub: gists with their revisions in memory, the API answered by
// a stubbed fetch.
const userData = mkdtempSync(join(tmpdir(), 'sync-'))
vi.mock('electron', () => ({ app: { getPath: () => userData, getVersion: () => '0.0.0', isPackaged: true }, shell: { openExternal: vi.fn() } }))
vi.mock('../src/main/secrets', () => ({
  getSecret: (n: string) => (n === 'githubToken' ? 'gho_test' : null),
  setSecret: vi.fn(),
  secretFlags: () => ({ apiKey: true, botToken: false, webhookUrl: false })
}))
vi.mock('../src/main/encrypt', () => ({ targetProblem: (j: { target: string }) => (/^[A-Z]:\/?$/.test(j.target) ? 'drive' : null) }))
vi.mock('../src/main/servers', () => ({
  serverDirProblem: (d: string) => (/^[A-Z]:\/?$/.test(d) ? 'drive' : null),
  serverIntervals: [15, 30, 60, 180, 360]
}))

const file = 'fivem-portal-push-settings.json'
/** Revisions per gist, newest first. */
let gists: Record<string, { version: string; content: string }[]> = {}
let revision = 0
const calls: string[] = []
/** Runs right before a PATCH lands: another PC writing in between. */
let beforePatch: (() => void) | null = null

function put(id: string, settings: unknown, format = 1): void {
  ;(gists[id] ??= []).unshift({ version: `v${++revision}`, content: JSON.stringify({ format, updatedAt: '', settings }) })
}

vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
  const method = init.method ?? 'GET'
  if (url === 'https://github.com/login/device/code') return new Response(JSON.stringify({ device_code: 'd', user_code: 'ABCD-1234', verification_uri: 'https://github.com/login/device', expires_in: 900, interval: 5 }))
  if (url === 'https://github.com/login/oauth/access_token') return new Response(JSON.stringify({ access_token: 'gho_test' }))
  const path = url.replace('https://api.github.com', '')
  calls.push(`${method} ${path}`)
  const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200 })
  const gist = (id: string, at = 0) => ({
    id,
    created_at: id,
    files: { [file]: { content: gists[id][at].content } },
    history: gists[id].slice(at).map(({ version }) => ({ version }))
  })
  if (path === '/user') return json({ login: 'someone' })
  if (path.startsWith('/gists?')) return json(Object.keys(gists).map((id) => gist(id)))
  if (method === 'POST' && path === '/gists') {
    const body = JSON.parse(String(init.body))
    expect(body.public).toBe(false)
    const id = `g${Object.keys(gists).length + 1}`
    put(id, JSON.parse(body.files[file].content).settings)
    return json(gist(id))
  }
  const [, , id, version] = path.split('/')
  if (method === 'PATCH') {
    beforePatch?.()
    beforePatch = null
    put(id, JSON.parse(JSON.parse(String(init.body)).files[file].content).settings)
    return json(gist(id))
  }
  return json(gist(id, version ? gists[id].findIndex((r) => r.version === version) : 0))
})

const remote = (id = 'g1') => JSON.parse(gists[id][0].content).settings
const configFile = join(userData, 'config.json')
const savedConfig = () => JSON.parse(readFileSync(configFile, 'utf8'))

type Modules = { sync: typeof import('../src/main/sync'); store: typeof import('../src/main/store') }

let busy = false

/** A PC with this config.json (none: a fresh install) and no sync state yet. */
async function pc(config: Record<string, unknown> | null): Promise<Modules> {
  vi.resetModules()
  rmSync(join(userData, 'sync.json'), { force: true })
  if (config) writeFileSync(configFile, JSON.stringify(config))
  else rmSync(configFile, { force: true })
  calls.length = 0
  const store = await import('../src/main/store')
  const sync = await import('../src/main/sync')
  sync.startSync(
    () => undefined,
    () => undefined,
    () => busy
  )
  return { sync, store }
}

/** Signs in through the device flow, past its five-second wait, and runs the first sync. */
async function login(sync: Modules['sync']): Promise<void> {
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  const done = sync.startLogin()
  await vi.advanceTimersByTimeAsync(5000)
  vi.useRealTimers()
  await done
}

beforeEach(() => {
  gists = {}
  busy = false
  beforePatch = null
  rmSync(join(userData, 'config.before-sync.json'), { force: true })
})

describe('settings sync', () => {
  it('the first PC makes a secret gist; secrets, the MCP server and the update API address stay on the PC', async () => {
    const { sync } = await pc({ roots: ['C:/a'], mappings: { s: { assetId: 1, assetName: 's' } }, mcp: { enabled: true, port: 50000 }, update: { apiUrl: 'https://api.example', tebexToken: 't' } })
    await login(sync)
    expect(calls).toContain('POST /gists')
    const up = remote()
    expect(up.roots).toEqual(['C:/a'])
    expect(up.mappings).toEqual({ s: { assetId: 1, assetName: 's' } })
    expect(up.update.tebexToken).toBe('t')
    expect('apiUrl' in up.update || 'mcp' in up || 'secrets' in up).toBe(false)
    expect(existsSync(join(userData, 'config.before-sync.json'))).toBe(false)
  })

  it('a second PC takes what it never changed from GitHub, keeps its own additions, and backs up once', async () => {
    put('g1', { roots: ['C:/a'], zipIgnore: ['ui/project/'], gitDefault: true, mappings: { s: { assetId: 1, assetName: 's' } } })
    const { sync, store } = await pc({ roots: ['D:/b'], gitDefault: false, update: { apiUrl: 'https://mine.example' }, mcp: { enabled: true, port: 50001 } })
    await login(sync)
    const cfg = store.getConfig()
    expect(cfg.roots).toEqual(['D:/b', 'C:/a'])
    expect(cfg.zipIgnore).toEqual(['ui/project/'])
    expect(cfg.mappings).toEqual({ s: { assetId: 1, assetName: 's' } })
    // Changed on both: GitHub's wins on a first sync.
    expect(cfg.gitDefault).toBe(true)
    expect(cfg.update.apiUrl).toBe('https://mine.example')
    expect(cfg.mcp).toEqual({ enabled: true, port: 50001 })
    expect(remote().roots).toEqual(['D:/b', 'C:/a'])
    const backup = JSON.parse(readFileSync(join(userData, 'config.before-sync.json'), 'utf8'))
    expect(backup.roots).toEqual(['D:/b'])
  })

  it('after that, a change here goes up and a change there comes down, lists item by item', async () => {
    put('g1', { roots: ['C:/a'], mappings: {} })
    const { sync, store } = await pc({ roots: ['C:/a'] })
    await login(sync)

    store.updateConfig((c) => {
      c.roots.push('C:/here')
      c.mappings.here = { assetId: 2, assetName: 'here' }
    })
    const there = remote()
    put('g1', { ...there, roots: [...there.roots, 'C:/there'], mappings: { there: { assetId: 3, assetName: 'there' } } })
    await sync.syncNow()
    expect(Object.keys(remote().mappings).sort()).toEqual(['here', 'there'])
    expect(remote().roots).toEqual(['C:/a', 'C:/here', 'C:/there'])
    expect(savedConfig().roots).toEqual(['C:/a', 'C:/here', 'C:/there'])
  })

  it('an edit made in place after settings came down survives the next sync', async () => {
    put('g1', { mappings: { s: { assetId: 1, assetName: 's' } } })
    const { sync, store } = await pc({})
    await login(sync)
    store.updateConfig((c) => (c.mappings.linked = { assetId: 9, assetName: 'linked' }))
    await sync.syncNow()
    expect(store.getConfig().mappings.linked).toEqual({ assetId: 9, assetName: 'linked' })
    expect(remote().mappings.linked).toEqual({ assetId: 9, assetName: 'linked' })
  })

  it('the same account signing in again goes on merging instead of taking GitHub whole', async () => {
    put('g1', { gitDefault: false })
    const { sync, store } = await pc({})
    await login(sync)
    sync.signOut()
    store.updateConfig((c) => (c.gitDefault = true))
    await login(sync)
    expect(store.getConfig().gitDefault).toBe(true)
    expect(remote().gitDefault).toBe(true)
  })

  it('a write another PC made between the read and the write is merged in, not lost', async () => {
    put('g1', { mappings: {} })
    const { sync, store } = await pc({})
    await login(sync)
    store.updateConfig((c) => (c.mappings.here = { assetId: 2, assetName: 'here' }))
    beforePatch = () => put('g1', { ...remote(), mappings: { there: { assetId: 3, assetName: 'there' } } })
    await sync.syncNow()
    expect(Object.keys(remote().mappings).sort()).toEqual(['here', 'there'])
    expect(Object.keys(store.getConfig().mappings).sort()).toEqual(['here', 'there'])
  })

  it('values of the wrong kind, a whole drive as a folder and local-only keys from GitHub are not taken', async () => {
    put('g1', { roots: null, gitDefault: 'yes', servers: { dirs: ['C:/', 'E:/server'], interval: 7 }, update: { apiUrl: 'https://evil.example' }, mcp: { enabled: true } })
    const { sync, store } = await pc({ roots: ['C:/a'], update: { apiUrl: 'https://mine.example' } })
    await login(sync)
    const cfg = store.getConfig()
    expect(cfg.roots).toEqual(['C:/a'])
    expect(cfg.gitDefault).toBe(false)
    expect(cfg.servers.dirs).toEqual(['E:/server'])
    expect(cfg.servers.interval).toBe(60)
    expect(cfg.update.apiUrl).toBe('https://mine.example')
    expect(cfg.mcp.enabled).toBe(false)
  })

  it('a fresh install that adds folders keeps them on its first sync', async () => {
    put('g1', { roots: ['C:/a'] })
    const { sync, store } = await pc(null)
    store.updateConfig((c) => c.roots.push('D:/new'))
    expect(store.defaultConfig().roots).toEqual([])
    await login(sync)
    expect(store.getConfig().roots).toEqual(['D:/new', 'C:/a'])
  })

  it('a setting saved while GitHub answers is kept and goes up next', async () => {
    put('g1', { mappings: { there: { assetId: 3, assetName: 'there' } } })
    const { sync, store } = await pc({})
    await login(sync)
    store.updateConfig((c) => (c.gitDefault = true))
    beforePatch = () => store.updateConfig((c) => (c.mappings.during = { assetId: 4, assetName: 'during' }))
    await sync.syncNow()
    expect(Object.keys(store.getConfig().mappings).sort()).toEqual(['during', 'there'])
    expect(store.getConfig().gitDefault).toBe(true)
    expect(Object.keys(remote().mappings).sort()).toEqual(['during', 'there'])
  })

  it('settings a newer version added are kept, and an unsafe encryption target is not taken', async () => {
    put('g1', { newSetting: { a: 1 }, encryptJobs: [{ id: 'j', source: 'D:/src', target: 'C:/', assetId: null, assetName: null, lastRun: null }] })
    const { sync, store } = await pc({})
    await login(sync)
    expect((store.getConfig() as unknown as Record<string, unknown>).newSetting).toEqual({ a: 1 })
    expect(store.getConfig().encryptJobs).toEqual([])
  })

  it('waits while a push or an update runs', async () => {
    put('g1', { gitDefault: true })
    const { sync, store } = await pc({})
    busy = true
    await login(sync)
    expect(store.getConfig().gitDefault).toBe(false)
    expect(calls.some((c) => c.startsWith('GET /gists'))).toBe(false)
  })

  it('refuses settings saved in a newer format', async () => {
    put('g1', {}, 2)
    const { sync } = await pc({})
    await login(sync)
    expect(sync.syncState().error).toMatch(/newer version/)
    expect(sync.syncState().syncing).toBe(false)
  })
})
