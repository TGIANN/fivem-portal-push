export interface ScriptInfo {
  name: string
  path: string
  root: string
  version: string | null
  gitRoot: string | null
  dirty: boolean
}

export interface PortalAsset {
  id: number
  name: string
}

/** One downloadable file of a version. game is "gta5", "rdr3", or "" for both. */
export interface PortalPack {
  id: number
  game: string
}

export interface PortalVersion {
  id: number
  version: string
  state: string
  created_at: string
  changelog: string
  is_release_candidate: boolean
  packs?: PortalPack[]
  /** Why the portal refused the version, per resource. */
  errors?: Record<string, string[]>
  /** Games it has downloads for: gta5, gta5enhanced, rdr3. */
  supported_games?: string[]
  /** The portal can try to convert it for GTA V Enhanced. */
  can_upgrade?: boolean
  upgrade_pending?: boolean
}

/** Your own assets download through "assets", the ones granted to you through "asset-grants". */
export type DownloadEntity = 'assets' | 'asset-grants'

/** An asset in the bulk download list, with the version a download would fetch. */
export interface Downloadable {
  /** `${entity}:${entityId}`, also what a download request sends back. */
  key: string
  entity: DownloadEntity
  entityId: number
  name: string
  author: string | null
  /** Granted assets list their versions without numbers; the number is known once one is downloaded. */
  version: string | null
  updatedAt: string | null
  /** When the asset was granted to you. Only granted assets have it. */
  receivedAt: string | null
  /** Changed on the portal since your last download. Only granted assets report it. */
  updated: boolean
  /** Why it can not be downloaded right now, or null. */
  unavailable: string | null
}

/** A top-level name in a downloaded zip that is already in the download folder. */
export interface DownloadConflict {
  id: string
  /** The name in the zip. */
  name: string
  /** How the entry already there is spelled. */
  existing: string
  /** The asset the zip came from. */
  asset: string
  /** The same asset unpacked that folder before, so replacing it is an update. */
  sameAsset: boolean
}

export type ConflictChoice = 'replace' | 'skip'

export interface DownloadResult {
  done: number
  failed: number
  /** Downloaded, but every folder in it was skipped. */
  skipped: number
}

export interface DownloadProgress {
  key: string
  status: 'running' | 'done' | 'skipped' | 'error'
  message?: string
  progress?: number
  /** The version being downloaded, once known. */
  version?: string
}

export interface EncryptRun {
  at: string
  ok: boolean
  message: string
  /** The portal version the run uploaded, and where; only that version is replaced by the next run. */
  version?: string
  assetId?: number
  versionId?: number
}

/** A folder of scripts sent through the portal for encryption, then unpacked into another folder. */
export interface EncryptJob {
  id: string
  source: string
  target: string
  assetId: number | null
  assetName: string | null
  lastRun: EncryptRun | null
}

export type EncryptStepId = 'scan' | 'zip' | 'versions' | 'upload' | 'process' | 'download' | 'extract'

export interface EncryptProgress {
  jobId: string
  step: EncryptStepId
  status: PushStepStatus
  message?: string
  progress?: number
}

/** Keeping the scripts in a FiveM server folder up to date with the assets granted to you. */
export interface ServerSettings {
  /** Server folders; every folder with an fxmanifest.lua under them is a script. */
  dirs: string[]
  /** Check and install new versions on a timer while the app is open. */
  auto: boolean
  /** Minutes between automatic checks. */
  interval: number
  /** Move the old folder to backups instead of deleting it. */
  backup: boolean
  /** Files of the old folder copied over the new version, as zip-rule patterns (config.lua, data/*.json). */
  keep: string[]
  /** Scripts linked to a granted asset by hand: script path to grant id. */
  links: Record<string, number>
}

export type ServerScriptStatus = 'latest' | 'outdated' | 'unknown' | 'unmatched'

export interface ServerScript {
  path: string
  name: string
  /** The server folder it was found in. */
  server: string
  /** The folders between the server folder and the script, like [tgiann]. */
  folder: string
  /** From fxmanifest.lua. */
  version: string | null
  /** Has the .fxap file of an Asset Escrow copy. Only these are updated automatically. */
  escrowed: boolean
  grantId: number | null
  assetName: string | null
  author: string | null
  /** How the asset was found: a hand link, the app's own install, a Download page unpack, or only the name. Name matches are never updated automatically. */
  matchedBy: 'link' | 'installed' | 'download' | 'name' | null
  portalVersion: string | null
  status: ServerScriptStatus
  /** Why the status is what it is, when that is not obvious. */
  note: string | null
}

export interface GrantChoice {
  id: number
  name: string
  author: string | null
}

export interface ServerState {
  /** null until the first scan. */
  scripts: ServerScript[] | null
  /** The granted assets of the last check, to link a script by hand. */
  grants: GrantChoice[]
  checking: boolean
  updating: boolean
  /** What a running check or update is doing right now. */
  step: string | null
  checkedAt: string | null
  nextCheck: string | null
  error: string | null
}

export interface ServerProgress {
  path: string
  status: 'running' | 'done' | 'error'
  message?: string
  progress?: number
}

export interface PortalAssetDetail {
  id: number
  name: string
  state: string
  versions: PortalVersion[]
}

export interface AssetMapping {
  assetId: number
  assetName: string
}

export interface LastPush {
  version: string
  commit: string | null
  at: string
}

export type DiscordMode = 'webhook' | 'bot'
export type SecretName = 'apiKey' | 'botToken' | 'webhookUrl'

/** The MCP server AI tools reach the app through, on this PC only. */
export interface McpSettings {
  enabled: boolean
  port: number
}

export interface McpState {
  running: boolean
  url: string
  error: string | null
}

export interface UpdateSettings {
  apiDefault: boolean
  discordDefault: boolean
  apiUrl: string
  tebexToken: string
  discordMode: DiscordMode
  discordChannel: string
  /** A role ID, or "here" / "everyone" when those are allowed below. */
  roleId: string | null
  allowHere: boolean
  allowEveryone: boolean
  /** The update API posts the Discord announcement itself (GET /roles, POST /<id>/announce). */
  apiAnnounces: boolean
}

export interface TebexPackage {
  id: number
  name: string
}

export interface DiscordRole {
  id: string
  name: string
  color: number
}

export interface UpdateImage {
  path: string
  name: string
  size: number
  thumb: string
}

export interface UpdatePost {
  api: boolean
  discord: boolean
  package: TebexPackage | null
  roleId: string | null
  /** Ask the update API to post the Discord announcement after the images. */
  apiAnnounce: boolean
  notes: string
  changedFiles: string
  images: string[]
}

export type UpdateTarget = 'api' | 'discord' | 'tebex'

/** A label the user puts on scripts (In development, Discontinued...). */
export interface ScriptTag {
  id: string
  name: string
  /** #rrggbb */
  color: string
}

export interface SyncState {
  signedIn: boolean
  login: string | null
  lastSync: string | null
  syncing: boolean
  error: string | null
  /** The device flow code the user types on GitHub, while a sign-in waits. */
  pending: { userCode: string; url: string } | null
}

export interface AppConfig {
  roots: string[]
  mappings: Record<string, AssetMapping>
  /** The second asset of a script that gets an open source copy of every push. */
  openMappings: Record<string, AssetMapping>
  lastPush: Record<string, LastPush>
  git: Record<string, boolean>
  gitDefault: boolean
  /** Scripts whose switch for a separate Enhanced copy was changed; the others split when they have a stream_enhanced folder. */
  enhanced: Record<string, boolean>
  zipIgnore: string[]
  packages: Record<string, TebexPackage>
  /** The tag picked for each script. null means "No tag"; a script without an entry starts with update.roleId. */
  roles: Record<string, string | null>
  /** The user's tag list, in the order it is shown. */
  tags: ScriptTag[]
  /** Tag ids per script name. */
  scriptTags: Record<string, string[]>
  /** Findings of the secret check the user marked as fine, per script. */
  secretAllow: Record<string, string[]>
  /** Folders that show as one line in the changelog, relative to the script. */
  buildDirs: string[]
  update: UpdateSettings
  encryptJobs: EncryptJob[]
  /** Where bulk downloads go. */
  downloadDir: string | null
  /** Unpack bulk downloads into folders instead of keeping the zips. */
  downloadExtract: boolean
  servers: ServerSettings
  mcp: McpSettings
  /** Which secrets are saved. The values never leave the main process. */
  secrets: Record<SecretName, boolean>
}

export type IgnoreSource = 'default' | 'global' | 'local'

/** The zip a rule is for: the encrypted upload or the open source copy. A rule without one is for both. */
export type ZipCopy = 'escrow' | 'open'

export interface IgnoreRule {
  pattern: string
  source: IgnoreSource
  /** Written `escrow: pattern` or `open: pattern`. */
  copy?: ZipCopy
}

export interface ZipEntry {
  path: string
  name: string
  depth: number
  dir: boolean
  size: number
  files: number
  excludedBy: IgnoreRule | null
  scanned: boolean
}

export interface BundleSpec {
  source: string
  target: string | null
}

export interface BundleItem extends BundleSpec {
  path: string
  name: string
  dir: boolean
  files: number
  size: number
  error: string | null
}

export interface ZipTree {
  rules: IgnoreRule[]
  entries: ZipEntry[]
  includedFiles: number
  includedSize: number
  extras: BundleItem[]
  /** The zip holds a copy for FiveM Legacy and one for GTA V Enhanced. */
  split: boolean
}

export type AuthState = 'unknown' | 'checking' | 'loggedIn' | 'loggedOut'

export interface PushRequest {
  scriptPath: string
  /** null: the push creates a new portal asset named assetName. */
  assetId: number | null
  assetName: string
  version: string
  changelog: string
  git: boolean
  update: UpdatePost | null
  /** Delete the portal version with this number first, then upload under the same number. */
  replace: boolean
  /** Also upload an open source copy to this asset, or to a new asset with this name. */
  open: AssetMapping | { create: string } | null
}

/** Only the open source copy, of the version in fxmanifest.lua. */
export interface OpenPushRequest {
  scriptPath: string
  /** The escrow asset, to take the changelog of the same version from. */
  assetId: number | null
  open: AssetMapping | { create: string }
}

export type PushStepId = 'manifest' | 'zip' | 'versions' | 'upload' | 'process' | 'open' | 'update' | 'git'
export type PushStepStatus = 'pending' | 'running' | 'done' | 'skipped' | 'error'

export interface PushProgress {
  step: PushStepId
  status: PushStepStatus
  message?: string
  progress?: number
}

export interface PushResult {
  ok: boolean
  error?: string
}

export interface SecretFinding {
  /** False for extra content, which .portalignore of the script does not cover. */
  own: boolean
  id: string
  file: string
  line: number
  kind: string
  /** A format that can only be a secret. These stop the push until allowed. */
  sure: boolean
  /** Masked. The real value never leaves the main process. */
  preview: string
  allowed: boolean
}

export interface ManifestIssue {
  directive: string
  entry: string
  problem: string
}

export interface ScriptChecks {
  secrets: SecretFinding[]
  manifest: ManifestIssue[]
  scanned: number
}

export interface PushRecord {
  at: string
  version: string
  assetName: string
  files: number
  size: number
  seconds: number
  replaced: boolean
  outcome: 'live' | 'failed' | 'cancelled'
  message: string | null
}

export type AppUpdateStatus = 'unsupported' | 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'error'

export interface AppUpdateState {
  status: AppUpdateStatus
  current: string
  version: string | null
  notes: string
  percent: number
  portable: boolean
  error: string | null
}

export interface ChangedFile {
  status: 'added' | 'modified' | 'deleted' | 'renamed'
  file: string
}
