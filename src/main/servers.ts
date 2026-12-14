import { randomUUID } from 'crypto'
import { app } from 'electron'
import { existsSync, realpathSync } from 'fs'
import { copyFile, mkdir, readFile, readdir, rename, rm } from 'fs/promises'
import { homedir } from 'os'
import { basename, dirname, join, parse, relative, resolve } from 'path'
import type { GrantChoice, PortalVersion, ServerProgress, ServerScript, ServerState } from '../shared/types'
import { compareVersions, pickVersion } from '../shared/version'
import { extractZip, pickPack, safeName } from './archive'
import { isInside } from './bundle'
import { compileRules, isExcluded } from './ignore'
import { readJsonFile, writeJsonFile } from './jsonFile'
import { log } from './log'
import { readManifestVersion } from './manifest'
import { AuthError, edgeBlockedMessage, fetchToFile, grantDetail, listGrantedAssets, packDownloadUrl } from './portal'
import { findResources } from './scripts'
import { getConfig } from './store'

/** A granted asset as the list shows it. The list leaves version numbers out, so those are read per grant. */
interface Grant extends GrantChoice {
  updatedAt: string | null
  disabled: boolean
}

/** What the app installed into a script folder, so the next check does not rest on fxmanifest alone. */
interface Installed {
  grantId: number
  versionId: number
  version: string
  /** The fxmanifest version right after the install; a different one means the folder was replaced by hand. */
  manifest: string | null
  at: string
}

interface Saved {
  grants: Grant[]
  /** A grant's versions, read again only when the grant's updated_at changes. */
  versions: Record<string, { updatedAt: string | null; versions: PortalVersion[] }>
  installed: Record<string, Installed>
  checkedAt: string | null
}

interface Local {
  path: string
  name: string
  server: string
  folder: string
  version: string | null
  escrowed: boolean
}

const stateFile = join(app.getPath('userData'), 'server-updates.json')
const saved: Saved = { grants: [], versions: {}, installed: {}, checkedAt: null, ...readJsonFile<Partial<Saved>>(stateFile) }
const save = (): void => writeJsonFile(stateFile, saved)

let local: Local[] | null = null
let scripts: ServerScript[] | null = null
let checking = false
let updating = false
let cancelled = false
let lastError: string | null = null
/** What a running check or update is doing, for the window. */
let step: string | null = null
let nextCheck: number | null = null
let timer: NodeJS.Timeout | null = null
let emitState: (s: ServerState) => void = () => undefined
let emitProgress: (p: ServerProgress) => void = () => undefined
let otherBusy: () => boolean = () => false
/** Script path to the version id whose install failed. Automatic runs skip that pair, so a broken zip or a locked folder is not downloaded again every interval. */
const failedInstalls = new Map<string, number>()

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e))
const normalize = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '')
const comparable = (v: string | null): v is string => v !== null && /^v?\d+(\.\d+){0,3}(-(b|beta|rc)\d*)?$/i.test(v.trim())
const bare = (v: string): string => v.trim().replace(/^v/i, '')

export const serverBusy = (): boolean => checking || updating

export function serverState(): ServerState {
  return {
    scripts,
    grants: saved.grants.map(({ id, name, author }) => ({ id, name, author })).sort((a, b) => a.name.localeCompare(b.name)),
    checking,
    updating,
    step,
    checkedAt: saved.checkedAt,
    nextCheck: nextCheck ? new Date(nextCheck).toISOString() : null,
    error: lastError
  }
}

const publish = (): void => emitState(serverState())

function real(path: string): string {
  try {
    return realpathSync.native(path)
  } catch {
    return resolve(path)
  }
}

/** Old folders and downloads go beside the server folder, where FXServer never looks for resources, on the same drive so a move is a rename. */
export const workDir = (server: string): string => `${server}.portal-push`

/** Minutes the automatic check can wait between runs. */
export const serverIntervals = [15, 30, 60, 180, 360]

/** A folder the app must never fill or empty: a whole drive, the user's home or one of its standard folders. */
export function keptFolderProblem(dir: string): string | null {
  const d = real(dir)
  if (parse(d).root === d) return 'A whole drive can not be used here.'
  for (const kept of [homedir(), app.getPath('userData'), app.getPath('desktop'), app.getPath('documents'), app.getPath('downloads')]) {
    if (real(kept) === d) return `${d} can not be used here. Pick a folder inside it.`
  }
  return null
}

export function serverDirProblem(dir: string, existing: string[]): string | null {
  const d = real(dir)
  if (parse(d).root === d) return 'A whole drive can not be a server folder.'
  if (keptFolderProblem(d)) return `${d} can not be a server folder. Pick the folder that holds your resources.`
  if (existsSync(join(d, 'fxmanifest.lua'))) return `${basename(d)} is a single resource. Pick the folder that holds your resources.`
  const overlap = existing.find((e) => isInside(e, d) || isInside(d, e))
  if (overlap) return `${d} overlaps ${overlap}, which is already on the list.`
  return null
}

export { real as realServerDir }

async function scanLocal(dirs: string[]): Promise<Local[]> {
  const out: Local[] = []
  for (const server of dirs) {
    if (!existsSync(server)) continue
    const found: string[] = []
    await findResources(server, 0, found)
    for (const path of found) {
      if (path === server) continue
      out.push({
        path,
        name: basename(path),
        server,
        folder: relative(server, dirname(path)),
        version: await readManifestVersion(path).catch(() => null),
        escrowed: existsSync(join(path, '.fxap'))
      })
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/** Which asset the Download page unpacked each folder from, when it unpacked into this server. */
async function unzippedOwners(dirs: string[]): Promise<Map<string, number>> {
  const owners = new Map<string, number>()
  for (const dir of dirs) {
    try {
      const data = JSON.parse(await readFile(join(dir, '.portal-push-unzipped.json'), 'utf8')) as Record<string, string>
      for (const [name, key] of Object.entries(data)) {
        const m = /^asset-grants:(\d+)$/.exec(String(key))
        if (m) owners.set(join(dir, name), Number(m[1]))
      }
    } catch {
      // Most folders have none.
    }
  }
  return owners
}

/** A hand link first, then what the app installed there, then what the Download page unpacked, then the name. */
async function build(list: Local[]): Promise<ServerScript[]> {
  const { links } = getConfig().servers
  const byId = new Map(saved.grants.map((g) => [g.id, g]))
  const byName = new Map<string, Grant[]>()
  for (const g of saved.grants) byName.set(normalize(g.name), [...(byName.get(normalize(g.name)) ?? []), g])
  const owners = await unzippedOwners([...new Set(list.map((l) => dirname(l.path)))])

  return list.map((l): ServerScript => {
    // Before the granted list was ever read, nothing can be matched or called missing yet.
    if (!saved.grants.length && !saved.checkedAt) return { ...l, grantId: null, assetName: null, author: null, matchedBy: null, portalVersion: null, status: 'unknown', note: 'Not checked yet.' }
    let grant: Grant | undefined
    let note: string | null = null
    const [matchedBy, known]: [ServerScript['matchedBy'], number | undefined] =
      links[l.path] !== undefined
        ? ['link', links[l.path]]
        : saved.installed[l.path]
          ? ['installed', saved.installed[l.path].grantId]
          : owners.has(l.path)
            ? ['download', owners.get(l.path)]
            : ['name', undefined]
    if (known !== undefined) {
      grant = byId.get(known)
      if (!grant) note = 'The linked asset is no longer granted to you.'
    } else {
      const same = byName.get(normalize(l.name)) ?? []
      if (same.length === 1) grant = same[0]
      else if (same.length > 1) note = `${same.length} granted assets have this name. Link the right one.`
    }
    const row: ServerScript = { ...l, grantId: grant?.id ?? null, assetName: grant?.name ?? null, author: grant?.author ?? null, matchedBy: grant ? matchedBy : null, portalVersion: null, status: 'unmatched', note }
    if (!grant) return row
    if (grant.disabled) return { ...row, status: 'unknown', note: 'Disabled on the portal.' }
    const cached = saved.versions[grant.id]
    if (!cached) return { ...row, status: 'unknown', note: 'Not checked yet.' }
    const latest = pickVersion(cached.versions)
    if (!latest) return { ...row, status: 'unknown', note: 'No active version on the portal.' }
    row.portalVersion = latest.version

    const rec = saved.installed[l.path]
    if (rec && rec.grantId === grant.id && rec.manifest === l.version) row.status = rec.versionId === latest.id ? 'latest' : 'outdated'
    else if (comparable(l.version) && comparable(latest.version)) row.status = compareVersions(bare(l.version), bare(latest.version)) >= 0 ? 'latest' : 'outdated'
    else
      return {
        ...row,
        status: 'unknown',
        note: `${l.version ? `${l.version} and ${latest.version} can not be compared` : 'fxmanifest.lua has no version'}. Update it once by hand and the app tracks it from then on.`
      }

    if (row.status === 'outdated' && !l.escrowed) row.note = 'No .fxap file, so this looks like an open copy. It is only updated by hand.'
    else if (row.status === 'outdated' && matchedBy === 'name') row.note = 'Matched by name only, so the first update is by hand. Updates after that are automatic.'
    return row
  })
}

/** A grant's versions with their numbers; read from the portal only when the grant changed since the last read. */
async function grantVersions(grant: Grant): Promise<{ versions: PortalVersion[]; read: boolean }> {
  const cached = saved.versions[grant.id]
  // Without updated_at a change can not be seen, so such a grant is read every time.
  if (cached && grant.updatedAt !== null && cached.updatedAt === grant.updatedAt) return { versions: cached.versions, read: false }
  const versions = ((await grantDetail(grant.id)).asset.versions ?? []).map((v) => ({
    id: v.id,
    version: v.version,
    state: v.state,
    created_at: v.created_at,
    changelog: '',
    is_release_candidate: v.is_release_candidate,
    packs: v.packs
  }))
  saved.versions[grant.id] = { updatedAt: grant.updatedAt, versions }
  return { versions, read: true }
}

/** Reads the folders again without asking the portal. */
export async function rescanServers(): Promise<void> {
  local = await scanLocal(getConfig().servers.dirs)
  scripts = await build(local)
  publish()
}

/**
 * One list read, then one read per matched grant that changed since the last check, one after another.
 * The portal's firewall refuses an app that asks too much, so nothing else is read.
 */
export async function checkServers(): Promise<void> {
  if (checking || updating) throw new Error('Server scripts are already being checked or updated.')
  checking = true
  lastError = null
  publish()
  try {
    step = 'Reading your server folders'
    publish()
    local = await scanLocal(getConfig().servers.dirs)
    if (!scripts) scripts = await build(local)
    step = 'Reading the granted list'
    publish()
    saved.grants = (await listGrantedAssets()).map((g) => ({
      id: g.grant_id,
      name: g.asset.name,
      author: g.asset.author ?? null,
      updatedAt: g.updated_at ?? null,
      disabled: Boolean(g.asset.is_disabled)
    }))
    const ids = new Set(saved.grants.map((g) => g.id))
    for (const id of Object.keys(saved.versions)) if (!ids.has(Number(id))) delete saved.versions[id]

    scripts = await build(local)
    const matched = new Set(scripts.map((s) => s.grantId).filter((id): id is number => id !== null))
    const stale = saved.grants.filter((g) => matched.has(g.id) && !g.disabled && (g.updatedAt === null || saved.versions[g.id]?.updatedAt !== g.updatedAt))
    let reads = 0
    for (const grant of stale) {
      step = `Reading versions, ${reads + 1} of ${stale.length}`
      publish()
      if (reads) await wait(1000)
      await grantVersions(grant)
      reads++
      // Rows fill in as their versions arrive, so a long first check shows its progress.
      scripts = await build(local)
    }
    saved.checkedAt = new Date().toISOString()
    log('servers', `checked ${local.length} scripts, ${matched.size} matched, ${reads} grants read`)
  } catch (e) {
    lastError = e instanceof AuthError ? 'Log in to check the portal.' : errorText(e)
    throw e
  } finally {
    if (local) scripts = await build(local).catch(() => scripts)
    checking = false
    step = null
    save()
    publish()
  }
}

/** Copies the files of the old folder that match the keep patterns over the new version. */
async function carryOver(oldDir: string, newDir: string, patterns: string[]): Promise<number> {
  const match = compileRules(patterns.map((pattern) => ({ pattern, source: 'local' as const })))
  let copied = 0
  for (const entry of await readdir(oldDir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const abs = join(entry.parentPath, entry.name)
    const rel = relative(oldDir, abs).split('\\').join('/')
    if (!isExcluded(match, rel)) continue
    await mkdir(dirname(join(newDir, rel)), { recursive: true })
    await copyFile(abs, join(newDir, rel))
    copied++
  }
  return copied
}

const backupsKept = 3

/** Backups are named <script>__<version>__<time>; only the newest few of each script stay. */
async function pruneBackups(dir: string, name: string): Promise<void> {
  const mine = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.split('__').slice(0, -2).join('__') === name).sort()
  for (const old of mine.slice(0, -backupsKept)) await rm(join(dir, old), { recursive: true, force: true }).catch(() => undefined)
}

/** Puts a new version in place of a script folder. The old one is moved aside first, so a failure puts it back. */
async function swapIn(from: string, to: Local): Promise<string> {
  const { backup, keep } = getConfig().servers
  const kept = keep.length ? await carryOver(to.path, from, keep) : 0
  const work = workDir(to.server)
  const backups = join(work, 'backups')
  // Milliseconds too, so two updates of one script in the same second do not pick the same backup name.
  const stamp = new Date().toISOString().slice(0, 23).replace(/[:.]/g, '-')
  const aside = backup ? join(backups, `${safeName(to.name)}__${safeName(to.version ?? 'unknown')}__${stamp}`) : join(work, 'tmp', `old-${randomUUID()}`)
  await mkdir(dirname(aside), { recursive: true })
  try {
    await rename(to.path, aside)
  } catch (e) {
    throw new Error(`${to.name} is in use, so it was kept. Stop the resource or the server and update again. (${errorText(e)})`)
  }
  try {
    await rename(from, to.path)
  } catch (e) {
    if (!(await rename(aside, to.path).then(() => true, () => false))) throw new Error(`Could not put in the new ${to.name} or put the old one back (${errorText(e)}). The old folder is in ${aside}.`)
    throw e
  }
  if (backup) await pruneBackups(backups, safeName(to.name))
  else await rm(aside, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined)
  return kept ? `, kept ${kept} of your files` : ''
}

/**
 * Downloads the newest version of a script's asset and puts it in place of the script. Other resources
 * in the same zip replace folders of the same name in that server folder, unless another asset owns them.
 * Returns the script paths it replaced.
 */
async function install(row: ServerScript): Promise<string[]> {
  const grant = saved.grants.find((g) => g.id === row.grantId)
  if (!grant) throw new Error('Not linked to a granted asset.')
  const version = pickVersion((await grantVersions(grant)).versions)
  if (!version) throw new Error('No active version on the portal.')
  const pack = pickPack(version.packs)
  if (!pack) throw new Error('This version has no download.')

  const tmp = join(workDir(row.server), 'tmp')
  await mkdir(tmp, { recursive: true })
  const id = randomUUID()
  const zip = join(tmp, `${id}.zip`)
  const out = join(tmp, id)
  try {
    emitProgress({ path: row.path, status: 'running', message: `Downloading ${version.version}`, progress: 0 })
    const url = await packDownloadUrl('asset-grants', grant.id, version.id, pack.id)
    await fetchToFile(url, zip, (received, total) => emitProgress({ path: row.path, status: 'running', message: `Downloading ${version.version}`, progress: total ? received / total : undefined }), () => cancelled)
    emitProgress({ path: row.path, status: 'running', message: 'Unpacking' })
    await extractZip(zip, out)
    const found: string[] = []
    await findResources(out, 0, found)
    const main = found.find((f) => basename(f).toLowerCase() === row.name.toLowerCase())
    if (!main) throw new Error(found.length ? `The portal zip holds ${found.map((f) => basename(f)).join(', ')}, not ${row.name}. Link the script to the right asset.` : 'The portal zip holds no resource.')
    if (cancelled) throw new Error('Cancelled.')

    const targets: { from: string; to: ServerScript }[] = [{ from: main, to: row }]
    const left: string[] = []
    for (const from of found) {
      if (from === main) continue
      const same = (scripts ?? []).filter((s) => s.server === row.server && s.name.toLowerCase() === basename(from).toLowerCase())
      // Only a folder already tied to this asset, and only an escrowed one: a library the seller bundled must not replace the server's own copy.
      if (same.length === 1 && same[0].grantId === grant.id && same[0].matchedBy !== 'name' && same[0].escrowed) targets.push({ from, to: same[0] })
      else left.push(basename(from))
    }

    const placed: string[] = []
    for (const { from, to } of targets) {
      emitProgress({ path: to.path, status: 'running', message: 'Installing' })
      const kept = await swapIn(from, to)
      saved.installed[to.path] = { grantId: grant.id, versionId: version.id, version: version.version, manifest: await readManifestVersion(to.path).catch(() => null), at: new Date().toISOString() }
      save()
      const extra = to === row ? (left.length ? `. Also in the zip, not installed: ${left.join(', ')}` : '') : ` with ${row.name}`
      emitProgress({ path: to.path, status: 'done', message: `Updated to ${version.version}${kept}${extra}` })
      placed.push(to.path)
    }
    log('servers', `${row.name} -> ${version.version} (${placed.length} folders)${left.length ? `, left out ${left.join(', ')}` : ''}`)
    return placed
  } finally {
    await rm(zip, { force: true })
    await rm(out, { recursive: true, force: true })
  }
}

/** Updates scripts one after another. A firewall refusal or a lost session stops the rest. */
export async function updateServers(paths: string[]): Promise<{ done: number; failed: number }> {
  if (checking || updating) throw new Error('Server scripts are already being checked or updated.')
  updating = true
  cancelled = false
  lastError = null
  publish()
  let done = 0
  let failed = 0
  const handled = new Set<string>()
  try {
    // Leftovers of a run that crashed or was stopped.
    for (const server of new Set((scripts ?? []).filter((s) => paths.includes(s.path)).map((s) => s.server))) await rm(join(workDir(server), 'tmp'), { recursive: true, force: true }).catch(() => undefined)
    // The script named like its asset goes first, so the libraries in its zip come along without a download of their own.
    const named = (p: string): number => {
      const s = scripts?.find((r) => r.path === p)
      return s?.assetName && normalize(s.assetName) === normalize(s.name) ? 0 : 1
    }
    const order = [...paths].sort((a, b) => named(a) - named(b))
    for (const [i, path] of order.entries()) {
      if (cancelled) break
      if (handled.has(path)) continue
      step = `Updating ${i + 1} of ${order.length}`
      publish()
      const row = scripts?.find((s) => s.path === path)
      if (!row?.grantId) continue
      const latest = pickVersion(saved.versions[row.grantId]?.versions)
      try {
        for (const p of await install(row)) handled.add(p)
        failedInstalls.delete(path)
        done++
      } catch (e) {
        if (latest && !cancelled) failedInstalls.set(path, latest.id)
        failed++
        emitProgress({ path, status: 'error', message: errorText(e) })
        log('servers', `${row.name} update failed: ${errorText(e)}`)
        if (e instanceof AuthError || errorText(e) === edgeBlockedMessage) {
          lastError = e instanceof AuthError ? 'Log in to update.' : edgeBlockedMessage
          break
        }
      }
    }
  } finally {
    updating = false
    step = null
    local = await scanLocal(getConfig().servers.dirs).catch(() => local)
    if (local) scripts = await build(local).catch(() => scripts)
    publish()
  }
  return { done, failed }
}

export function cancelServers(): void {
  cancelled = true
}

/** Links a script to a granted asset by hand (or back to automatic with null) and reads that asset's versions if needed. */
export async function linkServerScript(grantId: number | null): Promise<void> {
  const grant = grantId === null ? undefined : saved.grants.find((g) => g.id === grantId)
  if (grant && !grant.disabled && !checking && !updating) {
    await grantVersions(grant)
    save()
  }
  if (local) scripts = await build(local)
  publish()
}

async function tick(): Promise<void> {
  timer = null
  nextCheck = null
  // Our own check (the one the page started) ends soon; a push or download may take longer.
  if (serverBusy()) return rearmServers(15_000)
  if (otherBusy()) return rearmServers(2 * 60_000)
  try {
    // A check that just finished is fresh enough; another list read would only add requests.
    if (!saved.checkedAt || Date.now() - Date.parse(saved.checkedAt) > 60_000) await checkServers()
    const due = (scripts ?? []).filter(
      // A name match alone could be another seller's script of the same name, so it waits for a first update by hand.
      (s) => s.status === 'outdated' && s.escrowed && s.grantId !== null && s.matchedBy !== 'name' && failedInstalls.get(s.path) !== pickVersion(saved.versions[s.grantId]?.versions)?.id
    )
    if (due.length) {
      log('servers', `automatic update of ${due.map((s) => s.name).join(', ')}`)
      await updateServers(due.map((s) => s.path))
    }
  } catch (e) {
    log('servers', `automatic run failed: ${errorText(e)}`)
  }
  rearmServers()
}

/** Plans the next automatic run from the settings; with auto off, none. */
export function rearmServers(delay?: number): void {
  if (timer) clearTimeout(timer)
  timer = null
  nextCheck = null
  const { auto, dirs, interval } = getConfig().servers
  if (auto && dirs.length) {
    const ms = delay ?? interval * 60_000
    nextCheck = Date.now() + ms
    timer = setTimeout(tick, ms)
  }
  publish()
}

export function startServers(state: (s: ServerState) => void, progress: (p: ServerProgress) => void, busy: () => boolean): void {
  emitState = state
  emitProgress = progress
  otherBusy = busy
  rescanServers().catch((e) => log('servers', `scan failed: ${errorText(e)}`))
  rearmServers(60_000)
}
