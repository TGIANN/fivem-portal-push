import { randomUUID } from 'crypto'
import { basename, isAbsolute } from 'path'
import type { AssetMapping, PushProgress } from '../../shared/types'
import { isBetaVersion, versionFormat } from '../../shared/version'
import { betaTag } from '../../shared/tags'
import { busy, checkScript } from '../busy'
import { runChecks } from '../checks'
import { splitsEnhanced } from '../enhanced'
import { scriptHistory } from '../history'
import { log } from '../log'
import { defaultUpdatePost, findAsset, planPush, runPlan, type PlanOptions, type PushPlan } from '../plan'
import { assetDetail, listAssets, upgradeVersion } from '../portal'
import { AfterLiveError, pushOpenOnly } from '../push'
import { scanScripts } from '../scripts'
import { serverBusy } from '../servers'
import { getConfig, updateConfig } from '../store'
import { postUpdate, tebexPackages } from '../updates'
import type { LinkPatch, McpBackend } from './tools'

interface Job {
  id: string
  kind: 'push' | 'open source copy'
  script: string
  version: string | null
  /** live with problems: the version is live, but a step after it (open source copy, update post, git) failed. */
  status: 'running' | 'live' | 'live with problems' | 'failed'
  startedAt: string
  endedAt: string | null
  /** Step changes, without the upload percentages. */
  steps: string[]
  error: string | null
}

const jobs: Job[] = []

async function resolveScript(script: string): Promise<string> {
  if (isAbsolute(script)) return checkScript(script)
  const found = (await scanScripts(getConfig().roots)).filter((s) => s.name === script)
  if (!found.length) throw new Error(`No script named ${script} in your folders. list_scripts shows them.`)
  if (found.length > 1) throw new Error(`${found.length} scripts are named ${script}: give the full path, one of ${found.map((s) => s.path).join(', ')}`)
  return checkScript(found[0].path)
}

function links(name: string): Record<string, unknown> {
  const cfg = getConfig()
  return {
    asset: cfg.mappings[name] ?? null,
    openSourceAsset: cfg.openMappings[name] ?? null,
    tebexPackage: cfg.packages[name] ?? null,
    role: cfg.roles[name] === undefined ? { default: cfg.update.roleId } : cfg.roles[name],
    /** Commit and push to GitHub after an upload. */
    gitPush: cfg.git[name] ?? cfg.gitDefault,
    lastPush: cfg.lastPush[name] ?? null,
    /** Saved tags; Beta is added in listScripts from the version. */
    tags: cfg.tags.filter((t) => cfg.scriptTags[name]?.includes(t.id)).map((t) => t.name)
  }
}

function showPlan(plan: PushPlan): Record<string, unknown> {
  const r = plan.request
  return {
    script: plan.script,
    path: r.scriptPath,
    asset: plan.asset === 'new' ? { create: r.assetName } : plan.asset === 'none' ? null : { id: r.assetId, name: r.assetName, found: plan.asset },
    localVersion: plan.localVersion,
    portalVersions: plan.portalVersions,
    version: r.version,
    replace: r.replace,
    changelog: r.changelog,
    openSourceCopy: r.open,
    /** The zip holds a copy for Legacy and one for Enhanced. */
    enhancedApart: splitsEnhanced(r.scriptPath),
    git: r.git,
    updatePost: r.update && {
      updateApi: r.update.api,
      siteAnnounces: r.update.apiAnnounce,
      discord: r.update.discord,
      tebexPackage: r.update.package,
      roleId: r.update.roleId,
      notes: r.update.notes
    },
    problems: plan.problems,
    warnings: plan.warnings,
    ready: plan.problems.length === 0
  }
}

function startJob(kind: Job['kind'], script: string, version: string | null, run: (emit: (p: PushProgress) => void, job: Job) => Promise<void>, onChange: () => void): Job {
  const job: Job = { id: randomUUID().slice(0, 8), kind, script, version, status: 'running', startedAt: new Date().toISOString(), endedAt: null, steps: [], error: null }
  jobs.unshift(job)
  jobs.splice(20)
  const emit = (p: PushProgress): void => {
    if (p.status === 'running' && p.progress !== undefined) return
    const line = `${p.step} ${p.status}${p.message ? ': ' + p.message : ''}`
    job.steps.push(line)
    log('mcp', `${script} ${line}`)
  }
  run(emit, job)
    .then(() => (job.status = 'live'))
    .catch((e) => {
      job.status = e instanceof AfterLiveError ? 'live with problems' : 'failed'
      job.error = e instanceof Error ? e.message : String(e)
    })
    .finally(() => {
      job.endedAt = new Date().toISOString()
      busy.pushing = false
      onChange()
    })
  return job
}

/** Takes the upload lock before any await, so two calls can not both start. */
function lock(): void {
  if (busy.pushing) throw new Error('A push or encryption is already running in the app. push_status shows a push started here.')
  if (serverBusy()) throw new Error('A server update is running. Try again when it ends.')
  busy.pushing = true
  busy.cancelPush = false
}

export function appBackend(onChange: () => void): McpBackend {
  return {
    async listScripts() {
      const scripts = await scanScripts(getConfig().roots)
      return scripts.map((s) => {
        const l = links(s.name)
        return { name: s.name, path: s.path, version: s.version, repo: s.gitRoot ? (s.dirty ? 'uncommitted changes' : 'clean') : 'not in git', ...l, tags: s.version && isBetaVersion(s.version) ? [betaTag.name, ...(l.tags as string[])] : l.tags }
      })
    },

    async scriptDetails(script) {
      const path = await resolveScript(script)
      const name = basename(path)
      const checks = await runChecks(path)
      const plan = await planPush(path).then(showPlan, (e: unknown) => ({ error: e instanceof Error ? e.message : String(e) }))
      return {
        name,
        path,
        ...links(name),
        checks: {
          blockingSecrets: checks.secrets.filter((s) => s.sure && !s.allowed).map((s) => `${s.kind} in ${s.file}:${s.line}`),
          otherFindings: checks.secrets.filter((s) => !s.sure || s.allowed).length,
          manifest: checks.manifest
        },
        history: scriptHistory(name).slice(0, 5),
        plan
      }
    },

    findAssets: async (search) => (await listAssets(search)).map((a) => ({ id: a.id, name: a.name })),

    async asset(assetId) {
      const d = await assetDetail(assetId)
      return {
        id: d.id,
        name: d.name,
        state: d.state,
        versions: (d.versions ?? []).map((v) => ({
          id: v.id,
          version: v.version,
          state: v.state,
          releaseCandidate: v.is_release_candidate,
          createdAt: v.created_at,
          games: v.supported_games,
          canUpgrade: v.can_upgrade,
          upgradePending: v.upgrade_pending,
          errors: v.errors && Object.keys(v.errors).length ? v.errors : undefined
        }))
      }
    },

    async link(script, patch: LinkPatch) {
      const name = basename(await resolveScript(script))
      const mapping = async (id: number): Promise<AssetMapping> => ({ assetId: id, assetName: (await assetDetail(id)).name })
      const pick = (id: number | null | undefined): Promise<AssetMapping | null | undefined> => (id === undefined || id === null ? Promise.resolve(id) : mapping(id))
      const asset = await pick(patch.assetId)
      const open = await pick(patch.openSourceAssetId)
      // The escrow asset may be found by its name only, without a link.
      const escrowId = asset === undefined ? (await findAsset(name))?.mapping.assetId : asset?.assetId
      const openId = open === undefined ? getConfig().openMappings[name]?.assetId : open?.assetId
      if (escrowId !== undefined && escrowId === openId) throw new Error('The open source copy needs its own asset, not the escrow one.')
      let tagIds: string[] | undefined
      if (patch.tags) {
        const all = getConfig().tags
        const unknown = patch.tags.filter((n) => !all.some((t) => t.name.toLowerCase() === n.toLowerCase()))
        if (unknown.length) throw new Error(`No tag named ${unknown.join(', ')}. Tags: ${all.map((t) => t.name).join(', ')}.`)
        tagIds = all.filter((t) => patch.tags!.some((n) => n.toLowerCase() === t.name.toLowerCase())).map((t) => t.id)
      }
      let pkg = undefined
      if (patch.tebexPackageId) {
        pkg = (await tebexPackages(true)).find((p) => p.id === patch.tebexPackageId)
        if (!pkg) throw new Error(`No Tebex package ${patch.tebexPackageId} in the store set in Settings.`)
      }
      updateConfig((cfg) => {
        if (asset) cfg.mappings[name] = asset
        else if (asset === null) delete cfg.mappings[name]
        if (open) cfg.openMappings[name] = open
        else if (open === null) delete cfg.openMappings[name]
        if (pkg) cfg.packages[name] = pkg
        else if (patch.tebexPackageId === null) delete cfg.packages[name]
        if (patch.roleId !== undefined) cfg.roles[name] = patch.roleId
        if (tagIds) {
          if (tagIds.length) cfg.scriptTags[name] = tagIds
          else delete cfg.scriptTags[name]
        }
      })
      log('mcp', `link ${name} ${JSON.stringify(patch)}`)
      onChange()
      return { script: name, ...links(name) }
    },

    async tebexPackages(search) {
      const all = await tebexPackages(true)
      const q = search?.trim().toLowerCase()
      return q ? all.filter((p) => p.name.toLowerCase().includes(q)) : all
    },

    planPush: async (script, opts: PlanOptions) => showPlan(await planPush(await resolveScript(script), opts)),

    async startPush(script, opts: PlanOptions) {
      const path = await resolveScript(script)
      lock()
      let plan: PushPlan
      try {
        plan = await planPush(path, opts)
        if (plan.problems.length) throw new Error(plan.problems.join(' '))
      } catch (e) {
        busy.pushing = false
        throw e
      }
      log('mcp', `push ${plan.script} ${plan.request.version} -> ${plan.request.assetId ?? `new "${plan.request.assetName}"`}`)
      const job = startJob('push', plan.script, plan.request.version, (emit) => runPlan(plan, emit, () => busy.cancelPush), onChange)
      return { jobId: job.id, status: job.status, plan: showPlan(plan) }
    },

    pushStatus(jobId) {
      const job = jobId ? jobs.find((j) => j.id === jobId) : jobs[0]
      if (!job) throw new Error(jobId ? `No push job ${jobId}.` : 'No push was started here since the app opened.')
      return job
    },

    cancelPush() {
      const job = jobs.find((j) => j.status === 'running')
      if (!job) return 'No push started here is running. A push started in the window is cancelled there.'
      if (job.kind !== 'push') return 'An open source copy can not be cancelled; it ends on its own.'
      busy.cancelPush = true
      return `Cancel asked for job ${job.id}; the push stops before its upload finishes.`
    },

    async pushOpenSource(script) {
      const path = await resolveScript(script)
      const name = basename(path)
      const open = getConfig().openMappings[name]
      if (!open) throw new Error('No open source asset is linked: link one with link_script.')
      const escrow = await findAsset(name)
      if (escrow && escrow.mapping.assetId === open.assetId) throw new Error('The open source copy needs its own asset, not the escrow one.')
      lock()
      const job = startJob(
        'open source copy',
        name,
        null,
        async (emit, j) => {
          j.version = await pushOpenOnly({ scriptPath: path, assetId: escrow?.mapping.assetId ?? null, open }, emit)
        },
        onChange
      )
      return { jobId: job.id, status: job.status }
    },

    async postUpdate(script, notes, version) {
      const name = basename(await resolveScript(script))
      const v = version?.trim() || getConfig().lastPush[name]?.version
      if (!v) throw new Error('This script was never pushed from the app: give the version.')
      if (!versionFormat.test(v)) throw new Error(`${v} is not a valid version (like 1.2.3 or 1.2.3-b1).`)
      // A push with notes posts by itself; a post now could go out twice.
      if (busy.pushing) throw new Error('A push is running. Its own update post goes out when it is live; check push_status first.')
      const assetName = getConfig().mappings[name]?.assetName ?? name
      const post = await defaultUpdatePost(name, assetName, notes.trim(), '')
      if (!post) throw new Error('Settings switches every update target off.')
      log('mcp', `update post ${name} ${v} api=${post.api} discord=${post.discord}`)
      return postUpdate(post, name, v, isBetaVersion(v), () => undefined)
    },

    async upgrade(assetId, versionId) {
      const versions = (await assetDetail(assetId)).versions ?? []
      const target = versionId ? versions.find((v) => v.id === versionId) : [...versions].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).find((v) => v.can_upgrade)
      if (!target) throw new Error(versionId ? `Asset ${assetId} has no version ${versionId}.` : 'No version of this asset can be upgraded for Enhanced.')
      log('mcp', `upgrade ${assetId}/${target.id} ${target.version}`)
      await upgradeVersion(assetId, target.id)
      const after = ((await assetDetail(assetId)).versions ?? []).find((v) => v.id === target.id)
      return { versionId: target.id, version: target.version, games: after?.supported_games, upgradePending: after?.upgrade_pending, state: after?.state }
    }
  }
}
