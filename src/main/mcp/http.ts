import { createHash, timingSafeEqual } from 'crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'

export interface McpHttpOptions {
  port: number
  /** Read on every request, so a new token works without a restart. */
  token: () => string
  /** A fresh server per request: the endpoint keeps no session. */
  server: () => McpServer
  log?: (line: string) => void
}

const digest = (s: string): Buffer => createHash('sha256').update(s).digest()

function send(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }))
}

/**
 * Why a request is refused, or null. Only this PC can reach the port; the token keeps out other programs and
 * users on it, and a browser page is refused outright: it sends an Origin, and it may point any host name at
 * 127.0.0.1 (DNS rebinding), which the Host check stops.
 */
export function refuse(req: Pick<IncomingMessage, 'headers' | 'url'>, port: number, token: string): { status: number; message: string } | null {
  const host = req.headers.host ?? ''
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return { status: 403, message: 'Unknown host' }
  if (req.headers.origin !== undefined) return { status: 403, message: 'Browsers can not use this endpoint' }
  if ((req.url ?? '').split('?')[0] !== '/mcp') return { status: 404, message: 'Not found: the endpoint is /mcp' }
  const auth = req.headers.authorization ?? ''
  const given = auth.startsWith('Bearer ') ? auth.slice(7).trim() : ''
  if (!given || !timingSafeEqual(digest(given), digest(token))) return { status: 401, message: 'Missing or wrong bearer token: copy the command from Settings again' }
  return null
}

async function readBody(req: IncomingMessage, limit: number): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > limit) throw new Error('Request too large')
    chunks.push(chunk as Buffer)
  }
  return size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined
}

export function startMcpHttp(opts: McpHttpOptions): Promise<Server> {
  // A program without the token could fill the log; one line a minute is enough to see it.
  let loggedAt = 0
  const http = createServer(async (req, res) => {
    let refused: ReturnType<typeof refuse>
    try {
      refused = refuse(req, opts.port, opts.token())
    } catch (e) {
      opts.log?.(`token unavailable: ${e instanceof Error ? e.message : String(e)}`)
      return send(res, 500, 'The app could not read its MCP token')
    }
    if (refused) {
      if (Date.now() - loggedAt > 60_000) {
        loggedAt = Date.now()
        opts.log?.(`refused ${req.method} ${(req.url ?? '').slice(0, 100)}: ${refused.message} (more refusals in the next minute are not logged)`)
      }
      return send(res, refused.status, refused.message)
    }
    if (req.method !== 'POST') return send(res, 405, 'Only POST: this endpoint keeps no session')
    let body: unknown
    try {
      body = await readBody(req, 4 * 1024 * 1024)
    } catch (e) {
      return send(res, 400, e instanceof Error ? e.message : 'Bad request')
    }
    const server = opts.server()
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    res.on('close', () => {
      void transport.close()
      void server.close()
    })
    try {
      await server.connect(transport)
      await transport.handleRequest(req, res, body)
    } catch (e) {
      opts.log?.(`request failed: ${e instanceof Error ? e.message : String(e)}`)
      if (!res.headersSent) send(res, 500, 'Internal error')
    }
  })
  return new Promise((resolve, reject) => {
    http.once('error', reject)
    http.listen(opts.port, '127.0.0.1', () => {
      http.off('error', reject)
      resolve(http)
    })
  })
}
