import { app, shell } from 'electron'
import { join } from 'path'
import { githubClientId, merge3, pickSynced, sameJson, syncFileName, type SyncedSettings, type SyncFile } from '../shared/sync'
import type { AppConfig, SyncState } from '../shared/types'
import { readJsonFile, writeJsonFile } from './jsonFile'
import { log } from './log'
import { getSecret, setSecret } from './secrets'
import { applySynced, getConfig, onConfigSaved } from './store'

// Settings Sync: the settings live in a secret gist of the user's own GitHub account, found by its file name.
// Each PC keeps the copy it last synced (base), so a sync is a three-way merge: what changed here goes up,
// what changed elsewhere comes down. Secrets stay in secrets.json and never sync.

const stateFile = join(app.getPath('userData'), 'sync.json')

interface SavedSync {
  login: string
  gistId: string | null
  /** The settings both sides had after the last sync. */
  base: SyncedSettings | null
  lastSync: string | null
}

let saved: SavedSync | null = readJsonFile<SavedSync>(stateFile)
let state: SyncState = { signedIn: Boolean(saved && getSecret('githubToken')), login: saved?.login ?? null, lastSync: saved?.lastSync ?? null, syncing: false, error: null, pending: null }
let onState: (s: SyncState) => void = () => undefined
let onApplied: (c: AppConfig) => void = () => undefined

function setState(patch: Partial<SyncState>): void {
  state = { ...state, ...patch }
  onState(state)
}

function store(next: SavedSync | null): void {
  saved = next
  writeJsonFile(stateFile, next ?? {})
}

export function syncState(): SyncState {
  return state
}

// ---------- GitHub ----------

class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
  }
}

async function github<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getSecret('githubToken')
  if (!token) throw new GitHubError('Not signed in to GitHub.', 401)
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    signal: AbortSignal.timeout(30_000),
    headers: {
      ...init.headers,
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': `FiveM-Portal-Push/${app.getVersion()}`,
      'X-GitHub-Api-Version': '2022-11-28'
    }
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null
    throw new GitHubError(res.status === 401 ? 'GitHub refused the sign-in. Sign in again.' : `GitHub: ${body?.message ?? res.statusText} (${res.status})`, res.status)
  }
  return (await res.json()) as T
}

async function oauth<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`https://github.com/login/${path}`, {
    method: 'POST',
    signal: AbortSignal.timeout(30_000),
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': `FiveM-Portal-Push/${app.getVersion()}` },
    body: new URLSearchParams({ client_id: githubClientId, ...params })
  })
  if (!res.ok) throw new Error(`GitHub sign-in: ${res.statusText} (${res.status})`)
  return (await res.json()) as T
}

interface GistFile {
  content?: string
  truncated?: boolean
  raw_url?: string
}
interface Gist {
  id: string
  files: Record<string, GistFile | null>
}

async function findGist(): Promise<string | null> {
  for (let page = 1; page <= 30; page++) {
    const gists = await github<Gist[]>(`/gists?per_page=100&page=${page}`)
    const hit = gists.find((g) => syncFileName in g.files)
    if (hit) return hit.id
    if (gists.length < 100) return null
  }
  return null
}

async function readGist(id: string): Promise<SyncFile | null> {
  const gist = await github<Gist>(`/gists/${id}`)
  const file = gist.files[syncFileName]
  if (!file) return null
  const text = file.truncated && file.raw_url ? await (await fetch(file.raw_url, { signal: AbortSignal.timeout(30_000) })).text() : (file.content ?? '')
  const parsed = JSON.parse(text) as SyncFile
  if (parsed.format !== 1 || typeof parsed.settings !== 'object' || parsed.settings === null) throw new Error('The settings on GitHub were saved by a newer version of the app. Update it first.')
  return parsed
}

function fileBody(settings: SyncedSettings): string {
  const body: SyncFile = { format: 1, updatedAt: new Date().toISOString(), settings }
  return JSON.stringify(body, null, 2)
}

async function writeGist(id: string | null, settings: SyncedSettings): Promise<string> {
  const files = { [syncFileName]: { content: fileBody(settings) } }
  if (id) {
    await github<Gist>(`/gists/${id}`, { method: 'PATCH', body: JSON.stringify({ files }) })
    return id
  }
  const gist = await github<Gist>('/gists', { method: 'POST', body: JSON.stringify({ public: false, description: 'FiveM Portal Push settings', files }) })
  return gist.id
}

// ---------- Sign in ----------

let loginRun = 0

interface TokenReply {
  access_token?: string
  error?: string
  interval?: number
}

/** Starts the device flow: the window shows the code, GitHub opens in the browser, and this waits for the user. */
export async function startLogin(): Promise<void> {
  const run = ++loginRun
  setState({ error: null })
  const device = await oauth<{ device_code: string; user_code: string; verification_uri: string; expires_in: number; interval: number }>('device/code', { scope: 'gist' })
  setState({ pending: { userCode: device.user_code, url: device.verification_uri } })
  void shell.openExternal(device.verification_uri)

  let wait = Math.max(device.interval, 5) * 1000
  const until = Date.now() + device.expires_in * 1000
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, wait))
    if (run !== loginRun) return
    const res: TokenReply = await oauth<TokenReply>('oauth/access_token', {
      device_code: device.device_code,
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code'
    }).catch((e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }))
    if (run !== loginRun) return
    if (res.access_token) {
      setSecret('githubToken', res.access_token)
      await signedIn().catch((e: unknown) => setState({ error: e instanceof Error ? e.message : String(e) }))
      return
    }
    if (res.error === 'authorization_pending') continue
    if (res.error === 'slow_down') {
      wait = (res.interval ?? wait / 1000 + 5) * 1000
      continue
    }
    setState({ pending: null, error: res.error === 'access_denied' ? 'The sign-in was cancelled on GitHub.' : res.error === 'expired_token' ? 'The code ran out. Sign in again.' : `GitHub sign-in: ${res.error}` })
    return
  }
  if (run === loginRun) setState({ pending: null, error: 'The code ran out. Sign in again.' })
}

export function cancelLogin(): void {
  loginRun++
  setState({ pending: null })
}

async function signedIn(): Promise<void> {
  const user = await github<{ login: string }>('/user')
  store({ login: user.login, gistId: null, base: null, lastSync: null })
  setState({ signedIn: true, login: user.login, pending: null, error: null })
  await syncNow()
}

export function signOut(): void {
  loginRun++
  setSecret('githubToken', null)
  store(null)
  setState({ signedIn: false, login: null, lastSync: null, pending: null, error: null })
}

// ---------- Sync ----------

let running: Promise<void> | null = null
let again = false

/** One sync at a time; a call while one runs makes it run once more at the end. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      await syncOnce()
    } while (again)
  })().finally(() => {
    running = null
  })
  return running
}

async function syncOnce(): Promise<void> {
  if (!saved || !getSecret('githubToken')) return
  setState({ syncing: true, error: null })
  try {
    const gistId = saved.gistId ?? (await findGist())
    const remote = gistId ? await readGist(gistId) : null
    const local = pickSynced(getConfig())
    // On a PC's first sync the settings already on GitHub win; this PC's file is kept as config.before-sync.json.
    const first = saved.base === null
    const base = first ? local : saved.base
    const merged = (remote ? merge3(base, local, remote.settings) : local) as SyncedSettings

    // Signed out while GitHub answered: nothing more to do.
    if (!saved) return
    if (!sameJson(merged, local)) onApplied(applySynced(merged, first))
    const id = !remote || !sameJson(merged, remote.settings) ? await writeGist(gistId, merged) : gistId!
    if (!saved) return
    const lastSync = new Date().toISOString()
    store({ ...saved, gistId: id, base: merged, lastSync })
    setState({ syncing: false, lastSync })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    log('sync', message)
    if (e instanceof GitHubError && e.status === 404 && saved?.gistId) store({ ...saved, gistId: null, base: null })
    if (e instanceof GitHubError && e.status === 401) {
      setSecret('githubToken', null)
      setState({ signedIn: false })
    }
    setState({ syncing: false, error: message })
  }
}

const pushDelay = 5_000
const pullEvery = 10 * 60_000
let pushTimer: NodeJS.Timeout | null = null

/** Syncs at start, every ten minutes, and a few seconds after each saved change. */
export function startSync(stateChanged: (s: SyncState) => void, applied: (c: AppConfig) => void): void {
  onState = stateChanged
  onApplied = applied
  onConfigSaved(() => {
    if (!state.signedIn) return
    if (pushTimer) clearTimeout(pushTimer)
    pushTimer = setTimeout(() => void syncNow(), pushDelay)
  })
  setInterval(() => state.signedIn && void syncNow(), pullEvery)
  if (state.signedIn) void syncNow()
}
