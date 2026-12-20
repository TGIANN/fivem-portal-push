import { existsSync, readFileSync } from 'fs'
import { readdir, stat, writeFile } from 'fs/promises'
import { join } from 'path'
import picomatch from 'picomatch'
import type { IgnoreRule, ZipCopy, ZipEntry, ZipTree } from '../shared/types'
import { builtLuaOf, dropsTlua, escrowOpen, projectSrc, tluaRule, type EscrowOpen } from '../shared/tlua'
import { parseRule, ruleFor } from '../shared/rules'
import { bundleFile, resolveBundle, secretPatterns } from './bundle'
import { openSourceManifest } from './manifest'
import { getConfig } from './store'

export const ignoreFile = '.portalignore'

export const defaultIgnore = [
  '.git/',
  '.github/',
  '.vscode/',
  '.idea/',
  '.claude/',
  'CLAUDE.md',
  'node_modules/',
  // a NUI's source project sits next to its build: only the build ships, escrow and open source copy alike
  'ui/project/',
  '*.zip',
  ignoreFile,
  bundleFile,
  '.gitignore',
  '.DS_Store',
  'Thumbs.db',
  ...secretPatterns.filter((p) => p !== '.git')
]

function readLines(dir: string): string[] {
  const file = join(dir, ignoreFile)
  return existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/) : []
}

export function readLocalPatterns(dir: string): string[] {
  return readLines(dir)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
}

export async function writeLocalPatterns(dir: string, patterns: string[]): Promise<void> {
  const comments = readLines(dir).filter((l) => l.trim().startsWith('#'))
  const unique = [...new Set(patterns.map((p) => p.trim()).filter(Boolean))]
  await writeFile(join(dir, ignoreFile), [...comments, ...unique].join('\n') + '\n')
}

/** Every rule for the folder; `escrow:` / `open:` rules are for that zip only (see compileRules). */
export function ignoreRules(dir: string): IgnoreRule[] {
  return [
    ...defaultIgnore.map((pattern) => ({ pattern, source: 'default' as const })),
    ...(getConfig().zipIgnore ?? []).map((line) => parseRule(line, 'global')),
    ...readLocalPatterns(dir).map((line) => parseRule(line, 'local'))
  ]
}

// Windows and macOS file names ignore case, so "Server.CFG" must match server.cfg.
const caseInsensitive = process.platform === 'win32' || process.platform === 'darwin'

export type IgnoreMatcher = (relPath: string, isDir: boolean) => IgnoreRule | null

/** The rules that build `copy` (the escrow upload unless said). */
export function compileRules(rules: IgnoreRule[], copy: ZipCopy = 'escrow'): IgnoreMatcher {
  const compiled = rules.filter((rule) => ruleFor(rule, copy)).map((rule) => {
    let p = rule.pattern.replace(/\\/g, '/').replace(/^\//, '')
    const dirOnly = p.endsWith('/')
    if (dirOnly) p = p.slice(0, -1)
    const isMatch = picomatch(p, { dot: true, basename: !p.includes('/'), nocase: caseInsensitive })
    return { rule, dirOnly, isMatch }
  })

  return (relPath, isDir) => {
    for (const c of compiled) {
      if (c.dirOnly && !isDir) continue
      if (c.isMatch(relPath)) return c.rule
    }
    return null
  }
}

const batch = 500

/** Rewrites the root folder's fxmanifest.lua as it will be in the zip (the open source copy opens every Lua file). */
export type ManifestRewrite = (content: string) => string

/** The escrow rule of the resource a folder belongs to: the nearest fxmanifest.lua at or above it. */
interface EscrowScope {
  base: string
  open: EscrowOpen
  /** A cfx-lua-ls project: `src/a.tlua` builds to `a.lua`. */
  project: boolean
}

function isProject(abs: string): boolean {
  return existsSync(join(abs, projectSrc, 'fxmanifest.tlua'))
}

function scopeAt(abs: string, rel: string, parent: EscrowScope | null, rewrite?: ManifestRewrite): EscrowScope | null {
  const file = join(abs, 'fxmanifest.lua')
  if (!existsSync(file)) return parent
  const content = readFileSync(file, 'utf8')
  return { base: rel, open: escrowOpen(rel === '' && rewrite ? rewrite(content) : content), project: isProject(abs) }
}

/**
 * The built `.lua` of a `.tlua` file, both relative to `root`: next to it, or for a file in a project's `src`
 * folder at the same place in the resource folder.
 */
export function builtLuaIn(root: string, relPath: string): string {
  const parts = relPath.split('/')
  for (let i = parts.length - 2; i >= 0; i--) {
    if (parts[i].toLowerCase() === projectSrc && isProject(join(root, ...parts.slice(0, i)))) {
      return [...parts.slice(0, i), builtLuaOf(parts.slice(i).join('/'), true)].join('/')
    }
  }
  return builtLuaOf(relPath, false)
}

/** The escrow rule of a resource folder's own fxmanifest.lua, null without one. */
export function resourceOpen(dir: string, rewrite?: ManifestRewrite): EscrowOpen | null {
  return scopeAt(dir, '', null, rewrite)?.open ?? null
}

function tluaDropped(scope: EscrowScope | null, relPath: string): boolean {
  const inner = scope?.base ? relPath.slice(scope.base.length + 1) : relPath
  return dropsTlua(scope?.open ?? null, inner, builtLuaOf(inner, scope?.project ?? false))
}

/** The folder's rules plus the `.tlua` rule of its own fxmanifest.lua, for paths relative to the folder. */
export function compileScript(dir: string, copy: ZipCopy = 'escrow'): IgnoreMatcher {
  const rules = compileRules(ignoreRules(dir), copy)
  const scope = scopeAt(dir, '', null)
  return (relPath, isDir) => rules(relPath, isDir) ?? (!isDir && tluaDropped(scope, relPath) ? tluaRule : null)
}

/**
 * Every file of a folder that goes into the zip, with its path inside that folder. `dropped` collects the `.tlua`
 * files left out because their built `.lua` is encrypted. `inside`: the folder lands at `at` inside a resource
 * whose escrow rule is `open` (extra content), so that rule decides, not a manifest in the folder.
 */
export async function includedFiles(
  root: string,
  opts: { manifest?: ManifestRewrite; dropped?: string[]; inside?: { open: EscrowOpen | null; at: string }; copy?: ZipCopy } = {}
): Promise<{ abs: string; rel: string }[]> {
  const inside = opts.inside
  const fixed: EscrowScope | null = inside ? { base: '', open: (p) => inside.open?.(`${inside.at}/${p}`) ?? false, project: false } : null
  const ignored = compileRules(ignoreRules(root), opts.copy)
  const out: { abs: string; rel: string }[] = []
  async function walk(abs: string, rel: string, scope: EscrowScope | null): Promise<void> {
    for (const [i, entry] of (await readdir(abs, { withFileTypes: true })).entries()) {
      if (i % batch === batch - 1) await new Promise(setImmediate)
      const relPath = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) {
        if (!ignored(relPath, true)) await walk(join(abs, entry.name), relPath, fixed ?? scopeAt(join(abs, entry.name), relPath, scope))
      } else if (entry.isFile() && !ignored(relPath, false)) {
        if (tluaDropped(scope, relPath)) opts.dropped?.push(relPath)
        else out.push({ abs: join(abs, entry.name), rel: relPath })
      }
    }
  }
  await walk(root, '', fixed ?? scopeAt(root, '', null, opts.manifest))
  return out
}

/** The dropped `.tlua` files whose built `.lua` is not among the files: the zip would miss that code. */
export function unbuiltTlua(root: string, dropped: string[], files: { rel: string }[]): string[] {
  const have = new Set(files.map((f) => f.rel))
  return dropped.filter((rel) => !have.has(builtLuaIn(root, rel)))
}

async function scanDir(dir: string, match: IgnoreMatcher, rewrite?: ManifestRewrite): Promise<{ entries: ZipEntry[]; size: number; files: number }> {
  const entries: ZipEntry[] = []

  async function walk(abs: string, rel: string, depth: number, scope: EscrowScope | null): Promise<{ size: number; files: number }> {
    let size = 0
    let files = 0
    const list = await readdir(abs, { withFileTypes: true })
    list.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
    const sizes: number[] = []
    for (let i = 0; i < list.length; i += batch) {
      sizes.push(...(await Promise.all(list.slice(i, i + batch).map((e) => (e.isFile() ? stat(join(abs, e.name)).then((s) => s.size) : 0)))))
    }

    for (const [i, e] of list.entries()) {
      // A folder with tens of thousands of files must not freeze the window.
      if (i % batch === batch - 1) await new Promise(setImmediate)
      if (!e.isDirectory() && !e.isFile()) continue
      const path = rel ? `${rel}/${e.name}` : e.name
      const excludedBy = match(path, e.isDirectory()) ?? (e.isFile() && tluaDropped(scope, path) ? tluaRule : null)
      const entry: ZipEntry = { path, name: e.name, depth, dir: e.isDirectory(), size: 0, files: 0, excludedBy, scanned: true }
      entries.push(entry)

      if (e.isDirectory()) {
        if (excludedBy) {
          entry.scanned = false
          continue
        }
        const sub = await walk(join(abs, e.name), path, depth + 1, scopeAt(join(abs, e.name), path, scope))
        entry.size = sub.size
        entry.files = sub.files
      } else {
        entry.size = sizes[i]
        entry.files = 1
      }

      if (!excludedBy) {
        size += entry.size
        files += entry.files
      }
    }
    return { size, files }
  }

  const total = await walk(dir, '', 0, scopeAt(dir, '', null, rewrite))
  return { entries, ...total }
}

/** What goes into `copy`'s zip (the escrow upload unless said). */
export async function zipTree(dir: string, copy: ZipCopy = 'escrow'): Promise<ZipTree> {
  const rules = ignoreRules(dir)
  // The open source copy opens every Lua file, so it keeps every `.tlua`.
  const main = await scanDir(dir, compileRules(rules, copy), copy === 'open' ? openSourceManifest : undefined)

  const extras = await resolveBundle(dir)
  for (const item of extras) {
    if (item.error) continue
    try {
      if (item.dir) {
        const sub = await scanDir(item.path, compileRules(ignoreRules(item.path), copy))
        item.size = sub.size
        item.files = sub.files
      } else {
        item.size = (await stat(item.path)).size
        item.files = 1
      }
    } catch (e) {
      item.error = e instanceof Error ? e.message : String(e)
    }
  }

  return { rules, entries: main.entries, includedFiles: main.files, includedSize: main.size, extras }
}

export function isExcluded(match: IgnoreMatcher, relPath: string): boolean {
  const isDir = relPath.endsWith('/')
  const parts = relPath.replace(/\/$/, '').split('/')
  for (let i = 1; i < parts.length; i++) if (match(parts.slice(0, i).join('/'), true)) return true
  return match(parts.join('/'), isDir) !== null
}
