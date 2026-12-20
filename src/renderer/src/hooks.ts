import { useCallback, useEffect, useState } from 'react'
import type { AppConfig, AppUpdateState, AssetMapping, AuthState, ChangedFile, DownloadProgress, PortalAssetDetail, ScriptChecks, ScriptInfo, ServerProgress, ServerState, ZipCopy, ZipTree } from '../../shared/types'
import { errorMessage, normalizeName } from './lib'

export function useAssetLink(script: ScriptInfo, config: AppConfig, auth: AuthState, onAuthError: (e: unknown) => void) {
  const [asset, setAsset] = useState<AssetMapping | null>(config.mappings[script.name] ?? null)
  const [autoMatched, setAutoMatched] = useState(false)
  const linked = config.mappings[script.name] ?? null

  // An asset linked elsewhere (a push that created it) shows up without reopening the script.
  useEffect(() => {
    if (!asset && linked) setAsset(linked)
  }, [asset, linked])
  const [detail, setDetail] = useState<PortalAssetDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (asset || auth !== 'loggedIn') return
    let cancelled = false
    window.api
      .listAssets(script.name)
      .then((list) => {
        const match = list.find((a) => normalizeName(a.name) === normalizeName(script.name))
        if (match && !cancelled) {
          setAsset({ assetId: match.id, assetName: match.name })
          setAutoMatched(true)
        }
      })
      .catch(onAuthError)
    return () => {
      cancelled = true
    }
  }, [asset, auth, script.name, onAuthError])

  const refresh = useCallback(async () => {
    if (!asset || auth !== 'loggedIn') return
    setLoading(true)
    try {
      setDetail(await window.api.assetDetail(asset.assetId))
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
      onAuthError(e)
    } finally {
      setLoading(false)
    }
  }, [asset, auth, onAuthError])

  useEffect(() => {
    setDetail(null)
    refresh()
  }, [refresh])

  const pick = (a: AssetMapping) => {
    setAsset(a)
    setAutoMatched(false)
  }

  return { asset, pick, autoMatched, detail, loading, error, refresh }
}

export function useGitChanges(path: string) {
  const [changes, setChanges] = useState<{ since: string | null; files: ChangedFile[] } | null | undefined>(undefined)

  const load = useCallback(async () => {
    try {
      const res = await window.api.gitChanges(path)
      setChanges(res)
      return res
    } catch {
      setChanges(null)
      return null
    }
  }, [path])

  useEffect(() => {
    load()
  }, [load])

  return { changes, reload: load }
}

/** The last progress of every download, by key. */
export function useDownloadProgress() {
  const [progress, setProgress] = useState<Record<string, DownloadProgress>>({})
  useEffect(() => window.api.onDownloadProgress((p) => setProgress((s) => ({ ...s, [p.key]: p }))), [])
  return { progress, reset: useCallback(() => setProgress({}), []) }
}

/** The server scripts as the main process sees them; it sends the whole state on every change. */
export function useServers() {
  const [state, setState] = useState<ServerState | null>(null)
  useEffect(() => {
    window.api.getServers().then(setState)
    return window.api.onServerState(setState)
  }, [])
  return state
}

/** The last progress of every server script update, by path. */
export function useServerProgress() {
  const [progress, setProgress] = useState<Record<string, ServerProgress>>({})
  useEffect(() => window.api.onServerProgress((p) => setProgress((s) => ({ ...s, [p.path]: p }))), [])
  return progress
}

export function useAppUpdate() {
  const [state, setState] = useState<AppUpdateState | null>(null)

  useEffect(() => {
    window.api.getAppUpdate().then(setState)
    return window.api.onAppUpdate(setState)
  }, [])

  return state
}

export { formatChanges } from '../../shared/changes'

/** What goes into `copy`'s zip: the escrow upload or the open source copy. */
export function useZipTree(path: string, copy: ZipCopy = 'escrow') {
  const [tree, setTree] = useState<ZipTree | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      setTree(await window.api.zipTree(path, copy))
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    }
  }, [path, copy])

  useEffect(() => {
    reload()
  }, [reload])

  return { tree, error, reload }
}

export function useChecks(path: string) {
  const [checks, setChecks] = useState<ScriptChecks | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    setBusy(true)
    try {
      setChecks(await window.api.runChecks(path))
      setError(null)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }, [path])

  return { checks, error, busy, reload }
}
