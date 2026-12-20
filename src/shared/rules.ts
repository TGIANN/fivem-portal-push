import type { IgnoreRule, IgnoreSource, ZipCopy } from './types'

/** Reads a rule line: `escrow: docs/` is for the escrow upload only, `open: docs/` for the open source copy only. */
export function parseRule(line: string, source: IgnoreSource): IgnoreRule {
  const m = line.match(/^(escrow|open)\s*:\s*(.+)$/i)
  return m ? { pattern: m[2].trim(), source, copy: m[1].toLowerCase() as ZipCopy } : { pattern: line, source }
}

/** The line a rule is saved as. */
export function ruleText(rule: Pick<IgnoreRule, 'pattern' | 'copy'>): string {
  return rule.copy ? `${rule.copy}: ${rule.pattern}` : rule.pattern
}

/** Whether a rule takes part in building `copy`. */
export function ruleFor(rule: IgnoreRule, copy: ZipCopy): boolean {
  return !rule.copy || rule.copy === copy
}
