import { faCheck, faPlus, faTag, faXmark } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import * as Popover from '@radix-ui/react-popover'
import { useState, type ReactNode } from 'react'
import type { AppConfig, ScriptInfo, ScriptTag } from '../../../shared/types'
import { betaTag, scriptTags, tagColors } from '../../../shared/tags'
import { cn } from '@/lib'
import { Button } from './ui/button'
import { Tooltip } from './ui/tooltip'

const menu = 'z-50 rounded-xl bg-elevated p-1.5 [box-shadow:0_0_0_0.5px_rgba(255,255,255,0.1),0_12px_32px_rgba(0,0,0,0.55)]'

export function TagPill({ tag, small, onRemove }: { tag: ScriptTag; small?: boolean; onRemove?: () => void }) {
  return (
    <span
      className={cn('inline-flex max-w-full shrink-0 items-center gap-1 rounded-full leading-none font-medium', small ? 'h-[15px] px-1.5 text-[10px]' : 'h-[18px] px-1.5 text-[11px]')}
      style={{ color: tag.color, backgroundColor: `${tag.color}24` }}
    >
      <span className="truncate">{tag.name}</span>
      {onRemove && (
        <button onClick={onRemove} aria-label={`Remove ${tag.name}`} className="cursor-pointer opacity-70 hover:opacity-100">
          <FontAwesomeIcon icon={faXmark} className="text-[9px]" />
        </button>
      )}
    </span>
  )
}

/** The tags a script shows (beta from its version, then the saved ones). */
export function tagsOf(config: AppConfig | null, script: ScriptInfo): ScriptTag[] {
  return config ? scriptTags(config.tags ?? [], config.scriptTags?.[script.name], script.version) : []
}

function newId(name: string, tags: ScriptTag[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tag'
  let id = base
  for (let i = 2; tags.some((t) => t.id === id) || id === betaTag.id; i++) id = `${base}-${i}`
  return id
}

/** Text field that adds a tag with the next free color; returns the new tag through onAdd. */
function NewTag({ config, onConfig, onAdd }: { config: AppConfig; onConfig: (cfg: AppConfig) => void; onAdd?: (tag: ScriptTag) => void }) {
  const [name, setName] = useState('')
  const taken = config.tags.some((t) => t.name.toLowerCase() === name.trim().toLowerCase()) || name.trim().toLowerCase() === betaTag.name.toLowerCase()
  const add = async (): Promise<void> => {
    const n = name.trim()
    if (!n || taken) return
    const tag = { id: newId(n, config.tags), name: n, color: tagColors[config.tags.length % tagColors.length] }
    const cfg = await window.api.saveTags([...config.tags, tag])
    onConfig(cfg)
    setName('')
    onAdd?.(tag)
  }
  return (
    <label className="flex h-8 items-center gap-2 rounded-md px-2.5 focus-within:bg-fill">
      <FontAwesomeIcon icon={faPlus} className="w-3.5 text-caption text-label-2" />
      <input
        value={name}
        maxLength={32}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && add()}
        placeholder="New tag"
        className="min-w-0 flex-1 bg-transparent text-body text-label outline-none placeholder:text-label-3"
      />
      {name.trim() && (taken ? <span className="text-caption text-red">Exists</span> : <span className="text-caption text-label-2">Enter</span>)}
    </label>
  )
}

/** Rename, recolor or delete the user's tags. */
function TagRows({ config, onConfig }: { config: AppConfig; onConfig: (cfg: AppConfig) => void }) {
  const save = async (tags: ScriptTag[]): Promise<void> => onConfig(await window.api.saveTags(tags))
  const patch = (id: string, p: Partial<ScriptTag>): Promise<void> => save(config.tags.map((t) => (t.id === id ? { ...t, ...p } : t)))
  return (
    <>
      {config.tags.map((t) => (
        <div key={t.id} className="group flex h-8 items-center gap-2 rounded-md px-2.5 hover:bg-fill">
          <label className="relative size-3.5 shrink-0 cursor-pointer rounded-full" style={{ backgroundColor: t.color }} title="Change color">
            <input type="color" value={t.color} onChange={(e) => patch(t.id, { color: e.target.value })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
          </label>
          <input
            defaultValue={t.name}
            maxLength={32}
            onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== t.name && patch(t.id, { name: e.target.value.trim() })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            aria-label={`Rename ${t.name}`}
            className="min-w-0 flex-1 bg-transparent text-body text-label outline-none"
          />
          <button
            onClick={() => save(config.tags.filter((x) => x.id !== t.id))}
            aria-label={`Delete ${t.name}`}
            className="cursor-pointer text-label-3 opacity-0 group-hover:opacity-100 hover:text-red focus-visible:opacity-100"
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>
      ))}
    </>
  )
}

function CheckRow({ checked, onClick, children }: { checked: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button role="menuitemcheckbox" aria-checked={checked} onClick={onClick} className="flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-left hover:bg-fill">
      <span className="w-3.5 text-caption text-accent">{checked && <FontAwesomeIcon icon={faCheck} />}</span>
      {children}
    </button>
  )
}

/** Sidebar: show only scripts with some tags, and edit the tag list. */
export function TagsButton({ config, filter, onFilter, onConfig }: { config: AppConfig | null; filter: string[]; onFilter: (ids: string[]) => void; onConfig: (cfg: AppConfig) => void }) {
  if (!config) return null
  const all = [betaTag, ...config.tags]
  const toggle = (id: string): void => onFilter(filter.includes(id) ? filter.filter((x) => x !== id) : [...filter, id])
  return (
    <Popover.Root>
      <Tooltip content="Tags">
        <Popover.Trigger asChild>
          <Button variant="plain" size="icon" icon={faTag} aria-label="Tags" className={filter.length ? 'text-accent' : ''} />
        </Popover.Trigger>
      </Tooltip>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} className={cn(menu, 'w-72')}>
          <p className="px-2.5 pt-1.5 pb-1 text-caption font-semibold text-label-2">Show only</p>
          {all.map((t) => (
            <CheckRow key={t.id} checked={filter.includes(t.id)} onClick={() => toggle(t.id)}>
              <TagPill tag={t} />
            </CheckRow>
          ))}
          {filter.length > 0 && (
            <button onClick={() => onFilter([])} className="h-8 w-full cursor-pointer rounded-md px-2.5 text-left text-body text-accent hover:bg-fill">
              Show all scripts
            </button>
          )}
          <div className="mx-2.5 my-1 h-px bg-separator" />
          <p className="px-2.5 pt-1.5 pb-1 text-caption font-semibold text-label-2">Edit tags</p>
          <TagRows config={config} onConfig={onConfig} />
          <NewTag config={config} onConfig={onConfig} />
          <p className="px-2.5 pt-1 pb-1.5 text-caption text-label-3">Beta is added by itself to scripts whose version ends in -b1, -b2...</p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Script page: the script's tags with a picker to add or remove them. */
export function ScriptTagPicker({ script, config, onConfig }: { script: ScriptInfo; config: AppConfig; onConfig: (cfg: AppConfig) => void }) {
  const saved = config.scriptTags?.[script.name] ?? []
  const set = async (ids: string[]): Promise<void> => onConfig(await window.api.setScriptTags(script.path, ids))
  const toggle = (id: string): Promise<void> => set(saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id])
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {tagsOf(config, script).map((t) => (
        <TagPill key={t.id} tag={t} onRemove={t.id === betaTag.id ? undefined : () => toggle(t.id)} />
      ))}
      <Popover.Root>
        <Popover.Trigger asChild>
          <button className="inline-flex h-[18px] cursor-pointer items-center gap-1 rounded-full px-1.5 text-[11px] font-medium text-label-2 [box-shadow:inset_0_0_0_1px_rgba(235,235,245,0.18)] hover:text-label">
            <FontAwesomeIcon icon={faPlus} className="text-[9px]" />
            Tag
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="start" sideOffset={6} className={cn(menu, 'w-64')}>
            {config.tags.map((t) => (
              <CheckRow key={t.id} checked={saved.includes(t.id)} onClick={() => toggle(t.id)}>
                <TagPill tag={t} />
              </CheckRow>
            ))}
            {config.tags.length > 0 && <div className="mx-2.5 my-1 h-px bg-separator" />}
            <NewTag config={config} onConfig={onConfig} onAdd={(tag) => set([...saved, tag.id])} />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  )
}
