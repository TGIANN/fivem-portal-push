import { basename } from 'path'
import { formatChanges } from '../shared/changes'
import { planProblems } from '../shared/plan'
import type { AssetMapping, PortalVersion, PushProgress, PushRequest, TebexPackage, UpdatePost } from '../shared/types'
import { suggestVersion } from '../shared/version'
import { changedFiles, gitRoot } from './git'
import { compileRules, ignoreRules, isExcluded } from './ignore'
import { readManifestVersion } from './manifest'
import { assetDetail, deleteVersion, listAssets } from './portal'
import { push } from './push'
import { getConfig } from './store'
import { tebexPackages } from './updates'

/** What the caller decides; everything left out starts as the Push page starts. */
export interface PlanOptions {
  version?: string
  /** Notes of the update post. No post without them. */
  notes?: string
  /** Replaces the changed files the changelog starts with. */
  changelog?: string
  /** Name of a new portal asset, for a script that has none linked or named like its folder. */
  createAsset?: string
  /** Upload the open source copy to the linked open source asset. Default: on when one is linked. */
  openSource?: boolean
  /** Commit and push to GitHub after the upload. Default: the script's setting. */
  git?: boolean
  /** Delete the portal version with the same number first. */
  replace?: boolean
}

export interface PushPlan {
  request: PushRequest
  script: string
  /** How the portal asset was found. */
  asset: 'linked' | 'name' | 'new' | 'none'
  localVersion: string | null
  portalVersions: Pick<PortalVersion, 'id' | 'version' | 'state'>[]
  /** Anything here stops the push. */
  problems: string[]
  warnings: string[]
}

export const normalizeName = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '')

export async function findAsset(name: string): Promise<{ mapping: AssetMapping; how: 'linked' | 'name' } | null> {
  const linked = getConfig().mappings[name]
  if (linked) return { mapping: linked, how: 'linked' }
  const match = (await listAssets(name)).find((a) => normalizeName(a.name) === normalizeName(name))
  return match ? { mapping: { assetId: match.id, assetName: match.name }, how: 'name' } : null
}

/** The changed files since the last push, as the Push page lists them. */
export async function draftChangelog(scriptPath: string, manifestChanged: boolean): Promise<string> {
  const repo = await gitRoot(scriptPath)
  if (!repo) return ''
  const since = getConfig().lastPush[basename(scriptPath)]?.commit ?? null
  const files = await changedFiles(repo, scriptPath, since).catch(() => changedFiles(repo, scriptPath, null))
  const match = compileRules(ignoreRules(scriptPath))
  return formatChanges(files.filter((f) => !isExcluded(match, f.file)), manifestChanged, getConfig().buildDirs)
}

/** The update post the Push page starts with, or null when Settings switches every target off. */
export async function defaultUpdatePost(name: string, assetName: string, notes: string, changed: string): Promise<UpdatePost | null> {
  const { update, roles, packages, secrets } = getConfig()
  const api = Boolean(update.apiUrl && secrets.apiKey) && update.apiDefault
  const apiAnnounce = api && update.apiAnnounces
  const discordReady = update.discordMode === 'bot' ? secrets.botToken && Boolean(update.discordChannel) : secrets.webhookUrl
  const discord = !apiAnnounce && Boolean(discordReady) && update.discordDefault
  if (!api && !discord) return null
  let pkg: TebexPackage | null = packages[name] ?? null
  if (!pkg && update.tebexToken.trim()) {
    const names = [name, assetName].map(normalizeName)
    pkg = (await tebexPackages()).find((p) => names.includes(normalizeName(p.name))) ?? null
  }
  const role = roles[name] === undefined ? update.roleId : roles[name]
  const allowed = role === 'here' ? update.allowHere : role === 'everyone' ? update.allowEveryone : Boolean(role && /^\d{5,25}$/.test(role))
  const roleId = role && allowed ? role : null
  return { api, apiAnnounce, discord, package: pkg, roleId, notes, changedFiles: changed, images: [] }
}

export async function planPush(scriptPath: string, opts: PlanOptions = {}): Promise<PushPlan> {
  const name = basename(scriptPath)
  const cfg = getConfig()
  const found = await findAsset(name)
  const versions = found ? ((await assetDetail(found.mapping.assetId)).versions ?? []) : []
  const localVersion = await readManifestVersion(scriptPath)
  const version = opts.version?.trim() || suggestVersion(localVersion, versions.map((v) => v.version))
  const changelog = opts.changelog ?? (await draftChangelog(scriptPath, version !== localVersion))
  const assetName = found?.mapping.assetName ?? opts.createAsset?.trim() ?? name
  const open = opts.openSource === false ? null : (cfg.openMappings[name] ?? null)
  const openVersions = open ? ((await assetDetail(open.assetId)).versions ?? []) : []
  const update = opts.notes?.trim() ? await defaultUpdatePost(name, assetName, opts.notes.trim(), changelog) : null
  const repo = await gitRoot(scriptPath)

  const request: PushRequest = {
    scriptPath,
    assetId: found?.mapping.assetId ?? null,
    assetName,
    version,
    changelog,
    git: Boolean(repo) && (opts.git ?? cfg.git[name] ?? cfg.gitDefault),
    update,
    replace: Boolean(opts.replace),
    open
  }
  const { problems, warnings } = planProblems({
    version,
    hasAsset: Boolean(found),
    createAsset: opts.createAsset?.trim() || null,
    linkedAlready: Boolean(cfg.mappings[name]),
    portalVersions: versions.map((v) => v.version),
    replace: Boolean(opts.replace),
    openVersions: openVersions.map((v) => v.version),
    openAssetId: open?.assetId ?? null,
    assetId: found?.mapping.assetId ?? null,
    notes: opts.notes?.trim() || null,
    post: update
  })
  return {
    request,
    script: name,
    asset: found ? found.how : opts.createAsset?.trim() ? 'new' : 'none',
    localVersion,
    portalVersions: versions.map((v) => ({ id: v.id, version: v.version, state: v.state })),
    problems,
    warnings
  }
}

/** Runs a plan, then frees the slots of versions the portal refused before, which it deletes only once another one is there. */
export async function runPlan(plan: PushPlan, emit: (p: PushProgress) => void, cancelled: () => boolean): Promise<void> {
  if (plan.problems.length) throw new Error(plan.problems.join(' '))
  await push(plan.request, emit, cancelled)
  const assetId = getConfig().mappings[plan.script]?.assetId ?? plan.request.assetId
  if (assetId === null) return
  for (const v of plan.portalVersions.filter((x) => x.state === 'invalid')) await deleteVersion(assetId, v.id).catch(() => undefined)
}
