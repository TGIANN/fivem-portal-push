import { open } from 'fs/promises'
import { assetDetail, beginUpload, createAsset, finalizeUpload, startUpload, uploadPart } from './portal'

interface UploadHooks {
  /** The portal made the version (and the asset, for a new one); from here a cancel has to delete it. */
  started: (versionId: number, assetId: number) => void
  progress: (done: number, total: number) => void
  /** Throws to cancel. */
  stop: () => void
}

/** Uploads a zip as a new version, in the parts the portal hands out, one after another like the website. `{ create }` makes a new asset with this name for it. */
export async function uploadZip(
  target: number | { create: string },
  zip: { path: string; size: number; name: string },
  meta: { version: string; changelog: string; beta: boolean },
  hooks: UploadHooks
): Promise<{ assetId: number; versionId: number }> {
  const upload = typeof target === 'number' ? await startUpload(target, zip.name, meta) : await createAsset(target.create, zip.name, meta)
  hooks.started(upload.versionId, upload.assetId)
  const parts = await beginUpload(upload.assetId, upload.versionId, zip.size)
  const uploaded: { part_number: number; etag: string }[] = []
  const file = await open(zip.path, 'r')
  try {
    for (const part of parts) {
      hooks.stop()
      // End is exclusive and clamped to the file, as Blob.slice reads it on the website.
      const buf = Buffer.alloc(Math.min(part.byte_range_end, zip.size) - part.byte_range_start)
      await file.read(buf, 0, buf.length, part.byte_range_start)
      uploaded.push(await uploadPart(part, buf))
      hooks.progress(uploaded.length, parts.length)
    }
  } finally {
    await file.close()
  }
  hooks.stop()
  await finalizeUpload(upload.assetId, upload.versionId, uploaded)
  return upload
}

/** Polls the portal until it has processed the version. */
export async function waitUntilActive(assetId: number, versionId: number, timeout: number, onState: (state: string) => void, stop?: () => void): Promise<void> {
  const start = Date.now()
  for (;;) {
    stop?.()
    const v = (await assetDetail(assetId)).versions.find((x) => x.id === versionId)
    const state = v?.state ?? 'unknown'
    if (state === 'active') return
    if (/fail|error|reject|invalid/i.test(state)) {
      const why = Object.values(v?.errors ?? {}).flat()
      throw new Error(`Portal processing failed (state: ${state})${why.length ? `: ${why.slice(0, 3).join('; ')}${why.length > 3 ? ` and ${why.length - 3} more` : ''}` : ''}`)
    }
    if (Date.now() - start > timeout) throw new Error(`Portal is still processing (state: ${state}). Check the portal later.`)
    onState(state)
    await new Promise((r) => setTimeout(r, 2000))
  }
}
