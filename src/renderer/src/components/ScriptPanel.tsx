import { faArrowUpFromBracket, faDownload, faPlus, faRotate, faXmark } from '@fortawesome/free-solid-svg-icons'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppConfig, AuthState, PushProgress, PushStepId, ScriptInfo, UpdatePost, ZipCopy } from '../../../shared/types'
import { ruleText } from '../../../shared/rules'
import { compareVersions, isBetaVersion, latestVersion, pickVersion, suggestVersion, versionFormat } from '../../../shared/version'
import { formatChanges, useAssetLink, useChecks, useDownloadProgress, useGitChanges, useZipTree } from '@/hooks'
import { errorMessage } from '@/lib'
import AssetPicker from './AssetPicker'
import BundleSection from './BundleSection'
import ChecksSection from './ChecksSection'
import OpenSourceSection, { NameDialog } from './OpenSourceSection'
import PushHistory from './PushHistory'
import PortalVersions from './PortalVersions'
import PushSteps from './PushSteps'
import Toolbar from './Toolbar'
import UpdateSection, { newUpdateDraft, updateTargets, usableTag, type UpdateDraft } from './UpdateSection'
import VersionEditor from './VersionEditor'
import ZipSection from './ZipSection'
import { Button } from './ui/button'
import { CopyButton } from './ui/copy-button'
import { Group, Row, Tag } from './ui/group'
import { Switch } from './ui/switch'
import { ScriptTagPicker } from './Tags'

interface Props {
  script: ScriptInfo
  config: AppConfig
  auth: AuthState
  account: ReactNode
  onAuthError: (e: unknown) => void
  onPushed: () => Promise<void>
  onConfig: (cfg: AppConfig) => void
}

export default function ScriptPanel({ script, config, auth, account, onAuthError, onPushed, onConfig }: Props) {
  const link = useAssetLink(script, config, auth, onAuthError)
  const git = useGitChanges(script.path)
  // The zip the file list shows; a script with an open source copy can show that one too.
  const hasOpenCopy = Boolean(config.openMappings[script.name])
  const [zipCopy, setZipCopy] = useState<ZipCopy>('escrow')
  const zip = useZipTree(script.path, hasOpenCopy ? zipCopy : 'escrow')
  const checks = useChecks(script.path)
  const reloadChecks = checks.reload
  const [version, setVersion] = useState<string | null>(null)
  const [changelog, setChangelog] = useState<string | null>(null)
  // The version number the user agreed to replace. Typing another number turns it off by itself.
  const [replaceVersion, setReplaceVersion] = useState<string | null>(null)
  const [gitChoice, setUseGit] = useState<boolean | null>(null)
  const useGit = gitChoice ?? config.git[script.name] ?? config.gitDefault ?? false
  const [steps, setSteps] = useState<Partial<Record<PushStepId, PushProgress>> | null>(null)
  // Push only the copy shows its own step instead of the whole push.
  const [copyOnly, setCopyOnly] = useState(false)
  const [pushing, setPushing] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [scrolled, setScrolled] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState<UpdateDraft>(() => newUpdateDraft(config, script.name))
  const openAsset = config.openMappings[script.name] ?? null
  const [openName, setOpenName] = useState<string | null>(null)
  // A new asset is linked as soon as the portal makes it, even when the push fails after that, so it is never made twice.
  const openCreate = openAsset ? null : openName
  // A new asset the next push makes for the script itself, for one that has no portal asset yet (an -assets resource).
  const [newAssetName, setNewAssetName] = useState<string | null>(null)
  const createAsset = link.asset ? null : newAssetName
  const [askingName, setAskingName] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const live = useRef(false)
  const patchDraft = useCallback((patch: Partial<UpdateDraft>) => setDraft((d) => ({ ...d, ...patch })), [])
  const downloads = useDownloadProgress()
  const [saved, setSaved] = useState<{ path?: string; error?: string } | null>(null)
  const latest = pickVersion(link.detail?.versions)

  const portalVersions = useMemo(() => link.detail?.versions?.map((v) => v.version) ?? [], [link.detail])
  const portalLatest = latestVersion(portalVersions)
  const base = latestVersion([script.version, portalLatest].filter((v): v is string => Boolean(v))) ?? '1.0.0'
  const suggestion = suggestVersion(script.version, portalVersions)
  const value = version ?? suggestion
  const replaced = link.detail?.versions?.find((v) => v.version === value) ?? null
  const replacing = replaced !== null && replaceVersion === value
  const gitText = useMemo(() => (git.changes ? formatChanges(git.changes.files, value !== script.version, config.buildDirs) : ''), [git.changes, value, script.version, config.buildDirs])
  // The same version keeps its notes; git would only list what changed since the first upload.
  const notes = changelog ?? (replacing && replaced.changelog ? replaced.changelog : gitText)

  const secretsBlock = checks.checks?.secrets.some((s) => s.sure && !s.allowed) ?? false
  const issue = !value
    ? { error: true, text: 'Enter a version to push.' }
    : !versionFormat.test(value)
      ? { error: true, text: 'Use a version like 1.2.0, or 1.2.0-b1 for a beta.' }
      : secretsBlock
        ? { error: true, text: 'Push is blocked because a key or webhook is in the zip. See Before upload further down.' }
        : replacing
          ? { error: false, text: `${value} is deleted from the portal first, then this folder is uploaded as ${value}. If the upload fails, push again.` }
          : replaced
            ? { error: true, text: `${value} is already on the portal. Turn on Replace, or pick a higher version.` }
            : portalLatest && compareVersions(value, portalLatest) < 0
              ? { error: false, text: `This is lower than the newest portal version, ${portalLatest}.` }
              : null

  useEffect(
    () =>
      window.api.onPushProgress((p) => {
        if (p.step === 'process' && p.status === 'done') live.current = true
        setSteps((s) => ({ ...s, [p.step]: p }))
      }),
    []
  )

  // Zip rules and pushes refresh the tree, and what the checks see depends on it.
  useEffect(() => {
    if (zip.tree) reloadChecks()
  }, [zip.tree, reloadChecks])

  const targets = updateTargets(config, draft, replacing)
  const updatePost = (): UpdatePost | null =>
    targets.api || targets.discord
      ? { api: targets.api, apiAnnounce: targets.siteAnnounces, discord: targets.discord, package: draft.package, roleId: usableTag(config, draft.roleId), notes: draft.notes, changedFiles: notes, images: draft.images.map((i) => i.path) }
      : null
  // A retry after a failed update post uses what was pushed, not the refreshed changelog.
  const pushed = useRef({ version: value, changedFiles: notes })

  const afterLive = async () => {
    setVersion(null)
    setChangelog(null)
    setReplaceVersion(null)
    await Promise.all([onPushed(), link.refresh(), git.reload(), zip.reload()])
  }

  const hasEnhancedStream = zip.tree?.entries.some((e) => e.path === 'stream_enhanced' && !e.excludedBy) ?? false
  const enhancedText = !zip.tree?.split
    ? 'One copy for both games. The portal gives files it does not encrypt, like .ytd and .ytyp, to Legacy and Enhanced alike.'
    : hasEnhancedStream
      ? 'The Legacy download gets stream, the Enhanced download gets stream_enhanced. The folder on disk stays as it is.'
      : 'This script has no stream_enhanced folder. Enhanced buyers get the same files as Legacy, and the portal no longer converts them. Turn this off, or add stream_enhanced first.'

  const bundleBroken = zip.tree?.extras.some((e) => e.error) ?? false
  const openBroken = openAsset !== null && openAsset.assetId === link.asset?.assetId
  const canPush = auth === 'loggedIn' && (link.asset !== null || createAsset !== null) && !issue?.error && !bundleBroken && !openBroken && !pushing
  // Once the upload is finished the version is live, and there is nothing left to cancel.
  const canCancel = pushing && steps?.upload?.status !== 'done'

  const push = async () => {
    if (!canPush) return
    setPushing(true)
    setResult(null)
    setSteps({})
    setCopyOnly(false)
    live.current = false
    pushed.current = { version: value, changedFiles: notes }
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    try {
      await window.api.push({
        scriptPath: script.path,
        assetId: link.asset?.assetId ?? null,
        assetName: link.asset?.assetName ?? createAsset ?? '',
        version: value,
        changelog: notes,
        git: useGit && Boolean(script.gitRoot),
        update: updatePost(),
        replace: replacing,
        open: openCreate ? { create: openCreate } : openAsset
      })
      setOpenName(null)
      setResult({ ok: true, text: `${script.name} ${value} is live on the portal.` })
      setDraft((d) => ({ ...d, notes: '', images: [] }))
      await afterLive()
    } catch (e) {
      setResult({ ok: false, text: errorMessage(e) })
      onAuthError(e)
      if (live.current) await afterLive()
      else link.refresh()
    } finally {
      setPushing(false)
      setCancelling(false)
      // A new asset is linked once the portal makes it, even when a later step fails.
      if (createAsset) {
        const cfg = await window.api.getConfig().catch(() => null)
        const made = cfg?.mappings[script.name]
        if (cfg) onConfig(cfg)
        if (made) {
          link.pick(made)
          setNewAssetName(null)
        }
      }
    }
  }

  const pushCopy = async () => {
    const open = openCreate ? { create: openCreate } : openAsset
    if (!open || pushing) return
    setPushing(true)
    setResult(null)
    setSteps({})
    setCopyOnly(true)
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    try {
      const pushedVersion = await window.api.pushOpen({ scriptPath: script.path, assetId: link.asset?.assetId ?? null, open })
      setResult({ ok: true, text: `The open source copy of ${script.name} ${pushedVersion} is live on the portal.` })
      setOpenName(null)
    } catch (e) {
      setResult({ ok: false, text: errorMessage(e) })
      onAuthError(e)
    } finally {
      // A new asset is linked once the portal makes it, even when a later step fails.
      onConfig(await window.api.getConfig())
      setPushing(false)
    }
  }

  const cancel = () => {
    setCancelling(true)
    window.api.cancelPush()
  }

  const downloadVersion = async (versionId: number) => {
    if (!link.asset) return
    setSaved(null)
    try {
      const path = await window.api.downloadVersion(link.asset.assetId, versionId)
      if (path) setSaved({ path })
    } catch (e) {
      setSaved({ error: errorMessage(e) })
      onAuthError(e)
    }
  }

  const retryUpdate = async () => {
    const base = updatePost()
    if (!base) return
    const post = { ...base, changedFiles: pushed.current.changedFiles }
    setRetrying(true)
    setSteps((s) => ({ ...s, update: { step: 'update', status: 'running' } }))
    try {
      const message = await window.api.postUpdate(script.path, pushed.current.version, post)
      setSteps((s) => ({ ...s, update: { step: 'update', status: 'done', message } }))
      setResult({ ok: true, text: `${script.name} ${pushed.current.version} is live and the update is posted.` })
      setDraft((d) => ({ ...d, notes: '', images: [] }))
    } catch (e) {
      setSteps((s) => ({ ...s, update: { step: 'update', status: 'error', message: errorMessage(e) } }))
    } finally {
      setRetrying(false)
    }
  }

  return (
    <>
      <Toolbar
        leading={<span className={`truncate text-headline font-semibold transition-opacity duration-200 ${scrolled ? 'opacity-100' : 'opacity-0'}`}>{script.name}</span>}
        trailing={
          <>
            {account}
            {canCancel && (
              <Button variant="plain" icon={faXmark} busy={cancelling} onClick={cancel}>
                {cancelling ? 'Cancelling' : 'Cancel'}
              </Button>
            )}
            <Button variant="prominent" icon={faArrowUpFromBracket} busy={pushing} disabled={!canPush} onClick={push}>
              {pushing ? 'Pushing' : `${replacing ? 'Replace' : 'Push'} ${value || ''}`}
            </Button>
          </>
        }
      />
      <div ref={scrollRef} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 40)} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[720px] flex-col gap-7 px-8 pt-6 pb-16">
          <div className="relative">
            <div className="absolute top-1 right-0">
              <PushHistory scriptPath={script.path} scriptName={script.name} />
            </div>
            <h1 className="pr-24 text-title font-bold tracking-[0.01em]">{script.name}</h1>
            <button onClick={() => window.api.openPath(script.path)} className="mt-1 max-w-full cursor-pointer truncate text-left text-footnote text-label-2 hover:text-label" title="Open folder">
              {script.path}
            </button>
            <ScriptTagPicker script={script} config={config} onConfig={onConfig} />
          </div>

          {steps && (
            <Group
              header="Progress"
              aside={
                steps.update?.status === 'error' &&
                !pushing && (
                  <Button variant="plain" size="sm" icon={faRotate} busy={retrying} disabled={!updatePost()} onClick={retryUpdate}>
                    Post update again
                  </Button>
                )
              }
              footer={result && <span className={result.ok ? 'text-accent' : 'text-red'}>{result.text}</span>}
            >
              <PushSteps state={steps} only={copyOnly ? ['open'] : undefined} />
            </Group>
          )}

          <Group
            header="Cfx.re portal"
            aside={
              link.asset ? (
                latest && (
                  <Button variant="plain" size="sm" icon={faDownload} busy={downloads.progress[`version:${latest.id}`]?.status === 'running'} onClick={() => downloadVersion(latest.id)}>
                    Download latest {latest.version}
                  </Button>
                )
              ) : createAsset ? (
                <Button variant="plain" size="sm" icon={faXmark} disabled={pushing} onClick={() => setNewAssetName(null)}>
                  Do not create
                </Button>
              ) : (
                <Button variant="plain" size="sm" icon={faPlus} disabled={auth !== 'loggedIn' || pushing} onClick={() => setAskingName(true)}>
                  New asset
                </Button>
              )
            }
            footer={
              saved?.error ? (
                <span className="text-red">{saved.error}</span>
              ) : saved?.path ? (
                <span>
                  Saved {saved.path.split(/[\\/]/).pop()}.{' '}
                  <button onClick={() => window.api.showDownloaded(saved.path!)} className="cursor-pointer font-medium text-accent hover:underline">
                    Show in folder
                  </button>
                </span>
              ) : (
                'The portal keeps up to 5 versions. When all 5 are used, the oldest one is removed before the new upload.'
              )
            }
          >
            {createAsset ? (
              <Row>
                <span className="text-body">New asset</span>
                <span className="ml-auto flex min-w-0 items-center gap-2">
                  <Tag tone="accent">Created with the next push</Tag>
                  <span className="truncate text-label-2">{createAsset}</span>
                </span>
              </Row>
            ) : (
              <AssetPicker value={link.asset} autoMatched={link.autoMatched} disabled={auth !== 'loggedIn'} onChange={link.pick} onError={onAuthError} />
            )}
            {askingName && (
              <NameDialog
                title="New asset"
                initial={script.name}
                onDone={(name) => {
                  setAskingName(false)
                  if (name) setNewAssetName(name)
                }}
              />
            )}
            {link.asset && (
              <PortalVersions
                detail={link.detail}
                loading={link.loading}
                error={link.error}
                onRetry={link.refresh}
                replacing={replacing ? value : null}
                disabled={pushing}
                onReplace={(v) => {
                  setVersion(v)
                  setReplaceVersion(v)
                  setChangelog(null)
                }}
                downloads={downloads.progress}
                onDownload={downloadVersion}
              />
            )}
          </Group>

          <OpenSourceSection
            asset={openAsset}
            creating={openCreate}
            suggestedName={`${link.asset?.assetName ?? script.name} Open Source`}
            escrowAssetId={link.asset?.assetId ?? null}
            localVersion={script.version}
            disabled={auth !== 'loggedIn' || pushing}
            busy={pushing && copyOnly}
            onPushCopy={pushCopy}
            onPick={async (asset) => onConfig(await window.api.setOpenAsset(script.path, asset))}
            onCreate={setOpenName}
            onError={onAuthError}
          />

          <Group
            header="Version"
            footer={issue ? <span className={issue.error ? 'text-red' : 'text-orange'}>{issue.text}</span> : isBetaVersion(value) ? 'Versions ending in -b1, -b2 and so on are uploaded as a beta (release candidate).' : 'Written to fxmanifest.lua before the upload.'}
          >
            <VersionEditor local={script.version} base={base} value={value} beta={isBetaVersion(value)} invalid={Boolean(issue?.error)} onChange={(v) => {
              setVersion(v)
              setReplaceVersion(null)
            }} />
            {replaced && (
              <Row>
                <span className="text-body">Replace {value} on the portal</span>
                <span className="ml-auto">
                  <Switch checked={replacing} disabled={pushing} onCheckedChange={(on) => setReplaceVersion(on ? value : null)} label={`Replace ${value} on the portal`} />
                </span>
              </Row>
            )}
          </Group>

          <Group
            header="Changelog"
            aside={
              <div className="flex items-center gap-1">
                <CopyButton text={notes} />
                {git.changes && (
                  <Button variant="plain" size="sm" icon={faRotate} onClick={() => git.reload().then((res) => setChangelog(replacing && res ? formatChanges(res.files, value !== script.version, config.buildDirs) : null))}>
                    Fill from git
                  </Button>
                )}
              </div>
            }
            footer={
              git.changes === null
                ? 'This folder is not in a git repository, so write the changes yourself.'
                : git.changes && `${git.changes.files.length} changed files ${git.changes.since ? 'since the last push' : 'not committed yet'}.`
            }
          >
            <textarea
              value={notes}
              onChange={(e) => setChangelog(e.target.value)}
              placeholder="What changed in this version"
              rows={Math.min(14, Math.max(5, notes.split('\n').length + 1))}
              className="block w-full resize-none bg-transparent px-4 py-3 font-mono text-footnote leading-[1.55] outline-none placeholder:font-sans placeholder:text-label-3"
            />
          </Group>

          <ZipSection
            scriptPath={script.path}
            config={config}
            tree={zip.tree}
            error={zip.error}
            copy={hasOpenCopy ? zipCopy : null}
            onCopy={setZipCopy}
            onLocalChange={async (patterns) => {
              await window.api.setLocalIgnore(script.path, patterns)
              await Promise.all([zip.reload(), git.reload()])
            }}
            onGlobalChange={async (patterns) => {
              onConfig(await window.api.setGlobalIgnore(patterns))
              await Promise.all([zip.reload(), git.reload()])
            }}
          />

          <Group header="GTA V Enhanced" footer={zip.tree?.split && !hasEnhancedStream ? <span className="text-orange">{enhancedText}</span> : enhancedText}>
            <Row>
              <span className="text-body">Pack Enhanced separately</span>
              <span className="ml-auto">
                <Switch
                  checked={zip.tree?.split ?? false}
                  disabled={!zip.tree || pushing}
                  onCheckedChange={async (on) => {
                    onConfig(await window.api.setEnhanced(script.path, on))
                    await zip.reload()
                  }}
                  label="Pack Enhanced separately"
                />
              </span>
            </Row>
          </Group>

          <BundleSection
            scriptName={script.name}
            tree={zip.tree}
            onAdd={async (kind) => {
              await window.api.addToBundle(script.path, kind)
              await zip.reload()
            }}
            onChange={async (specs) => {
              await window.api.setBundle(script.path, specs)
              await zip.reload()
            }}
          />

          <ChecksSection
            checks={checks.checks}
            error={checks.error}
            busy={checks.busy}
            onRescan={reloadChecks}
            onAllow={async (id, allowed) => {
              onConfig(await window.api.allowSecret(script.path, id, allowed))
              await reloadChecks()
            }}
            onExclude={async (file) => {
              await window.api.setLocalIgnore(script.path, [...(zip.tree?.rules.filter((r) => r.source === 'local').map(ruleText) ?? []), file])
              await Promise.all([zip.reload(), git.reload()])
            }}
          />

          <UpdateSection scriptName={script.name} scriptPath={script.path} assetName={link.asset?.assetName ?? null} config={config} draft={draft} replacing={replacing} disabled={pushing || retrying} onDraft={patchDraft} onConfig={onConfig} />

          <Group header="GitHub" footer={script.gitRoot ? `Commits only this folder as "${script.name} ${value}" and pushes the current branch.` : 'This folder is not in a git repository.'}>
            <Row>
              <span className="text-body">Commit and push after upload</span>
              <span className="ml-auto">
                <Switch checked={useGit && Boolean(script.gitRoot)} disabled={!script.gitRoot} onCheckedChange={setUseGit} label="Commit and push after upload" />
              </span>
            </Row>
          </Group>
        </div>
      </div>
    </>
  )
}
