import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it, vi } from 'vitest'
import { createMcpServer, type McpBackend } from '../src/main/mcp/tools'

function fakeBackend(): McpBackend {
  return {
    listScripts: vi.fn(async () => [{ name: 'tgiann-hud', version: '2.3.0' }]),
    scriptDetails: vi.fn(async (s) => ({ name: s })),
    findAssets: vi.fn(async () => [{ id: 1, name: 'tgiann-hud' }]),
    asset: vi.fn(async (id) => ({ id, versions: [] })),
    link: vi.fn(async (s, p) => ({ script: s, ...p })),
    tebexPackages: vi.fn(async () => []),
    planPush: vi.fn(async (s, o) => ({ script: s, ...o, problems: [] })),
    startPush: vi.fn(async () => {
      throw new Error('A push or encryption is already running in the app.')
    }),
    pushStatus: vi.fn(() => ({ id: 'abc', status: 'running' })),
    cancelPush: vi.fn(() => 'Nothing is uploading.'),
    pushOpenSource: vi.fn(async () => ({ jobId: 'x' })),
    postUpdate: vi.fn(async () => 'Posted'),
    upgrade: vi.fn(async () => ({ versionId: 5 }))
  }
}

async function connect(backend: McpBackend): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair()
  await createMcpServer(backend, '0.0.0-test').connect(a)
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(b)
  return client
}

const text = (r: unknown): string => ((r as { content: { text: string }[] }).content[0]?.text ?? '')

describe('MCP tools', () => {
  it('lists every tool, read-only ones marked', async () => {
    const client = await connect(fakeBackend())
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name).sort()).toEqual(
      ['cancel_push', 'find_portal_assets', 'link_script', 'list_scripts', 'plan_push', 'portal_asset', 'post_update', 'push_open_source_copy', 'push_script', 'push_status', 'script_details', 'tebex_packages', 'upgrade_for_enhanced'].sort()
    )
    expect(tools.find((t) => t.name === 'plan_push')?.annotations?.readOnlyHint).toBe(true)
    expect(tools.find((t) => t.name === 'push_script')?.annotations?.destructiveHint).toBe(true)
  })

  it('passes push options to the backend in its own names', async () => {
    const backend = fakeBackend()
    const client = await connect(backend)
    const r = await client.callTool({ name: 'plan_push', arguments: { script: 'tgiann-hud', version: '2.3.1', notes: '- Fix', open_source: false, create_asset: undefined } })
    expect(r.isError).toBeFalsy()
    expect(backend.planPush).toHaveBeenCalledWith('tgiann-hud', { version: '2.3.1', notes: '- Fix', changelog: undefined, createAsset: undefined, openSource: false, git: undefined, replace: undefined })
    expect(JSON.parse(text(r)).version).toBe('2.3.1')
  })

  it('refuses a bad version before the backend sees it', async () => {
    const backend = fakeBackend()
    const client = await connect(backend)
    const r = await client.callTool({ name: 'push_script', arguments: { script: 'tgiann-hud', version: 'latest' } })
    expect(r.isError).toBe(true)
    expect(backend.startPush).not.toHaveBeenCalled()
  })

  it('returns backend errors as tool errors', async () => {
    const client = await connect(fakeBackend())
    const r = await client.callTool({ name: 'push_script', arguments: { script: 'tgiann-hud' } })
    expect(r.isError).toBe(true)
    expect(text(r)).toMatch(/already running/)
  })

  it('passes null to remove a link and leaves out fields not given', async () => {
    const backend = fakeBackend()
    const client = await connect(backend)
    await client.callTool({ name: 'link_script', arguments: { script: 'tgiann-hud', open_source_asset_id: null } })
    expect(backend.link).toHaveBeenCalledWith('tgiann-hud', { assetId: undefined, openSourceAssetId: null, tebexPackageId: undefined, roleId: undefined })
  })

  it('refuses a role that is not an id, here or everyone', async () => {
    const backend = fakeBackend()
    const client = await connect(backend)
    const r = await client.callTool({ name: 'link_script', arguments: { script: 'tgiann-hud', role_id: '@admins' } })
    expect(r.isError).toBe(true)
    expect(backend.link).not.toHaveBeenCalled()
  })
})
