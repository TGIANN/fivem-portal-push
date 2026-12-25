import { cleanBuildDirs, defaultBuildDirs } from '../shared/buildDirs'
import { cleanTags, defaultTags } from '../shared/tags'
import type { AppConfig, AppUpdateState, BundleItem, BundleSpec, ChangedFile, ConflictChoice, DiscordRole, DownloadConflict, Downloadable, DownloadProgress, EncryptProgress, EncryptStepId, TebexPackage, IgnoreRule, PortalAssetDetail, PushProgress, PushRecord, PushStepId, ScriptChecks, ScriptInfo, ServerProgress, ServerScript, ServerState, ZipEntry, ZipTree } from '../shared/types'
import type { Api } from './index'

const root = 'D:\\FiveM\\resources\\[tgiann]'

const scripts: [string, string, boolean][] = [
  ['tgiann-hud', '2.3.0', false],
  ['tgiann-drift-school', '1.1.4', false],
  ['tgiann-housing', '3.0.0-b2', true],
  ['tgiann-fishing', '1.6.2', false],
  ['tgiann-jobs', '2.0.1', false],
  ['tgiann-radio', '1.2.0', false],
  ['tgiann-arcade', '1.0.3', false],
  ['tgiann-garage', '2.8.0', true],
  ['tgiann-phone', '1.4.0', true],
  ['tgiann-inventory', '4.1.2', false],
  ['tgiann-elevators', '1.0.0', false],
  ['tgiann-heist', '2.2.5', false]
]

const assets = scripts.map(([name], i) => ({ id: 41200 + i * 37, name }))
const assetFor = (name: string) => assets.find((a) => a.name === name)!

const days = (n: number) => new Date(Date.now() - n * 86400000).toISOString()

const config: AppConfig = {
  roots: [root],
  mappings: Object.fromEntries(
    scripts.filter(([name]) => name !== 'tgiann-arcade').map(([name]) => [name, { assetId: assetFor(name).id, assetName: assetFor(name).name }])
  ),
  openMappings: { 'tgiann-phone': { assetId: 52731, assetName: 'tgiann-phone Open Source' } },
  lastPush: { 'tgiann-phone': { version: '1.4.0', commit: null, at: days(6) }, 'tgiann-hud': { version: '2.3.0', commit: null, at: days(2) } },
  git: { 'tgiann-phone': true },
  gitDefault: false,
  enhanced: {},
  zipIgnore: ['*.psd'],
  packages: {},
  roles: {},
  tags: defaultTags,
  scriptTags: { 'tgiann-arcade': ['development'] },
  secretAllow: {},
  buildDirs: defaultBuildDirs,
  update: { apiDefault: true, discordDefault: true, apiUrl: 'https://tgiann.com/api/updates', tebexToken: 'demo', discordMode: 'bot', discordChannel: '813192868906532905', roleId: '1133238864895550002', allowHere: true, allowEveryone: false, apiAnnounces: true },
  encryptJobs: [
    {
      id: 'demo-job',
      source: 'D:\\FiveM\\resources\\[our-need-cfx]',
      target: 'D:\\FiveM\\resources\\[our-cfx]',
      assetId: 49999,
      assetName: 'tgiann-server-pack',
      lastRun: { at: new Date(Date.now() - 3 * 86400000).toISOString(), ok: true, message: '[our-need-cfx] is encrypted into [our-cfx] as 2.0.0.', version: '2.0.0' }
    }
  ],
  downloadDir: 'D:\\FiveM\\downloads',
  downloadExtract: true,
  servers: { dirs: ['D:\\FXServer\\server-data\\resources'], auto: true, interval: 60, backup: true, keep: ['config.lua'], links: {} },
  mcp: { enabled: true, port: 47823 },
  secrets: { apiKey: true, botToken: true, webhookUrl: false }
}

const granted: Downloadable[] = (
  [
    ['bodycam', 'Northwind Studio', 2, 40, true, true],
    ['dealership', 'Northwind Studio', 30, 200, false, true],
    ['fuel-system', 'Lowrider Labs', 5, 90, true, true],
    ['interiors-pack', 'Blocky Maps', 120, 300, false, true],
    ['lockpick-minigame', 'Lowrider Labs', 60, 61, false, true],
    ['mdt', 'Pacific Devs', 1, 15, true, true],
    ['racing-ui', 'Pacific Devs', 14, 150, false, true],
    ['weather-sync', 'Blocky Maps', 400, 410, false, false]
  ] as const
).map(([name, author, updatedDays, receivedDays, updated, active], i) => ({
  key: `asset-grants:${90000 + i}`,
  entity: 'asset-grants',
  entityId: 90000 + i,
  name,
  author,
  version: null,
  updatedAt: days(updatedDays),
  receivedAt: days(receivedDays),
  updated,
  unavailable: active ? null : 'No active version'
}))

const serverDir = 'D:\\FXServer\\server-data\\resources'
const serverRow = (name: string, folder: string, version: string | null, portal: string | null, grant: [number, string, string] | null, extra: Partial<ServerScript> = {}): ServerScript => {
  const status = !grant ? 'unmatched' : !portal || !version ? 'unknown' : version === portal ? 'latest' : 'outdated'
  return { path: `${serverDir}\\${folder}\\${name}`, name, server: serverDir, folder, version, escrowed: true, grantId: grant?.[0] ?? null, assetName: grant?.[1] ?? null, author: grant?.[2] ?? null, matchedBy: grant ? 'installed' : null, portalVersion: portal, status, note: null, ...extra }
}
const serverScripts: ServerScript[] = [
  serverRow('bodycam', '[scripts]', '1.2.0', '1.3.1', [90000, 'bodycam', 'Northwind Studio']),
  serverRow('fuel-system', '[scripts]', '2.0.4', '2.1.0', [90002, 'fuel-system', 'Lowrider Labs']),
  serverRow('mdt', '[police]', '3.4.0', '3.5.2', [90005, 'mdt', 'Pacific Devs']),
  serverRow('dealership', '[scripts]', '1.8.0', '1.8.0', [90001, 'dealership', 'Northwind Studio']),
  serverRow('racing-ui', '[scripts]', '0.9.3', '0.9.3', [90006, 'racing-ui', 'Pacific Devs']),
  serverRow('lockpick', '[minigames]', '1.0.1', '1.0.1', [90004, 'lockpick-minigame', 'Lowrider Labs'], { matchedBy: 'link' }),
  serverRow('weather-sync', '[scripts]', null, '2.2.0', [90007, 'weather-sync', 'Blocky Maps'], { note: 'fxmanifest.lua has no version. Update by hand if needed.' }),
  serverRow('tgiann-core', '[tgiann]', '1.6.0', '1.7.0', [90010, 'tgiann-core', 'TGIANN'], { escrowed: false, note: 'No .fxap file, so this looks like an open copy. It is only updated by hand.' }),
  serverRow('oxmysql', '[standalone]', '2.11.2', null, null),
  serverRow('ox_lib', '[standalone]', '3.30.0', null, null),
  serverRow('es_extended', '[core]', '1.12.4', null, null)
]
const serverState: ServerState = {
  scripts: serverScripts,
  grants: granted.map((g) => ({ id: g.entityId, name: g.name, author: g.author })),
  checking: false,
  updating: false,
  step: null,
  checkedAt: new Date(Date.now() - 4 * 60000).toISOString(),
  nextCheck: new Date(Date.now() + 56 * 60000).toISOString(),
  error: null
}
const serverStateListeners = new Set<(s: ServerState) => void>()
const serverProgressListeners = new Set<(p: ServerProgress) => void>()
const emitServers = () => serverStateListeners.forEach((cb) => cb({ ...serverState, scripts: [...serverScripts] }))

const downloadListeners = new Set<(p: DownloadProgress) => void>()
const emitDownload = (p: DownloadProgress) => downloadListeners.forEach((cb) => cb(p))
let cancelDownloadDemo = false
const conflictListeners = new Set<(c: DownloadConflict[]) => void>()
let answerDemo: ((choices: Record<string, ConflictChoice>) => void) | null = null

const encryptListeners = new Set<(p: EncryptProgress) => void>()
let cancelEncryptDemo = false

const tebexDemo: TebexPackage[] = scripts.map(([name], i) => ({
  id: 5100000 + i,
  name: name.replace('tgiann-', 'TGIANN ').replace(/-(\w)/g, (_, c: string) => ' ' + c.toUpperCase()).replace(/ (\w)/g, (m) => m.toUpperCase())
}))

const rolesDemo: DiscordRole[] = [
  { id: '1133238864895550001', name: 'Customer', color: 0x36ff9f },
  { id: '1133238864895550002', name: 'Update ping', color: 0xff9230 },
  { id: '1133238864895550003', name: 'Beta testers', color: 0x5865f2 }
]

const versionsFor = (name: string): PortalAssetDetail['versions'] => {
  if (name !== 'tgiann-phone') return [{ id: 1, version: scripts.find((s) => s[0] === name)![1], state: 'active', created_at: days(9), changelog: 'Fixes and improvements', is_release_candidate: false }]
  return [
    { id: 5, version: '1.4.0', state: 'active', created_at: days(6), changelog: 'modified:   client/camera.lua\n+new:       shared/hooks.lua', is_release_candidate: false },
    { id: 4, version: '1.4.0-b2', state: 'active', created_at: days(11), changelog: 'Beta: new camera modes', is_release_candidate: true },
    { id: 3, version: '1.3.2', state: 'active', created_at: days(24), changelog: 'modified:   server/main.lua', is_release_candidate: false },
    { id: 2, version: '1.3.1', state: 'active', created_at: days(40), changelog: 'modified:   configs/config.lua', is_release_candidate: false },
    { id: 1, version: '1.3.0', state: 'active', created_at: days(58), changelog: 'First release on the portal', is_release_candidate: false }
  ]
}

const changes: ChangedFile[] = [
  { status: 'modified', file: 'client/camera.lua' },
  { status: 'modified', file: 'client/main.lua' },
  { status: 'modified', file: 'configs/config.lua' },
  { status: 'modified', file: 'languages/en.lua' },
  { status: 'added', file: 'client/integrations/' },
  { status: 'added', file: 'shared/hooks.lua' },
  { status: 'deleted', file: 'server/legacy.lua' },
  { status: 'modified', file: 'ui/build/index.html' }
]

type Spec = [name: string, size: number | Spec[], excludedBy?: IgnoreRule]

const local = (pattern: string): IgnoreRule => ({ pattern, source: 'local' })

const treeSpec: Spec[] = [
  ['art', [['icons.psd', 4812000, { pattern: '*.psd', source: 'global' }], ['icons.png', 182000]]],
  ['client', [['integrations', [['esx.lua', 3100], ['qb.lua', 2900]]], ['camera.lua', 18400], ['editable.lua', 4200], ['main.lua', 26100]]],
  ['configs', [['config.lua', 9800], ['configServer.lua', 1200]]],
  ['docs', [], local('docs/')],
  ['languages', [['en.lua', 5400], ['tr.lua', 5600]]],
  ['server', [['editable.lua', 2300], ['main.lua', 21800]]],
  ['shared', [['hooks.lua', 1900], ['main.lua', 3300]]],
  ['ui', [['build', [['assets', [['index-4f2a.js', 612000], ['index-9c1d.css', 41000]]], ['index.html', 700]]]]],
  ['.portalignore', 12, { pattern: '.portalignore', source: 'default' }],
  ['fxmanifest.lua', 900],
  ['notes.txt', 640, local('notes.txt')]
]

function zipTree(name: string): ZipTree {
  const entries: ZipEntry[] = []
  const walk = (specs: Spec[], prefix: string, depth: number): { size: number; files: number } => {
    let size = 0
    let files = 0
    for (const [name, content, excludedBy = null] of specs) {
      const path = prefix ? `${prefix}/${name}` : name
      const entry: ZipEntry = { path, name, depth, dir: Array.isArray(content), size: 0, files: 0, excludedBy, scanned: true }
      entries.push(entry)
      if (Array.isArray(content)) {
        if (excludedBy) entry.scanned = false
        else Object.assign(entry, walk(content, path, depth + 1))
      } else {
        entry.size = content
        entry.files = 1
      }
      if (!excludedBy) {
        size += entry.size
        files += entry.files
      }
    }
    return { size, files }
  }
  const total = walk(treeSpec, '', 0)
  const rules: IgnoreRule[] = [{ pattern: '.git/', source: 'default' }, { pattern: '*.psd', source: 'global' }, local('docs/'), local('notes.txt')]
  return { rules, entries, includedFiles: total.files, includedSize: total.size, extras, split: config.enhanced[name] ?? false }
}

const demoExtras: BundleItem[] = [
  { source: '../tgiann-core', target: null, path: `${root}\tgiann-core`, name: 'tgiann-core', dir: true, files: 14, size: 86200, error: null },
  { source: '../docs/INSTALL.md', target: null, path: 'D:\FiveM\resources\docs\INSTALL.md', name: 'INSTALL.md', dir: false, files: 1, size: 2100, error: null }
]

let extras: BundleItem[] = [demoExtras[1]]

function setBundle(specs: BundleSpec[]): void {
  extras = specs.flatMap((s) => {
    const item = demoExtras.find((d) => d.source === s.source)
    if (!item) return []
    return [{ ...item, target: s.target, name: s.target ?? item.source.split('/').pop()! }]
  })
}

const listeners = new Set<(p: PushProgress) => void>()
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

let cancelDemo = false

async function push(): Promise<void> {
  cancelDemo = false
  const emit = (step: PushStepId, status: PushProgress['status'], message?: string, progress?: number) => listeners.forEach((cb) => cb({ step, status, message, progress }))
  const steps: [PushStepId, string][] = [
    ['manifest', '1.4.0 → 1.4.1'],
    ['zip', '27 files, 0.91 MB'],
    ['versions', 'Deleted oldest version 1.3.0'],
    ['upload', 'Uploaded'],
    ['process', 'Active on portal'],
    ['open', 'Live on tgiann-phone Open Source'],
    ['update', 'Posted to tgiann.com and Discord'],
    ['git', 'Pushed']
  ]
  for (const [step, message] of steps) {
    emit(step, 'running')
    await wait(step === 'upload' || step === 'process' ? 600 : 350)
    if (cancelDemo) {
      emit(step, 'error', 'Push cancelled.')
      throw new Error('Push cancelled.')
    }
    emit(step, 'done', message, step === 'upload' ? 1 : undefined)
  }
}

let appUpdate: AppUpdateState = { status: 'latest', current: '1.2.0', version: null, notes: '', percent: 0, portable: false, error: null }
const appUpdateListeners = new Set<(s: AppUpdateState) => void>()
const setAppUpdate = (patch: Partial<AppUpdateState>) => {
  appUpdate = { ...appUpdate, ...patch }
  appUpdateListeners.forEach((cb) => cb(appUpdate))
}

function demoChecks(path: string): ScriptChecks {
  const allow = config.secretAllow[path.split('\\').pop()!] ?? []
  const finding = (id: string, file: string, kind: string, sure: boolean, preview: string) => ({ id, file, line: 14, kind, sure, preview, allowed: allow.includes(id), own: true })
  const secrets = path.endsWith('tgiann-garage')
    ? [finding('a1b2c3d4e5f60718', 'server/editable.lua', 'Discord webhook', true, 'discor••••x9')]
    : path.endsWith('tgiann-phone')
      ? [finding('b1b2c3d4e5f60718', 'configs/configServer.lua', 'Possible secret', false, 'ab12cd••••90')]
      : []
  return { secrets, manifest: path.endsWith('tgiann-phone') ? [{ directive: 'client_script', entry: 'client/old.lua', problem: 'File not found' }] : [], scanned: 27 }
}

const demoHistory: PushRecord[] = [
  { at: days(6), version: '1.4.0', assetName: 'tgiann-phone', files: 27, size: 954000, seconds: 41, replaced: false, outcome: 'live', message: null },
  { at: days(11), version: '1.4.0-b2', assetName: 'tgiann-phone', files: 26, size: 921000, seconds: 12, replaced: false, outcome: 'cancelled', message: 'Push cancelled.' },
  { at: days(24), version: '1.3.2', assetName: 'tgiann-phone', files: 26, size: 918000, seconds: 38, replaced: true, outcome: 'failed', message: 'Portal rejected the upload' }
]

export const demoApi: Api = {
  getConfig: async () => config,
  addRoot: async () => config,
  removeRoot: async () => config,
  scanScripts: async () =>
    scripts.map(([name, version, dirty]): ScriptInfo => ({ name, path: `${root}\\${name}`, root, version, gitRoot: 'D:\\FiveM', dirty })),
  checkAuth: async () => ({ ok: true, reason: null }),
  login: async () => true,
  logout: async () => undefined,
  browserLogin: async () => true,
  cancelBrowserLogin: async () => undefined,
  openExtensionFolder: async () => '',
  listAssets: async (search) => assets.filter((a) => a.name.includes(search.toLowerCase())),
  assetDetail: async (id) => {
    if (id === 49999)
      return {
        id,
        name: 'tgiann-server-pack',
        state: 'active',
        versions: [
          { id: 2, version: '2.0.0', state: 'active', created_at: days(3), changelog: 'Encrypted from [our-need-cfx]', is_release_candidate: false },
          { id: 1, version: '1.0.0', state: 'active', created_at: days(200), changelog: '', is_release_candidate: false }
        ]
      }
    const asset = assets.find((a) => a.id === id)!
    return { id, name: asset.name, state: 'active', versions: versionsFor(asset.name) }
  },
  gitChanges: async (path) => (path.endsWith('tgiann-phone') ? { since: 'demo', files: changes } : { since: 'demo', files: [] }),
  zipTree: async (path) => zipTree(path.split('\\').pop()!),
  setLocalIgnore: async () => undefined,
  setGlobalIgnore: async () => config,
  setBundle: async (_, specs) => setBundle(specs),
  addToBundle: async () => setBundle([...extras, ...demoExtras.filter((d) => !extras.some((e) => e.source === d.source))]),
  setUpdateSettings: async (patch) => {
    config.update = { ...config.update, ...patch }
    return { ...config }
  },
  setSecret: async (name, value) => {
    config.secrets = { ...config.secrets, [name]: Boolean(value) }
    return { ...config }
  },
  checkUpdateTarget: async (target) => (target === 'tebex' ? `${tebexDemo.length} packages found` : target === 'api' ? 'Connected to TGIANN Store' : 'Connected to #updates, 3 roles'),
  tebexPackages: async () => tebexDemo,
  discordRoles: async () => rolesDemo,
  apiRoles: async () => rolesDemo,
  pickImages: async () => [],
  postUpdate: async () => 'Posted to tgiann.com and Discord',
  setGitDefault: async (value) => {
    config.gitDefault = value
    config.git = {}
    return { ...config }
  },
  setBuildDirs: async (dirs) => {
    config.buildDirs = cleanBuildDirs(dirs)
    return { ...config }
  },
  setOpenAsset: async (path, asset) => {
    const name = path.split('\\').pop()!
    if (asset) config.openMappings[name] = asset
    else delete config.openMappings[name]
    return { ...config }
  },
  setEnhanced: async (path, on) => {
    config.enhanced[path.split('\\').pop()!] = on
    return { ...config }
  },
  saveTags: async (tags) => {
    config.tags = cleanTags(tags)
    return { ...config }
  },
  setScriptTags: async (path, ids) => {
    const name = path.split('\\').pop()!
    config.scriptTags = { ...config.scriptTags, [name]: ids }
    return { ...config }
  },
  rememberUpdate: async (path, patch) => {
    const name = path.split('\\').pop()!
    if (patch.package) config.packages[name] = patch.package
    if (patch.roleId !== undefined) config.roles[name] = patch.roleId
    return { ...config }
  },
  getAppUpdate: async () => appUpdate,
  checkAppUpdate: async () => setAppUpdate({ status: 'available', version: '1.3.0', notes: 'New\n\n• Replace a version that is already on the portal\n• The role and package stay saved for each script' }),
  downloadAppUpdate: async () => {
    for (const percent of [12, 38, 64, 91]) {
      setAppUpdate({ status: 'downloading', percent })
      await wait(300)
    }
    setAppUpdate({ status: 'ready', percent: 100 })
  },
  installAppUpdate: async () => setAppUpdate({ status: 'latest', current: '1.3.0', version: null, notes: '', percent: 0 }),
  onAppUpdate: (cb) => {
    appUpdateListeners.add(cb)
    return () => appUpdateListeners.delete(cb)
  },
  push,
  pushOpen: async () => {
    throw new Error('The demo does not push open source copies.')
  },
  cancelPush: async () => {
    cancelDemo = true
  },
  runChecks: async (path) => demoChecks(path),
  allowSecret: async (path, id, allowed) => {
    const name = path.split('\\').pop()!
    const rest = (config.secretAllow[name] ?? []).filter((x) => x !== id)
    config.secretAllow[name] = allowed ? [...rest, id] : rest
    return { ...config }
  },
  pushHistory: async () => demoHistory,
  openPath: async () => '',
  openLog: async () => '',
  onPushProgress: (cb) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  },
  downloadVersion: async (_, versionId) => {
    for (const progress of [0.2, 0.5, 0.8]) {
      emitDownload({ key: `version:${versionId}`, status: 'running', progress })
      await wait(250)
    }
    emitDownload({ key: `version:${versionId}`, status: 'done' })
    return 'D:\\FiveM\\downloads\\tgiann-phone-1.4.0.zip'
  },
  showDownloaded: async () => undefined,
  listDownloadables: async (entity) =>
    entity === 'asset-grants'
      ? granted
      : scripts.map(([name, version], i) => ({ key: `assets:${assetFor(name).id}`, entity: 'assets', entityId: assetFor(name).id, name, author: null, version, updatedAt: days(i * 7 + 1), receivedAt: null, updated: false, unavailable: null })),
  pickDownloadDir: async () => config,
  setDownloadExtract: async (on) => {
    config.downloadExtract = on
    return { ...config }
  },
  openDownloadDir: async () => '',
  startDownloads: async (keys) => {
    cancelDownloadDemo = false
    let done = 0
    let skipped = 0
    // The first two unzipped downloads find their folder already there: one from an earlier download, one not.
    const taken = config.downloadExtract ? keys.slice(0, 2) : []
    for (const key of keys) {
      if (cancelDownloadDemo) break
      for (const progress of [0.15, 0.45, 0.8]) {
        emitDownload({ key, status: 'running', progress })
        await wait(120)
      }
      if (taken.includes(key)) {
        emitDownload({ key, status: 'running', message: 'Waiting for your choice', version: '1.2.0' })
        continue
      }
      emitDownload({ key, status: 'done', message: config.downloadExtract ? 'Unpacked' : 'Saved', version: '1.2.0' })
      done++
    }
    if (!taken.length) return { done, failed: 0, skipped }
    const name = (key: string) => granted.find((g) => g.key === key)?.name ?? key
    const choices = cancelDownloadDemo
      ? {}
      : await new Promise<Record<string, ConflictChoice>>((resolve) => {
          answerDemo = resolve
          conflictListeners.forEach((cb) => cb(taken.map((key, i) => ({ id: key, name: name(key), existing: name(key), asset: name(key), sameAsset: i === 0 }))))
        })
    for (const key of taken) {
      const replaced = choices[key] === 'replace'
      emitDownload({ key, status: replaced ? 'done' : 'skipped', message: replaced ? `Unpacked to ${name(key)}` : `Kept the ${name(key)} already there`, version: '1.2.0' })
      if (replaced) done++
      else skipped++
    }
    return { done, failed: 0, skipped }
  },
  cancelDownloads: async () => {
    cancelDownloadDemo = true
    answerDemo?.({})
    answerDemo = null
  },
  onDownloadProgress: (cb) => {
    downloadListeners.add(cb)
    return () => downloadListeners.delete(cb)
  },
  onDownloadConflicts: (cb) => {
    conflictListeners.add(cb)
    return () => conflictListeners.delete(cb)
  },
  resolveConflicts: async (choices) => {
    answerDemo?.(choices)
    answerDemo = null
  },
  addEncryptJob: async () => {
    config.encryptJobs = [...config.encryptJobs, { id: `demo-${Date.now()}`, source: '', target: '', assetId: null, assetName: null, lastRun: null }]
    return { ...config }
  },
  removeEncryptJob: async (id) => {
    config.encryptJobs = config.encryptJobs.filter((j) => j.id !== id)
    return { ...config }
  },
  pickEncryptFolder: async () => config,
  updateEncryptJob: async (id, patch) => {
    config.encryptJobs = config.encryptJobs.map((j) => (j.id === id ? { ...j, ...patch } : j))
    return { ...config }
  },
  openEncryptFolder: async () => '',
  runEncryptJob: async (jobId) => {
    cancelEncryptDemo = false
    const emit = (step: EncryptStepId, status: EncryptProgress['status'], message?: string, progress?: number) => encryptListeners.forEach((cb) => cb({ jobId, step, status, message, progress }))
    const steps: [EncryptStepId, string][] = [
      ['scan', 'No keys or webhooks in 2,814 files'],
      ['zip', '2,814 files, 212.4 MB'],
      ['versions', 'Deleted 2.0.0 to upload it again'],
      ['upload', '212.4 MB'],
      ['process', 'Active on portal'],
      ['download', '198.7 MB'],
      ['extract', '2,790 files in D:\\FiveM\\resources\\[our-cfx]']
    ]
    for (const [step, message] of steps) {
      emit(step, 'running')
      await wait(300)
      if (cancelEncryptDemo) {
        emit(step, 'error', 'Cancelled.')
        throw new Error('Cancelled.')
      }
      emit(step, 'done', message, step === 'upload' || step === 'download' ? 1 : undefined)
    }
    config.encryptJobs = config.encryptJobs.map((j) => (j.id === jobId ? { ...j, lastRun: { at: new Date().toISOString(), ok: true, message: '[our-need-cfx] is encrypted into [our-cfx] as 2.0.0.', version: '2.0.0' } } : j))
    return { ...config }
  },
  cancelEncryptJob: async () => {
    cancelEncryptDemo = true
  },
  onEncryptProgress: (cb) => {
    encryptListeners.add(cb)
    return () => encryptListeners.delete(cb)
  },
  getServers: async () => ({ ...serverState, scripts: [...serverScripts] }),
  addServerDir: async () => config,
  removeServerDir: async () => config,
  checkServers: async () => {
    serverState.checking = true
    emitServers()
    await wait(600)
    serverState.checking = false
    serverState.checkedAt = new Date().toISOString()
    emitServers()
  },
  updateServerScripts: async (paths) => {
    serverState.updating = true
    emitServers()
    for (const path of paths) {
      const row = serverScripts.find((s) => s.path === path)
      if (!row) continue
      for (const progress of [0.2, 0.55, 0.9]) {
        serverProgressListeners.forEach((cb) => cb({ path, status: 'running', message: `Downloading ${row.portalVersion}`, progress }))
        await wait(150)
      }
      Object.assign(row, { version: row.portalVersion, status: 'latest', note: null })
      serverProgressListeners.forEach((cb) => cb({ path, status: 'done', message: `Updated to ${row.portalVersion}, kept 1 of your files` }))
    }
    serverState.updating = false
    emitServers()
    return { done: paths.length, failed: 0 }
  },
  cancelServerUpdates: async () => undefined,
  setServerSettings: async (patch) => {
    config.servers = { ...config.servers, ...patch }
    return { ...config }
  },
  linkServerScript: async () => undefined,
  openServerBackups: async () => '',
  onServerState: (cb) => {
    serverStateListeners.add(cb)
    return () => serverStateListeners.delete(cb)
  },
  onServerProgress: (cb) => {
    serverProgressListeners.add(cb)
    return () => serverProgressListeners.delete(cb)
  },
  onOpenScript: () => () => undefined,
  onConfigChanged: () => () => undefined,
  mcpState: async () => ({ running: config.mcp.enabled, url: `http://127.0.0.1:${config.mcp.port}/mcp`, error: null }),
  setMcp: async (patch) => {
    config.mcp = { ...config.mcp, ...patch }
    return { running: config.mcp.enabled, url: `http://127.0.0.1:${config.mcp.port}/mcp`, error: null }
  },
  copyMcpCommand: async () => undefined,
  rotateMcpToken: async () => undefined,
  syncState: async () => ({ signedIn: false, login: null, lastSync: null, syncing: false, error: null, pending: null }),
  syncLogin: async () => undefined,
  syncCancelLogin: async () => undefined,
  syncNow: async () => undefined,
  syncSignOut: async () => undefined,
  onSyncState: () => () => undefined
}
