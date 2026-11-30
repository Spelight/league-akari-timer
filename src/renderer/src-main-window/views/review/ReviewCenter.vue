<template>
  <NScrollbar class="review-scroll">
    <main class="review-center" :class="{ 'report-mode': tab === 'report' }">
      <header>
        <div>
          <h1>{{ t('review.title') }}</h1>
          <p>{{ t('review.subtitle') }}</p>
        </div>
        <NButton :loading="busy" @click="refresh">{{ t('review.refresh') }}</NButton>
      </header>
      <NAlert v-if="error" type="error" closable @close="error = ''">{{ error }}</NAlert>
      <NTabs v-model:value="tab" type="line">
        <NTabPane name="archive" :tab="t('review.archive')">
          <div class="toolbar">
            <NSelect
              v-model:value="selectedPlayer"
              clearable
              :placeholder="t('review.allPlayers')"
              :options="playerOptions"
              :aria-label="t('review.player')"
              @update:value="resetPage"
            />
            <NButton
              type="primary"
              :disabled="!client.summoner.me"
              :loading="busy"
              @click="importOwn"
              >{{ t('review.importOwn') }}</NButton
            >
          </div>
          <NSpin :show="loading">
            <NEmpty
              v-if="!matches.length && !loading"
              :description="t('review.empty')"
              class="empty"
            />
            <div v-for="item in matches" :key="item.dataset.key" class="match-row">
              <div>
                <strong>{{ new Date(item.dataset.createdAt).toLocaleString() }}</strong>
                <p>
                  {{ item.dataset.serverId }} ·
                  {{ client.gameData.queueName(item.dataset.queueId) }} · #{{ item.dataset.gameId }}
                </p>
              </div>
              <NButton
                :loading="reportLoading && openingKey === item.dataset.key"
                @click="open(item.dataset.key)"
                >{{ t('review.open') }}</NButton
              >
            </div>
          </NSpin>
          <div class="toolbar">
            <NButton :disabled="pageIndex === 0 || loading" @click="changePage(-1)">{{
              t('review.previousPage')
            }}</NButton
            ><NText>{{ pageIndex + 1 }}</NText
            ><NButton :disabled="matches.length < 100 || loading" @click="changePage(1)">{{
              t('review.nextPage')
            }}</NButton>
          </div>
        </NTabPane>
        <NTabPane v-if="report" name="report" :tab="t('review.report')">
          <div class="toolbar">
            <NButton @click="tab = 'archive'">{{ t('review.back') }}</NButton
            ><NButton @click="togglePin">{{ t(isPinned ? 'review.unpin' : 'review.pin') }}</NButton>
            <NButton
              :disabled="
                report.dataset.serverId !== sgp.availability.sgpServerId.toUpperCase() ||
                !client.summoner.me
              "
              @click="perform(() => leagueClient.api.replays.watchRofl(report!.dataset.gameId))"
              >{{ t('review.openReplay') }}</NButton
            >
          </div>
          <NSpin :show="reportLoading"
            ><ReviewReport
              :report="report"
              :filter="filter"
              :own-puuid="client.summoner.me?.puuid"
              @filter="changeFilter"
          /></NSpin>
        </NTabPane>
        <NTabPane name="data" :tab="t('review.data')">
          <NForm label-placement="left" label-width="auto">
            <NFormItem :label="t('review.bookmarks')"
              ><NSwitch
                :value="settings.bookmarkEnabled"
                @update:value="
                  (value) => perform(() => review.set('bookmarkEnabled', value))
                " /><ShortcutSelector
                v-model:show="showShortcut"
                :shortcut-id="settings.bookmarkShortcut"
                target-id="review-main/bookmark"
                @update:shortcut-id="
                  (value) => perform(() => review.set('bookmarkShortcut', value))
                "
            /></NFormItem>
            <NFormItem :label="t('review.reminders')"
              ><NSwitch
                :value="timerSettings.remindersEnabled"
                @update:value="
                  (value) => perform(() => wm.cdTimerWindow.setReminder('remindersEnabled', value))
                "
            /></NFormItem>
            <NFormItem :label="t('review.reminderSound')"
              ><NSwitch
                :value="timerSettings.reminderSound"
                @update:value="
                  (value) => perform(() => wm.cdTimerWindow.setReminder('reminderSound', value))
                "
            /></NFormItem>
            <NFormItem :label="t('review.reminderLead')"
              ><NInputNumber
                :value="timerSettings.reminderLeadSeconds"
                :min="1"
                :max="60"
                @update:value="
                  (value) =>
                    value &&
                    perform(() => wm.cdTimerWindow.setReminder('reminderLeadSeconds', value))
                "
            /></NFormItem>
            <NFormItem :label="t('review.reminderScope')"
              ><NSelect
                :value="timerSettings.reminderScope"
                :options="[
                  { value: 'flash', label: t('review.flash') },
                  { value: 'summoner', label: t('review.summoner') }
                ]"
                @update:value="
                  (value) => perform(() => wm.cdTimerWindow.setReminder('reminderScope', value))
                "
            /></NFormItem>
            <NFormItem :label="t('review.enabled')"
              ><NSwitch
                :value="settings.enabled"
                @update:value="(value) => perform(() => review.set('enabled', value))"
            /></NFormItem>
            <NFormItem :label="t('review.cacheLimit')"
              ><NInputNumber
                :value="settings.cacheLimitMb"
                :min="128"
                :max="16384"
                :step="128"
                @update:value="
                  (value) => value && perform(() => review.set('cacheLimitMb', value))
                "
            /></NFormItem>
          </NForm>
          <p>
            {{
              t('review.usage', { count: usage.count, size: (usage.rawBytes / 1048576).toFixed(1) })
            }}
          </p>
          <p>{{ t('review.cacheHelp') }}</p>
          <div class="toolbar">
            <NButton :loading="busy" @click="perform(() => review.exportData())">{{
              t('review.export')
            }}</NButton
            ><NButton :loading="busy" @click="perform(() => review.importData())">{{
              t('review.import')
            }}</NButton>
          </div>
          <h2>{{ t('review.player') }}</h2>
          <div
            v-for="player in players"
            :key="playerKey(player.serverId, player.puuid)"
            class="match-row"
          >
            <span
              >{{ appCommon.settings.streamerMode ? t('review.player') : player.name }} ·
              {{ player.serverId }}</span
            >
            ><NButton
              size="small"
              @click="perform(() => review.follow({ ...player, followed: !player.followed }))"
              >{{ t(player.followed ? 'review.unfollow' : 'review.follow') }}</NButton
            >
          </div>
          <h2>{{ t('review.tasks') }}</h2>
          <div v-for="job in jobs" :key="job.id" class="job-row">
            <div>
              <NTag size="small">{{ t(`review.statuses.${job.status}`) }}</NTag>
              {{ job.serverId }} · {{ job.loaded }}/{{ job.requested }}
              <p v-if="job.error">{{ job.error }}</p>
            </div>
            <NButton
              v-if="['queued', 'running', 'paused'].includes(job.status)"
              size="small"
              @click="perform(() => review.cancelJob(job.id))"
              >{{ t('review.cancel') }}</NButton
            >
            <NButton
              v-if="['failed', 'paused', 'cancelled'].includes(job.status)"
              size="small"
              @click="perform(() => review.resumeJob(job.id))"
              >{{ t('review.resume') }}</NButton
            >
            <NButton
              v-if="job.status === 'completed' && job.loaded >= job.requested"
              size="small"
              @click="perform(() => review.importHistory(job.serverId, job.puuid, job.cursor))"
              >{{ t('review.importMore') }}</NButton
            >
          </div>
        </NTabPane>
      </NTabs>
    </main>
  </NScrollbar>
</template>
<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import { useTranslation } from 'i18next-vue'
import {
  NScrollbar,
  NButton,
  NAlert,
  NTabs,
  NTabPane,
  NSelect,
  NSpin,
  NEmpty,
  NForm,
  NFormItem,
  NSwitch,
  NInputNumber,
  NTag,
  NText
} from 'naive-ui'
import { useInstance } from '@renderer-shared/shards'
import { ReviewRenderer } from '@renderer-shared/shards/review'
import { useReviewStore } from '@renderer-shared/shards/review/store'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { LeagueClientRenderer } from '@renderer-shared/shards/league-client'
import { useSgpStore } from '@renderer-shared/shards/sgp/store'
import {
  playerKey,
  type ReviewDataset,
  type ReviewJob,
  type FollowedPlayer,
  type MatchReview,
  type HistoryFilter
} from '@shared/review/types'
import ReviewReport from './ReviewReport.vue'
import ShortcutSelector from '@main-window/components/ShortcutSelector.vue'
import { WindowManagerRenderer } from '@renderer-shared/shards/window-manager'
import { useCdTimerWindowStore } from '@renderer-shared/shards/window-manager/store'
const { t } = useTranslation(),
  review = useInstance(ReviewRenderer),
  client = useLeagueClientStore(),
  sgp = useSgpStore()
const { settings } = useReviewStore()
const route = useRoute()
const appCommon = useAppCommonStore()
watch(
  () => route.query.match,
  (key) => {
    if (typeof key === 'string') void open(key)
  }
)
const leagueClient = useInstance(LeagueClientRenderer)
const pageIndex = ref(0)
function resetPage() {
  pageIndex.value = 0
  void refresh()
}
function changePage(delta: number) {
  pageIndex.value += delta
  void refresh()
}
const wm = useInstance(WindowManagerRenderer),
  timerSettings = useCdTimerWindowStore().settings,
  showShortcut = ref(false)
const tab = ref('archive'),
  selectedPlayer = ref<string | null>(null),
  error = ref(''),
  loading = ref(false),
  busy = ref(false),
  reportLoading = ref(false)
const matches = shallowRef<{ dataset: ReviewDataset; pinned: boolean }[]>([]),
  players = shallowRef<FollowedPlayer[]>([]),
  jobs = shallowRef<ReviewJob[]>([])
const usage = ref({ count: 0, rawBytes: 0, protectedBytes: 0 }),
  report = shallowRef<MatchReview | null>(null)
const filter = ref<HistoryFilter>({ count: 20, days: 90, sameChampion: true })
const openingKey = ref('')
const playerOptions = computed(() =>
  players.value.map((p) => ({
    value: playerKey(p.serverId, p.puuid),
    label: `${appCommon.settings.streamerMode ? t('review.player') : p.name} · ${p.serverId}`
  }))
)
const isPinned = computed(
  () => matches.value.find((m) => m.dataset.key === report.value?.dataset.key)?.pinned ?? false
)
let request = 0,
  reportRequest = 0,
  disposed = false,
  refreshTimer: ReturnType<typeof setTimeout> | null = null
async function refresh() {
  const token = ++request
  loading.value = true
  const player = players.value.find((p) => playerKey(p.serverId, p.puuid) === selectedPlayer.value)
  try {
    const result = await Promise.all([
      review.list({
        ...(player ? { serverId: player.serverId, puuid: player.puuid } : {}),
        limit: 100,
        offset: pageIndex.value * 100
      }),
      review.players(),
      review.jobs(),
      review.usage()
    ])
    if (disposed || token !== request) return
    ;[matches.value, players.value, jobs.value, usage.value] = result
  } catch (e) {
    if (!disposed && token === request) error.value = String(e)
  } finally {
    if (token === request) loading.value = false
  }
}
async function perform(action: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await action()
    await refresh()
  } catch (e) {
    error.value = String(e)
  } finally {
    busy.value = false
  }
}
const importOwn = () =>
  perform(() => review.importHistory(sgp.availability.sgpServerId, client.summoner.me!.puuid))
async function open(key: string) {
  openingKey.value = key
  const token = ++reportRequest
  reportLoading.value = true
  error.value = ''
  try {
    const value = await review.report(key, { ...filter.value })
    if (!disposed && token === reportRequest) {
      report.value = value
      tab.value = 'report'
    }
  } catch (e) {
    if (token === reportRequest) error.value = String(e)
  } finally {
    if (token === reportRequest) reportLoading.value = false
  }
}
function changeFilter(value: HistoryFilter) {
  filter.value = value
  if (report.value) void open(report.value.dataset.key)
}
const togglePin = () => perform(() => review.pin(report.value!.dataset.key, !isPinned.value))
review.onChanged(() => {
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => void refresh(), 300)
})
onMounted(() => {
  void refresh()
  if (typeof route.query.match === 'string') void open(route.query.match)
})
onScopeDispose(() => {
  disposed = true
  request++
  reportRequest++
  if (refreshTimer) clearTimeout(refreshTimer)
})
</script>
<style scoped>
.review-scroll {
  height: 100%;
}
.review-center {
  padding: 24px 28px 48px;
  max-width: 1100px;
  margin: 0 auto;
  color: var(--la-color-text-primary);
}
.report-mode header {
  margin-bottom: 10px;
}
.report-mode header h1 {
  font-size: 22px;
}
.report-mode header p {
  display: none;
}
.report-mode .toolbar {
  margin: 8px 0 14px;
}
.shortcut-button {
  margin-left: 12px;
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 20px;
}
h1 {
  margin: 0;
  font-size: 26px;
  font-weight: 600;
  line-height: 1.3;
}
h2 {
  margin: 28px 0 12px;
  font-size: 18px;
  font-weight: 600;
  line-height: 1.4;
}
p {
  margin: 8px 0;
  line-height: 1.6;
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin: 12px 0 20px;
}
.toolbar > .n-select {
  max-width: 400px;
  min-width: 180px;
  flex: 1;
}
.match-row,
.job-row {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  padding: 14px 0;
  border-bottom: 1px solid rgb(var(--la-card-border-rgb) / 0.15);
}
.match-row > div {
  min-width: 0;
}
.match-row strong {
  font-weight: 500;
}
.empty {
  padding: 64px 16px;
}
.job-row > div {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
@media (max-width: 760px) {
  .review-center {
    padding: 20px 16px;
  }
  .match-row {
    flex-wrap: wrap;
  }
  header {
    align-items: flex-start;
  }
}
</style>
