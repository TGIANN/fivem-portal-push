import { createWriteStream, statSync } from 'fs'
import { readFile } from 'fs/promises'
import { tmpdir } from 'os'
import { basename, join } from 'path'
import { ZipFile } from 'yazl'
import { bundleError, resolveBundle } from './bundle'
import type { ZipCopy } from '../shared/types'
import { splitGames, splitsEnhanced } from './enhanced'
import { includedFiles } from './ignore'

/**
 * `manifest` rewrites the script's own fxmanifest.lua inside the zip (the open source copy); the file on disk stays
 * as it is. The rules for that copy (`open:`) apply then, else the escrow upload's (`escrow:`). `split`: the zip holds
 * a copy for Legacy and one for Enhanced.
 */
export async function zipResource(dir: string, manifest?: (content: string) => string): Promise<{ path: string; files: number; size: number; extras: number; split: boolean }> {
  const name = basename(dir)
  const extras = await resolveBundle(dir)
  const invalid = bundleError(extras)
  if (invalid) throw new Error(invalid)

  // What goes into the zip, by its path there; the zip is written once every check passed.
  const entries = new Map<string, string | Buffer>()
  const copy: ZipCopy = manifest ? 'open' : 'escrow'
  let manifestDone = false
  async function addFolder(root: string, prefix: string, own = false): Promise<void> {
    for (const file of await includedFiles(root, copy)) {
      if (own && manifest && file.rel === 'fxmanifest.lua') {
        entries.set(`${prefix}/${file.rel}`, Buffer.from(manifest(await readFile(file.abs, 'utf8'))))
        manifestDone = true
      } else {
        entries.set(`${prefix}/${file.rel}`, file.abs)
      }
    }
  }

  await addFolder(dir, name, true)
  if (entries.size === 0) throw new Error('No files to zip')
  if (manifest && !manifestDone) throw new Error('fxmanifest.lua is not in the zip, so the open source copy can not be made')

  for (const item of extras) {
    if (item.dir) await addFolder(item.path, item.name)
    else entries.set(item.name, item.path)
  }

  const split = splitsEnhanced(dir)
  const zipped = split ? await splitGames(entries, name) : entries
  const zip = new ZipFile()
  for (const [path, source] of zipped) {
    if (typeof source === 'string') zip.addFile(source, path)
    else zip.addBuffer(source, path)
  }
  const out = await writeZip(zip, name)
  return { path: out, files: zipped.size, size: statSync(out).size, extras: extras.length, split }
}

/** Zips files inside one folder named `name` at the zip root. */
export async function zipFiles(files: { abs: string; rel: string }[], name: string): Promise<{ path: string; size: number }> {
  const zip = new ZipFile()
  for (const file of files) zip.addFile(file.abs, `${name}/${file.rel}`)
  const out = await writeZip(zip, name)
  return { path: out, size: statSync(out).size }
}

async function writeZip(zip: ZipFile, name: string): Promise<string> {
  const out = join(tmpdir(), `${name}-${Date.now()}.zip`)
  await new Promise<void>((resolve, reject) => {
    zip.outputStream.pipe(createWriteStream(out)).on('close', resolve).on('error', reject)
    zip.end()
  })
  return out
}
