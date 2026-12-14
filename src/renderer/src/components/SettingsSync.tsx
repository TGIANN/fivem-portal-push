import { useEffect, useState } from 'react'
import type { SyncState } from '../../../shared/types'
import { errorMessage, timeAgo } from '@/lib'
import { Button } from './ui/button'
import { CopyButton } from './ui/copy-button'
import { Group, Row } from './ui/group'

const footer =
  'Your settings are kept in a secret gist on your own GitHub account, and every PC signed in to it stays in step: links, packages, tags, zip rules, update and server settings and folders. Keys, tokens, webhooks, the update API address and the MCP server stay on each PC. A secret gist is hidden from search, but anyone with its link can open it. The first sync on a PC keeps what you set up there and takes the rest from GitHub; the settings from before are kept in config.before-sync.json.'

export default function SettingsSync() {
  const [state, setState] = useState<SyncState | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    window.api.syncState().then(setState, () => undefined)
    return window.api.onSyncState(setState)
  }, [])

  const run = async (fn: () => Promise<void>) => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const shown = error ?? state?.error ?? null
  return (
    <Group header="Settings Sync" boxClassName="bg-elevated" footer={footer}>
      {state?.pending ? (
        <>
          <Row>
            <span className="min-w-0 flex-1">
              <span className="block text-body">Type this code on GitHub</span>
              <span className="block truncate text-caption text-label-2">{state.pending.url}</span>
            </span>
            <span className="font-mono text-headline font-semibold tracking-widest selectable">{state.pending.userCode}</span>
            <CopyButton text={state.pending.userCode} />
          </Row>
          <Row>
            <span className="flex-1 text-footnote text-label-2">Waiting for GitHub…</span>
            <Button variant="plain" size="sm" onClick={() => run(() => window.api.syncCancelLogin())}>
              Cancel
            </Button>
          </Row>
        </>
      ) : state?.signedIn ? (
        <Row>
          <span className="min-w-0 flex-1">
            <span className="block text-body">{state.login}</span>
            <span className="block truncate text-caption text-label-2">{state.syncing ? 'Syncing…' : state.lastSync ? `Synced ${timeAgo(state.lastSync)}` : 'Not synced yet'}</span>
          </span>
          <Button variant="tinted" size="sm" busy={state.syncing} onClick={() => run(() => window.api.syncNow())}>
            Sync now
          </Button>
          <Button variant="plain" size="sm" onClick={() => run(() => window.api.syncSignOut())}>
            Sign out
          </Button>
        </Row>
      ) : (
        <Row>
          <span className="flex-1 text-body">Off</span>
          <Button variant="tinted" size="sm" disabled={!state} onClick={() => run(() => window.api.syncLogin())}>
            Sign in with GitHub
          </Button>
        </Row>
      )}
      {shown && (
        <Row>
          <span className="min-w-0 flex-1 text-footnote break-words text-red">{shown}</span>
        </Row>
      )}
    </Group>
  )
}
