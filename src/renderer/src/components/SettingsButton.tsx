import { faGear, faPlus, faXmark } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useState, type ReactNode } from 'react'
import { defaultBuildDirs } from '../../../shared/buildDirs'
import { updateApiDocsUrl } from '../../../shared/links'
import type { AppConfig, AppUpdateState, DiscordMode, McpState, SecretName, UpdateSettings, UpdateTarget } from '../../../shared/types'
import { cn, errorMessage } from '@/lib'
import SettingsSync from './SettingsSync'
import { Button } from './ui/button'
import { Group, Row } from './ui/group'
import { Segmented } from './ui/segmented'
import { Switch } from './ui/switch'
import { Tooltip } from './ui/tooltip'

const inputClass =
  'h-8 min-w-0 flex-1 rounded-md bg-fill px-2.5 font-mono text-footnote outline-none placeholder:font-sans placeholder:text-label-3 focus:[box-shadow:0_0_0_2px_rgba(54,255,159,0.5)]'

function Label({ children }: { children: ReactNode }) {
  return <span className="w-28 shrink-0 text-body">{children}</span>
}

function TextRow({ label, value, placeholder, onSave }: { label: string; value: string; placeholder: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null && draft.trim() !== value) onSave(draft.trim())
    setDraft(null)
  }
  return (
    <Row>
      <Label>{label}</Label>
      <input
        value={draft ?? value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        placeholder={placeholder}
        spellCheck={false}
        className={inputClass}
      />
    </Row>
  )
}

function SecretRow({ label, saved, placeholder, onSave }: { label: string; saved: boolean; placeholder: string; onSave: (v: string | null) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const close = () => {
    setEditing(false)
    setDraft('')
  }
  const commit = async () => {
    if (draft.trim()) await onSave(draft.trim())
    close()
  }

  if (saved && !editing) {
    return (
      <Row>
        <Label>{label}</Label>
        <span className="flex-1 font-mono text-footnote text-label-2">••••••••••••</span>
        <Button variant="plain" size="sm" onClick={() => setEditing(true)}>
          Replace
        </Button>
        <Button variant="plain" size="sm" className="hover:text-red" onClick={() => onSave(null)}>
          Remove
        </Button>
      </Row>
    )
  }
  return (
    <Row>
      <Label>{label}</Label>
      <input
        type="password"
        value={draft}
        autoFocus={editing}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.stopPropagation()
            close()
          }
        }}
        placeholder={placeholder}
        spellCheck={false}
        className={inputClass}
      />
    </Row>
  )
}

function TestRow({ target, ready }: { target: UpdateTarget; ready: boolean }) {
  const [state, setState] = useState<{ busy: boolean; ok?: boolean; text?: string }>({ busy: false })
  const run = async () => {
    setState({ busy: true })
    try {
      setState({ busy: false, ok: true, text: await window.api.checkUpdateTarget(target) })
    } catch (e) {
      setState({ busy: false, ok: false, text: errorMessage(e) })
    }
  }
  return (
    <Row>
      <Button variant="tinted" size="sm" busy={state.busy} disabled={!ready} onClick={run}>
        Test connection
      </Button>
      {state.text && <span className={cn('min-w-0 flex-1 text-footnote break-words', state.ok ? 'text-accent' : 'text-red')}>{state.text}</span>}
    </Row>
  )
}

/** A list of paths or patterns as chips, with an input to add one. */
function PatternRows({ items, placeholder, addLabel, onSave }: { items: string[]; placeholder: string; addLabel: string; onSave: (items: string[]) => void }) {
  const [draft, setDraft] = useState('')
  const add = () => {
    if (!draft.trim()) return
    onSave([...items, draft])
    setDraft('')
  }
  return (
    <>
      {items.length > 0 && (
        <Row className="flex-wrap gap-1.5">
          {items.map((item) => (
            <span key={item} className="inline-flex h-7 items-center gap-1.5 rounded-md bg-fill pr-1 pl-2.5 font-mono text-footnote">
              {item}
              <button
                onClick={() => onSave(items.filter((d) => d !== item))}
                aria-label={`Remove ${item}`}
                className="grid size-5 cursor-pointer place-items-center rounded text-caption text-label-3 transition-colors duration-150 hover:text-red"
              >
                <FontAwesomeIcon icon={faXmark} />
              </button>
            </span>
          ))}
        </Row>
      )}
      <Row>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={placeholder} spellCheck={false} className={inputClass} />
        <Button variant="tinted" size="icon" icon={faPlus} aria-label={addLabel} disabled={!draft.trim()} onClick={add} />
      </Row>
    </>
  )
}

function BuildFolders({ dirs, onSave }: { dirs: string[]; onSave: (dirs: string[]) => void }) {
  const isDefault = dirs.length === defaultBuildDirs.length && dirs.every((d, i) => d === defaultBuildDirs[i])

  return (
    <Group
      header="Build folders"
      boxClassName="bg-elevated"
      aside={
        <Button variant="plain" size="sm" disabled={isDefault} onClick={() => onSave(defaultBuildDirs)}>
          Reset
        </Button>
      }
      footer="Paths from the script folder. A change inside one of these is a single line in the changelog, telling buyers to replace the whole folder."
    >
      <PatternRows items={dirs} placeholder="Add a folder like web/app" addLabel="Add folder" onSave={onSave} />
    </Group>
  )
}

/** The MCP server AI tools (Claude Code and others) drive the app through. The token never reaches this window. */
function AiTools({ config, onConfig }: { config: AppConfig; onConfig: (c: AppConfig) => void }) {
  const [state, setState] = useState<McpState | null>(null)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    window.api.mcpState().then(setState, () => undefined)
  }, [])

  const set = async (patch: { enabled?: boolean; port?: number }) => {
    setNote(null)
    try {
      setState(await window.api.setMcp(patch))
      onConfig(await window.api.getConfig())
    } catch (e) {
      setNote({ ok: false, text: errorMessage(e) })
    }
  }
  const copy = async (rotate: boolean) => {
    try {
      await (rotate ? window.api.rotateMcpToken() : window.api.copyMcpCommand())
      setNote({ ok: true, text: rotate ? 'New token made and the command copied. Tools set up with the old token stop working; add the server again.' : 'Copied. Paste it in a terminal to add the server to Claude Code.' })
    } catch (e) {
      setNote({ ok: false, text: errorMessage(e) })
    }
  }

  return (
    <Group
      header="AI tools (MCP)"
      boxClassName="bg-elevated"
      footer="Lets Claude Code and other MCP clients on this PC list your scripts, link assets, plan and run pushes and post updates, with the same defaults and checks as the Push page. Only this PC can connect, and only with the token inside the copied command."
    >
      <Row>
        <span className="min-w-0 flex-1">
          <span className="block text-body">MCP server</span>
          <span className={cn('block truncate font-mono text-caption', state?.error ? 'text-red' : 'text-label-2')}>
            {state?.error ?? (state?.running ? state.url : 'Off')}
          </span>
        </span>
        <Switch checked={config.mcp.enabled} onCheckedChange={(v) => set({ enabled: v })} label="MCP server" />
      </Row>
      <TextRow label="Port" value={String(config.mcp.port)} placeholder="47823" onSave={(v) => set({ port: Number(v) })} />
      <Row>
        <Button variant="tinted" size="sm" disabled={!config.mcp.enabled} onClick={() => copy(false)}>
          Copy Claude Code command
        </Button>
        <Button variant="plain" size="sm" disabled={!config.mcp.enabled} onClick={() => copy(true)}>
          New token
        </Button>
      </Row>
      {note && (
        <Row>
          <span className={cn('min-w-0 flex-1 text-footnote break-words', note.ok ? 'text-accent' : 'text-red')}>{note.text}</span>
        </Row>
      )}
    </Group>
  )
}

function AppVersion({ state, onShowUpdate }: { state: AppUpdateState; onShowUpdate: () => void }) {
  const pending = state.status === 'available' || state.status === 'downloading' || state.status === 'ready'
  const text = state.status === 'unsupported' ? 'Updates work in the installed app.' : state.status === 'latest' ? 'This is the newest version.' : state.status === 'error' ? state.error : null

  return (
    <Group header="App" boxClassName="bg-elevated">
      <Row>
        <span className="text-body">Version</span>
        <span className="font-mono text-label-2 tabular-nums">{state.current}</span>
        <span className="ml-auto">
          {pending ? (
            <Button variant="tinted" size="sm" onClick={onShowUpdate}>
              Update to {state.version}
            </Button>
          ) : (
            <Button variant="tinted" size="sm" busy={state.status === 'checking'} disabled={state.status === 'unsupported'} onClick={() => window.api.checkAppUpdate()}>
              Check for updates
            </Button>
          )}
        </span>
      </Row>
      {text && (
        <Row>
          <span className={cn('min-w-0 flex-1 text-footnote break-words', state.status === 'error' ? 'text-red' : 'text-label-2')}>{text}</span>
        </Row>
      )}
    </Group>
  )
}

interface SettingsProps {
  config: AppConfig | null
  onConfig: (cfg: AppConfig) => void
  appUpdate: AppUpdateState | null
  onShowUpdate: () => void
  /** The button that opens Settings; a small gear when left out. */
  trigger?: ReactNode
}

export default function SettingsButton({ config, onConfig, appUpdate, onShowUpdate, trigger }: SettingsProps) {
  const [error, setError] = useState<string | null>(null)
  const update = config?.update
  const secrets = config?.secrets

  const run = async (fn: () => Promise<AppConfig>) => {
    setError(null)
    try {
      onConfig(await fn())
    } catch (e) {
      setError(errorMessage(e))
    }
  }
  const setUpdate = (patch: Partial<UpdateSettings>) => run(() => window.api.setUpdateSettings(patch))
  const setSecret = (name: SecretName) => (value: string | null) => run(() => window.api.setSecret(name, value))

  const discordReady = update?.discordMode === 'bot' ? Boolean(secrets?.botToken && update.discordChannel) : Boolean(secrets?.webhookUrl)

  return (
    <Dialog.Root onOpenChange={() => setError(null)}>
      {trigger ? (
        <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      ) : (
        <Tooltip content="Settings">
          <Dialog.Trigger asChild>
            <Button variant="plain" size="icon" icon={faGear} aria-label="Settings" />
          </Dialog.Trigger>
        </Tooltip>
      )}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content
          onOpenAutoFocus={(ev) => ev.preventDefault()}
          className="fixed inset-x-0 top-[6vh] z-50 mx-auto flex max-h-[88vh] w-[min(600px,calc(100vw-48px))] flex-col overflow-hidden rounded-2xl bg-group [box-shadow:0_0_0_0.5px_rgba(255,255,255,0.1),0_24px_64px_rgba(0,0,0,0.6)] focus:outline-none"
        >
          <header className="flex items-center gap-3 border-b border-separator/60 px-5 py-3.5">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-headline font-semibold">Settings</Dialog.Title>
              <Dialog.Description className="truncate text-footnote text-label-2">Defaults and connections used for every script.</Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button variant="prominent">Done</Button>
            </Dialog.Close>
          </header>

          {config && update && secrets && (
            <div className="flex min-h-0 flex-col gap-7 overflow-y-auto px-5 pt-5 pb-6">
              {error && <p className="rounded-[10px] bg-red/15 px-4 py-2.5 text-footnote text-red">{error}</p>}

              <SettingsSync />

              <Group header="GitHub" boxClassName="bg-elevated" footer="The starting state of the GitHub switch on every script. Changing it also resets the choice saved for single scripts.">
                <Row>
                  <span className="text-body">Commit and push after upload</span>
                  <span className="ml-auto">
                    <Switch checked={config.gitDefault} onCheckedChange={(value) => run(() => window.api.setGitDefault(value))} label="Commit and push after upload by default" />
                  </span>
                </Row>
              </Group>

              <Group header="Update post" boxClassName="bg-elevated" footer="The starting state of the update switches on every script. Each one needs its connection below. @here and @everyone can be picked as the tag only while they are allowed here, for the app's own Discord post and for the site's.">
                <Row>
                  <span className="text-body">Post to the update API</span>
                  <span className="ml-auto">
                    <Switch checked={update.apiDefault} onCheckedChange={(v) => setUpdate({ apiDefault: v })} label="Post to the update API by default" />
                  </span>
                </Row>
                <Row>
                  <span className="text-body">Post to Discord</span>
                  <span className="ml-auto">
                    <Switch checked={update.discordDefault} onCheckedChange={(v) => setUpdate({ discordDefault: v })} label="Post to Discord by default" />
                  </span>
                </Row>
                <Row>
                  <span className="min-w-0 flex-1">
                    <span className="block text-body">Allow @here</span>
                    <span className="block text-caption text-label-2">Pings every online member of the server</span>
                  </span>
                  <Switch checked={update.allowHere} onCheckedChange={(v) => setUpdate({ allowHere: v })} label="Allow @here" />
                </Row>
                <Row>
                  <span className="min-w-0 flex-1">
                    <span className="block text-body">Allow @everyone</span>
                    <span className="block text-caption text-label-2">Pings every member of the server</span>
                  </span>
                  <Switch checked={update.allowEveryone} onCheckedChange={(v) => setUpdate({ allowEveryone: v })} label="Allow @everyone" />
                </Row>
              </Group>

              <Group
                header="Update API"
                boxClassName="bg-elevated"
                footer={
                  <>
                    Your own site's endpoint. The key is sent as a Bearer token and stored encrypted on this PC. What your API receives and must answer is in the{' '}
                    <a href={updateApiDocsUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                      Update API docs
                    </a>
                    .
                  </>
                }
              >
                <TextRow label="URL" value={update.apiUrl} placeholder="https://example.com/api/updates" onSave={(v) => setUpdate({ apiUrl: v })} />
                <SecretRow label="Key" saved={secrets.apiKey} placeholder="Paste the API key" onSave={setSecret('apiKey')} />
                <Row>
                  <span className="min-w-0 flex-1">
                    <span className="block text-body">Site posts the Discord announcement</span>
                    <span className="block text-caption text-label-2">Roles come from the site, and the app's own Discord post is skipped</span>
                  </span>
                  <Switch checked={update.apiAnnounces} onCheckedChange={(v) => setUpdate({ apiAnnounces: v })} label="Site posts the Discord announcement" />
                </Row>
                <TestRow target="api" ready={Boolean(update.apiUrl && secrets.apiKey)} />
              </Group>

              <Group
                header="Discord"
                boxClassName="bg-elevated"
                footer={
                  update.discordMode === 'bot'
                    ? 'The bot needs to see the channel and send messages there. It also lists the server roles you can tag.'
                    : 'A webhook only posts. To tag a role, paste its ID on the script, or use a bot to pick from the role list.'
                }
              >
                <Row>
                  <Label>Send with</Label>
                  <div className="flex-1">
                    <Segmented<DiscordMode>
                      value={update.discordMode}
                      onChange={(v) => setUpdate({ discordMode: v })}
                      options={[
                        { value: 'webhook', label: 'Webhook' },
                        { value: 'bot', label: 'Bot' }
                      ]}
                    />
                  </div>
                </Row>
                {update.discordMode === 'webhook' ? (
                  <SecretRow label="Webhook URL" saved={secrets.webhookUrl} placeholder="https://discord.com/api/webhooks/..." onSave={setSecret('webhookUrl')} />
                ) : (
                  <>
                    <SecretRow label="Bot token" saved={secrets.botToken} placeholder="Paste the bot token" onSave={setSecret('botToken')} />
                    <TextRow label="Channel ID" value={update.discordChannel} placeholder="Right click the channel, Copy Channel ID" onSave={(v) => setUpdate({ discordChannel: v })} />
                  </>
                )}
                <TestRow key={update.discordMode} target="discord" ready={discordReady} />
              </Group>

              <Group header="Tebex" boxClassName="bg-elevated" footer="The public token from your Tebex panel, Integrations, Headless API. It is used to pick the package name for updates.">
                <TextRow label="Public key" value={update.tebexToken} placeholder="Tebex public token" onSave={(v) => setUpdate({ tebexToken: v })} />
                <TestRow target="tebex" ready={Boolean(update.tebexToken)} />
              </Group>

              <BuildFolders dirs={config.buildDirs} onSave={(dirs) => run(() => window.api.setBuildDirs(dirs))} />

              <Group
                header="Server updates"
                boxClassName="bg-elevated"
                footer="When the Server page installs a new version, files of the old folder that match these patterns are copied over the new one, for example config.lua or data/. A carried over config may miss options the new version added. With backups off, the old folder is deleted."
              >
                <Row>
                  <span className="min-w-0 flex-1">
                    <span className="block text-body">Back up the old folder</span>
                    <span className="block text-caption text-label-2">Moved to &lt;server folder&gt;.portal-push\backups, the newest 3 of each script are kept</span>
                  </span>
                  <Switch checked={config.servers.backup} onCheckedChange={(v) => run(() => window.api.setServerSettings({ backup: v }))} label="Back up the old folder" />
                </Row>
                <PatternRows items={config.servers.keep} placeholder="Keep a file like config.lua or data/" addLabel="Add pattern" onSave={(keep) => run(() => window.api.setServerSettings({ keep }))} />
              </Group>

              <AiTools config={config} onConfig={onConfig} />

              {appUpdate && <AppVersion state={appUpdate} onShowUpdate={onShowUpdate} />}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
