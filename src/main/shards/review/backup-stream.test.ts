import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'

import { readReviewBackup, writeReviewBackup } from './backup-stream'

describe('streaming review backups', () => {
  it('round-trips multi-chunk Unicode records and preserves the destination on export failure', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'akari-review-'))
    const file = join(dir, 'backup.akreview')
    try {
      const records = [{ text: '对局书签'.repeat(40000) }, { complete: true }]
      await writeReviewBackup(
        file,
        (async function* () {
          yield* records
        })()
      )
      const restored: unknown[] = []
      for await (const record of readReviewBackup(file)) restored.push(record)
      expect(restored).toEqual(records)
      const original = await readFile(file)
      await expect(
        writeReviewBackup(
          file,
          (async function* () {
            yield { start: true }
            throw new Error('Read failed')
          })()
        )
      ).rejects.toThrow('Read failed')
      expect(await readFile(file)).toEqual(original)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
  it('rejects a truncated final record instead of silently accepting partial data', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'akari-review-'))
    try {
      const file = join(dir, 'truncated.akreview')
      await writeFile(file, gzipSync('{"complete":true}'))
      await expect(
        (async () => {
          for await (const _record of readReviewBackup(file)) {
            /* consume */
          }
        })()
      ).rejects.toThrow('Incomplete')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
