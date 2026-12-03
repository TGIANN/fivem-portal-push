import { faArrowUpFromBracket, faPlus, faXmark } from '@fortawesome/free-solid-svg-icons'
import * as Dialog from '@radix-ui/react-dialog'
import { useState } from 'react'
import type { AssetMapping } from '../../../shared/types'
import AssetPicker from './AssetPicker'
import { Button } from './ui/button'
import { Group, Row, Tag } from './ui/group'

interface Props {
  /** The linked open source asset. */
  asset: AssetMapping | null
  /** A new asset the next push makes, with the name the user gave it. */
  creating: string | null
  /** What the name field starts with. */
  suggestedName: string
  escrowAssetId: number | null
  /** The version in fxmanifest.lua, which Push copy uploads on its own. */
  localVersion: string | null
  disabled: boolean
  busy: boolean
  /** Upload only the open source copy of the local version, without an escrow push. */
  onPushCopy: () => void
  onPick: (asset: AssetMapping | null) => void
  onCreate: (name: string | null) => void
  onError: (e: unknown) => void
}

/** The second asset every push also uploads to, with all Lua files left unencrypted. */
export default function OpenSourceSection({ asset, creating, suggestedName, escrowAssetId, localVersion, disabled, busy, onPushCopy, onPick, onCreate, onError }: Props) {
  const [asking, setAsking] = useState(false)
  const sameAsEscrow = asset !== null && asset.assetId === escrowAssetId

  return (
    <Group
      header="Open source copy"
      aside={
        <div className="flex items-center gap-1">
          {!asset && !creating && (
            <Button variant="plain" size="sm" icon={faPlus} disabled={disabled} onClick={() => setAsking(true)}>
              New asset
            </Button>
          )}
          {(asset || creating) && localVersion && (
            <Button variant="plain" size="sm" icon={faArrowUpFromBracket} busy={busy} disabled={disabled || sameAsEscrow} onClick={onPushCopy}>
              Push only the copy {localVersion}
            </Button>
          )}
          {(asset || creating) && (
            <Button variant="plain" size="sm" icon={faXmark} disabled={disabled} onClick={() => (creating ? onCreate(null) : onPick(null))}>
              {creating ? 'Do not create' : 'Turn off'}
            </Button>
          )}
        </div>
      }
      footer={
        sameAsEscrow ? (
          <span className="text-red">This is the escrow asset. Pick or create a separate asset for the open source copy.</span>
        ) : asset || creating ? (
          'Uploaded after the escrow version is live: the same files, with fxmanifest.lua in the zip set to leave every Lua file unencrypted (models stay encrypted). The fxmanifest.lua on disk is not changed. Push only the copy uploads the version in fxmanifest.lua without an escrow push, to retry a failed copy or to start one for a script that is already live.'
        ) : (
          'Pick an asset, or create one, to push an open source copy with every version.'
        )
      }
    >
      {creating ? (
        <Row>
          <span className="text-body">New asset</span>
          <span className="ml-auto flex min-w-0 items-center gap-2">
            <Tag tone="accent">Created with the next push</Tag>
            <span className="truncate text-label-2">{creating}</span>
          </span>
        </Row>
      ) : (
        <AssetPicker label="Open source asset" value={asset} autoMatched={false} disabled={disabled} onChange={onPick} onError={onError} />
      )}
      {asking && (
        <NameDialog
          title="New open source asset"
          initial={suggestedName}
          onDone={(name) => {
            setAsking(false)
            if (name) onCreate(name)
          }}
        />
      )}
    </Group>
  )
}

/** Asks for the name of a portal asset the next push creates. */
export function NameDialog({ title, initial, onDone }: { title: string; initial: string; onDone: (name: string | null) => void }) {
  const [name, setName] = useState(initial)
  const value = name.trim()

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onDone(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content className="fixed inset-x-0 top-[20vh] z-50 mx-auto w-[min(480px,calc(100vw-48px))] overflow-hidden rounded-2xl bg-group [box-shadow:0_0_0_0.5px_rgba(255,255,255,0.1),0_24px_64px_rgba(0,0,0,0.6)] focus:outline-none">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (value) onDone(value)
            }}
          >
            <header className="px-5 pt-4 pb-3">
              <Dialog.Title className="text-headline font-semibold">{title}</Dialog.Title>
              <Dialog.Description className="mt-0.5 text-footnote text-label-2">
                The asset is created on the Cfx.re portal with the next push, under this name. Nothing is created before you push.
              </Dialog.Description>
            </header>
            <label className="mx-5 flex h-9 items-center rounded-lg bg-fill px-3">
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Asset name" className="min-w-0 flex-1 bg-transparent text-body text-label outline-none placeholder:text-label-3" />
            </label>
            <div className="flex justify-end gap-2 px-5 py-4">
              <Button type="button" variant="plain" onClick={() => onDone(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="prominent" disabled={!value}>
                Use this name
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
