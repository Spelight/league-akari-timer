import { Dep, type IAkariShardInitDispose, Shard } from '@shared/akari-shard'
import {
  type ArchiveInput,
  type FollowedPlayer,
  type HistoryFilter,
  type MatchReview,
  REVIEW_NAMESPACE,
  type ReviewDataset,
  type ReviewJob
} from '@shared/review/types'

import { AkariIpcRenderer } from '../ipc'
import { PiniaMobxUtilsRenderer } from '../pinia-mobx-utils'
import { SettingUtilsRenderer } from '../setting-utils'
import { useReviewStore } from './store'

@Shard(ReviewRenderer.id)
export class ReviewRenderer implements IAkariShardInitDispose {
  static readonly id = 'review-renderer'
  constructor(
    @Dep(AkariIpcRenderer) private readonly _ipc: AkariIpcRenderer,
    @Dep(PiniaMobxUtilsRenderer) private readonly _sync: PiniaMobxUtilsRenderer,
    @Dep(SettingUtilsRenderer) private readonly _settings: SettingUtilsRenderer
  ) {}
  async onInit() {
    await this._sync.sync(REVIEW_NAMESPACE, 'settings', useReviewStore().settings)
  }
  list(options: { serverId?: string; puuid?: string; limit?: number; offset?: number } = {}) {
    return this._ipc.call<{ dataset: ReviewDataset; pinned: boolean }[]>(
      REVIEW_NAMESPACE,
      'list',
      options
    )
  }
  report(key: string, filter: HistoryFilter) {
    return this._ipc.call<MatchReview>(REVIEW_NAMESPACE, 'report', key, filter)
  }
  archive(input: ArchiveInput) {
    return this._ipc.call(REVIEW_NAMESPACE, 'archive', input)
  }
  players() {
    return this._ipc.call<FollowedPlayer[]>(REVIEW_NAMESPACE, 'players')
  }
  jobs() {
    return this._ipc.call<ReviewJob[]>(REVIEW_NAMESPACE, 'jobs')
  }
  usage() {
    return this._ipc.call<{ count: number; rawBytes: number; protectedBytes: number }>(
      REVIEW_NAMESPACE,
      'usage'
    )
  }
  importHistory(serverId: string, puuid: string, cursor = 0) {
    return this._ipc.call<ReviewJob>(REVIEW_NAMESPACE, 'importHistory', { serverId, puuid, cursor })
  }
  follow(player: FollowedPlayer) {
    return this._ipc.call(REVIEW_NAMESPACE, 'follow', player)
  }
  pin(key: string, value: boolean) {
    return this._ipc.call(REVIEW_NAMESPACE, 'pin', key, value)
  }
  cancelJob(id: string) {
    return this._ipc.call(REVIEW_NAMESPACE, 'cancelJob', id)
  }
  resumeJob(id: string) {
    return this._ipc.call(REVIEW_NAMESPACE, 'resumeJob', id)
  }
  exportData() {
    return this._ipc.call<boolean>(REVIEW_NAMESPACE, 'exportData')
  }
  importData() {
    return this._ipc.call<{ imported: number } | null>(REVIEW_NAMESPACE, 'importData')
  }
  set<K extends keyof ReturnType<typeof useReviewStore>['settings']>(
    key: K,
    value: ReturnType<typeof useReviewStore>['settings'][K]
  ) {
    return this._settings.set(REVIEW_NAMESPACE, key, value)
  }
  onChanged(callback: () => void) {
    return this._ipc.onEventVue(REVIEW_NAMESPACE, 'archive-changed', callback)
  }
}
