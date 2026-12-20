import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { defaultStore, StorageNotConfiguredError } from './reportStoreDefault'

describe('defaultStore', () => {
  const cwd = process.cwd()
  let tmp: string
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rsd-')); process.chdir(tmp) })
  afterEach(() => { process.chdir(cwd); fs.rmSync(tmp, { recursive: true, force: true }) })

  it('fails loudly on Vercel without a Blob token', () => {
    expect(() => defaultStore({ VERCEL: '1' })).toThrow(StorageNotConfiguredError)
    expect(() => defaultStore({ VERCEL: '1' })).toThrow(/BLOB_READ_WRITE_TOKEN/)
  })
  it('uses files when not on Vercel', async () => {
    expect(await defaultStore({}).list()).toEqual([])
  })
  it('returns a store when a Blob token is set (nothing is called)', () => {
    expect(() => defaultStore({ BLOB_READ_WRITE_TOKEN: 'x' })).not.toThrow()
  })
})
