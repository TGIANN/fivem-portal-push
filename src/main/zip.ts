import { createWriteStream, statSync } from 'fs'
import { readFile } from 'fs/promises'
import { tmpdir } from 'os'
import { basename, join } from 'path'
import { ZipFile } from 'yazl'
import { bundleError, resolveBundle } from './bundle'
import type { ZipCopy } from '../shared/types'
import { builtLua, dropsTlua, isTlua, type EscrowOpen } from '../shared/tlua'
import { builtLuaIn, includedFiles, resourceOpen } from './ignore'

/**
 * `manifest` rewrites the script's own fxmanifest.lua inside the zip (the open source copy); the file on disk stays
 * as it is. The rules for that copy (`open:`) apply then, else the escrow upload's (`escrow:`).
 */
export async function zipResource(dir: string, manifest?: (content: string) => string): Promise<{ path: string; files: number; size: number; extras: number }> {
  const name = basename(dir)
  const extras = await resolveBundle(dir)
  const invalid = bundleError(extras)
  if (invalid) throw new Error(invalid)

  // What goes into the zip, by its path there; the zip is written once every check passed. The .tlua files left
  // out are kept to check each one's built .lua is in.
  const entries = new Map<string, string | Buffer>()
  const copy: ZipCopy = manifest ? 'open' : 'escrow'
  // Each left out .tlua with the zip path of its built .lua.
  const dropped: { file: string; built: string }[] = []
  let manifestDone = false
  async function addFolder(root: string, prefix: string, own = false, inside?: { open: EscrowOpen | null; at: string }): Promise<void> {
    const left: string[] = []
    const included = await includedFiles(root, { manifest: own ? manifest : undefined, dropped: left, inside, copy })
    dropped.push(...left.map((f) => ({ file: `${prefix}/${f}`, built: `${prefix}/${builtLuaIn(root, f)}` })))
    for (const file of included) {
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

  // Extra content placed inside the script's folder follows the script's own escrow_ignore; a .tlua anywhere
  // else has no rule that opens it.
  const open = resourceOpen(dir, manifest)
  for (const item of extras) {
    const at = item.name.startsWith(`${name}/`) ? item.name.slice(name.length + 1) : null
    if (item.dir) {
      await addFolder(item.path, item.name, false, at === null ? undefined : { open, at })
    } else if (isTlua(item.name) && (at === null || dropsTlua(open, at))) {
      dropped.push({ file: item.name, built: builtLua(item.name) })
    } else {
      entries.set(item.name, item.path)
    }
  }

  const unbuilt = dropped.filter((f) => !entries.has(f.built)).map((f) => f.file)
  if (unbuilt.length) throw new Error(`${unbuilt.join(', ')} has no built .lua next to it, so its code would be missing from the zip. Build it with cfx-lua-ls first.`)

  const zip = new ZipFile()
  for (const [path, source] of entries) {
    if (typeof source === 'string') zip.addFile(source, path)
    else zip.addBuffer(source, path)
  }
  const out = await writeZip(zip, name)
  return { path: out, files: entries.size, size: statSync(out).size, extras: extras.length }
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
