import path from 'node:path'
import { fileStore, type ReportStore } from './reportStore'
import { blobStore, realBlobClient } from './reportStoreBlob'

// Server only. Picks where snapshots live: Vercel Blob when its token is set, plain files when
// running on your own machine. On Vercel without the token it refuses, because the Vercel
// filesystem is read-only and a "saved" report would silently vanish.

export class StorageNotConfiguredError extends Error {}

export function defaultStore(env: Record<string, string | undefined> = process.env): ReportStore {
  const token = env.BLOB_READ_WRITE_TOKEN
  if (token) return blobStore(realBlobClient(token))
  if (env.VERCEL) {
    throw new StorageNotConfiguredError('No storage configured: set BLOB_READ_WRITE_TOKEN (create a Blob store in the Vercel project)')
  }
  return fileStore(path.join(process.cwd(), 'reports', 'daily'))
}
