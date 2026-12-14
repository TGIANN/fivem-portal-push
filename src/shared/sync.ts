import type { AppConfig } from './types'

/** The GitHub OAuth App "FiveM Portal Push": its client id is public, the device flow needs no secret. */
export const githubClientId = 'Ov23liTp9SiLaFfybKa6'

/** The file in the user's secret gist. */
export const syncFileName = 'fivem-portal-push-settings.json'

/** Every setting except which secrets are saved: keys, tokens and webhooks never leave the PC. */
export type SyncedSettings = Omit<AppConfig, 'secrets'>

export interface SyncFile {
  format: 1
  updatedAt: string
  settings: Partial<SyncedSettings>
}

export function pickSynced(config: AppConfig): SyncedSettings {
  const { secrets: _, ...settings } = config
  return JSON.parse(JSON.stringify(settings)) as SyncedSettings
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

function isPlain(v: unknown): v is Record<string, Json> {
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

/**
 * Three-way merge of this PC's settings with the ones on GitHub, against the copy both had at the last sync.
 * A value changed on one side only takes that side's change; objects merge key by key, so two PCs that each
 * linked a different script keep both links. A value both sides changed (or a list) keeps this PC's value.
 * `undefined` stands for a missing key: a key one side removed and the other left alone is removed.
 */
export function merge3(base: unknown, local: unknown, remote: unknown): unknown {
  if (sameJson(local, remote)) return local
  if (sameJson(base, local)) return remote
  if (sameJson(base, remote)) return local
  if (isPlain(local) && isPlain(remote)) {
    const b = isPlain(base) ? base : {}
    const out: Record<string, unknown> = {}
    for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const value = merge3(b[key], local[key], remote[key])
      if (value !== undefined) out[key] = value
    }
    return out
  }
  return local
}
