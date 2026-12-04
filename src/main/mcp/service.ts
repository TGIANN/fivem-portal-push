import { app } from 'electron'
import type { Server } from 'http'
import type { McpState } from '../../shared/types'
import { log } from '../log'
import { mcpToken } from '../secrets'
import { getConfig } from '../store'
import { appBackend } from './backend'
import { startMcpHttp } from './http'
import { createMcpServer } from './tools'

let http: Server | null = null
let state: McpState = { running: false, url: '', error: null }

export const mcpUrl = (port: number): string => `http://127.0.0.1:${port}/mcp`

export function mcpState(): McpState {
  return state
}

/** The command that adds the server to Claude Code; it holds the token, so it only goes to the clipboard. */
export function mcpCommand(): string {
  return `claude mcp add --transport http --scope user portal-push ${mcpUrl(getConfig().mcp.port)} --header "Authorization: Bearer ${mcpToken()}"`
}

async function stop(): Promise<void> {
  const old = http
  http = null
  if (!old) return
  old.closeAllConnections()
  await new Promise<void>((resolve) => old.close(() => resolve()))
}

let queue: Promise<unknown> = Promise.resolve()

/** Starts, restarts or stops the server to match Settings, one change at a time. */
export function syncMcp(onChange: () => void): Promise<McpState> {
  const next = queue.then(() => apply(onChange))
  queue = next.catch(() => undefined)
  return next
}

async function apply(onChange: () => void): Promise<McpState> {
  await stop()
  const { enabled, port } = getConfig().mcp
  state = { running: false, url: mcpUrl(port), error: null }
  if (!enabled) return state
  try {
    const backend = appBackend(onChange)
    http = await startMcpHttp({ port, token: () => mcpToken(), server: () => createMcpServer(backend, app.getVersion()), log: (l) => log('mcp', l) })
    state = { ...state, running: true }
    log('mcp', `listening on ${state.url}`)
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    state = { ...state, error: code === 'EADDRINUSE' ? `Port ${port} is in use by another program. Pick another port.` : e instanceof Error ? e.message : String(e) }
    log('mcp', `could not start: ${state.error}`)
  }
  return state
}
