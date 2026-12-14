import { createWriteStream, statSync } from 'fs'
import { readFile } from 'fs/promises'
import { tmpdir } from 'os'
import { basename, join } from 'path'
import { ZipFile } from 'yazl'
import { bundleError, resolveBundle } from './bundle'
import { includedFiles, unbuiltTlua } from './ignore'

/** `manifest` rewrites the script's own fxmanifest.lua inside the zip; the file on disk stays as it is. */
export async function zipResource(dir: string, manifest?: (content: string) => string): Promise<{ path: string; files: number; size: number; extras: number }> {
  const name = basename(dir)
  const extras = await resolveBundle(dir)
  const invalid = bundleError(extras)
  if (invalid) throw new Error(invalid)

  const zip = new ZipFile()
  let files = 0

  let manifestDone = false
  async function addFolder(root: string, prefix: string, own = false): Promise<void> {
    const dropped: string[] = []
    const included = await includedFiles(root, { manifest: own ? manifest : undefined, dropped })
    const unbuilt = unbuiltTlua(dropped, included)
    if (unbuilt.length) throw new Error(`${unbuilt.map((f) => `${prefix}/${f}`).join(', ')} has no built .lua next to it, so its code would be missing from the zip. Build it with cfx-lua-ls first.`)
    for (const file of included) {
      if (own && manifest && file.rel === 'fxmanifest.lua') {
        zip.addBuffer(Buffer.from(manifest(await readFile(file.abs, 'utf8'))), `${prefix}/${file.rel}`)
        manifestDone = true
      } else {
        zip.addFile(file.abs, `${prefix}/${file.rel}`)
      }
      files++
    }
  }

  await addFolder(dir, name, true)
  if (files === 0) throw new Error('No files to zip')
  if (manifest && !manifestDone) throw new Error('fxmanifest.lua is not in the zip, so the open source copy can not be made')

  for (const item of extras) {
    if (item.dir) {
      await addFolder(item.path, item.name)
    } else {
      zip.addFile(item.path, item.name)
      files++
    }
  }

  const out = await writeZip(zip, name)
  return { path: out, files, size: statSync(out).size, extras: extras.length }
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
