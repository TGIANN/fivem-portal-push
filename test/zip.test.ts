import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import yauzl from 'yauzl'
import type { BundleItem } from '../src/shared/types'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }))
let zipIgnore: string[] = []
let enhanced: Record<string, boolean> = {}
vi.mock('../src/main/store', () => ({ getConfig: () => ({ zipIgnore, buildDirs: [], enhanced }) }))
let extras: BundleItem[] = []
vi.mock('../src/main/bundle', async (real) => ({ ...(await real<typeof import('../src/main/bundle')>()), resolveBundle: async () => extras, bundleError: () => null }))

const { zipResource } = await import('../src/main/zip')
const { gameManifest, openSourceManifest } = await import('../src/main/manifest')

let root = ''
afterEach(() => rmSync(root, { recursive: true, force: true }))

function folder(files: Record<string, string>): string {
  root = mkdtempSync(join(tmpdir(), 'zip-'))
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

function entries(zip: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    yauzl.open(zip, { lazyEntries: true }, (err, z) => {
      if (err || !z) return reject(err)
      const out: string[] = []
      z.on('entry', (e: yauzl.Entry) => (out.push(e.fileName), z.readEntry()))
      z.on('end', () => (z.close(), resolve(out.sort())))
      z.readEntry()
    })
  })
}

const extra = (path: string, name: string, dir = false): BundleItem => ({ source: path, target: name, path, name, dir, files: 1, size: 0, error: null })

describe('zipResource', () => {
  it('puts extra files and folders at their place in the zip', async () => {
    const base = folder({ 'script/fxmanifest.lua': '', 'script/main.lua': '', 'extra/one.lua': '', 'extra/lib/a.lua': '', 'extra/lib/.git/x': '' })
    extras = [extra(join(base, 'extra/one.lua'), 'script/client/one.lua'), extra(join(base, 'extra/lib'), 'other/lib', true)]
    const { path, files } = await zipResource(join(base, 'script'))
    expect(await entries(path)).toEqual(['other/lib/a.lua', 'script/client/one.lua', 'script/fxmanifest.lua', 'script/main.lua'])
    expect(files).toBe(4)
    rmSync(path)
  })

  it('leaves a leftover .tlua source out', async () => {
    const base = folder({ 'script/fxmanifest.lua': '', 'script/client/main.lua': '', 'script/client/main.tlua': '' })
    extras = []
    const { path } = await zipResource(join(base, 'script'))
    expect(await entries(path)).toEqual(['script/client/main.lua', 'script/fxmanifest.lua'])
    rmSync(path)
  })

  it('the open source copy rewrites only the zipped manifest', async () => {
    const base = folder({ 'script/fxmanifest.lua': `escrow_ignore { 'x.lua' }`, 'script/main.lua': '' })
    extras = []
    const { path } = await zipResource(join(base, 'script'), () => '-- open')
    expect(await entries(path)).toEqual(['script/fxmanifest.lua', 'script/main.lua'])
    rmSync(path)
  })
})

describe('Legacy and Enhanced apart', () => {
  afterEach(() => (enhanced = {}))

  const manifest = `fx_version 'cerulean'\ngames { "gta5", "gta5enhanced" }\nfiles { 'stream/*.ytyp' }\ndata_file 'DLC_ITYP_REQUEST' "stream/a.ytyp"\n`
  const script = { 'script/fxmanifest.lua': manifest, 'script/main.lua': '', 'script/stream/a.ytyp': 'old', 'script/stream_enhanced/a.ytyp': 'new' }

  it('gives each game its own stream folder, when the script has stream_enhanced', async () => {
    const base = folder({ ...script, 'extra/one.lua': '', 'extra/README.md': '' })
    extras = [extra(join(base, 'extra/one.lua'), 'script/client/one.lua'), extra(join(base, 'extra/README.md'), 'README.md')]
    const { path, split, files } = await zipResource(join(base, 'script'))
    const list = await entries(path)
    expect(list).toEqual([
      'README.md',
      '[enhanced]/script/client/one.lua',
      '[enhanced]/script/fxmanifest.lua',
      '[enhanced]/script/main.lua',
      '[enhanced]/script/stream_enhanced/a.ytyp',
      'script/client/one.lua',
      'script/fxmanifest.lua',
      'script/main.lua',
      'script/stream/a.ytyp'
    ])
    expect([split, files]).toEqual([true, list.length])
    rmSync(path)
  })

  it('follows the switch of the script', async () => {
    const base = folder({ ...script, 'plain/fxmanifest.lua': `game 'gta5'`, 'plain/stream/a.ycd': '' })
    extras = []
    enhanced = { script: false, plain: true }
    const off = await zipResource(join(base, 'script'))
    expect(await entries(off.path)).toEqual(['script/fxmanifest.lua', 'script/main.lua', 'script/stream/a.ytyp', 'script/stream_enhanced/a.ytyp'])
    rmSync(off.path)
    const on = await zipResource(join(base, 'plain'))
    expect(await entries(on.path)).toEqual(['[enhanced]/plain/fxmanifest.lua', '[enhanced]/plain/stream/a.ycd', 'plain/fxmanifest.lua', 'plain/stream/a.ycd'])
    rmSync(on.path)
  })

  it('names one game per manifest and points stream paths at stream_enhanced', () => {
    expect(gameManifest(manifest, 'gta5', true)).toBe(manifest.replace(`games { "gta5", "gta5enhanced" }`, `games { 'gta5' }`))
    expect(gameManifest(manifest, 'gta5enhanced', true)).toBe(`fx_version 'cerulean'\ngames { 'gta5enhanced' }\nfiles { 'stream_enhanced/*.ytyp' }\ndata_file 'DLC_ITYP_REQUEST' "stream_enhanced/a.ytyp"\n`)
    expect(gameManifest(manifest, 'gta5enhanced', false)).toContain(`'stream/*.ytyp'`)
  })

  it.each([
    [`game 'gta5'\r\nversion '1'\r\n`, `games { 'gta5enhanced' }\r\nversion '1'\r\n`],
    [`games({\n  'rdr3', -- red\n  'gta5'\n})\nversion '1'`, `games { 'gta5enhanced' }\nversion '1'`],
    [`game 'gta5'\ngame 'rdr3'\n-- game 'gta5'\n`, `games { 'gta5enhanced' }\n\n-- game 'gta5'\n`],
    [`description 'Phone game'\ngame 'gta5'`, `description 'Phone game'\ngames { 'gta5enhanced' }`],
    [`game 'gta5'\ndependencies { 'ps-mini-game', 'ox_lib' }`, `games { 'gta5enhanced' }\ndependencies { 'ps-mini-game', 'ox_lib' }`],
    [`--[[\ngame 'rdr3'\n]]\ngame 'gta5' -- it's`, `--[[\ngame 'rdr3'\n]]\ngames { 'gta5enhanced' } -- it's`],
    [`fx_version 'cerulean' game 'gta5'`, `fx_version 'cerulean' games { 'gta5enhanced' }`],
    [`version '1'`, `games { 'gta5enhanced' }\nversion '1'`]
  ])('reads the game written as %j', (from, to) => expect(gameManifest(from, 'gta5enhanced', false)).toBe(to))

  it('makes no Legacy copy of a script only for Enhanced', async () => {
    const base = folder({ 'script/fxmanifest.lua': `games { 'gta5enhanced' }`, 'script/stream_enhanced/a.ytd': '' })
    extras = []
    const { path, split } = await zipResource(join(base, 'script'))
    expect(await entries(path)).toEqual(['script/fxmanifest.lua', 'script/stream_enhanced/a.ytd'])
    expect(split).toBe(false)
    rmSync(path)
  })

  it('keeps RedM in the Legacy copy', () => {
    expect(gameManifest(`games { 'rdr3', 'gta5', 'gta5enhanced' }`, 'gta5', false)).toContain(`games { 'gta5', 'rdr3' }`)
  })
})

describe('rules for one zip', () => {
  afterEach(() => (zipIgnore = []))

  it('an escrow: rule leaves a file out of the upload only, an open: rule out of the open source copy only', async () => {
    const base = folder({ 'script/fxmanifest.lua': '', 'script/main.lua': '', 'script/docs/a.md': '', 'script/notes.txt': '', 'script/both.psd': '' })
    extras = []
    zipIgnore = ['escrow: docs/', 'open:notes.txt', '*.psd']
    writeFileSync(join(base, 'script/.portalignore'), 'open: main.lua\n')
    const escrow = await zipResource(join(base, 'script'))
    expect(await entries(escrow.path)).toEqual(['script/fxmanifest.lua', 'script/main.lua', 'script/notes.txt'])
    rmSync(escrow.path)
    const open = await zipResource(join(base, 'script'), openSourceManifest)
    expect(await entries(open.path)).toEqual(['script/docs/a.md', 'script/fxmanifest.lua'])
    rmSync(open.path)
  })
})
