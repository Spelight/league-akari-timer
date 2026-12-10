import { createHash, randomUUID } from 'node:crypto'
import { renameSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'

/** Feature-owned, disposable data; the existing application database is never migrated. */
export class StrengthCache {
  constructor(private readonly _directory: string) {}
  private _path(key: string) {
    return path.join(this._directory, createHash('sha256').update(key).digest('hex') + '.json')
  }
  async get<T>(key: string, maxAge = Infinity): Promise<T | null> {
    try {
      const entry = JSON.parse(await fs.readFile(this._path(key), 'utf8'))
      return entry.schema === 1 && Date.now() - entry.writtenAt <= maxAge
        ? (entry.value as T)
        : null
    } catch {
      return null
    }
  }
  async put(key: string, value: unknown, signal?: AbortSignal) {
    signal?.throwIfAborted()
    await fs.mkdir(this._directory, { recursive: true })
    const filename = this._path(key),
      temporary = filename + '.' + randomUUID() + '.tmp'
    try {
      await fs.writeFile(temporary, JSON.stringify({ schema: 1, writtenAt: Date.now(), value }))
      signal?.throwIfAborted()
      // Commit in the same event-loop turn as the cancellation check.
      renameSync(temporary, filename)
    } finally {
      await fs.unlink(temporary).catch(() => {})
    }
  }
  async clear() {
    await fs.mkdir(this._directory, { recursive: true })
    for (const name of await fs.readdir(this._directory)) {
      if (/^[a-f0-9]{64}\.json(?:\.[a-f0-9-]+\.tmp)?$/.test(name))
        await fs.unlink(path.join(this._directory, name))
    }
  }
  async prune() {
    const names = await fs.readdir(this._directory).catch(() => [] as string[])
    const files = await Promise.all(
      names
        .filter((n) => /^[a-f0-9]{64}\.json$/.test(n))
        .map(async (name) => ({ name, ...(await fs.stat(path.join(this._directory, name))) }))
    )
    let bytes = files.reduce((n, f) => n + f.size, 0)
    for (const file of files.toSorted((a, b) => a.mtimeMs - b.mtimeMs)) {
      if (bytes <= 500 * 1024 * 1024) break
      await fs.unlink(path.join(this._directory, file.name))
      bytes -= file.size
    }
  }
}
