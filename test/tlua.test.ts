import { describe, expect, it } from 'vitest'
import { openSourceManifest } from '../src/main/manifest'
import { dropsTlua, escrowIgnorePatterns, escrowOpen } from '../src/shared/tlua'

const escrowed = `fx_version 'cerulean'
game 'gta5'
escrow_ignore {
    'configs/*.lua', -- settings
    "client/editable.lua",
}
client_scripts { 'client/*.lua' }
`

const fullyOpen = `fx_version 'cerulean'
escrow_ignore {
    "*.lua",
    "**/*.lua",
}
`

describe('escrowIgnorePatterns', () => {
  it('reads table, call and single-string forms, skipping comments', () => {
    expect(escrowIgnorePatterns(escrowed)).toEqual(['configs/*.lua', 'client/editable.lua'])
    expect(escrowIgnorePatterns(`escrow_ignore({ 'a.lua' })\nescrow_ignore 'b/c.lua'\n-- escrow_ignore { 'd.lua' }`)).toEqual(['a.lua', 'b/c.lua'])
  })

  it('skips escrow_ignore inside any long comment, and keeps -- inside strings', () => {
    expect(escrowIgnorePatterns(`--[==[\nescrow_ignore { '*.lua' }\n]==]\nescrow_ignore { 'a--b.lua' }`)).toEqual(['a--b.lua'])
    expect(escrowIgnorePatterns(`--[[ escrow_ignore { 'x.lua' } ]]\ndescription [[ -- not a comment ]]\nescrow_ignore 'y.lua'`)).toEqual(['y.lua'])
  })

  it('reads nothing from a manifest without escrow_ignore', () => {
    expect(escrowIgnorePatterns(`fx_version 'cerulean'`)).toEqual([])
  })
})

describe('dropsTlua', () => {
  it('drops a .tlua whose built .lua escrow encrypts', () => {
    const open = escrowOpen(escrowed)
    expect(dropsTlua(open, 'client/main.tlua')).toBe(true)
    expect(dropsTlua(open, 'shared/type.TLUA')).toBe(true)
  })

  it('keeps a .tlua whose built .lua escrow leaves open', () => {
    const open = escrowOpen(escrowed)
    expect(dropsTlua(open, 'client/editable.tlua')).toBe(false)
    expect(dropsTlua(open, 'configs/config.tlua')).toBe(false)
  })

  it('keeps every .tlua of a fully open script, at any depth', () => {
    const open = escrowOpen(fullyOpen)
    expect(dropsTlua(open, 'main.tlua')).toBe(false)
    expect(dropsTlua(open, 'server/deep/x.tlua')).toBe(false)
  })

  it('keeps every .tlua in the open source copy of an escrowed script', () => {
    const open = escrowOpen(openSourceManifest(escrowed))
    expect(dropsTlua(open, 'client/main.tlua')).toBe(false)
    expect(dropsTlua(open, 'server/deep/x.tlua')).toBe(false)
  })

  it('counts the root as encrypted under a lone **/ pattern, and ignores negation', () => {
    const open = escrowOpen(`escrow_ignore { '**/*.lua', '!secret.lua' }`)
    expect(dropsTlua(open, 'main.tlua')).toBe(true)
    expect(dropsTlua(open, 'client/main.tlua')).toBe(false)
    expect(dropsTlua(open, 'secret.tlua')).toBe(true)
  })

  it('drops a .tlua with no manifest above it', () => {
    expect(dropsTlua(null, 'main.tlua')).toBe(true)
  })

  it('leaves other files alone', () => {
    expect(dropsTlua(escrowOpen(escrowed), 'client/main.lua')).toBe(false)
    expect(dropsTlua(null, 'notes.md')).toBe(false)
  })
})
