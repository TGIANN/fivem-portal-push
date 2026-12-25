import { existsSync } from 'fs'
import { readFile } from 'fs/promises'
import { basename, join } from 'path'
import { gameManifest, manifestGames } from './manifest'
import { getConfig } from './store'

/** Whether a script starts with the switch on: it ships its own files for GTA V Enhanced. */
export const splitsByDefault = (dir: string): boolean => existsSync(join(dir, 'stream_enhanced'))

/** Whether the zip of a script holds one copy for FiveM Legacy and one for GTA V Enhanced. */
export const splitsEnhanced = (dir: string): boolean => getConfig().enhanced[basename(dir)] ?? splitsByDefault(dir)

/** The Enhanced copy sits in this folder, since both copies need the resource's own folder name. */
export const enhancedFolder = '[enhanced]'

/**
 * Turns the script folder `name` in a zip's entries into two copies. The portal builds one download per game and
 * puts a resource only in the downloads of the games its fxmanifest.lua names, so the Legacy copy (where the script
 * always was) names every game but gta5enhanced and the other one only gta5enhanced. `stream` and `stream_enhanced`
 * go to their own copy; everything else is in both. A script without `stream_enhanced` keeps `stream` in both,
 * as Enhanced reads it then. Extra content outside the script folder stays as it is. A script made only for Enhanced
 * is not split: a Legacy copy would offer it to Legacy servers.
 */
export async function splitGames(entries: Map<string, string | Buffer>, name: string): Promise<Map<string, string | Buffer>> {
  const manifestPath = `${name}/fxmanifest.lua`
  const source = entries.get(manifestPath)
  if (source === undefined) throw new Error('fxmanifest.lua is not in the zip, so it can not be split for Legacy and Enhanced')
  const manifest = typeof source === 'string' ? await readFile(source, 'utf8') : source.toString('utf8')
  const games = manifestGames(manifest)
  if (games.length && games.every((g) => g === 'gta5enhanced')) return entries
  const ownStream = [...entries.keys()].some((path) => path.startsWith(`${name}/stream_enhanced/`))

  const out = new Map<string, string | Buffer>()
  for (const [path, file] of entries) {
    if (!path.startsWith(`${name}/`)) {
      out.set(path, file)
      continue
    }
    if (path === manifestPath) {
      out.set(path, Buffer.from(gameManifest(manifest, 'gta5', ownStream)))
      out.set(`${enhancedFolder}/${path}`, Buffer.from(gameManifest(manifest, 'gta5enhanced', ownStream)))
      continue
    }
    if (!path.startsWith(`${name}/stream_enhanced/`)) out.set(path, file)
    if (!ownStream || !path.startsWith(`${name}/stream/`)) out.set(`${enhancedFolder}/${path}`, file)
  }
  return out
}
