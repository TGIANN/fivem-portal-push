import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import yauzl from 'yauzl'
import type { BundleItem } from '../src/shared/types'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }))
let zipIgnore: string[] = []
vi.mock('../src/main/store', () => ({ getConfig: () => ({ zipIgnore, buildDirs: [] }) }))
let extras: BundleItem[] = []
vi.mock('../src/main/bundle', async (real) => ({ ...(await real<typeof import('../src/main/bundle')>()), resolveBundle: async () => extras, bundleError: () => null }))

const { zipResource } = await import('../src/main/zip')
const { openSourceManifest } = await import('../src/main/manifest')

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

describe('zipResource and .tlua', () => {
  it('extra files follow the script\'s own escrow rule; extras elsewhere lose their .tlua', async () => {
    const base = folder({
      'script/fxmanifest.lua': `escrow_ignore { 'open.lua' }`,
      'script/main.lua': '',
      'script/main.tlua': '',
      'extra/open.lua': '',
      'extra/open.tlua': '',
      'extra/shut.lua': '',
      'extra/shut.tlua': '',
      'extra/lib.tlua': '',
      'extra/lib.lua': ''
    })
    const e = join(base, 'extra')
    extras = [
      extra(join(e, 'open.lua'), 'script/open.lua'),
      extra(join(e, 'open.tlua'), 'script/open.tlua'),
      extra(join(e, 'shut.lua'), 'script/shut.lua'),
      extra(join(e, 'shut.tlua'), 'script/shut.tlua'),
      extra(join(e, 'lib.lua'), 'other/lib.lua'),
      extra(join(e, 'lib.tlua'), 'other/lib.tlua')
    ]
    const { path } = await zipResource(join(base, 'script'))
    expect(await entries(path)).toEqual(['other/lib.lua', 'script/fxmanifest.lua', 'script/main.lua', 'script/open.lua', 'script/open.tlua', 'script/shut.lua'])
    rmSync(path)
  })

  it('the open source copy keeps every .tlua, and a .tlua with no built .lua stops the zip', async () => {
    const base = folder({ 'script/fxmanifest.lua': `escrow_ignore { 'x.lua' }`, 'script/main.lua': '', 'script/main.tlua': '' })
    extras = []
    const { path } = await zipResource(join(base, 'script'), openSourceManifest)
    expect(await entries(path)).toEqual(['script/fxmanifest.lua', 'script/main.lua', 'script/main.tlua'])
    rmSync(path)
    writeFileSync(join(base, 'extra.tlua'), '')
    extras = [extra(join(base, 'extra.tlua'), 'script/client/extra.tlua')]
    await expect(zipResource(join(base, 'script'))).rejects.toThrow(/script\/client\/extra\.tlua has no built \.lua/)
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

  it('a cfx-lua-ls project uploads its built Lua without src, and its open source copy keeps src', async () => {
    const base = folder({ 'script/fxmanifest.lua': '', 'script/src/fxmanifest.tlua': '', 'script/src/client/a.tlua': '', 'script/client/a.lua': '' })
    extras = []
    const escrow = await zipResource(join(base, 'script'))
    expect(await entries(escrow.path)).toEqual(['script/client/a.lua', 'script/fxmanifest.lua'])
    rmSync(escrow.path)
    const open = await zipResource(join(base, 'script'), openSourceManifest)
    expect(await entries(open.path)).toEqual(['script/client/a.lua', 'script/fxmanifest.lua', 'script/src/client/a.tlua', 'script/src/fxmanifest.tlua'])
    rmSync(open.path)
    rmSync(join(base, 'script/client/a.lua'))
    await expect(zipResource(join(base, 'script'))).rejects.toThrow(/script\/src\/client\/a\.tlua has no built \.lua/)
  })
})
