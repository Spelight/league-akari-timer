<template>
  <NDrawer :show="true" :width="Math.min(980, width - 40)" @update:show="close">
    <NDrawerContent :title="t('analyzer.matchTitle', { id: game.gameId })" closable>
      <p>
        {{ new Date(game.playedAt).toLocaleString() }} ·
        {{ t(game.queue === 420 ? 'strength.solo' : 'strength.flex') }} ·
        {{ t('analyzer.duration', { minutes: Math.floor(game.duration / 60) }) }}
      </p>
      <NSpin v-if="busy" />
      <NAlert v-if="error" type="info" class="match-notice"
        >{{ t('analyzer.matchUnavailable') }}
        <NButton text @click="load">{{ t('analyzer.retry') }}</NButton></NAlert
      >
      <template v-if="match">
        <section v-for="team in teams" :key="team.id" class="match-team">
          <h3>
            {{ t(team.id === game.teamId ? 'analyzer.ally' : 'analyzer.enemy') }} ·
            {{ t(team.players[0]?.win ? 'strength.win' : 'strength.loss') }}
          </h3>
          <NDataTable
            size="small"
            :columns="columns"
            :data="team.players"
            :row-key="(p) => p.id"
            :scroll-x="650"
          />
        </section>
      </template>
      <h3>{{ t('analyzer.matchEvidence') }}</h3>
      <NDataTable
        size="small"
        :columns="evidenceColumns"
        :data="game.metrics"
        :row-key="(p) => p.key"
      />
    </NDrawerContent>
  </NDrawer>
</template>
<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import { useWindowSize } from '@vueuse/core'
import { useTranslation } from 'i18next-vue'
import {
  NAlert,
  NButton,
  NDataTable,
  NDrawer,
  NDrawerContent,
  NSpin,
  type DataTableColumns
} from 'naive-ui'
import { useInstance } from '@renderer-shared/shards'
import { AkariIpcRenderer } from '@renderer-shared/shards/ipc'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { ANALYZER_NAMESPACE, type AnalyzerMatch } from '@shared/player-strength/workspace'
import { numberLabel } from '@renderer-shared/components/player-strength/format'
import type { MetricEvidence, StrengthGame } from '@shared/player-strength/types'

const props = defineProps<{ game: StrengthGame; puuid: string }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useTranslation(),
  { width } = useWindowSize(),
  ipc = useInstance(AkariIpcRenderer),
  client = useLeagueClientStore()
const match = shallowRef<AnalyzerMatch | null>(null),
  busy = ref(false),
  error = ref(false)
let revision = 0
const load = async () => {
  const version = ++revision
  busy.value = true
  error.value = false
  try {
    const result = await ipc.call<AnalyzerMatch>(
      ANALYZER_NAMESPACE,
      'match',
      props.game.serverId,
      props.game.gameId
    )
    if (version === revision) match.value = result
  } catch {
    if (version === revision) error.value = true
  } finally {
    if (version === revision) busy.value = false
  }
}
const close = () => emit('close')
onScopeDispose(() => {
  revision++
  void ipc.call(ANALYZER_NAMESPACE, 'cancel').catch(() => {})
})
const number = (value: number | null) => (value === null ? '—' : Math.round(value * 100) / 100)
const teams = computed(() =>
  [...new Set(match.value?.participants.map((p) => p.teamId))].map((id) => ({
    id,
    players: match.value!.participants.filter((p) => p.teamId === id)
  }))
)
const columns = computed<DataTableColumns<AnalyzerMatch['participants'][number]>>(() => [
  {
    title: t('analyzer.player'),
    key: 'name',
    width: 160,
    ellipsis: { tooltip: true },
    render: (p) =>
      `${p.name || client.gameData.championName(p.championId)}${p.puuid === props.puuid ? ' · ' + t('analyzer.target') : ''}`
  },
  {
    title: t('strength.champion'),
    key: 'championId',
    render: (p) => client.gameData.championName(p.championId)
  },
  {
    title: t('strength.position'),
    key: 'position',
    render: (p) => (p.position ? t(`strength.positions.${p.position}`) : '—')
  },
  {
    title: 'K / D / A',
    key: 'kills',
    render: (p) => [p.kills, p.deaths, p.assists].map(number).join(' / ')
  },
  { title: t('analyzer.gold'), key: 'gold', render: (p) => number(p.gold) },
  { title: t('analyzer.damage'), key: 'damage', render: (p) => number(p.damage) },
  { title: t('analyzer.vision'), key: 'vision', render: (p) => number(p.vision) }
])
const evidenceColumns = computed<DataTableColumns<MetricEvidence>>(() => [
  { title: t('analyzer.metric'), key: 'key', render: (p) => t(`strength.metrics.${p.key}`) },
  { title: t('analyzer.target'), key: 'self', render: (p) => numberLabel(p.self, p.unit) },
  {
    title: t('analyzer.opponent'),
    key: 'opponent',
    render: (p) => numberLabel(p.opponent, p.unit)
  },
  {
    title: t('analyzer.sample'),
    key: 'sampledAt',
    render: (p) =>
      p.sampledAt === undefined
        ? '—'
        : `${Math.floor(p.sampledAt / 60000)}:${String(Math.floor(p.sampledAt / 1000) % 60).padStart(2, '0')}`
  }
])
void load()
</script>
<style scoped>
.match-team {
  margin: 24px 0;
}
.match-notice {
  margin: 16px 0;
}
</style>
