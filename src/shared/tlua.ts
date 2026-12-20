import picomatch from 'picomatch'
import type { IgnoreRule } from './types'

/**
 * A `.tlua` file is the typed source of the `.lua` file built next to it. Asset Escrow cannot encrypt it, so it
 * leaves the zip whenever its built `.lua` is encrypted, which hands out no source; it stays when that `.lua` is
 * open (fully open scripts, the open source copy).
 */
export const tluaRule: IgnoreRule = { pattern: '*.tlua', source: 'escrow' }

/**
 * The manifest with its comments blanked out (`-- ...`, `--[[ ]]`, `--[==[ ]==]`); strings are kept, so a `--`
 * inside one is not a comment. Newlines stay, so a statement keeps its line.
 */
export function withoutComments(src: string): string {
  let out = ''
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (c === '"' || c === "'") {
      let j = i + 1
      while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1
      out += src.slice(i, j + 1)
      i = j + 1
    } else if (c === '[' && /^\[=*\[/.test(src.slice(i))) {
      const open = src.slice(i).match(/^\[(=*)\[/)!
      const end = src.indexOf(`]${open[1]}]`, i + open[0].length)
      const stop = end === -1 ? src.length : end + open[1].length + 2
      out += src.slice(i, stop)
      i = stop
    } else if (c === '-' && src[i + 1] === '-') {
      const open = src.slice(i + 2).match(/^\[(=*)\[/)
      let stop: number
      if (open) {
        const end = src.indexOf(`]${open[1]}]`, i + 2 + open[0].length)
        stop = end === -1 ? src.length : end + open[1].length + 2
      } else {
        const end = src.indexOf('\n', i)
        stop = end === -1 ? src.length : end
      }
      out += src.slice(i, stop).replace(/[^\n]/g, ' ')
      i = stop
    } else {
      out += c
      i++
    }
  }
  return out
}

const escrowIgnore = /^[ \t]*escrow_ignore\b[ \t]*\(?\s*(\{[^}]*\}|"[^"]*"|'[^']*')/gm

/** The patterns of a manifest's escrow_ignore entries, relative to the resource folder. */
export function escrowIgnorePatterns(manifest: string): string[] {
  const clean = withoutComments(manifest)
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

// When in doubt a .lua counts as encrypted, so its .tlua stays out: a pattern starting with two stars and a
// slash asks for at least one folder (manifests list the root and the folders as two patterns), and negated
// or extglob patterns match nothing.
export function escrowOpen(manifest: string): EscrowOpen {
  const matchers = escrowIgnorePatterns(manifest).map((pattern) => {
    const isMatch = picomatch(pattern, { dot: true, nonegate: true, noextglob: true })
    return pattern.startsWith('**/') ? (p: string) => p.includes('/') && isMatch(p) : isMatch
  })
  return (relPath) => matchers.some((m) => m(relPath))
}

export function isTlua(relPath: string): boolean {
  return /\.tlua$/i.test(relPath)
}

export function builtLua(relPath: string): string {
  return relPath.replace(/\.tlua$/i, '.lua')
}

/**
 * A cfx-lua-ls project keeps its sources in `src` (with `src/fxmanifest.tlua`) and builds each `src/a/b.tlua` to
 * `a/b.lua` in the resource folder.
 */
export const projectSrc = 'src'

/** The built `.lua` of a `.tlua` path inside a resource; `project`: the resource is a cfx-lua-ls project. */
export function builtLuaOf(relPath: string, project: boolean): string {
  const inner = project && relPath.toLowerCase().startsWith(`${projectSrc}/`) ? relPath.slice(projectSrc.length + 1) : relPath
  return builtLua(inner)
}

/**
 * Whether a `.tlua` file stays out of the zip. `open` is the escrow rule of the resource the file sits in, null
 * when no fxmanifest.lua was found above it (then nothing says its Lua is open, so it stays out). `built`: the
 * `.lua` it builds to, inside the same resource.
 */
export function dropsTlua(open: EscrowOpen | null, relPath: string, built = builtLua(relPath)): boolean {
  return isTlua(relPath) && !(open?.(built) ?? false)
}

