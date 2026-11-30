import {
  reviewBookmarkSchema,
  reviewDatasetSchema,
  reviewFocusSchema,
  reviewJobSchema
} from '@shared/review/schema'
import {
  type ArchiveInput,
  type Bookmark,
  type FocusRecommendation,
  type FollowedPlayer,
  type ReviewDataset,
  type ReviewJob,
  matchKey,
  playerKey
} from '@shared/review/types'
import { randomUUID } from 'node:crypto'
import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import type { DataSource } from 'typeorm'

import type { ReviewAnalysisController } from './analysis-controller'
import { readReviewBackup, writeReviewBackup } from './backup-stream'

const compress = promisify(gzip),
  decompress = promisify(gunzip)
type StoredMatch = {
  key: string
  dataset: string
  raw: Buffer | null
  rawBytes: number
  createdAt: number
  accessedAt: number
  pinned: number
}

const backupTables: Record<string, string[]> = {
  ReviewMatches: [
    'key',
    'serverId',
    'gameId',
    'dataset',
    'raw',
    'rawBytes',
    'createdAt',
    'accessedAt',
    'pinned'
  ],
  ReviewPlayers: ['key', 'serverId', 'puuid', 'name', 'followed'],
  ReviewMatchPlayers: ['matchKey', 'playerKey'],
  ReviewJobs: ['id', 'value'],
  ReviewBookmarks: ['id', 'matchKey', 'value'],
  ReviewFocus: ['key', 'value']
}

export class ReviewArchiveController {
  revision = 0
  private _writes: Promise<unknown> = Promise.resolve()
  constructor(
    private readonly _db: DataSource,
    private readonly _analysis: ReviewAnalysisController
  ) {}
  private _write<T>(operation: () => Promise<T>): Promise<T> {
    const promise = this._writes.then(operation).then((result) => {
      this.revision++
      return result
    })
    this._writes = promise.catch(() => undefined)
    return promise
  }
  async save(
    input: ArchiveInput,
    cacheLimit: number,
    isCurrent = () => true
  ): Promise<ReviewDataset> {
    const incoming = await this._analysis.normalize(input)
    return this._write(async () => {
      if (!isCurrent()) throw new Error('Archive request expired')
      const rows: StoredMatch[] = await this._db.query('SELECT * FROM ReviewMatches WHERE key=?', [
        incoming.key
      ])
      const previous = rows[0],
        old: ReviewDataset | undefined = previous ? JSON.parse(previous.dataset) : undefined
      let variants: ArchiveInput[] = previous?.raw
        ? JSON.parse((await decompress(previous.raw)).toString('utf8'))
        : []
      const existingVariant = variants.find((v) => v.summary.source === input.summary.source)
      const mergedInput = { ...input, details: input.details ?? existingVariant?.details }
      variants = [...variants.filter((v) => v.summary.source !== input.summary.source), mergedInput]
      // Prefer a complete SGP response; retain both raw sources without splicing fields across them.
      const selected =
        old &&
        ((old.capabilities.frames && !incoming.capabilities.frames) ||
          (old.capabilities.frames === incoming.capabilities.frames &&
            old.source === 'sgp' &&
            incoming.source === 'lcu'))
          ? old
          : incoming
      const raw = await compress(Buffer.from(JSON.stringify(variants)))
      if (!isCurrent()) throw new Error('Archive request expired')
      await this._db.transaction(async (manager) => {
        await manager.query(
          `INSERT INTO ReviewMatches(key,serverId,gameId,dataset,raw,rawBytes,createdAt,accessedAt,pinned)
          VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET dataset=excluded.dataset,raw=excluded.raw,rawBytes=excluded.rawBytes,accessedAt=excluded.accessedAt`,
          [
            selected.key,
            selected.serverId,
            selected.gameId,
            JSON.stringify(selected),
            raw,
            raw.length,
            selected.createdAt,
            Date.now(),
            previous?.pinned ?? 0
          ]
        )
        for (const player of selected.players) {
          if (!player.puuid) continue
          const key = playerKey(selected.serverId, player.puuid)
          await manager.query(
            'INSERT INTO ReviewPlayers(key,serverId,puuid,name) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET name=excluded.name',
            [key, selected.serverId, player.puuid, player.name]
          )
          await manager.query(
            'INSERT OR IGNORE INTO ReviewMatchPlayers(matchKey,playerKey) VALUES(?,?)',
            [selected.key, key]
          )
        }
      })
      await this._trim(cacheLimit)
      return selected
    })
  }
  async get(key: string): Promise<ReviewDataset | null> {
    await this._writes
    const rows: StoredMatch[] = await this._db.query('SELECT * FROM ReviewMatches WHERE key=?', [
      key
    ])
    if (!rows[0]) return null
    await this._db.query('UPDATE ReviewMatches SET accessedAt=? WHERE key=?', [Date.now(), key])
    return JSON.parse(rows[0].dataset)
  }
  async list(
    options: { serverId?: string; puuid?: string; limit?: number; offset?: number } = {},
    includeDetails = false
  ): Promise<{ dataset: ReviewDataset; pinned: boolean }[]> {
    await this._writes
    const filter =
      options.puuid && options.serverId
        ? 'WHERE key IN (SELECT matchKey FROM ReviewMatchPlayers WHERE playerKey=?)'
        : ''
    const args = filter ? [playerKey(options.serverId!, options.puuid!)] : []
    const rows: StoredMatch[] = await this._db.query(
      `SELECT key,${includeDetails ? 'dataset' : "json_remove(dataset,'$.frames','$.events')"} AS dataset,pinned FROM ReviewMatches ${filter} ORDER BY createdAt DESC LIMIT ? OFFSET ?`,
      [...args, Math.min(1000, Math.max(1, options.limit ?? 100)), Math.max(0, options.offset ?? 0)]
    )
    return rows.map((r) => ({
      dataset: { frames: [], events: [], ...JSON.parse(r.dataset) },
      pinned: !!r.pinned
    }))
  }
  async history(serverId: string, puuid: string) {
    return (await this.list({ serverId, puuid, limit: 1000 }, true)).map((r) => r.dataset)
  }
  async related(serverId: string, puuids: string[]): Promise<ReviewDataset[]> {
    await this._writes
    const keys = [...new Set(puuids.filter(Boolean).map((p) => playerKey(serverId, p)))]
    if (!keys.length) return []
    const rows = await this._db.query(
      `SELECT json_remove(dataset,'$.frames') AS dataset FROM ReviewMatches WHERE serverId=? AND key IN
      (SELECT matchKey FROM ReviewMatchPlayers WHERE playerKey IN (${keys.map(() => '?').join(',')})) ORDER BY createdAt DESC LIMIT 1000`,
      [serverId, ...keys]
    )
    return rows.map((row: { dataset: string }) => ({ frames: [], ...JSON.parse(row.dataset) }))
  }
  async setPinned(key: string, value: boolean) {
    await this._write(() =>
      this._db.query('UPDATE ReviewMatches SET pinned=? WHERE key=?', [Number(value), key])
    )
  }
  async players(): Promise<FollowedPlayer[]> {
    const rows = await this._db.query(
      'SELECT serverId,puuid,name,followed FROM ReviewPlayers ORDER BY followed DESC,name'
    )
    return rows.map((r: any) => ({ ...r, followed: !!r.followed }))
  }
  async follow(player: FollowedPlayer) {
    await this._write(() =>
      this._db.query(
        'INSERT INTO ReviewPlayers(key,serverId,puuid,name,followed) VALUES(?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET followed=excluded.followed,name=excluded.name',
        [
          playerKey(player.serverId, player.puuid),
          player.serverId.toUpperCase(),
          player.puuid,
          player.name,
          Number(player.followed)
        ]
      )
    )
  }
  async saveJob(job: ReviewJob) {
    const value = JSON.stringify(job)
    await this._write(() =>
      this._db.query('INSERT OR REPLACE INTO ReviewJobs(id,value) VALUES(?,?)', [job.id, value])
    )
  }
  async jobs(): Promise<ReviewJob[]> {
    return (await this._db.query('SELECT value FROM ReviewJobs')).map((r: any) =>
      JSON.parse(r.value)
    )
  }
  async saveBookmark(bookmark: Bookmark) {
    await this._write(() =>
      this._db.query('INSERT OR REPLACE INTO ReviewBookmarks(id,matchKey,value) VALUES(?,?,?)', [
        bookmark.id,
        matchKey(bookmark),
        JSON.stringify(bookmark)
      ])
    )
  }
  async bookmarks(key: string): Promise<Bookmark[]> {
    return (await this._db.query('SELECT value FROM ReviewBookmarks WHERE matchKey=?', [key])).map(
      (r: any) => JSON.parse(r.value)
    )
  }
  async focus(key: string): Promise<FocusRecommendation | null> {
    const rows = await this._db.query('SELECT value FROM ReviewFocus WHERE key=?', [key])
    return rows[0] ? JSON.parse(rows[0].value) : null
  }
  async saveFocus(key: string, value: FocusRecommendation) {
    await this._write(() =>
      this._db.query('INSERT OR REPLACE INTO ReviewFocus(key,value) VALUES(?,?)', [
        key,
        JSON.stringify(value)
      ])
    )
  }
  async usage() {
    const [row] = await this._db.query(
      'SELECT COUNT(*) count,COALESCE(SUM(rawBytes),0) rawBytes,COALESCE(SUM(CASE WHEN pinned=1 THEN rawBytes ELSE 0 END),0) protectedBytes FROM ReviewMatches'
    )
    return row as { count: number; rawBytes: number; protectedBytes: number }
  }
  private async _trim(limit: number) {
    let { rawBytes } = await this.usage()
    if (rawBytes <= limit) return
    const candidates: StoredMatch[] = await this._db.query(
      'SELECT key,dataset,rawBytes FROM ReviewMatches WHERE pinned=0 AND rawBytes>0 ORDER BY accessedAt ASC'
    )
    for (const row of candidates) {
      if (rawBytes <= limit) break
      const dataset: ReviewDataset = JSON.parse(row.dataset)
      dataset.frames = []
      dataset.events = []
      dataset.capabilities.frames = false
      dataset.capabilities.events = false
      await this._db.query('UPDATE ReviewMatches SET raw=NULL,rawBytes=0,dataset=? WHERE key=?', [
        JSON.stringify(dataset),
        row.key
      ])
      rawBytes -= row.rawBytes
    }
  }
  async removePlayer(serverId: string, puuid: string) {
    return this._write(() =>
      this._db.transaction(async (manager) => {
        const key = playerKey(serverId, puuid)
        await manager.query('DELETE FROM ReviewPlayers WHERE key=?', [key])
        await manager.query('DELETE FROM ReviewMatchPlayers WHERE playerKey=?', [key])
        // Shared matches remain for other archived players; remove only otherwise unreferenced, unpinned matches.
        await manager.query(
          'DELETE FROM ReviewMatches WHERE pinned=0 AND key NOT IN (SELECT matchKey FROM ReviewMatchPlayers)'
        )
        const jobs: ReviewJob[] = (await manager.query('SELECT value FROM ReviewJobs')).map(
          (r: any) => JSON.parse(r.value)
        )
        for (const job of jobs)
          if (job.serverId === serverId && job.puuid === puuid)
            await manager.query('DELETE FROM ReviewJobs WHERE id=?', [job.id])
      })
    )
  }
  async exportFile(filePath: string) {
    await this._write(async () => {
      const db = this._db
      async function* rows() {
        yield { format: 'league-akari-review-stream', version: 2 }
        for (const table of Object.keys(backupTables)) {
          let cursor = 0
          while (true) {
            const batch = await db.query(
              `SELECT rowid AS _rowid,* FROM ${table} WHERE rowid>? ORDER BY rowid LIMIT 20`,
              [cursor]
            )
            if (!batch.length) break
            for (const row of batch) {
              cursor = row._rowid
              delete row._rowid
              if (Buffer.isBuffer(row.raw)) row.raw = row.raw.toString('base64')
              yield { table, row }
            }
          }
        }
        yield { complete: true }
      }
      await writeReviewBackup(filePath, rows())
    })
  }
  async importFile(filePath: string, cacheLimit: number) {
    return this._write(async () => {
      const databasePath = this._db.options.database
      if (typeof databasePath === 'string' && databasePath !== ':memory:')
        await this._db.query('VACUUM INTO ?', [
          `${databasePath}.before-review-import-${Date.now()}-${randomUUID()}.db`
        ])
      let imported = 0
      await this._db.transaction(async (manager) => {
        let header = false,
          complete = false,
          count = 0
        const before = (await manager.query('SELECT COUNT(*) count FROM ReviewMatches'))[0].count
        for await (const record of readReviewBackup(filePath)) {
          if (!header) {
            if (record.format !== 'league-akari-review-stream' || record.version !== 2)
              throw new Error('Unsupported review backup')
            header = true
            continue
          }
          if (complete) throw new Error('Trailing backup records')
          if (record.complete === true) {
            complete = true
            continue
          }
          if (++count > 2000000) throw new Error('Backup has too many records')
          const name = record.table,
            columns = backupTables[name]
          if (!columns) throw new Error('Unknown backup table')
          const row = record.row
          if (name === 'ReviewMatches' && typeof row?.raw === 'string') {
            const decoded = Buffer.from(row.raw, 'base64')
            if (decoded.toString('base64') !== row.raw) throw new Error('Invalid archived bytes')
            row.raw = decoded
          }
          await this._validateBackupRow(name, row, columns)
          await manager.query(
            `INSERT OR IGNORE INTO ${name}(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`,
            columns.map((column) => row[column])
          )
        }
        if (!header || !complete) throw new Error('Incomplete review backup')
        const invalidLinks = await manager.query(
          'SELECT 1 FROM ReviewMatchPlayers l LEFT JOIN ReviewMatches m ON m.key=l.matchKey LEFT JOIN ReviewPlayers p ON p.key=l.playerKey WHERE m.key IS NULL OR p.key IS NULL LIMIT 1'
        )
        if (invalidLinks.length) throw new Error('Invalid backup relationships')
        imported =
          (await manager.query('SELECT COUNT(*) count FROM ReviewMatches'))[0].count - before
        await this._trim(cacheLimit)
      })
      return { imported }
    })
  }
  private async _validateBackupRow(name: string, row: any, columns: string[]) {
    if (!row || typeof row !== 'object' || columns.some((column) => !(column in row)))
      throw new Error('Incomplete backup row')
    if (
      ['ReviewMatches', 'ReviewPlayers', 'ReviewFocus'].includes(name) &&
      typeof row.key !== 'string'
    )
      throw new Error('Invalid record key')
    if (name === 'ReviewPlayers') {
      if (
        typeof row.serverId !== 'string' ||
        typeof row.puuid !== 'string' ||
        typeof row.name !== 'string' ||
        playerKey(row.serverId, row.puuid) !== row.key ||
        ![0, 1].includes(row.followed)
      )
        throw new Error('Invalid archived player')
    }
    if (
      name === 'ReviewMatchPlayers' &&
      (typeof row.matchKey !== 'string' || typeof row.playerKey !== 'string')
    )
      throw new Error('Invalid player association')
    if (name === 'ReviewJobs') {
      const value = reviewJobSchema.parse(JSON.parse(row.value))
      if (value.id !== row.id) throw new Error('Invalid job identity')
      // Imported backups never silently resume network activity.
      if (['queued', 'running', 'paused'].includes(value.status)) value.status = 'cancelled'
      row.value = JSON.stringify(value)
    }
    if (name === 'ReviewBookmarks') {
      const value = reviewBookmarkSchema.parse(JSON.parse(row.value))
      if (value.id !== row.id || matchKey(value) !== row.matchKey)
        throw new Error('Invalid bookmark identity')
    }
    if (name === 'ReviewFocus') reviewFocusSchema.parse(JSON.parse(row.value))
    if (name === 'ReviewMatches') {
      const dataset = reviewDatasetSchema.parse(JSON.parse(row.dataset))
      if (
        ![0, 1].includes(row.pinned) ||
        !Number.isFinite(row.accessedAt) ||
        row.createdAt !== dataset.createdAt
      )
        throw new Error('Invalid match metadata')
      if (
        matchKey(dataset) !== row.key ||
        dataset.serverId !== row.serverId ||
        dataset.gameId !== row.gameId ||
        !Array.isArray(dataset.players) ||
        !Array.isArray(dataset.frames) ||
        !Array.isArray(dataset.events)
      )
        throw new Error('Invalid archived match')
      if (row.raw !== null) {
        if (
          !Buffer.isBuffer(row.raw) &&
          (row.raw?.type !== 'Buffer' ||
            !Array.isArray(row.raw.data) ||
            row.raw.data.some(
              (byte: unknown) => !Number.isInteger(byte) || Number(byte) < 0 || Number(byte) > 255
            ))
        )
          throw new Error('Invalid archived bytes')
        row.raw = Buffer.isBuffer(row.raw) ? row.raw : Buffer.from(row.raw.data ?? [])
        const inputs: ArchiveInput[] = JSON.parse(
          (await decompress(row.raw, { maxOutputLength: 32 * 1024 * 1024 })).toString('utf8')
        )
        if (!Array.isArray(inputs) || inputs.length > 2) throw new Error('Invalid match sources')
        for (const input of inputs) {
          const normalized = await this._analysis.normalize(input)
          if (normalized.key !== row.key) throw new Error('Conflicting match identity')
        }
        row.rawBytes = row.raw.length
      } else row.rawBytes = 0
    }
    if (columns.includes('value')) JSON.parse(row.value)
  }
  async drain() {
    await this._writes
  }
}
