import { appendFileSync, readFileSync } from 'fs'
import { basename, resolve } from 'path'
import { formatChanges } from '../shared/changes'
import type { AssetMapping, TebexPackage, UpdatePost } from '../shared/types'
import { bumpVersion, compareVersions, latestVersion } from '../shared/version'
import { browserLogin } from './browserLogin'
import { changedFiles, gitRoot } from './git'
import { compileRules, ignoreRules, isExcluded } from './ignore'
import { log } from './log'
import { readManifestVersion } from './manifest'
import { assetDetail, AuthError, checkAuth, deleteVersion, listAssets, login } from './portal'
import { push, pushOpenOnly } from './push'
import { getConfig } from './store'
import { tebexPackages } from './updates'

/**
 * `--batch <jobs.json>`: pushes many scripts one after another without a window, with the choices the Push page
 * starts with (next version, changed files as the changelog, open source copy when linked, the default update post,
 * the git commit and push setting). Results go to `<jobs.json>.results.jsonl`, one line per script.
 */
interface BatchJob {
  /** Script folder. */
  script: string
  /** Notes of the update post. No post without them. */
  notes?: string
  /** Create the portal asset, named after the folder, when the script has none. */
  create?: boolean
  /** Folder name of a job that must succeed first, such as the assets a script depends on. */
  needs?: string
  /** Only the open source copy of the manifest version, as Retry on the Push page does. */
  openOnly?: boolean
}

const normalize = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '')

async function findAsset(name: string): Promise<AssetMapping | null> {
  const linked = getConfig().mappings[name]
  if (linked) return linked
  const match = (await listAssets(name)).find((a) => normalize(a.name) === normalize(name))
  return match ? { assetId: match.id, assetName: match.name } : null
}

async function changelog(scriptPath: string, manifestChanged: boolean): Promise<string> {
  const repo = await gitRoot(scriptPath)
  if (!repo) return ''
  const since = getConfig().lastPush[basename(scriptPath)]?.commit ?? null
  const files = await changedFiles(repo, scriptPath, since).catch(() => changedFiles(repo, scriptPath, null))
  const match = compileRules(ignoreRules(scriptPath))
  return formatChanges(files.filter((f) => !isExcluded(match, f.file)), manifestChanged, getConfig().buildDirs)
}

async function updatePost(name: string, assetName: string, notes: string, changed: string): Promise<UpdatePost | null> {
  const { update, roles, packages, secrets } = getConfig()
  const api = Boolean(update.apiUrl && secrets.apiKey) && update.apiDefault
  const apiAnnounce = api && update.apiAnnounces
  const discordReady = update.discordMode === 'bot' ? secrets.botToken && Boolean(update.discordChannel) : secrets.webhookUrl
  const discord = !apiAnnounce && discordReady && update.discordDefault
  if (!api && !discord) return null
  let pkg: TebexPackage | null = packages[name] ?? null
  if (!pkg && update.tebexToken.trim()) {
    const names = [name, assetName].map(normalize)
    pkg = (await tebexPackages()).find((p) => names.includes(normalize(p.name))) ?? null
  }
  const role = roles[name] === undefined ? update.roleId : roles[name]
  const roleId = role && /^\d{5,25}$/.test(role) ? role : null
  return { api, apiAnnounce, discord, package: pkg, roleId, notes, changedFiles: changed, images: [] }
}

export async function runBatch(file: string): Promise<void> {
  const jobs = JSON.parse(readFileSync(file, 'utf8')) as BatchJob[]
  const out = `${file}.results.jsonl`
  const report = (entry: Record<string, unknown>): void => {
    appendFileSync(out, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n')
    log('batch', JSON.stringify(entry))
  }

  let auth = await checkAuth()
  // The portal cookies end with the app: log in again the way the app does, silently first, then through the browser extension.
  if (!auth.ok && (await login(null, false))) auth = await checkAuth()
  if (!auth.ok && (await browserLogin(() => log('batch', 'browser session received')))) auth = await checkAuth()
  if (!auth.ok) {
    report({ error: `Not logged in to the portal: ${auth.reason}. Log in from the app, then run the batch again.` })
    return
  }

  const failed = new Set<string>()
  for (const job of jobs) {
    const scriptPath = resolve(job.script)
    const name = basename(scriptPath)
    if (job.needs && failed.has(job.needs)) {
      failed.add(name)
      report({ script: name, skipped: `${job.needs} did not go live.` })
      continue
    }
    try {
      if (job.openOnly) {
        const open = getConfig().openMappings[name]
        if (!open) throw new Error('No open source asset linked.')
        const version = await pushOpenOnly({ scriptPath, assetId: getConfig().mappings[name]?.assetId ?? null, open }, () => undefined)
        report({ script: name, ok: true, version, asset: open.assetName })
        continue
      }
      const found = await findAsset(name)
      if (!found && !job.create) {
        failed.add(name)
        report({ script: name, skipped: 'No portal asset linked or named like the folder.' })
        continue
      }
      const local = await readManifestVersion(scriptPath)
      const versions = found ? ((await assetDetail(found.assetId)).versions ?? []) : []
      const portal = versions.map((v) => v.version)
      const portalLatest = latestVersion(portal)
      const base = latestVersion([local, portalLatest].filter((v): v is string => Boolean(v))) ?? '1.0.0'
      const version = local && !portal.includes(local) && (!portalLatest || compareVersions(local, portalLatest) > 0) ? local : bumpVersion(base, 'patch')
      const changed = await changelog(scriptPath, version !== local)
      const assetName = found?.assetName ?? name
      await push(
        {
          scriptPath,
          assetId: found?.assetId ?? null,
          assetName,
          version,
          changelog: changed,
          git: getConfig().git[name] ?? getConfig().gitDefault,
          update: job.notes ? await updatePost(name, assetName, job.notes, changed) : null,
          replace: false,
          open: getConfig().openMappings[name] ?? null
        },
        (p) => {
          if (p.status !== 'running' || p.progress === undefined) log('batch', `${name} ${p.step} ${p.status}${p.message ? ': ' + p.message : ''}`)
        },
        () => false
      )
      // A version the portal refused holds one of the five slots; the portal deletes it only once another one is there.
      for (const v of versions.filter((x) => x.state === 'invalid')) await deleteVersion(found!.assetId, v.id).catch(() => undefined)
      report({ script: name, ok: true, version, asset: assetName, created: !found })
    } catch (e) {
      failed.add(name)
      report({ script: name, error: e instanceof Error ? e.message : String(e) })
      // A lost login fails every script after it the same way.
      if (e instanceof AuthError) return
    }
  }
}
