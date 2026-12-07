import { describe, expect, it } from 'vitest'
import { suggestVersion } from '../src/shared/version'

describe('suggestVersion', () => {
  it('keeps a manifest version that is newer than the portal', () => {
    expect(suggestVersion('2.1.0', ['2.0.4', '2.0.5'])).toBe('2.1.0')
  })

  it('bumps the patch when the manifest version is already on the portal', () => {
    expect(suggestVersion('1.0.3', ['1.0.2', '1.0.3'])).toBe('1.0.4')
  })

  it('bumps after the portal when the manifest is behind it', () => {
    expect(suggestVersion('1.0.0', ['1.0.7'])).toBe('1.0.8')
  })

  it('starts at 1.0.1 with no manifest version and no portal versions', () => {
    expect(suggestVersion(null, [])).toBe('1.0.1')
  })

  it('takes the manifest version of a new asset', () => {
    expect(suggestVersion('1.0.0', [])).toBe('1.0.0')
  })

  it('offers the next beta after a beta', () => {
    expect(suggestVersion('3.0.0-b2', ['3.0.0-b2'])).toBe('3.0.0-b3')
    expect(suggestVersion('1.0.0-b11', ['1.0.0-b10', '1.0.0-b11'])).toBe('1.0.0-b12')
  })

  it('keeps a newer beta from the manifest', () => {
    expect(suggestVersion('1.0.0-b12', ['1.0.0-b11'])).toBe('1.0.0-b12')
  })
})
