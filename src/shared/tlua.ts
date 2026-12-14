import picomatch from 'picomatch'
import type { IgnoreRule } from './types'

/**
 * A `.tlua` file is the typed source of the `.lua` file built next to it. Asset Escrow cannot encrypt it, so it
 * leaves the zip whenever its built `.lua` is encrypted, which hands out no source; it stays when that `.lua` is
 * open (fully open scripts, the open source copy).
 */
export const tluaRule: IgnoreRule = { pattern: '*.tlua', source: 'escrow' }

const stringsAndComments = /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|--\[\[[\s\S]*?\]\]|--[^\n]*/g
const escrowIgnore = /^[ \t]*escrow_ignore\b[ \t]*\(?\s*(\{[^}]*\}|"[^"]*"|'[^']*')/gm

/** The patterns of a manifest's escrow_ignore entries, relative to the resource folder. */
export function escrowIgnorePatterns(manifest: string): string[] {
  const clean = manifest.replace(stringsAndComments, (_, text: string | undefined) => text ?? '')
  const out: string[] = []
  for (const m of clean.matchAll(escrowIgnore)) {
    for (const s of m[1].matchAll(/"([^"]*)"|'([^']*)'/g)) {
      const entry = (s[1] ?? s[2]).trim().replace(/\\/g, '/').replace(/^\.\//, '')
      if (entry) out.push(entry)
    }
  }
  return out
}

/** Tells, for a path inside one resource, whether escrow leaves that file unencrypted. */
export type EscrowOpen = (relPath: string) => boolean

export function escrowOpen(manifest: string): EscrowOpen {
  const patterns = escrowIgnorePatterns(manifest)
  if (patterns.length === 0) return () => false
  const isMatch = picomatch(patterns, { dot: true })
  return (relPath) => isMatch(relPath)
}

export function isTlua(relPath: string): boolean {
  return /\.tlua$/i.test(relPath)
}

export function builtLua(relPath: string): string {
  return relPath.replace(/\.tlua$/i, '.lua')
}

/**
 * Whether a `.tlua` file stays out of the zip. `open` is the escrow rule of the resource the file sits in, null
 * when no fxmanifest.lua was found above it (then nothing says its Lua is open, so it stays out).
 */
export function dropsTlua(open: EscrowOpen | null, relPath: string): boolean {
  return isTlua(relPath) && !(open?.(builtLua(relPath)) ?? false)
}
