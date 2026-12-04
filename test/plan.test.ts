import { describe, expect, it } from 'vitest'
import { planProblems, type PlanFacts } from '../src/shared/plan'
import type { UpdatePost } from '../src/shared/types'

const base: PlanFacts = {
  version: '1.0.4',
  hasAsset: true,
  createAsset: null,
  linkedAlready: true,
  portalVersions: ['1.0.2', '1.0.3'],
  replace: false,
  openVersions: [],
  openAssetId: null,
  assetId: 100,
  notes: null,
  post: null
}

const post = (patch: Partial<UpdatePost>): UpdatePost => ({ api: true, apiAnnounce: true, discord: false, package: { id: 1, name: 'Pkg' }, roleId: null, notes: '- Fix', changedFiles: '', images: [], ...patch })

describe('planProblems', () => {
  it('passes a normal push', () => {
    expect(planProblems(base)).toEqual({ problems: [], warnings: [] })
  })

  it('stops a version already on the portal unless it is replaced', () => {
    expect(planProblems({ ...base, version: '1.0.3' }).problems[0]).toMatch(/already on the portal/)
    expect(planProblems({ ...base, version: '1.0.3', replace: true }).problems).toEqual([])
  })

  it('stops a bad version number', () => {
    expect(planProblems({ ...base, version: 'v2' }).problems[0]).toMatch(/not a valid version/)
  })

  it('stops a script with no asset and no name for a new one', () => {
    expect(planProblems({ ...base, hasAsset: false, linkedAlready: false, assetId: null }).problems[0]).toMatch(/No portal asset/)
    expect(planProblems({ ...base, hasAsset: false, linkedAlready: false, assetId: null, createAsset: 'my-script' }).problems).toEqual([])
  })

  it('stops a new asset name for a script that has an asset', () => {
    expect(planProblems({ ...base, createAsset: 'again' }).problems[0]).toMatch(/already has a portal asset/)
  })

  it('stops an open source copy whose only version has the same number', () => {
    const p = planProblems({ ...base, openAssetId: 200, openVersions: ['1.0.4'] }).problems
    expect(p[0]).toMatch(/only version is 1.0.4/)
    expect(planProblems({ ...base, openAssetId: 200, openVersions: ['1.0.3'] }).problems).toEqual([])
  })

  it('stops an open source copy to the escrow asset', () => {
    expect(planProblems({ ...base, openAssetId: 100 }).problems[0]).toMatch(/its own asset/)
  })

  it('warns when notes are given but every update target is off', () => {
    const r = planProblems({ ...base, notes: '- Fix' })
    expect(r.problems).toEqual([])
    expect(r.warnings[0]).toMatch(/switches every update target off/)
  })

  it('warns about an update API post without a Tebex package', () => {
    const r = planProblems({ ...base, notes: '- Fix', post: post({ package: null }) })
    expect(r.problems).toEqual([])
    expect(r.warnings[0]).toMatch(/No Tebex package/)
    expect(planProblems({ ...base, notes: '- Fix', post: post({}) }).warnings).toEqual([])
  })
})
