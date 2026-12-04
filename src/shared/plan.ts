import type { UpdatePost } from './types'
import { versionFormat } from './version'

export interface PlanFacts {
  version: string
  /** A portal asset is linked or named like the folder. */
  hasAsset: boolean
  /** Name of the asset to create when there is none. */
  createAsset: string | null
  /** The script already has an asset linked in the app. */
  linkedAlready: boolean
  portalVersions: string[]
  replace: boolean
  /** Versions of the linked open source asset. */
  openVersions: string[]
  openAssetId: number | null
  assetId: number | null
  notes: string | null
  /** The update post the notes would go out with, or null when every target is off. */
  post: UpdatePost | null
}

/** What stops a push before anything is uploaded (problems) or may go wrong (warnings), in words the caller can act on. */
export function planProblems(f: PlanFacts): { problems: string[]; warnings: string[] } {
  const out: string[] = []
  const warnings: string[] = []
  if (!versionFormat.test(f.version)) out.push(`${f.version} is not a valid version (like 1.2.3 or 1.2.3-b1).`)
  if (!f.hasAsset && !f.createAsset) out.push('No portal asset is linked or named like the folder: link one, or give a name to create a new asset.')
  if (f.hasAsset && f.createAsset) out.push('This script already has a portal asset; leave out the new asset name.')
  if (!f.hasAsset && f.createAsset && f.linkedAlready) out.push('This script already has a portal asset linked.')
  if (f.portalVersions.includes(f.version) && !f.replace) out.push(`Version ${f.version} is already on the portal: pick another number, or replace it.`)
  if (f.openAssetId !== null && f.openAssetId === f.assetId) out.push('The open source copy needs its own asset, not the escrow one.')
  // The portal never deletes an asset's last version and never takes a number twice.
  if (f.openVersions.length === 1 && f.openVersions[0] === f.version) {
    out.push(`The open source asset's only version is ${f.version}, which the portal can neither replace nor take again: push a newer version, or leave the open source copy out.`)
  }
  if (f.notes && !f.post) warnings.push('Update notes were given, but Settings switches every update target off: nothing is posted.')
  if (f.post?.api && !f.post.package) warnings.push('No Tebex package is picked for this script, and some update APIs refuse a post without one: link one to be safe.')
  return { problems: out, warnings }
}
