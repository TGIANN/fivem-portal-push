import { existsSync } from 'fs'
import { join, resolve } from 'path'
import { isInside } from './bundle'
import { getConfig } from './store'

/** What runs right now, shared by the window and the MCP server: one upload at a time. */
export const busy = {
  /** A push, an open source copy or a folder encryption. */
  pushing: false,
  cancelPush: false,
  downloading: false
}

/** A script path from outside the main process must be a script in one of the sidebar folders. */
export function checkScript(path: string): string {
  const dir = resolve(path)
  if (!getConfig().roots.some((r) => isInside(resolve(r), dir)) || !existsSync(join(dir, 'fxmanifest.lua'))) throw new Error(`${dir} is not a script in your folders`)
  return dir
}
