import { describe, expect, it } from 'vitest'
import { merge3, sameJson } from '../src/shared/sync'

describe('merge3', () => {
  it('takes the side that changed', () => {
    expect(merge3({ a: 1 }, { a: 1 }, { a: 2 })).toEqual({ a: 2 })
    expect(merge3({ a: 1 }, { a: 3 }, { a: 1 })).toEqual({ a: 3 })
  })

  it('merges objects key by key', () => {
    const base = { mappings: { one: 1 } }
    expect(merge3(base, { mappings: { one: 1, two: 2 } }, { mappings: { one: 1, three: 3 } })).toEqual({ mappings: { one: 1, two: 2, three: 3 } })
  })

  it('keeps this PC on a real conflict, or GitHub when asked', () => {
    expect(merge3({ a: 1 }, { a: 2 }, { a: 3 })).toEqual({ a: 2 })
    expect(merge3({ a: 1 }, { a: 2 }, { a: 3 }, 'remote')).toEqual({ a: 3 })
  })

  it('merges lists of text item by item', () => {
    expect(merge3({ roots: ['x'] }, { roots: ['x', 'y'] }, { roots: ['z'] })).toEqual({ roots: ['y', 'z'] })
    expect(merge3(['a', 'b'], ['a', 'b', 'c'], ['b', 'd'])).toEqual(['b', 'c', 'd'])
  })

  it('merges lists of items with an id by id', () => {
    const job = (id: string, target: string) => ({ id, target, lastRun: null })
    const base = [job('1', 'a')]
    // One PC added a job while the other changed the first one: both stay.
    expect(merge3(base, [job('1', 'a'), job('2', 'b')], [job('1', 'changed')])).toEqual([job('1', 'changed'), job('2', 'b')])
    // A job removed on one side and left alone on the other is gone.
    expect(merge3(base, [], [job('1', 'a'), job('3', 'c')])).toEqual([job('3', 'c')])
  })

  it('removes a key one side removed and the other left alone', () => {
    expect(merge3({ m: { a: 1, b: 2 } }, { m: { a: 1 } }, { m: { a: 1, b: 2 } })).toEqual({ m: { a: 1 } })
    expect(merge3({ m: { a: 1, b: 2 } }, { m: { a: 1, b: 2, c: 3 } }, { m: { a: 1 } })).toEqual({ m: { a: 1, c: 3 } })
  })

  it('with no base, keeps both sides and this PC where they differ', () => {
    expect(merge3(undefined, { a: 1, b: 1 }, { a: 2, c: 3 })).toEqual({ a: 1, b: 1, c: 3 })
  })

  it('with the local copy as base, the remote side wins (first sign-in on a PC)', () => {
    const local = { a: 1, m: { x: 1 } }
    expect(merge3(local, local, { a: 2, m: { y: 2 } })).toEqual({ a: 2, m: { y: 2 } })
  })
})

describe('sameJson', () => {
  it('ignores key order and compares deeply', () => {
    expect(sameJson({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true)
    expect(sameJson({ a: null }, {})).toBe(false)
  })
})
