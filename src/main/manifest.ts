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

// game 'x', games { ... } and games({ ... }), each with the rest of its line.
const gameEntry = /^[ \t]*games?\b\s*\(?\s*(?:\{[^}]*\}|(['"])[^'"\r\n]*\1)[^\S\r\n]*\)?[^\S\r\n]*(?:--[^\r\n]*)?(\r?\n|$)/gm
const comment = /--\[\[[\s\S]*?\]\]|--[^\r\n]*/g

function gamesOf(content: string): string[] {
  const entries = content.replace(comment, '').matchAll(/\bgames?\b\s*\(?\s*(\{[^}]*\}|"[^"]*"|'[^']*')/g)
  return [...entries].flatMap((m) => [...m[1].matchAll(/(['"])(.*?)\1/g)].map((s) => s[2]))
}

/**
 * The manifest of one game's copy (see splitGames). The Legacy copy keeps every game but gta5enhanced; the Enhanced
 * copy names only gta5enhanced and, when it has a `stream_enhanced` folder, its `stream/...` paths point there.
 */
export function gameManifest(content: string, game: 'gta5' | 'gta5enhanced', ownStream: boolean): string {
  const games = game === 'gta5enhanced' ? [game] : [...new Set(['gta5', ...gamesOf(content).filter((g) => g !== 'gta5enhanced')])]
  const eol = content.includes('\r\n') ? '\r\n' : '\n'
  const line = `games { ${games.map((g) => `'${g}'`).join(', ')} }`
  let placed = false
  let out = content.replace(gameEntry, () => {
    if (placed) return ''
    placed = true
    return line + eol
  })
  if (!placed) out = line + eol + out
  // A game left in a form not read above would put this copy in the other game's download.
  if (gamesOf(out).join() !== games.join()) throw new Error('Could not set the game in fxmanifest.lua. Write it as one line of its own: games { "gta5", "gta5enhanced" }')
  return game === 'gta5enhanced' && ownStream ? out.replace(/(['"])((?:\.\/)?)stream(?=\/)/g, '$1$2stream_enhanced') : out
}
