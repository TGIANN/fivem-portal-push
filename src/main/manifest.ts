import { readFile, writeFile } from 'fs/promises'
import { join } from 'path'

const versionLine = /^(\s*version\s*\(?\s*)(['"])([^'"]*)\2/m

export async function readManifestVersion(dir: string): Promise<string | null> {
  const content = await readFile(join(dir, 'fxmanifest.lua'), 'utf8')
  return content.match(versionLine)?.[3] ?? null
}

export async function writeManifestVersion(dir: string, version: string): Promise<void> {
  const path = join(dir, 'fxmanifest.lua')
  const content = await readFile(path, 'utf8')

  if (versionLine.test(content)) {
    await writeFile(path, content.replace(versionLine, (_, head, quote) => `${head}${quote}${version}${quote}`))
    return
  }

  const eol = content.includes('\r\n') ? '\r\n' : '\n'
  const lines = content.split(eol)
  const gameIdx = lines.findIndex((l) => /^\s*(game|games)\b/.test(l))
  lines.splice(gameIdx === -1 ? 0 : gameIdx + 1, 0, `version '${version}'`)
  await writeFile(path, lines.join(eol))
}

/** Escrow encrypts Lua and models; the open source copy opens every Lua file and keeps the models encrypted. */
export const openSourceIgnore = ['*.lua', '**/*.lua']

// escrow_ignore { ... }, escrow_ignore({ ... }) and escrow_ignore 'file', each with the rest of its line.
const escrowIgnoreEntry = /^[ \t]*escrow_ignore\s*\(?\s*(?:\{[^}]*\}|(['"])[^'"\r\n]*\1)[^\S\r\n]*\)?[^\S\r\n]*(?:--[^\r\n]*)?\r?\n?/gm

/** The manifest of the open source copy: its own escrow_ignore entries replaced by one that covers every Lua file. */
export function openSourceManifest(content: string): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n'
  const rest = content.replace(escrowIgnoreEntry, '').replace(/\s+$/, '')
  return [rest, '', '-- Open source copy: no Lua file is encrypted', 'escrow_ignore {', ...openSourceIgnore.map((p) => `    '${p}',`), '}', ''].join(eol)
}

const commentOrString = /--\[(=*)\[[\s\S]*?\]\1\]|--[^\r\n]*|\[(=*)\[[\s\S]*?\]\2\]|(['"])(?:\\[\s\S]|(?!\3)[^\\\r\n])*\3/g

// The same text at the same positions, with comments blank and every quoted string filled with x.
const maskLua = (content: string): string =>
  content.replace(commentOrString, (text) => (/^['"]/.test(text) ? text[0] + 'x'.repeat(text.length - 2) + text[0] : text.replace(/[^\r\n]/g, ' ')))

/** Every `game 'x'`, `games { ... }` and `games({ ... })` of a manifest: where it is and the games it names. */
function gameEntries(content: string): { start: number; end: number; games: string[] }[] {
  const entries = maskLua(content).matchAll(/\bgames?\s*(?:\(\s*)?(?:\{[^}]*\}|(['"])x*\1)(?:\s*\))?/g)
  return [...entries].map((m) => {
    const strings = [...m[0].matchAll(/(['"])x*\1/g)]
    return { start: m.index, end: m.index + m[0].length, games: strings.map((s) => content.slice(m.index + s.index + 1, m.index + s.index + s[0].length - 1)) }
  })
}

/** The games an fxmanifest.lua names. */
export const manifestGames = (content: string): string[] => gameEntries(content).flatMap((e) => e.games)

/**
 * The manifest of one game's copy (see splitGames). The Legacy copy keeps every game but gta5enhanced; the Enhanced
 * copy names only gta5enhanced and, when it has a `stream_enhanced` folder, its `stream/...` paths point there.
 */
export function gameManifest(content: string, game: 'gta5' | 'gta5enhanced', ownStream: boolean): string {
  const entries = gameEntries(content)
  const games = game === 'gta5enhanced' ? [game] : [...new Set(['gta5', ...manifestGames(content).filter((g) => g !== 'gta5enhanced')])]
  const line = `games { ${games.map((g) => `'${g}'`).join(', ')} }`
  let out = content
  for (const [i, entry] of [...entries.entries()].reverse()) out = out.slice(0, entry.start) + (i === 0 ? line : '') + out.slice(entry.end)
  if (!entries.length) out = line + (content.includes('\r\n') ? '\r\n' : '\n') + out
  return game === 'gta5enhanced' && ownStream ? out.replace(/(['"])((?:\.\/)?)stream(?=\/)/g, '$1$2stream_enhanced') : out
}
