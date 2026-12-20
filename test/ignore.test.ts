import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }))
vi.mock('../src/main/store', () => ({ getConfig: () => ({ zipIgnore: [], buildDirs: [] }) }))

const { compileScript, includedFiles, unbuiltTlua } = await import('../src/main/ignore')
const { openSourceManifest } = await import('../src/main/manifest')

let root = ''
afterEach(() => rmSync(root, { recursive: true, force: true }))

function folder(files: Record<string, string>): string {
  root = mkdtempSync(join(tmpdir(), 'tlua-'))
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

const rels = async (dir: string, opts?: Parameters<typeof includedFiles>[1]): Promise<string[]> => (await includedFiles(dir, opts)).map((f) => f.rel).sort()

describe('includedFiles and .tlua', () => {
  it('leaves out the .tlua of an encrypted .lua and keeps the open one', async () => {
    const dir = folder({
      'fxmanifest.lua': `escrow_ignore { 'client/editable.lua' }`,
      'client/main.lua': '',
      'client/main.tlua': '',
      'client/editable.lua': '',
      'client/editable.tlua': ''
    })
    const dropped: string[] = []
    expect(await rels(dir, { dropped })).toEqual(['client/editable.lua', 'client/editable.tlua', 'client/main.lua', 'fxmanifest.lua'])
    expect(dropped).toEqual(['client/main.tlua'])
    expect(compileScript(dir)('client/main.tlua', false)?.source).toBe('escrow')
    expect(compileScript(dir)('client/editable.tlua', false)).toBeNull()
  })

  it('keeps every .tlua in the open source copy', async () => {
    const dir = folder({ 'fxmanifest.lua': `escrow_ignore { 'x.lua' }`, 'client/main.lua': '', 'client/main.tlua': '' })
    expect(await rels(dir, { manifest: openSourceManifest })).toEqual(['client/main.lua', 'client/main.tlua', 'fxmanifest.lua'])
  })

  it('reads the manifest of each resource inside a folder', async () => {
    const dir = folder({
      'open/fxmanifest.lua': `escrow_ignore { '*.lua', '**/*.lua' }`,
      'open/a.lua': '',
      'open/a.tlua': '',
      'closed/fxmanifest.lua': `fx_version 'cerulean'`,
      'closed/b.lua': '',
      'closed/b.tlua': ''
    })
    expect(await rels(dir)).toEqual(['closed/b.lua', 'closed/fxmanifest.lua', 'open/a.lua', 'open/a.tlua', 'open/fxmanifest.lua'])
  })

  it('judges extra content placed inside a script by the script\'s own rule', async () => {
    const dir = folder({ 'fxmanifest.lua': `escrow_ignore { 'lib/open.lua' }`, 'open.lua': '', 'open.tlua': '', 'shut.lua': '', 'shut.tlua': '' })
    const { escrowOpen } = await import('../src/shared/tlua')
    const open = escrowOpen(`escrow_ignore { 'lib/open.lua' }`)
    expect(await rels(dir, { inside: { open, at: 'lib' } })).toEqual(['fxmanifest.lua', 'open.lua', 'open.tlua', 'shut.lua'])
    expect(await rels(dir, { inside: { open: null, at: 'lib' } })).toEqual(['fxmanifest.lua', 'open.lua', 'shut.lua'])
  })

  it('names a dropped .tlua that has no built .lua', async () => {
    const dir = folder({ 'fxmanifest.lua': '', 'a.tlua': '', 'b.tlua': '', 'b.lua': '' })
    const dropped: string[] = []
    const files = await includedFiles(dir, { dropped })
    expect(unbuiltTlua(dir, dropped, files)).toEqual(['a.tlua'])
  })

  it('reads a cfx-lua-ls project: src/a.tlua builds to a.lua, and escrow_ignore of a.lua opens it', async () => {
    const dir = folder({
      'fxmanifest.lua': `escrow_ignore { 'client/editable.lua' }`,
      'src/fxmanifest.tlua': '',
      'src/client/main.tlua': '',
      'src/client/editable.tlua': '',
      'src/client/new.tlua': '',
      'client/main.lua': '',
      'client/editable.lua': ''
    })
    const dropped: string[] = []
    const files = await includedFiles(dir, { dropped })
    expect(files.map((f) => f.rel).sort()).toEqual(['client/editable.lua', 'client/main.lua', 'fxmanifest.lua', 'src/client/editable.tlua'])
    expect(unbuiltTlua(dir, dropped, files)).toEqual(['src/client/new.tlua'])
    expect(await rels(dir, { manifest: openSourceManifest, copy: 'open' })).toContain('src/client/main.tlua')
  })
})
