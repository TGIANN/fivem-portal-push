import { appendFileSync, readFileSync } from 'fs'
import { basename, resolve } from 'path'
import { browserLogin } from './browserLogin'
import { log } from './log'
import { planPush, runPlan } from './plan'
import { AuthError, checkAuth, login } from './portal'
import { pushOpenOnly } from './push'
import { getConfig } from './store'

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
      const first = await planPush(scriptPath, { notes: job.notes })
      // `create` only makes an asset the script does not have yet, so a job file can run again.
      const plan = first.asset === 'none' && job.create ? await planPush(scriptPath, { notes: job.notes, createAsset: name }) : first
      if (plan.asset === 'none') {
        failed.add(name)
        report({ script: name, skipped: plan.problems.join(' ') })
        continue
      }
      for (const w of plan.warnings) log('batch', `${name}: ${w}`)
      await runPlan(
        plan,
        (p) => {
          if (p.status !== 'running' || p.progress === undefined) log('batch', `${name} ${p.step} ${p.status}${p.message ? ': ' + p.message : ''}`)
        },
        () => false
      )
      report({ script: name, ok: true, version: plan.request.version, asset: plan.request.assetName, created: plan.asset === 'new' })
    } catch (e) {
      failed.add(name)
      report({ script: name, error: e instanceof Error ? e.message : String(e) })
      // A lost login fails every script after it the same way.
      if (e instanceof AuthError) return
    }
  }
}
