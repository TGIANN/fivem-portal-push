import type { ChangedFile } from './types'

const groups: { status: ChangedFile['status'][]; label: string }[] = [
  { status: ['modified', 'renamed'], label: 'modified:' },
  { status: ['added'], label: '+new:' },
  { status: ['deleted'], label: '-deleted:' }
]

/** The changelog a push starts with: the files changed since the last push, one per line in a code block. */
export function formatChanges(files: ChangedFile[], manifestChanged: boolean, buildDirs: string[]): string {
  const builds = new Set<string>()
  const rest: ChangedFile[] = []
  // A build folder that holds another one on the list counts as the deeper one.
  const dirs = [...buildDirs].sort((a, b) => b.length - a.length)
  for (const f of files) {
    const path = f.file.toLowerCase()
    const dir = dirs.find((d) => path === d.toLowerCase() || path.startsWith(`${d.toLowerCase()}/`))
    if (dir) builds.add(f.file.slice(0, dir.length))
    else rest.push(f)
  }
  if (manifestChanged && !rest.some((f) => f.file === 'fxmanifest.lua')) rest.push({ status: 'modified', file: 'fxmanifest.lua' })

  const line = (label: string, text: string) => label.padEnd(12) + text
  const lines = groups.flatMap((g) =>
    rest
      .filter((f) => g.status.includes(f.status))
      .sort((a, b) => a.file.localeCompare(b.file))
      .map((f) => line(g.label, f.file))
  )
  for (const b of [...builds].sort()) lines.push(line('modified:', `${b} (delete the '${b}' folder before updating the '${b}' folder)`))
  return lines.length ? ['```', ...lines, '```'].join('\n') : ''
}
