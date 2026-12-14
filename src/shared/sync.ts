import type { AppConfig, UpdateSettings } from './types'

/** The GitHub OAuth App "FiveM Portal Push": its client id is public, the device flow needs no secret. */
export const githubClientId = 'Ov23liTp9SiLaFfybKa6'

/** The file in the user's secret gist. */
export const syncFileName = 'fivem-portal-push-settings.json'

/**
 * Every setting except what belongs to one PC: which secrets are saved (keys, tokens and webhooks never leave
 * it), the update API address (it goes with the API key saved here) and the MCP server switch and port.
 */
export type SyncedSettings = Omit<AppConfig, 'secrets' | 'mcp' | 'update'> & { update: Omit<UpdateSettings, 'apiUrl'> }

export interface SyncFile {
  format: 1
  updatedAt: string
  settings: Partial<SyncedSettings>
}

export function pickSynced(config: AppConfig): SyncedSettings {
  const { secrets: _s, mcp: _m, update, ...rest } = config
  const { apiUrl: _a, ...synced } = update
  return structuredClone({ ...rest, update: synced })
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

export function isPlain(v: unknown): v is Record<string, Json> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => sameJson(v, b[i]))
  if (isPlain(a) && isPlain(b)) {
    const keys = Object.keys(a)
    return keys.length === Object.keys(b).length && keys.every((k) => k in b && sameJson(a[k], b[k]))
  }
  return false
}

/** Which side keeps a value both sides changed: this PC's, or the one on GitHub (a PC's first sync). */
export type Prefer = 'local' | 'remote'

/**
 * Three-way merge of this PC's settings with the ones on GitHub, against the copy both had at the last sync.
 * A value changed on one side only takes that side's change; objects merge key by key, so two PCs that each
 * linked a different script keep both links. Lists of text (folders, zip rules) and lists of items with an
 * `id` (tags, encryption jobs) merge item by item. A value both sides changed keeps the `prefer` side's.
 * `undefined` stands for a missing key: a key one side removed and the other left alone is removed.
 */
export function merge3(base: unknown, local: unknown, remote: unknown, prefer: Prefer = 'local'): unknown {
  if (sameJson(local, remote)) return local
  if (sameJson(base, local)) return remote
  if (sameJson(base, remote)) return local
  if (isPlain(local) && isPlain(remote)) {
    const b = isPlain(base) ? base : {}
    const out: Record<string, unknown> = {}
    for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const value = merge3(b[key], local[key], remote[key], prefer)
      if (value !== undefined) out[key] = value
    }
    return out
  }
  if (Array.isArray(local) && Array.isArray(remote)) {
    const lists = [Array.isArray(base) ? base : [], local, remote]
    if (lists.every((l) => l.every((v) => typeof v === 'string'))) return mergeTexts(lists[0] as string[], local as string[], remote as string[])
    if (lists.every((l) => l.every((v) => isPlain(v) && typeof v.id === 'string'))) return mergeById(lists[0], local, remote, prefer)
  }
  return prefer === 'local' ? local : remote
}

/** Kept: what either side added; gone: what either side removed. */
function mergeTexts(base: string[], local: string[], remote: string[]): string[] {
  const removed = new Set(base.filter((v) => !local.includes(v) || !remote.includes(v)))
  return [...new Set([...local, ...remote])].filter((v) => !removed.has(v))
}

function mergeById(base: unknown[], local: unknown[], remote: unknown[], prefer: Prefer): unknown[] {
  const byId = (list: unknown[]): Map<string, unknown> => new Map(list.map((v) => [(v as { id: string }).id, v]))
  const [b, l, r] = [byId(base), byId(local), byId(remote)]
  const out: unknown[] = []
  for (const id of new Set([...l.keys(), ...r.keys()])) {
    const value = merge3(b.get(id), l.get(id), r.get(id), prefer)
    if (value !== undefined) out.push(value)
  }
  return out
}
