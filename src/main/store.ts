import { app } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { defaultBuildDirs } from '../shared/buildDirs'
import type { SyncedSettings } from '../shared/sync'
import { cleanTags, defaultTags } from '../shared/tags'
import type { AppConfig } from '../shared/types'
import { readJsonFile, writeJsonFile } from './jsonFile'
import { secretFlags } from './secrets'

const file = join(app.getPath('userData'), 'config.json')

const defaults: AppConfig = {
  roots: [],
  mappings: {},
  openMappings: {},
  lastPush: {},
  git: {},
  gitDefault: false,
  enhanced: {},
  zipIgnore: [],
  packages: {},
  roles: {},
  tags: defaultTags,
  scriptTags: {},
  secretAllow: {},
  buildDirs: defaultBuildDirs,
  update: { apiDefault: false, discordDefault: false, apiUrl: '', tebexToken: '', discordMode: 'webhook', discordChannel: '', roleId: null, allowHere: false, allowEveryone: false, apiAnnounces: false },
  encryptJobs: [],
  downloadDir: null,
  downloadExtract: false,
  servers: { dirs: [], auto: false, interval: 60, backup: true, keep: [], links: {} },
  mcp: { enabled: false, port: 47823 },
  secrets: { apiKey: false, botToken: false, webhookUrl: false }
}

/** Fills what a saved or synced config leaves out with the defaults. */
function complete(saved: Partial<AppConfig>): AppConfig {
  // A copy: the app edits its config in place, and the defaults must stay a fresh install's.
  const d = structuredClone(defaults)
  return { ...d, ...saved, update: { ...d.update, ...saved.update }, servers: { ...d.servers, ...saved.servers }, mcp: { ...d.mcp, ...saved.mcp }, tags: saved.tags ? cleanTags(saved.tags) : d.tags }
}

let config: AppConfig = complete({})

const saved = readJsonFile<Partial<AppConfig>>(file)
if (saved) config = complete(saved)

const savedListeners: (() => void)[] = []

/** Runs after every change the app saves (not after applySynced). */
export function onConfigSaved(fn: () => void): void {
  savedListeners.push(fn)
}

export function getConfig(): AppConfig {
  config.secrets = secretFlags()
  return config
}

export function updateConfig(patch: (cfg: AppConfig) => void): AppConfig {
  patch(config)
  save()
  for (const fn of savedListeners) fn()
  return getConfig()
}

function save(): void {
  const { secrets: _, ...saved } = config
  writeJsonFile(file, saved)
}

/** A fresh install's settings. */
export function defaultConfig(): AppConfig {
  return complete({})
}

/**
 * Replaces the synced settings with the merged ones; what stays on this PC (the MCP server, the update API
 * address) is kept. `keepBackup`: the file before is copied next to it once, before the first sync changes it.
 */
export function applySynced(settings: SyncedSettings, keepBackup: boolean): AppConfig {
  const backup = `${file.replace(/\.json$/, '')}.before-sync.json`
  if (keepBackup && !existsSync(backup)) writeJsonFile(backup, (({ secrets: _, ...rest }) => rest)(config))
  const own = structuredClone(settings)
  config = complete({ ...own, mcp: config.mcp, update: { ...own.update, apiUrl: config.update.apiUrl } })
  save()
  return getConfig()
}
