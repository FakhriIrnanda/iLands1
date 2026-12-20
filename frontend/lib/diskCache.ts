import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

// Server only. A small file cache that sits behind the in-memory caches, so a dev-server reload (or a new
// serverless instance) does not throw away weather that is still fresh and call Open-Meteo again.
// Entries live in the system temp folder; every failure is swallowed, because this is only an optimisation.

const defaultDir = () => process.env.MYLANDSLIDE_CACHE_DIR ?? path.join(os.tmpdir(), 'mylandslide-cache')
const fileFor = (dir: string, key: string) => path.join(dir, `${crypto.createHash('sha1').update(key).digest('hex').slice(0, 24)}.json`)

export function diskGet<T>(key: string, dir: string = defaultDir()): { at: number; data: T } | null {
  try {
    const j = JSON.parse(fs.readFileSync(fileFor(dir, key), 'utf8'))
    return j && j.key === key && typeof j.at === 'number' ? { at: j.at, data: j.data as T } : null
  } catch {
    return null
  }
}

export function diskSet<T>(key: string, at: number, data: T, dir: string = defaultDir()): void {
  try {
    fs.mkdirSync(dir, { recursive: true })
    const file = fileFor(dir, key)
    const tmp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ key, at, data }))
    fs.renameSync(tmp, file)             // atomic: a reader never sees half a file
  } catch {
    /* the cache is optional */
  }
}
