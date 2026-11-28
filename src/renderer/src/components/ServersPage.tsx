import { faBoxArchive, faCheck, faCheckDouble, faCircleNotch, faCircleXmark, faFolderPlus, faLink, faMagnifyingGlass, faRotate, faTriangleExclamation, faXmark } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import * as Popover from '@radix-ui/react-popover'
import { Command } from 'cmdk'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import useLocalStorageState from 'use-local-storage-state'
import type { AppConfig, AuthState, GrantChoice, ServerScript, ServerScriptStatus } from '../../../shared/types'
import { useServerProgress, useServers } from '@/hooks'
import { cn, errorMessage, timeAgo } from '@/lib'
import LoginNotice from './LoginNotice'
import { percent } from './PortalVersions'
import Toolbar from './Toolbar'
import { Button } from './ui/button'
import { Group, Row, Tag } from './ui/group'
import { Segmented } from './ui/segmented'
import { Switch } from './ui/switch'
import { Tooltip } from './ui/tooltip'

interface Props {
  config: AppConfig
  auth: AuthState
  account: ReactNode
  waiting: boolean
  onLogin: () => void
  onAuthError: (e: unknown) => void
  onConfig: (cfg: AppConfig) => void
}

type Filter = 'outdated' | 'unknown' | 'unmatched' | 'all'

const order: Record<ServerScriptStatus, number> = { outdated: 0, unknown: 1, latest: 2, unmatched: 3 }
const intervals: { value: string; label: string }[] = [
  { value: '15', label: '15m' },
  { value: '30', label: '30m' },
  { value: '60', label: '1h' },
  { value: '180', label: '3h' },
  { value: '360', label: '6h' }
]
const every = (minutes: number): string => (minutes < 60 ? `${minutes} minutes` : minutes === 60 ? 'hour' : `${minutes / 60} hours`)

function timeUntil(iso: string): string {
  const m = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 60000))
  return m < 1 ? 'in a moment' : m < 60 ? `in ${m}m` : `in ${Math.floor(m / 60)}h ${m % 60}m`
}

/** Picks the granted asset a script updates from, or hands it back to matching by name. */
function GrantPicker({ script, grants, disabled, children }: { script: ServerScript; grants: GrantChoice[]; disabled: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pick = async (grantId: number | null) => {
    try {
      await window.api.linkServerScript(script.path, grantId)
      setOpen(false)
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        setError(null)
      }}
    >
      <Popover.Trigger asChild disabled={disabled}>
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={4} className="z-50 w-[380px] rounded-xl bg-elevated p-1.5 [box-shadow:0_0_0_0.5px_rgba(255,255,255,0.1),0_12px_32px_rgba(0,0,0,0.55)]">
          <Command loop>
            <label className="mb-1 flex h-8 items-center gap-2 rounded-md bg-fill px-2.5 text-label-2">
              <FontAwesomeIcon icon={faMagnifyingGlass} className="text-caption" />
              <Command.Input placeholder={`Asset for ${script.name}`} className="min-w-0 flex-1 bg-transparent text-body text-label outline-none placeholder:text-label-3" />
            </label>
            {error && <p className="p-2.5 text-footnote text-red">{error}</p>}
            <Command.List className="max-h-72 overflow-y-auto">
              <Command.Empty className="p-2.5 text-footnote text-label-2">{grants.length ? 'No granted asset matches' : 'Check the portal first to list your granted assets'}</Command.Empty>
              {script.matchedBy === 'link' && (
                <Command.Item value="match by name automatically" onSelect={() => pick(null)} className="flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-label-2 data-[selected=true]:bg-fill">
                  <span className="w-3.5" />
                  Match by name again
                </Command.Item>
              )}
              {grants.map((g) => (
                <Command.Item
                  key={g.id}
                  value={`${g.name} ${g.author ?? ''} ${g.id}`}
                  onSelect={() => pick(g.id)}
                  className="flex h-8 cursor-pointer items-center gap-2.5 rounded-md px-2.5 data-[selected=true]:bg-fill"
                >
                  <span className="w-3.5 text-caption text-accent">{script.grantId === g.id && <FontAwesomeIcon icon={faCheck} />}</span>
                  <span className="min-w-0 flex-1 truncate text-body">{g.name}</span>
                  {g.author && <span className="max-w-32 truncate text-caption text-label-3">{g.author}</span>}
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

export default function ServersPage({ config, auth, account, waiting, onLogin, onAuthError, onConfig }: Props) {
  const state = useServers()
  const progress = useServerProgress()
  const [filter, setFilter] = useLocalStorageState<Filter>('servers-filter', { defaultValue: 'outdated' })
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [, tick] = useState(0)
  const { servers } = config
  const busy = Boolean(state?.checking || state?.updating)

  // Relative times ("checked 5m ago", "next in 20m") stay current.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  const check = async () => {
    setError(null)
    try {
      await window.api.checkServers()
    } catch (e) {
      onAuthError(e)
    }
  }

  // The first visit reads the portal once, unless a check ran in the last 10 minutes.
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current || auth !== 'loggedIn' || !state || busy || !servers.dirs.length) return
    asked.current = true
    if (!state.checkedAt || Date.now() - Date.parse(state.checkedAt) > 10 * 60_000) check()
  })

  const run = async (fn: () => Promise<AppConfig>) => {
    setError(null)
    try {
      onConfig(await fn())
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const update = async (paths: string[]) => {
    setResult(null)
    setError(null)
    try {
      const { done, failed } = await window.api.updateServerScripts(paths)
      if (done || failed) setResult(failed ? { ok: false, text: `${done} updated, ${failed} failed. Hover the red mark for the reason.` } : { ok: true, text: `${done} updated.` })
    } catch (e) {
      setResult({ ok: false, text: errorMessage(e) })
      onAuthError(e)
    } finally {
      setCancelling(false)
    }
  }

  const scripts = state?.scripts ?? null
  const outdated = (scripts ?? []).filter((s) => s.status === 'outdated')
  const unmatched = (scripts ?? []).filter((s) => s.status === 'unmatched')
  const unknown = (scripts ?? []).filter((s) => s.status === 'unknown')
  const ready = outdated.filter((s) => s.escrowed)
  const tabs: { value: Filter; label: string; count: number }[] = [
    { value: 'outdated', label: 'Outdated', count: outdated.length },
    { value: 'unknown', label: 'Unknown', count: unknown.length },
    { value: 'unmatched', label: 'Not matched', count: unmatched.length },
    { value: 'all', label: 'All', count: scripts?.length ?? 0 }
  ]
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (scripts ?? [])
      .filter((s) => filter === 'all' || s.status === filter)
      .filter((s) => !q || s.name.toLowerCase().includes(q) || s.assetName?.toLowerCase().includes(q) || s.folder.toLowerCase().includes(q))
      .sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name))
  }, [scripts, filter, query])

  const status = (s: ServerScript) => {
    const p = progress[s.path]
    if (p?.status === 'running') {
      return (
        <Tooltip content={p.message ?? 'Updating'}>
          <span className="text-footnote text-label-2 tabular-nums">{percent(p.progress) || <FontAwesomeIcon icon={faCircleNotch} spin />}</span>
        </Tooltip>
      )
    }
    const mark =
      p?.status === 'done' ? (
        <Tooltip content={p.message ?? 'Updated'}>
          <span className="grid size-5 place-items-center rounded-full bg-accent text-[10px] text-on-accent" aria-label={p.message ?? 'Updated'}>
            <FontAwesomeIcon icon={faCheck} />
          </span>
        </Tooltip>
      ) : p?.status === 'error' ? (
        <Tooltip content={p.message ?? 'Failed'}>
          <span className="text-red" aria-label={p.message ?? 'Failed'}>
            <FontAwesomeIcon icon={faTriangleExclamation} />
          </span>
        </Tooltip>
      ) : null
    return (
      <>
        {mark}
        {s.status === 'outdated' ? (
          <Button variant={s.escrowed ? 'tinted' : 'plain'} size="sm" disabled={busy} onClick={() => update([s.path])}>
            Update
          </Button>
        ) : s.status === 'latest' ? (
          !mark && <Tag>Up to date</Tag>
        ) : s.status === 'unknown' ? (
          <>
            <Tooltip content={s.note ?? 'Unknown'}>
              <span>
                <Tag>Unknown</Tag>
              </span>
            </Tooltip>
            {s.portalVersion && (
              <Button variant="plain" size="sm" disabled={busy} onClick={() => update([s.path])}>
                Update
              </Button>
            )}
          </>
        ) : (
          <GrantPicker script={s} grants={state?.grants ?? []} disabled={busy}>
            <Button variant="plain" size="sm" icon={faLink}>
              Link
            </Button>
          </GrantPicker>
        )}
      </>
    )
  }

  return (
    <>
      <Toolbar trailing={account} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-6 px-8 pt-6 pb-16">
          <div>
            <h1 className="text-title font-bold tracking-[0.01em]">Server scripts</h1>
            <p className="mt-1 text-footnote text-label-2">Finds the scripts in your server folders, compares them with the assets granted to you and installs new versions.</p>
          </div>

          {auth !== 'loggedIn' ? (
            <LoginNotice auth={auth} waiting={waiting} what="Versions come from the assets granted to your portal account." onLogin={onLogin} />
          ) : (
            <div className="flex items-start gap-6">
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex items-center gap-3">
                  <div role="tablist" className="flex shrink-0 items-center gap-1">
                    {tabs.map((t) => (
                      <button
                        key={t.value}
                        role="tab"
                        aria-selected={filter === t.value}
                        onClick={() => setFilter(t.value)}
                        className={cn(
                          'flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-footnote whitespace-nowrap transition-colors duration-150',
                          filter === t.value ? 'bg-fill-strong font-medium text-label' : 'text-label-2 hover:bg-fill hover:text-label'
                        )}
                      >
                        {t.label}
                        <span className={cn('tabular-nums', t.value === 'outdated' && t.count ? 'text-accent' : 'text-label-3')}>{t.count}</span>
                      </button>
                    ))}
                  </div>
                  <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-[9px] bg-fill px-2.5 text-label-2 focus-within:[box-shadow:0_0_0_2px_rgba(54,255,159,0.5)]">
                    <FontAwesomeIcon icon={faMagnifyingGlass} className="text-caption" />
                    <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by script, asset or folder" className="min-w-0 flex-1 bg-transparent text-body text-label outline-none placeholder:text-label-3" />
                    {query && (
                      <button onClick={() => setQuery('')} aria-label="Clear search" className="cursor-pointer text-label-3 hover:text-label-2">
                        <FontAwesomeIcon icon={faCircleXmark} />
                      </button>
                    )}
                  </label>
                </div>

                <Group>
                  <div className="flex h-9 items-center gap-3 border-b border-separator px-4 text-caption text-label-2">
                    <span className="flex-1">Script</span>
                    <span className="w-20 shrink-0 text-right">Installed</span>
                    <span className="w-20 shrink-0 text-right">Portal</span>
                    <span className="w-40 shrink-0" />
                  </div>
                  {!servers.dirs.length ? (
                    <Row>
                      <span className="flex-1 text-footnote text-label-2">Add the folder that holds your server's resources, for example D:\FXServer\server-data\resources.</span>
                      <Button variant="tinted" size="sm" icon={faFolderPlus} onClick={() => run(() => window.api.addServerDir())}>
                        Add server folder
                      </Button>
                    </Row>
                  ) : !scripts ? (
                    Array.from({ length: 8 }, (_, i) => (
                      <Row key={i}>
                        <span className="h-3.5 w-48 animate-pulse rounded bg-fill" />
                      </Row>
                    ))
                  ) : visible.length === 0 ? (
                    <Row>
                      <span className="text-footnote text-label-2">
                        {query ? `No scripts match "${query}"` : filter === 'outdated' ? (state?.checkedAt ? 'Every matched script is up to date.' : 'Not checked yet.') : filter === 'unmatched' ? 'Every script is matched to an asset.' : filter === 'unknown' ? 'Every matched script could be compared.' : 'No scripts with an fxmanifest.lua in these folders.'}
                      </span>
                    </Row>
                  ) : (
                    visible.map((s) => (
                      <Row key={s.path} className={s.status === 'unmatched' ? 'opacity-75' : undefined}>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate font-medium">{s.name}</span>
                            {s.grantId !== null && !s.escrowed && <Tag tone="orange">Open copy</Tag>}
                            {s.matchedBy === 'link' && <Tag>Linked</Tag>}
                          </span>
                          <span className="flex min-w-0 items-center gap-1 text-caption text-label-2">
                            {s.folder && <span className="shrink-0">{s.folder}</span>}
                            {s.folder && s.assetName && <span className="shrink-0">·</span>}
                            {s.assetName && (
                              <GrantPicker script={s} grants={state?.grants ?? []} disabled={busy}>
                                <button className="min-w-0 cursor-pointer truncate hover:text-label disabled:cursor-not-allowed" title="Change the asset">
                                  {s.assetName}
                                  {s.author && ` by ${s.author}`}
                                </button>
                              </GrantPicker>
                            )}
                            {s.note && (
                              <span className={cn('truncate', s.status === 'unknown' ? 'text-label-3' : 'text-orange')} title={s.note}>
                                · {s.note}
                              </span>
                            )}
                          </span>
                        </span>
                        <span className="w-20 shrink-0 truncate text-right font-mono text-footnote text-label-2 tabular-nums">{s.version ?? '—'}</span>
                        <span className={cn('w-20 shrink-0 truncate text-right font-mono text-footnote tabular-nums', s.status === 'outdated' ? 'text-accent' : 'text-label-2')}>{s.portalVersion ?? '—'}</span>
                        <span className="flex w-40 shrink-0 items-center justify-end gap-2">{status(s)}</span>
                      </Row>
                    ))
                  )}
                </Group>
              </div>

              <aside className="sticky top-0 flex w-[272px] shrink-0 flex-col gap-4">
                <div className="flex flex-col gap-2.5 rounded-[10px] bg-group p-4">
                  <span className="text-headline font-semibold tabular-nums">
                    {state?.checking
                      ? 'Checking the portal'
                      : state?.updating
                        ? 'Updating'
                        : outdated.length
                          ? `${outdated.length} ${outdated.length === 1 ? 'update' : 'updates'} available`
                          : state?.checkedAt
                            ? 'No updates found'
                            : 'Not checked yet'}
                  </span>
                  <span className="text-caption text-label-2">
                    {busy ? (state?.step ?? 'Working') : state?.checkedAt ? `Checked ${timeAgo(state.checkedAt)}` : 'The portal has not been checked yet.'}
                    {!busy && unknown.length > 0 && state?.checkedAt && ` · ${unknown.length} could not be compared, see Unknown`}
                    {!busy && outdated.length > ready.length && ` · ${outdated.length - ready.length} open ${outdated.length - ready.length === 1 ? 'copy is' : 'copies are'} left out, update ${outdated.length - ready.length === 1 ? 'it' : 'them'} one by one`}
                  </span>
                  <Button variant="prominent" icon={faCheckDouble} busy={state?.updating} disabled={busy || !ready.length} onClick={() => update(ready.map((s) => s.path))} className="mt-1 justify-center">
                    {state?.updating ? 'Updating' : ready.length ? `Update all (${ready.length})` : 'Update all'}
                  </Button>
                  {state?.updating ? (
                    <Button
                      variant="plain"
                      icon={faXmark}
                      busy={cancelling}
                      onClick={() => {
                        setCancelling(true)
                        window.api.cancelServerUpdates()
                      }}
                      className="justify-center"
                    >
                      {cancelling ? 'Cancelling' : 'Cancel'}
                    </Button>
                  ) : (
                    <Button variant="plain" icon={faRotate} busy={state?.checking} disabled={busy || !servers.dirs.length} onClick={check} className="justify-center">
                      Check now
                    </Button>
                  )}
                  {(state?.error || error) && <span className="text-caption text-red">{error ?? state?.error}</span>}
                  {result && <span className={cn('text-caption', result.ok ? 'text-accent' : 'text-red')}>{result.text}</span>}
                </div>

                <Group
                  header="Automatic updates"
                  footer={
                    servers.auto
                      ? `While the app is open it checks every ${every(servers.interval)} and installs new versions of escrowed scripts whose asset it already knows.${state?.checking || state?.updating ? ' Running now.' : state?.nextCheck ? ` Next check ${timeUntil(state.nextCheck)}.` : ''}`
                      : 'Off: nothing is installed until you press Update.'
                  }
                >
                  <Row>
                    <span className="text-footnote">Update automatically</span>
                    <span className="ml-auto">
                      <Switch checked={servers.auto} disabled={!servers.dirs.length} onCheckedChange={(on) => run(() => window.api.setServerSettings({ auto: on }))} label="Update automatically" />
                    </span>
                  </Row>
                  <Row>
                    <div className="flex-1">
                      <Segmented<string> value={String(servers.interval)} onChange={(v) => run(() => window.api.setServerSettings({ interval: Number(v) }))} options={intervals} />
                    </div>
                  </Row>
                </Group>

                <Group
                  header="Server folders"
                  aside={
                    <Button variant="plain" size="sm" icon={faFolderPlus} onClick={() => run(() => window.api.addServerDir())} className="-mr-3">
                      Add
                    </Button>
                  }
                  footer={`Old folders are ${servers.backup ? 'moved to <server folder>.portal-push\\backups' : 'deleted'}${servers.keep.length ? `, and ${servers.keep.join(', ')} ${servers.keep.length === 1 ? 'is' : 'are'} carried over` : ''}. Change this in Settings, Server updates.`}
                >
                  {servers.dirs.length ? (
                    servers.dirs.map((dir) => (
                      <Row key={dir}>
                        <span className="min-w-0 flex-1 truncate text-footnote" title={dir}>
                          {dir}
                        </span>
                        <Tooltip content="Open backups">
                          <Button variant="plain" size="icon" icon={faBoxArchive} aria-label="Open backups" onClick={() => window.api.openServerBackups(dir).catch((e) => setError(errorMessage(e)))} className="-mr-2 size-7" />
                        </Tooltip>
                        <Tooltip content="Remove from the list">
                          <Button variant="plain" size="icon" icon={faXmark} aria-label={`Remove ${dir}`} disabled={busy} onClick={() => run(() => window.api.removeServerDir(dir))} className="-mr-2 size-7 hover:text-red" />
                        </Tooltip>
                      </Row>
                    ))
                  ) : (
                    <Row>
                      <span className="text-footnote text-label-2">None yet</span>
                    </Row>
                  )}
                </Group>
              </aside>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
