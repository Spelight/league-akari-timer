<template>
  <section class="strength-panel" :aria-label="t('strength.title')">
    <header class="panel-heading">
      <div>
        <h2>{{ t('strength.title') }}</h2>
        <p>{{ t('strength.description') }}</p>
      </div>
      <NPopover trigger="click" placement="bottom-end"
        ><template #trigger
          ><NButton text>{{ t('strength.method') }}</NButton></template
        >
        <div class="method-copy">{{ t('strength.methodText') }}</div></NPopover
      >
    </header>
    <div class="filters">
      <label class="queue-filter"
        ><span>{{ t('strength.queue') }}</span
        ><NSelect v-model:value="queue" :options="queueOptions" :aria-label="t('strength.queue')"
      /></label>
      <label
        ><span>{{ t('strength.position') }}</span
        ><NSelect
          v-model:value="position"
          :options="positionOptions"
          clearable
          :placeholder="t('strength.allPositions')"
          :aria-label="t('strength.position')"
      /></label>
      <label class="champion-filter"
        ><span>{{ t('strength.champion') }}</span
        ><NSelect
          v-model:value="championId"
          :options="championOptions"
          filterable
          clearable
          :placeholder="t('strength.allChampions')"
          :aria-label="t('strength.champion')"
      /></label>
      <label class="count-filter"
        ><span>{{ t('strength.count') }}</span
        ><NInputNumber
          v-model:value="count"
          :min="1"
          :max="200"
          :precision="0"
          :aria-label="t('strength.count')"
        />
        <div class="presets">
          <NButton
            v-for="n in [10, 20, 50, 100, 200]"
            :key="n"
            text
            size="tiny"
            :type="count === n ? 'primary' : 'default'"
            @click="count = n"
            >{{ n }}</NButton
          >
        </div></label
      >
      <label class="date-filter"
        ><span>{{ t('strength.dates') }}</span
        ><NDatePicker
          v-model:value="dates"
          type="daterange"
          :is-date-disabled="(date) => date > Date.now()"
          :clearable="false"
          :aria-label="t('strength.dates')"
      /></label>
    </div>
    <div class="actions">
      <NButton
        type="primary"
        :loading="busy"
        :disabled="!count || !dates || !lcs.isConnected"
        @click="run"
        ><template #icon
          ><NIcon><DataTrending24Regular /></NIcon></template
        >{{ t('strength.analyze') }}</NButton
      >
      <NButton v-if="busy" @click="cancel">{{ t('strength.cancel') }}</NButton>
      <span class="action-note">{{
        lcs.isConnected ? t('strength.localNote') : t('strength.errors.clientDisconnected')
      }}</span>
      <NPopconfirm @positive-click="clearCache"
        ><template #trigger
          ><NButton text size="small">{{ t('strength.clear') }}</NButton></template
        >{{ t('strength.clearConfirm') }}</NPopconfirm
      >
    </div>
    <div v-if="busy" class="loading-state" role="status" aria-live="polite">
      <span>{{ t(`strength.stages.${progress?.stage || 'history'}`) }}</span
      ><strong>{{ progress?.completed || 0 }} / {{ progress?.total || '—' }}</strong>
      <NProgress
        type="line"
        :percentage="
          progress?.total ? Math.min(100, (100 * progress.completed) / progress.total) : 0
        "
        :show-indicator="false"
      />
      <small>{{ t('strength.loadingNote') }}</small>
    </div>
    <NAlert v-if="error" type="warning" class="status-alert">{{
      t(`strength.errors.${error}`)
    }}</NAlert>
    <template v-if="report">
      <div class="report-meta">
        <span
          >{{ cached ? t('strength.cached') : t('strength.generated') }} ·
          {{ dateTime(report.generatedAt) }}</span
        ><span
          >{{ dateOnly(report.request.from) }} — {{ dateOnly(report.request.to) }} ·
          {{ report.modelVersion }}</span
        >
      </div>
      <div class="reports" :class="{ comparison: report.queues.length === 2 }">
        <StrengthReportView
          v-for="result in report.queues"
          :key="result.queue"
          :report="result"
          @preview="preview"
        />
      </div>
    </template>
    <div v-else-if="!busy && !error" class="empty-state">
      <NIcon size="36"><ChartMultiple24Regular /></NIcon>
      <h3>{{ t('strength.emptyTitle') }}</h3>
      <p>{{ t('strength.emptyText') }}</p>
      <div class="empty-flow">
        <span>{{ t('strength.flowStrength') }}</span
        ><span aria-hidden="true">→</span><span>{{ t('strength.flowPerformance') }}</span
        ><span aria-hidden="true">→</span><span>{{ t('strength.flowRange') }}</span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { DAY } from '@shared/player-strength/math'
import {
  POSITIONS,
  type Position,
  type RankedQueue,
  type StrengthGame
} from '@shared/player-strength/types'
import { ChartMultiple24Regular, DataTrending24Regular } from '@vicons/fluent'
import { useTranslation } from 'i18next-vue'
import {
  NAlert,
  NButton,
  NDatePicker,
  NIcon,
  NInputNumber,
  NPopover,
  NPopconfirm,
  NProgress,
  NSelect,
  useMessage
} from 'naive-ui'
import { computed, ref, watch } from 'vue'
import StrengthReportView from './StrengthReport.vue'
import { useStrength } from './use-strength'

const props = defineProps<{ puuid: string; serverId: string }>()
const emit = defineEmits<{ preview: [game: StrengthGame]; updated: [] }>()
const { t } = useTranslation(),
  lcs = useLeagueClientStore(),
  message = useMessage()
const { report, progress, busy, error, cached, analyze, cancel, invalidate, clear } = useStrength(
  () => ({ serverId: props.serverId, puuid: props.puuid })
)
const queue = ref<RankedQueue | 'both'>(420),
  count = ref<number | null>(50),
  position = ref<Position | null>(null),
  championId = ref<number | null>(null)
const dates = ref<[number, number]>([Date.now() - 90 * DAY, Date.now()])
const queueOptions = computed(() => [
  { value: 420, label: t('strength.solo') },
  { value: 440, label: t('strength.flex') },
  { value: 'both', label: t('strength.compare') }
])
const positionOptions = computed(() =>
  POSITIONS.map((value) => ({ value, label: t(`strength.positions.${value}`) }))
)
const championOptions = computed(() =>
  Object.values(lcs.gameData.champions)
    .filter((c) => c.id > 0)
    .map((c) => ({ value: c.id, label: c.name }))
)
watch([queue, count, position, championId, dates], invalidate, { deep: true })
const run = () => {
  if (count.value && dates.value)
    void analyze({
      serverId: props.serverId,
      puuid: props.puuid,
      queues: queue.value === 'both' ? [420, 440] : [queue.value],
      count: count.value,
      position: position.value,
      championId: championId.value,
      from: new Date(dates.value[0]).setHours(0, 0, 0, 0),
      to: Math.min(Date.now(), new Date(dates.value[1]).setHours(23, 59, 59, 999))
    })
}
const clearCache = async () => {
  try {
    await clear()
    emit('updated')
    message.success(t('strength.cleared'))
  } catch {
    message.error(t('strength.errors.failed'))
  }
}
const dateOnly = (value: number) => new Date(value).toLocaleDateString()
const dateTime = (value: number) => new Date(value).toLocaleString()
watch(report, (value) => {
  if (value) emit('updated')
})
const preview = (game: StrengthGame) => emit('preview', game)
</script>

<style scoped>
.strength-panel {
  container-type: inline-size;
  color: var(--la-color-text-primary);
  padding: 0 0 24px;
}
.panel-heading {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 24px;
  margin: 8px 0 24px;
}
.panel-heading h2 {
  font-size: 24px;
  font-weight: 650;
  margin: 0 0 8px;
}
.panel-heading p {
  margin: 0;
  max-width: 64ch;
  line-height: 1.7;
  color: var(--strength-muted);
}
.strength-panel {
  --strength-muted: color-mix(
    in srgb,
    var(--la-color-text-primary) 75%,
    var(--la-color-bg-primary)
  );
}
.filters {
  display: grid;
  grid-template-columns: 1.1fr 1fr 1.3fr 1fr;
  gap: 16px;
  padding: 20px;
  background: var(--la-card-surface-95);
  border-radius: 12px;
}
.filters label {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-size: 12px;
}
.date-filter {
  grid-column: 1/4;
}
.count-filter {
  grid-row: span 2;
}
.presets {
  display: flex;
  justify-content: space-between;
  gap: 6px;
}
.actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 16px 0 24px;
}
.action-note {
  flex: 1;
  font-size: 12px;
  color: var(--strength-muted);
}
.loading-state {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 10px;
  padding: 20px 0;
  font-variant-numeric: tabular-nums;
}
.loading-state :deep(.n-progress),
.loading-state small {
  grid-column: 1/-1;
}
.loading-state small {
  color: var(--strength-muted);
}
.report-meta {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--strength-muted);
  margin: 0 0 12px;
}
.reports {
  display: grid;
  gap: 24px;
  min-width: 0;
}
.reports.comparison {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.status-alert {
  margin-bottom: 20px;
}
.empty-state {
  text-align: center;
  max-width: 560px;
  margin: 55px auto 65px;
}
.empty-state h3 {
  font-size: 20px;
  margin: 16px 0 12px;
}
.empty-state p {
  line-height: 1.85;
  color: var(--strength-muted);
  margin: 0;
}
.empty-flow {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 18px;
  margin-top: 24px;
  font-size: 13px;
}
.method-copy {
  max-width: 430px;
  line-height: 1.8;
  white-space: pre-line;
}
@container (max-width:950px) {
  .reports.comparison {
    grid-template-columns: 1fr;
  }
  .filters {
    grid-template-columns: 1fr 1fr;
  }
  .date-filter {
    grid-column: 1/-1;
  }
  .count-filter {
    grid-row: auto;
  }
  .actions {
    flex-wrap: wrap;
  }
  .action-note {
    flex-basis: 50%;
  }
}
@container (max-width:550px) {
  .filters {
    padding: 14px;
    gap: 12px;
  }
  .panel-heading {
    gap: 12px;
  }
  .panel-heading h2 {
    font-size: 21px;
  }
  .empty-flow {
    gap: 10px;
    font-size: 12px;
  }
}
</style>
