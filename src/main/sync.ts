import { app, shell } from 'electron'
import { join } from 'path'
import { githubClientId, merge3, pickSynced, sameJson, syncFileName, type SyncedSettings, type SyncFile } from '../shared/sync'
import type { AppConfig, SyncState } from '../shared/types'
import { readJsonFile, writeJsonFile } from './jsonFile'
import { log } from './log'
import { getSecret, setSecret } from './secrets'
import { applySynced, defaultConfig, getConfig, onConfigSaved } from './store'
import { cleanSynced } from './syncCheck'

// Settings Sync: the settings live in a secret gist of the user's own GitHub account, found by its file name.
// Each PC keeps the copy it last synced (base), so a sync is a three-way merge: what changed here goes up,
// what changed elsewhere comes down. Secrets stay in secrets.json and never sync. Signing out keeps the base,
// so the same account signing in again goes on merging instead of starting over.

const stateFile = join(app.getPath('userData'), 'sync.json')

interface SavedSync {
  login: string
  gistId: string | null
  /** The settings both sides had after the last sync. */
  base: SyncedSettings | null
  lastSync: string | null
}

let saved: SavedSync | null = readJsonFile<SavedSync>(stateFile)
if (!saved?.login) saved = null
// signedIn is read in startSync: safeStorage can not decrypt the token before the app is ready.
let state: SyncState = { signedIn: false, login: saved?.login ?? null, lastSync: saved?.lastSync ?? null, syncing: false, error: null, pending: null }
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
  created_at: string
  files: Record<string, GistFile | null>
  /** Newest first. */
  history?: { version: string }[]
}

/** The settings gist; the oldest one when two PCs each made one. */
async function findGist(): Promise<string | null> {
  const hits: Gist[] = []
  for (let page = 1; page <= 30; page++) {
    const gists = await github<Gist[]>(`/gists?per_page=100&page=${page}`)
    hits.push(...gists.filter((g) => syncFileName in g.files))
    if (gists.length < 100) break
  }
  hits.sort((a, b) => a.created_at.localeCompare(b.created_at))
  return hits[0]?.id ?? null
}

interface Remote {
  settings: unknown
  /** The gist revision it was read from. */
  version: string | null
}

/** The settings in the gist, at its latest revision or at `version`. */
async function readGist(id: string, version?: string): Promise<Remote | null> {
  const gist = await github<Gist>(version ? `/gists/${id}/${version}` : `/gists/${id}`)
  const file = gist.files[syncFileName]
  if (!file) return null
  const text = file.truncated && file.raw_url ? await (await fetch(file.raw_url, { signal: AbortSignal.timeout(30_000) })).text() : (file.content ?? '')
  const parsed = JSON.parse(text) as SyncFile
  if (parsed.format !== 1 || typeof parsed.settings !== 'object' || parsed.settings === null) throw new Error('The settings on GitHub were saved by a newer version of the app. Update it first.')
  return { settings: parsed.settings, version: version ?? gist.history?.[0]?.version ?? null }
}

function fileBody(settings: SyncedSettings): string {
  const body: SyncFile = { format: 1, updatedAt: new Date().toISOString(), settings }
  return JSON.stringify(body, null, 2)
}

/** Writes the settings: the new revision, and the one it replaced (null for a new gist). */
async function writeGist(id: string | null, settings: SyncedSettings): Promise<{ id: string; version: string | null; before: string | null }> {
  const files = { [syncFileName]: { content: fileBody(settings) } }
  const gist = id
    ? await github<Gist>(`/gists/${id}`, { method: 'PATCH', body: JSON.stringify({ files }) })
    : await github<Gist>('/gists', { method: 'POST', body: JSON.stringify({ public: false, description: 'FiveM Portal Push settings', files }) })
  return { id: gist.id, version: gist.history?.[0]?.version ?? null, before: gist.history?.[1]?.version ?? null }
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

/** Changes when the account signs in or out, so a sync that started before stops. */
let generation = 0

async function signedIn(): Promise<void> {
  const user = await github<{ login: string }>('/user')
  generation++
  // The same account again goes on from its last sync; another account starts over.
  if (saved?.login !== user.login) store({ login: user.login, gistId: null, base: null, lastSync: null })
  setState({ signedIn: true, login: user.login, lastSync: saved?.lastSync ?? null, pending: null, error: null })
  await syncNow()
}

export function signOut(): void {
  loginRun++
  generation++
  setSecret('githubToken', null)
  setState({ signedIn: false, login: null, lastSync: null, pending: null, error: null, syncing: false })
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

let isBusy: () => boolean = () => false
let busyRetry: NodeJS.Timeout | null = null

async function syncOnce(): Promise<void> {
  if (!state.signedIn || !saved) return
  // Settings do not change under a push, an encryption or a server update: try again when it is over.
  if (isBusy()) {
    if (!busyRetry) busyRetry = setTimeout(() => ((busyRetry = null), void syncNow()), 30_000)
    return
  }
  const run = generation
  const live = (): boolean => run === generation && saved !== null
  setState({ syncing: true, error: null })
  try {
    let gistId = saved.gistId ?? (await findGist())
    const remote = gistId ? await readGist(gistId) : null
    if (!live()) return
    const local = pickSynced(getConfig())
    // A PC's first sync merges against a fresh install's settings: what this PC never changed takes GitHub's,
    // and where both changed a value, GitHub's wins. The file before is kept as config.before-sync.json.
    const first = saved.base === null
    const base = first ? pickSynced(defaultConfig()) : saved.base!
    let merged = remote ? cleanSynced(merge3(base, local, remote.settings, first ? 'remote' : 'local'), local) : local

    // Another PC may write between the read and the write: the revision the write replaced shows it, and that
    // PC's change is merged in and written again.
    let read = remote
    let head: unknown = remote?.settings
    for (let tries = 0; head === undefined || !sameJson(merged, head); tries++) {
      const written = await writeGist(gistId, merged)
      if (!live()) return
      gistId = written.id
      head = merged
      if (!read?.version || !written.before || written.before === read.version || tries === 2) break
      const theirs = await readGist(gistId, written.before)
      if (!live()) return
      if (!theirs) break
      merged = cleanSynced(merge3(read.settings, merged, theirs.settings), merged)
      read = { settings: head, version: written.version }
    }
    // A setting saved in the window while GitHub answered goes on top of the merge, and up on the next round.
    const now = pickSynced(getConfig())
    const result = sameJson(now, local) ? merged : (merge3(local, now, merged) as SyncedSettings)
    if (!sameJson(result, now)) onApplied(applySynced(result, first))
    if (!sameJson(result, merged)) again = true
    const lastSync = new Date().toISOString()
    store({ ...saved!, gistId, base: structuredClone(merged), lastSync })
    setState({ lastSync })
  } catch (e) {
    if (!live()) return
    const message = e instanceof Error ? e.message : String(e)
    log('sync', message)
    // The gist is gone: the next sync makes a new one from this PC's settings.
    if (e instanceof GitHubError && e.status === 404 && saved?.gistId) store({ ...saved, gistId: null })
    if (e instanceof GitHubError && e.status === 401) {
      setSecret('githubToken', null)
      setState({ signedIn: false })
    }
    setState({ error: message })
  } finally {
    if (run === generation) setState({ syncing: false })
  }
}

const pushDelay = 5_000
const pullEvery = 10 * 60_000
let pushTimer: NodeJS.Timeout | null = null

/** Syncs at start, every ten minutes, and a few seconds after each saved change. */
export function startSync(stateChanged: (s: SyncState) => void, applied: (c: AppConfig) => void, busy: () => boolean): void {
  onState = stateChanged
  onApplied = applied
  isBusy = busy
  setState({ signedIn: Boolean(saved && getSecret('githubToken')) })
  onConfigSaved(() => {
    if (!state.signedIn) return
    if (pushTimer) clearTimeout(pushTimer)
    pushTimer = setTimeout(() => void syncNow(), pushDelay)
  })
  setInterval(() => state.signedIn && void syncNow(), pullEvery)
  if (state.signedIn) void syncNow()
}
