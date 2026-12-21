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
