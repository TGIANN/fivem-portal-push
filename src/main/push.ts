import { rm } from 'fs/promises'
import { basename } from 'path'
import type { AssetMapping, OpenPushRequest, PushProgress, PushRequest, PushStepId } from '../shared/types'
import { isBetaVersion } from '../shared/version'
import { runChecks } from './checks'
import { behindUpstream, commitAndPush, gitRoot, headCommit } from './git'
import { addHistory } from './history'
import { openSourceManifest, readManifestVersion, writeManifestVersion } from './manifest'
import { assetDetail, deleteVersion } from './portal'
import { updateConfig } from './store'
import { postUpdate } from './updates'
import { uploadZip, waitUntilActive } from './upload'
import { zipResource } from './zip'

/** A step after the version went live failed; the step shows its own error. */
export class AfterLiveError extends Error {}
class PushCancelled extends Error {}
const processTimeout = 5 * 60 * 1000

export async function push(req: PushRequest, emit: (p: PushProgress) => void, cancelled: () => boolean): Promise<void> {
  const name = basename(req.scriptPath)
  const startedAt = Date.now()
  const stopIfCancelled = (): void => {
    if (cancelled()) throw new PushCancelled('Push cancelled.')
  }
  let current: PushStepId = 'manifest'
  const step = (id: PushStepId, status: PushProgress['status'], message?: string, progress?: number): void => {
    current = id
    emit({ step: id, status, message, progress })
  }

  let zipPath: string | null = null
  let before: string | null = null
  let zipInfo = { files: 0, size: 0 }
  // null until the portal makes the new asset, when the push creates one.
  let assetId: number | null = req.assetId
  // What a cancel has to clean up or report.
  let partialUpload: number | null = null
  let deletedVersion: string | null = null
  // Uploaded but maybe still processing: the version may yet go live, so its manifest number stays.
  let uploaded = false
  let live = false
  let wasCancelled = false
  let outcomeMessage: string | null = null
  try {
    // First, so a blocked push leaves the script untouched.
    step('zip', 'running', 'Checking for secrets')
    const blocked = (await runChecks(req.scriptPath, Boolean(req.open))).secrets.filter((s) => s.sure && !s.allowed)
    if (blocked.length) throw new Error(`${blocked[0].kind} in ${blocked[0].file}, line ${blocked[0].line}. Remove it or allow it under Before upload.`)

    const gitRepo = req.git ? await gitRoot(req.scriptPath) : null
    if (gitRepo) {
      step('zip', 'running', 'Checking the repo is up to date')
      const behind = await behindUpstream(gitRepo)
      if (behind) throw new Error(`The repo is ${behind} ${behind === 1 ? 'commit' : 'commits'} behind its remote. Pull first, so the portal gets the same code as the remote.`)
    }

    step('manifest', 'running')
    before = await readManifestVersion(req.scriptPath)
    if (before !== req.version) {
      await writeManifestVersion(req.scriptPath, req.version)
      step('manifest', 'done', `${before ?? 'none'} → ${req.version}`)
    } else {
      step('manifest', 'done', `${req.version} (unchanged)`)
    }

    stopIfCancelled()
    step('zip', 'running')
    const zip = await zipResource(req.scriptPath)
    zipPath = zip.path
    zipInfo = { files: zip.files, size: zip.size }
    step('zip', 'done', `${zip.files} files${zip.extras ? ` with ${zip.extras} extra ${zip.extras === 1 ? 'item' : 'items'}` : ''}${zip.split ? ', Legacy and Enhanced apart' : ''}, ${(zip.size / 1024 / 1024).toFixed(2)} MB`)

    stopIfCancelled()
    step('versions', 'running')
    if (assetId === null) {
      step('versions', 'done', `New asset ${req.assetName}`)
    } else {
      const detail = await assetDetail(assetId)
      const versions = detail.versions ?? []
      const existing = versions.find((v) => v.version === req.version)
      if (existing && !req.replace) {
        throw new Error(`Version ${req.version} already exists on the portal for ${detail.name}`)
      }
      if (existing) {
        await deleteVersion(assetId, existing.id)
        deletedVersion = existing.version
        step('versions', 'done', `Deleted ${existing.version} to replace it`)
      } else if (versions.length >= 5) {
        const oldest = [...versions].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))[0]
        await deleteVersion(assetId, oldest.id)
        deletedVersion = oldest.version
        step('versions', 'done', `Deleted oldest version ${oldest.version}`)
      } else {
        step('versions', 'done', `${versions.length}/5 slots used`)
      }
    }

    stopIfCancelled()
    step('upload', 'running', assetId === null ? `Creating ${req.assetName}` : undefined, 0)
    const beta = isBetaVersion(req.version)
    const upload = await uploadZip(
      assetId ?? { create: req.assetName },
      { path: zip.path, size: zip.size, name: `${name}.zip` },
      { version: req.version, changelog: req.changelog.trim() || `Version ${req.version}`, beta },
      {
        started: (versionId, id) => {
          partialUpload = versionId
          // Linked as soon as the portal makes it, so a failed or cancelled push never creates it twice.
          if (assetId === null) updateConfig((cfg) => (cfg.mappings[name] = { assetId: id, assetName: req.assetName }))
          assetId = id
        },
        progress: (done, total) => step('upload', 'running', `Chunk ${done}/${total}`, done / total),
        stop: stopIfCancelled
      }
    )
    partialUpload = null
    uploaded = true
    step('upload', 'done', beta ? 'Uploaded as release candidate' : 'Uploaded', 1)

    step('process', 'running', 'Waiting for portal')
    await waitUntilActive(upload.assetId, upload.versionId, processTimeout, (state) => step('process', 'running', `State: ${state}`))
    step('process', 'done', 'Active on portal')
    live = true

    const repo = await gitRoot(req.scriptPath)
    const head = repo ? await headCommit(repo) : null
    updateConfig((cfg) => {
      cfg.mappings[name] = { assetId: upload.assetId, assetName: req.assetName }
      cfg.lastPush[name] = { version: req.version, commit: head, at: new Date().toISOString() }
      if (req.update?.package) cfg.packages[name] = req.update.package
      // The tag is the script's own: writing it to the default made the next
      // script without a tag of its own ping this script's buyers.
      if (req.update?.discord || req.update?.apiAnnounce) cfg.roles[name] = req.update.roleId
      if (!repo) return
      if (req.git === cfg.gitDefault) delete cfg.git[name]
      else cfg.git[name] = req.git
    })

    // A failed open source copy or update post must not stop the steps after it: the portal version is already live.
    let openError: string | null = null
    if (req.open) {
      try {
        await pushOpenCopy(req.scriptPath, req.open, req.version, req.changelog, beta, step)
      } catch (e) {
        openError = e instanceof Error ? e.message : String(e)
      }
    } else {
      step('open', 'skipped')
    }

    let updateError: string | null = null
    if (req.update && (req.update.api || req.update.discord)) {
      step('update', 'running')
      try {
        step('update', 'done', await postUpdate(req.update, name, req.version, beta, (m) => step('update', 'running', m)))
      } catch (e) {
        updateError = e instanceof Error ? e.message : String(e)
        step('update', 'error', updateError)
      }
    } else {
      step('update', 'skipped')
    }

    if (req.git && repo) {
      step('git', 'running')
      const commit = await commitAndPush(repo, req.scriptPath, `${name} ${req.version}`, req.changelog, (m) => step('git', 'running', m))
      updateConfig((cfg) => {
        cfg.lastPush[name].commit = commit
      })
      step('git', 'done', 'Pushed')
    } else {
      step('git', 'skipped')
    }

    const after = [openError && `the open source copy failed: ${openError}`, updateError && `the update post failed: ${updateError}`].filter(Boolean)
    if (after.length) throw new AfterLiveError(`The version is live on the portal, but ${after.join(' And ')}`)
  } catch (e) {
    wasCancelled = e instanceof PushCancelled
    // Cancelled or failed, the same clean-up: a half-made version left on the portal holds a slot, so the next
    // try would delete one more good version, and a manifest left bumped makes every retry a new version number.
    const notes = [wasCancelled ? 'Push cancelled.' : e instanceof Error ? e.message : String(e)]
    if (partialUpload !== null && assetId !== null) {
      await deleteVersion(assetId, partialUpload).catch(() => notes.push('The unfinished upload could not be removed, so delete it on the portal.'))
    }
    if (!uploaded && before !== null && before !== req.version) await writeManifestVersion(req.scriptPath, before)
    if (deletedVersion && !live) notes.push(`${deletedVersion} was already deleted from the portal.`)
    outcomeMessage = notes.join(' ')
    if (wasCancelled) {
      step(current, 'error', outcomeMessage)
      throw new PushCancelled(outcomeMessage)
    }
    // Those steps already show their own error.
    if (!(e instanceof AfterLiveError)) step(current, 'error', outcomeMessage)
    // Keep the error's class (an AuthError asks the window to log in again), with the clean-up notes added.
    if (e instanceof Error) e.message = outcomeMessage
    throw e
  } finally {
    if (zipPath) await rm(zipPath, { force: true })
    addHistory(name, {
      at: new Date(startedAt).toISOString(),
      version: req.version,
      assetName: req.assetName,
      ...zipInfo,
      seconds: Math.round((Date.now() - startedAt) / 1000),
      replaced: req.replace,
      outcome: live ? 'live' : wasCancelled ? 'cancelled' : 'failed',
      message: outcomeMessage
    })
  }
}

/**
 * Uploads the same files to the open source asset, with an fxmanifest.lua in the zip that leaves every Lua file
 * unencrypted.
 */
async function pushOpenCopy(
  scriptPath: string,
  open: AssetMapping | { create: string },
  version: string,
  changelog: string,
  beta: boolean,
  step: (id: PushStepId, status: PushProgress['status'], message?: string, progress?: number) => void
): Promise<void> {
  const name = basename(scriptPath)
  let assetId: number | null = 'create' in open ? null : open.assetId
  const assetName = 'create' in open ? open.create : open.assetName
  let partialUpload: number | null = null
  let zipPath: string | null = null
  try {
    step('open', 'running', 'Zipping')
    const zip = await zipResource(scriptPath, openSourceManifest)
    zipPath = zip.path

    if (assetId !== null) {
      const versions = (await assetDetail(assetId)).versions ?? []
      // A copy of this number can only be left from an earlier try, and the escrow version is the one that counts now.
      const old = versions.find((v) => v.version === version) ?? (versions.length >= 5 ? [...versions].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))[0] : null)
      if (old) await deleteVersion(assetId, old.id)
    }

    step('open', 'running', assetId === null ? `Creating ${assetName}` : 'Uploading', 0)
    const upload = await uploadZip(
      assetId ?? { create: assetName },
      { path: zip.path, size: zip.size, name: `${name}.zip` },
      { version, changelog: changelog.trim() || `Version ${version}`, beta },
      {
        started: (versionId, id) => {
          partialUpload = versionId
          if (assetId === null) updateConfig((cfg) => (cfg.openMappings[name] = { assetId: id, assetName }))
          assetId = id
        },
        progress: (done, total) => step('open', 'running', `Chunk ${done}/${total}`, done / total),
        stop: () => undefined
      }
    )
    partialUpload = null
    step('open', 'running', 'Waiting for portal')
    await waitUntilActive(upload.assetId, upload.versionId, processTimeout, (state) => step('open', 'running', `State: ${state}`))
    step('open', 'done', `Live on ${assetName}`)
  } catch (e) {
    if (partialUpload !== null && assetId !== null) await deleteVersion(assetId, partialUpload).catch(() => undefined)
    step('open', 'error', e instanceof Error ? e.message : String(e))
    throw e
  } finally {
    if (zipPath) await rm(zipPath, { force: true })
  }
}

/**
 * Only the open source copy, of the version fxmanifest.lua has now: to retry a failed copy or to start one for a
 * script whose escrow version is already live. The changelog is the escrow version's, when it has the same number.
 */
export async function pushOpenOnly(req: OpenPushRequest, emit: (p: PushProgress) => void): Promise<string> {
  // The same gate as a full push: the copy goes out with every file readable.
  const blocked = (await runChecks(req.scriptPath, true)).secrets.filter((s) => s.sure && !s.allowed)
  if (blocked.length) throw new Error(`${blocked[0].kind} in ${blocked[0].file}, line ${blocked[0].line}. Remove it or allow it under Before upload.`)
  const version = await readManifestVersion(req.scriptPath)
  if (!version) throw new Error('fxmanifest.lua has no version to push.')
  const escrow = req.assetId === null ? null : (await assetDetail(req.assetId)).versions.find((v) => v.version === version)
  await pushOpenCopy(req.scriptPath, req.open, version, escrow?.changelog ?? '', isBetaVersion(version), (step, status, message, progress) => emit({ step, status, message, progress }))
  return version
}
