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
      'open/fxmanifest.lua': `escrow_ignore { '**/*.lua' }`,
      'open/a.lua': '',
      'open/a.tlua': '',
      'closed/fxmanifest.lua': `fx_version 'cerulean'`,
      'closed/b.lua': '',
      'closed/b.tlua': ''
    })
    expect(await rels(dir)).toEqual(['closed/b.lua', 'closed/fxmanifest.lua', 'open/a.lua', 'open/a.tlua', 'open/fxmanifest.lua'])
  })

  it('names a dropped .tlua that has no built .lua', async () => {
    const dir = folder({ 'fxmanifest.lua': '', 'a.tlua': '', 'b.tlua': '', 'b.lua': '' })
    const dropped: string[] = []
    const files = await includedFiles(dir, { dropped })
    expect(unbuiltTlua(dropped, files)).toEqual(['a.tlua'])
  })
})
