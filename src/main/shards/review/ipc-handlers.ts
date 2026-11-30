import { type ArchiveInput, REVIEW_NAMESPACE } from '@shared/review/types'
import { dialog } from 'electron'
import { z } from 'zod'

import type { ReviewContext } from './context'
import type { ReviewHistoryLoader } from './history-loader'
import type { ReviewReportController } from './report-controller'

const text = z.string().min(1).max(300)
const player = z.object({ serverId: text, puuid: text })
const filter = z.object({
  count: z.union([z.literal(10), z.literal(20), z.literal(50)]),
  days: z.number().int().min(1).max(3650),
  from: z.number().nonnegative().optional(),
  to: z.number().nonnegative().optional(),
  sameChampion: z.boolean()
})

export class ReviewIpcHandlers {
  constructor(
    private readonly _context: ReviewContext,
    private readonly _loader: ReviewHistoryLoader,
    private readonly _reports: ReviewReportController
  ) {}
  register() {
    const { ipc, archive, appCommon } = this._context
    const call = (name: string, handler: (...args: any[]) => unknown) =>
      ipc.onCall(REVIEW_NAMESPACE, name, (_, ...args) => handler(...args))
    call('archive', async (input: ArchiveInput) => {
      if (!this._context.settings.enabled) return null
      const identity = z
        .object({ serverId: text, gameId: z.number().int().positive() })
        .parse(input)
      if (
        input.summary?.source === 'lcu' &&
        identity.serverId.toUpperCase() !==
          this._context.sgp.state.availability.sgpServerId.toUpperCase()
      )
        throw new Error('Local match server changed')
      const owner = this._context.leagueClient.data.summoner.me?.puuid
      const server = this._context.sgp.state.availability.sgpServerId
      const dataset = await archive.save(
        input,
        this._context.settings.cacheLimitMb * 1048576,
        () =>
          this._context.settings.enabled &&
          owner === this._context.leagueClient.data.summoner.me?.puuid &&
          server === this._context.sgp.state.availability.sgpServerId
      )
      ipc.sendEvent(REVIEW_NAMESPACE, 'archive-changed')
      return dataset.key
    })
    call('list', (options) =>
      archive.list(
        z
          .object({
            serverId: text.optional(),
            puuid: text.optional(),
            limit: z.number().int().min(1).max(1000).optional(),
            offset: z.number().int().nonnegative().optional()
          })
          .parse(options ?? {})
      )
    )
    call('report', (key, options) =>
      this._reports.get(text.parse(key), filter.parse(options), appCommon.settings.locale)
    )
    call('players', () => archive.players())
    call('jobs', () => archive.jobs())
    call('usage', () => archive.usage())
    call('pin', (key, value) => archive.setPinned(text.parse(key), z.boolean().parse(value)))
    call('follow', async (value) => {
      const parsed = player
        .extend({ name: z.string().max(300), followed: z.boolean() })
        .parse(value)
      await archive.follow(parsed)
      if (parsed.followed) await this._loader.start(parsed.serverId, parsed.puuid)
    })
    call('importHistory', (value) => {
      const parsed = player
        .extend({
          cursor: z.number().int().nonnegative().default(0),
          count: z.number().int().min(1).max(100).default(100)
        })
        .parse(value)
      return this._loader.start(parsed.serverId, parsed.puuid, parsed.cursor, parsed.count)
    })
    call('cancelJob', (id) => this._loader.cancel(text.parse(id)))
    call('resumeJob', (id) => this._loader.resume(text.parse(id)))
    call('exportData', async () => {
      const result = await dialog.showSaveDialog({
        defaultPath: 'LeagueAkari-review-backup.akreview',
        filters: [{ name: 'Akari review backup', extensions: ['akreview'] }]
      })
      if (result.canceled || !result.filePath) return false
      await archive.exportFile(result.filePath)
      return true
    })
    call('importData', async () => {
      const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Akari review backup', extensions: ['akreview'] }]
      })
      if (result.canceled || !result.filePaths[0]) return null
      const imported = await archive.importFile(
        result.filePaths[0],
        this._context.settings.cacheLimitMb * 1048576
      )
      ipc.sendEvent(REVIEW_NAMESPACE, 'archive-changed')
      return imported
    })
  }
}
