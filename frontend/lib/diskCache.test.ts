import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { diskGet, diskSet } from './diskCache'

describe('diskCache', () => {
  let dir: string
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-')) })
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('round-trips a value with its time', () => {
    diskSet('fc:4.5,101.4', 1234, { a: [1, 2, { b: null }] }, dir)
    expect(diskGet('fc:4.5,101.4', dir)).toEqual({ at: 1234, data: { a: [1, 2, { b: null }] } })
  })
  it('returns null for a key that was never written', () => {
    expect(diskGet('nope', dir)).toBeNull()
  })
  it('keeps keys apart and overwrites the same key', () => {
    diskSet('a', 1, 'one', dir)
    diskSet('b', 2, 'two', dir)
    diskSet('a', 3, 'three', dir)
    expect(diskGet('a', dir)).toEqual({ at: 3, data: 'three' })
    expect(diskGet('b', dir)).toEqual({ at: 2, data: 'two' })
  })
  it('returns null for a damaged file instead of throwing', () => {
    diskSet('a', 1, 'x', dir)
    for (const f of fs.readdirSync(dir)) fs.writeFileSync(path.join(dir, f), '{broken')
    expect(diskGet('a', dir)).toBeNull()
  })
  it('does not throw when the folder cannot be written', () => {
    const file = path.join(dir, 'file')
    fs.writeFileSync(file, 'x')
    expect(() => diskSet('a', 1, 'x', path.join(file, 'sub'))).not.toThrow()
    expect(diskGet('a', path.join(file, 'sub'))).toBeNull()
  })
  it('leaves no half-written file behind', () => {
    diskSet('a', 1, 'x', dir)
    expect(fs.readdirSync(dir).every(f => f.endsWith('.json'))).toBe(true)
  })
})
