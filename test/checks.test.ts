import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }))
vi.mock('../src/main/store', () => ({ getConfig: () => ({ zipIgnore: [], buildDirs: [], openMappings: {}, secretAllow: {} }) }))
vi.mock('../src/main/bundle', async (real) => ({ ...(await real<typeof import('../src/main/bundle')>()), resolveBundle: async () => [] }))

const { runChecks } = await import('../src/main/checks')

let root = ''
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('runChecks', () => {
  it('scans what only the open source copy holds when this push makes it, before a mapping exists', async () => {
    root = mkdtempSync(join(tmpdir(), 'checks-'))
    const files: Record<string, string> = {
      'script/fxmanifest.lua': '',
      'script/.portalignore': 'escrow: dev/\n',
      'script/dev/config.lua': 'webhook = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ab"\n'
    }
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, rel)), { recursive: true })
      writeFileSync(join(root, rel), text)
    }
    const dir = join(root, 'script')
    expect((await runChecks(dir)).secrets.filter((s) => s.file.startsWith('dev/'))).toEqual([])
    expect((await runChecks(dir, true)).secrets.some((s) => s.file === 'dev/config.lua')).toBe(true)
  })
})
