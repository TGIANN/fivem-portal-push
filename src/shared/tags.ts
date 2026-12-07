import type { ScriptTag } from './types'
import { isBetaVersion } from './version'

/** Colors offered in the tag editor; any #rrggbb works too. */
export const tagColors = ['#ff9230', '#8e8e93', '#ff4245', '#ffd60a', '#36ff9f', '#40c8e0', '#0a84ff', '#bf5af2', '#ff375f']

export const defaultTags: ScriptTag[] = [
  { id: 'development', name: 'In development', color: '#ff9230' },
  { id: 'discontinued', name: 'Discontinued', color: '#8e8e93' }
]

/** Shown on every script whose manifest version is a beta. It is not saved and cannot be removed. */
export const betaTag: ScriptTag = { id: 'beta', name: 'Beta', color: '#bf5af2' }

const hex = /^#[0-9a-f]{6}$/i

/** Keeps only valid, unique tags; the reserved beta id is never stored. */
export function cleanTags(tags: unknown): ScriptTag[] {
  const out: ScriptTag[] = []
  for (const t of Array.isArray(tags) ? tags : []) {
    const name = String(t?.name ?? '').trim().slice(0, 32)
    const id = String(t?.id ?? '').trim().slice(0, 64)
    if (!name || !id || id === betaTag.id || out.some((o) => o.id === id || o.name.toLowerCase() === name.toLowerCase())) continue
    out.push({ id, name, color: hex.test(String(t?.color)) ? String(t.color).toLowerCase() : tagColors[0] })
  }
  return out
}

/** The tags a script shows: beta first when its version is one, then the saved ones in the order of the tag list. */
export function scriptTags(tags: ScriptTag[], saved: string[] | undefined, version: string | null): ScriptTag[] {
  const own = tags.filter((t) => saved?.includes(t.id))
  return version && isBetaVersion(version) ? [betaTag, ...own] : own
}
