import { cleanBuildDirs } from '../shared/buildDirs'
import { isPlain, type SyncedSettings } from '../shared/sync'
import { cleanTags } from '../shared/tags'
import { keptFolderProblem, serverDirProblem, serverIntervals } from './servers'

// Settings from GitHub pass the same checks as the ones the window saves: a value of the wrong kind, or one the
// window would refuse, keeps this PC's value. Anyone who can write the gist can write these, so folders the app
// fills or empties must not be a whole drive or a standard user folder.

type Check = (v: unknown) => boolean

const text: Check = (v) => typeof v === 'string'
const flag: Check = (v) => typeof v === 'boolean'
const texts: Check = (v) => Array.isArray(v) && v.every(text)
const recordOf =
  (value: Check): Check =>
  (v) =>
    isPlain(v) && Object.values(v).every(value)
const roleId = (v: unknown): boolean => typeof v === 'string' && /^(\d{5,25}|here|everyone)$/.test(v)
// An empty folder is a job not set up yet.
const safeFolder = (v: unknown): boolean => typeof v === 'string' && (v === '' || keptFolderProblem(v) === null)
const encryptJob: Check = (v) =>
  isPlain(v) &&
  text(v.id) &&
  safeFolder(v.source) &&
  safeFolder(v.target) &&
  (v.assetId === null || typeof v.assetId === 'number') &&
  (v.assetName === null || text(v.assetName)) &&
  (v.lastRun === null || isPlain(v.lastRun))

const rules: Record<Exclude<keyof SyncedSettings, 'update' | 'servers'>, Check> = {
  roots: texts,
  mappings: recordOf(isPlain),
  openMappings: recordOf(isPlain),
  lastPush: recordOf(isPlain),
  git: recordOf(flag),
  gitDefault: flag,
  zipIgnore: texts,
  packages: recordOf(isPlain),
  roles: recordOf((v) => v === null || roleId(v)),
  tags: Array.isArray,
  scriptTags: recordOf(texts),
  secretAllow: recordOf(texts),
  buildDirs: texts,
  encryptJobs: (v) => Array.isArray(v) && v.every(encryptJob),
  downloadDir: (v) => v === null || (v !== '' && safeFolder(v)),
  downloadExtract: flag
}

const updateRules: Record<keyof SyncedSettings['update'], Check> = {
  apiDefault: flag,
  discordDefault: flag,
  tebexToken: text,
  discordMode: (v) => v === 'webhook' || v === 'bot',
  discordChannel: text,
  roleId: (v) => v === null || roleId(v),
  allowHere: flag,
  allowEveryone: flag,
  apiAnnounces: flag
}

const serverRules: Record<Exclude<keyof SyncedSettings['servers'], 'dirs'>, Check> = {
  auto: flag,
  interval: (v) => serverIntervals.includes(v as number),
  backup: flag,
  keep: (v) => texts(v) && (v as string[]).length <= 50,
  links: recordOf((v) => typeof v === 'number')
}

function pick<T extends object>(raw: unknown, mine: T, checks: Partial<Record<keyof T, Check>>): T {
  const out = { ...mine }
  if (!isPlain(raw)) return out
  for (const key of Object.keys(checks) as (keyof T)[]) {
    if (key in raw && checks[key]!(raw[key as string])) out[key] = raw[key as string] as T[keyof T]
  }
  return out
}

/** The settings from GitHub that pass, with this PC's value in place of each one that does not. */
export function cleanSynced(raw: unknown, mine: SyncedSettings): SyncedSettings {
  const out = pick(raw, mine, rules)
  out.buildDirs = cleanBuildDirs(out.buildDirs)
  out.tags = cleanTags(out.tags)
  out.update = pick(isPlain(raw) ? raw.update : null, mine.update, updateRules)
  const servers = pick(isPlain(raw) ? raw.servers : null, mine.servers, serverRules)
  const dirs = isPlain(raw) && isPlain(raw.servers) && texts(raw.servers.dirs) ? (raw.servers.dirs as string[]) : mine.servers.dirs
  servers.dirs = []
  for (const dir of dirs) if (!serverDirProblem(dir, servers.dirs)) servers.dirs.push(dir)
  out.servers = servers
  return out
}
