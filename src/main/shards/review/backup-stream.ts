import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { rename, unlink } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createGzip } from 'node:zlib'

export async function writeReviewBackup(path: string, records: AsyncIterable<unknown>) {
  const partial = `${path}.${randomUUID()}.partial`
  try {
    async function* lines() {
      for await (const record of records) yield JSON.stringify(record) + '\n'
    }
    await pipeline(
      Readable.from(lines()),
      createGzip(),
      createWriteStream(partial, { flags: 'wx' })
    )
    await rename(partial, path)
  } finally {
    await unlink(partial).catch(() => undefined)
  }
}

/** Bounded records keep a multi-GB cache backup from becoming a multi-GB JS object. */
export async function* readReviewBackup(path: string): AsyncGenerator<any> {
  const source = createReadStream(path)
  const unzip = createGunzip()
  const completion = pipeline(source, unzip)
  // The consumer reports stream failures; handle the pipeline rejection immediately too.
  void completion.catch(() => undefined)
  let pending = Buffer.alloc(0),
    total = 0
  try {
    for await (const chunk of unzip) {
      total += chunk.length
      if (total > 32 * 1024 ** 3) throw new Error('Review backup exceeds 32 GB')
      pending = Buffer.concat([pending, chunk])
      let newline: number
      while ((newline = pending.indexOf(10)) >= 0) {
        if (newline > 64 * 1024 ** 2) throw new Error('Review backup record exceeds 64 MB')
        yield JSON.parse(pending.subarray(0, newline).toString('utf8'))
        pending = pending.subarray(newline + 1)
      }
      if (pending.length > 64 * 1024 ** 2) throw new Error('Review backup record exceeds 64 MB')
    }
    await completion
    if (pending.length) throw new Error('Incomplete review backup record')
  } finally {
    source.destroy()
    unzip.destroy()
  }
}
