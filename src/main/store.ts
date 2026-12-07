import { app } from 'electron'
import { join } from 'path'
import { defaultBuildDirs } from '../shared/buildDirs'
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

let config: AppConfig = defaults

const saved = readJsonFile<Partial<AppConfig>>(file)
if (saved) config = { ...defaults, ...saved, update: { ...defaults.update, ...saved.update }, servers: { ...defaults.servers, ...saved.servers }, mcp: { ...defaults.mcp, ...saved.mcp }, tags: saved.tags ? cleanTags(saved.tags) : defaultTags }

export function getConfig(): AppConfig {
  config.secrets = secretFlags()
  return config
}

export function updateConfig(patch: (cfg: AppConfig) => void): AppConfig {
  patch(config)
  const { secrets: _, ...saved } = config
  writeJsonFile(file, saved)
  return getConfig()
}
