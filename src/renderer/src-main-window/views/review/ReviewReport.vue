<template>
  <div class="report">
    <div class="controls">
      <NSelect
        v-model:value="participantId"
        :aria-label="t('review.player')"
        :options="playerOptions"
        class="player-select"
      />
      <NSelect
        v-model:value="range"
        :aria-label="t('review.scope')"
        :options="rangeOptions"
        class="range-select"
      />
    </div>
    <NText depth="3">{{ t('review.scopeHelp') }}</NText>
    <NAlert v-if="!report.dataset.baselineEligible" type="info" :show-icon="false">{{
      t('review.notComparable')
    }}</NAlert>
    <template v-if="player">
      <section aria-labelledby="review-highlights">
        <h2 id="review-highlights">{{ t('review.summary') }}</h2>
        <div class="highlights">
          <div v-for="finding in player.highlights" :key="finding.id" class="highlight">
            <NTag
              size="small"
              :type="
                finding.kind === 'strength'
                  ? 'success'
                  : finding.kind === 'attention'
                    ? 'warning'
                    : 'default'
              "
              >{{ t(`review.${finding.dimension}`) }}</NTag
            >
            <h3>{{ finding.title }}</h3>
            <p>{{ finding.description }}</p>
            <NText depth="3">{{
              finding.evidence
                .map(
                  (item) =>
                    `${item.label}: ${typeof item.value === 'number' ? number(item.value) : item.value}${item.unit ?? ''}`
                )
                .join(' · ')
            }}</NText>
            <p v-if="finding.suggestion">{{ finding.suggestion }}</p>
          </div>
        </div>
        <NText v-if="!player.findings.some((f) => f.kind === 'attention')" depth="3">{{
          t('review.noAttention')
        }}</NText>
      </section>
      <section>
        <h2>{{ t('review.opponent') }}</h2>
        <template v-if="player.opponent">
          <div class="opponent-names">
            <strong>{{ displayPlayer(player.player) }}</strong
            ><span> ↔ </span><strong>{{ displayPlayer(player.opponent) }}</strong>
          </div>
          <template v-if="interval">
            <p>
              {{
                t('review.sampledInterval', {
                  start: clock(interval.start),
                  end: clock(interval.end)
                })
              }}
            </p>
            <NTable size="small">
              <thead>
                <tr>
                  <th>{{ t('review.intervalGain') }}</th>
                  <th>{{ displayPlayer(player.player) }}</th>
                  <th>{{ displayPlayer(player.opponent) }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="metric in frameMetrics" :key="metric">
                  <td>{{ t(`review.frame.${metric}`) }}</td>
                  <td>{{ number(interval.delta(player.player.participantId, metric)) }}</td>
                  <td>{{ number(interval.delta(player.opponent.participantId, metric)) }}</td>
                </tr>
              </tbody>
            </NTable>
          </template>
          <NText v-else depth="3">{{ t('review.noPhaseSamples') }}</NText>
          <NTable v-if="range === 'full'" :single-line="false" size="small">
            <thead>
              <tr>
                <th>{{ t('review.fullGame') }}</th>
                <th>{{ displayPlayer(player.player) }}</th>
                <th>{{ displayPlayer(player.opponent) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="metric in comparisonMetrics" :key="metric">
                <td>{{ metricName(metric) }}</td>
                <td>{{ number(player.player.metrics[metric]) }}</td>
                <td>{{ number(player.opponent.metrics[metric]) }}</td>
              </tr>
            </tbody>
          </NTable>
        </template>
        <NEmpty v-else :description="t('review.noOpponent')" size="small" />
      </section>
      <section>
        <h2>{{ t('review.events') }}</h2>
        <NEmpty v-if="!segments.length" :description="t('review.unavailable')" size="small" />
        <NCollapse v-else>
          <NCollapseItem
            v-for="segment in visibleSegments"
            :key="segment.id"
            :name="segment.id"
            :title="`${clock(segment.start)} – ${clock(segment.end)}`"
          >
            <p>{{ t(segment.spatial ? 'review.spatial' : 'review.temporalOnly') }}</p>
            <NText depth="3">{{
              t('review.replayTime', { time: clock(Math.max(0, segment.start - 15000)) })
            }}</NText>
            <div
              v-for="event in report.dataset.events.filter((e) => segment.eventIds.includes(e.id))"
              :key="event.id"
              class="event-row"
            >
              <span>{{ clock(event.timestamp) }}</span
              ><span>{{ eventPlayer(event.killerId) }} → {{ eventPlayer(event.victimId) }}</span>
            </div>
          </NCollapseItem>
        </NCollapse>
        <NButton v-if="segments.length > 6" text @click="showAllSegments = !showAllSegments">{{
          t(showAllSegments ? 'review.lessSegments' : 'review.allSegments', {
            count: segments.length
          })
        }}</NButton>
      </section>
      <section v-if="player.focus">
        <h2>{{ t('review.focus') }}</h2>
        <NAlert :title="player.focus.title" type="info" :show-icon="false">
          <p>{{ player.focus.suggestion }}</p>
          <p>
            {{ t('review.target') }}: {{ number(player.focus.target) }} ·
            {{ t('review.observations', { count: player.focus.observations.length }) }}
          </p>
          <NText depth="3">{{ t('review.focusHelp') }}</NText>
          <div v-for="observation in player.focus.observations" :key="observation.matchKey">
            {{ number(observation.value) }} {{ observation.met ? '✓' : '—' }}
          </div>
        </NAlert>
      </section>
      <section>
        <h2>{{ t('review.history') }}</h2>
        <p>{{ t('review.historyHelp') }}</p>
        <div class="controls">
          <NSelect
            :value="filter.count"
            :options="
              [10, 20, 50].map((count) => ({ value: count, label: t('review.sample', { count }) }))
            "
            :aria-label="t('review.sampleCount')"
            @update:value="(value) => updateFilter({ count: value })"
          />
          <NSelect
            :value="filter.sameChampion ? 'champion' : 'role'"
            :options="[
              { value: 'champion', label: t('review.sameChampion') },
              { value: 'role', label: t('review.sameRole') }
            ]"
            :aria-label="t('review.history')"
            @update:value="(value) => updateFilter({ sameChampion: value === 'champion' })"
          />
          <NDatePicker
            :value="dateRange"
            type="daterange"
            clearable
            :aria-label="t('review.dateRange')"
            @update:value="updateDates"
          />
        </div>
        <NAlert v-if="player.crossPatch" type="warning" :show-icon="false">{{
          t('review.crossPatch')
        }}</NAlert>
        <NTable size="small"
          ><thead>
            <tr>
              <th>{{ t('review.fullGame') }}</th>
              <th>{{ t('review.current') }}</th>
              <th>{{ t('review.median') }}</th>
              <th>{{ t('review.middleHalf') }}</th>
              <th>{{ t('review.recentPrior') }}</th>
              <th>{{ t('review.sampleCount') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in player.history" :key="item.metric">
              <td>{{ metricName(item.metric) }}</td>
              <td>{{ number(item.current) }}</td>
              <td>{{ number(item.median) }}</td>
              <td>{{ number(item.lowerQuartile) }} – {{ number(item.upperQuartile) }}</td>
              <td>{{ number(item.recentMedian) }} / {{ number(item.priorMedian) }}</td>
              <td>{{ item.count }}</td>
            </tr>
          </tbody>
        </NTable>
      </section>
      <section>
        <h2>{{ t('review.economyCurve') }}</h2>
        <NEmpty v-if="goldPoints.length < 2" :description="t('review.unavailable')" size="small" />
        <template v-else>
          <p>{{ t('review.timelineHelp') }}</p>
          <NSlider
            v-model:value="selectedTime"
            :min="goldPoints[0].time"
            :max="goldPoints.at(-1)!.time"
            :step="1000"
            :format-tooltip="clock"
            :aria-label="t('review.timelineTime')"
          />
          <NText>{{ t('review.selectedTime', { time: clock(selectedTime) }) }}</NText>
          <p v-if="selectedGoldPoint">
            {{
              t('review.sampleGold', {
                time: clock(selectedGoldPoint.time),
                gold: number(selectedGoldPoint.gold)
              })
            }}
          </p>
          <svg
            viewBox="0 0 800 190"
            role="img"
            :aria-label="t('review.economyCurve')"
            class="gold-chart"
          >
            <line x1="30" y1="95" x2="780" y2="95" stroke="currentColor" opacity="0.3" />
            <polyline :points="goldPath" fill="none" stroke="currentColor" stroke-width="2" />
            <line
              :x1="selectedX"
              y1="15"
              :x2="selectedX"
              y2="170"
              stroke="currentColor"
              stroke-dasharray="4 4"
            />
            <circle v-for="point in goldPoints" :key="point.time" :cx="point.x" :cy="point.y" r="3">
              <title>{{ clock(point.time) }}: {{ point.gold }}</title>
            </circle>
            <text x="30" y="185" fill="currentColor">{{ clock(goldPoints[0].time) }}</text>
            <text x="780" y="185" text-anchor="end" fill="currentColor">
              {{ clock(goldPoints.at(-1)!.time) }}
            </text>
          </svg>
          <div class="event-row" v-for="event in objectiveEvents" :key="event.id">
            <span>{{ clock(event.timestamp) }}</span
            ><NButton text @click="selectedTime = event.timestamp">{{ eventName(event) }}</NButton>
          </div>
          <p v-if="!nearbyEvents(selectedTime).length">{{ t('review.noNearbyEvents') }}</p>
          <div v-for="event in nearbyEvents(selectedTime)" :key="event.id" class="event-row">
            <span>{{ clock(event.timestamp) }}</span
            ><span
              >{{ eventName(event) }} · {{ eventPlayer(event.killerId)
              }}<template v-if="event.victimId">
                → {{ eventPlayer(event.victimId) }}</template
              ></span
            >
          </div>
        </template>
      </section>
      <section>
        <h2>{{ t('review.bookmarks') }}</h2>
        <NText v-if="!report.bookmarks.length" depth="3">{{ t('review.noBookmarks') }}</NText>
        <div v-for="bookmark in report.bookmarks" :key="bookmark.id" class="bookmark">
          <NButton
            text
            :disabled="bookmark.gameTime === null"
            @click="seekBookmark(bookmark.gameTime)"
          >
            {{
              bookmark.gameTime === null
                ? t('review.bookmarkUncertain')
                : t('review.replayTime', { time: clock(bookmark.gameTime * 1000) })
            }}
          </NButton>
          <template v-if="bookmark.gameTime !== null"
            ><p v-if="!nearbyEvents(bookmark.gameTime * 1000).length">
              {{ t('review.noNearbyEvents') }}
            </p>
            <div
              v-for="event in nearbyEvents(bookmark.gameTime * 1000)"
              :key="event.id"
              class="event-row"
            >
              {{ clock(event.timestamp) }} · {{ eventName(event) }} ·
              {{ eventPlayer(event.killerId) }}
            </div></template
          >
        </div>
      </section>
      <section>
        <h2>{{ t('review.dimensions') }}</h2>
        <NCollapse>
          <NCollapseItem
            v-for="dimension in player.dimensions"
            :key="dimension.id"
            :name="dimension.id"
            :title="t(`review.${dimension.id}`)"
          >
            <NText v-if="!dimension.available" depth="3">{{ t('review.unavailable') }}</NText>
            <article v-for="finding in dimension.findings" :key="finding.id" class="finding">
              <h3>{{ finding.title }}</h3>
              <p>{{ finding.description }}</p>
              <NTag size="small">{{
                t(`review.${finding.basis === 'fact' ? 'fact' : 'association'}`)
              }}</NTag>
              <p v-for="(evidence, index) in finding.evidence" :key="index">
                {{ evidence.label }}: {{ evidence.value }} {{ evidence.unit }}
              </p>
              <p v-if="finding.suggestion">{{ finding.suggestion }}</p>
              <NText v-if="finding.timestamp !== null" depth="3">{{
                t('review.replayTime', { time: clock(Math.max(0, finding.timestamp - 15000)) })
              }}</NText>
              <NText v-if="finding.limitation" depth="3">{{ finding.limitation }}</NText>
            </article>
          </NCollapseItem>
        </NCollapse>
      </section>
      <NText depth="3">{{
        t('review.source', {
          source: report.dataset.source.toUpperCase(),
          version: report.dataset.gameVersion,
          rules: report.analysisVersion
        })
      }}</NText>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useTranslation } from 'i18next-vue'
import {
  NSelect,
  NText,
  NTag,
  NTable,
  NEmpty,
  NCollapse,
  NCollapseItem,
  NAlert,
  NDatePicker,
  NSlider,
  NButton
} from 'naive-ui'
import type { MatchReview, HistoryFilter, ReviewMetric } from '@shared/review/types'
import { metricDefinitions } from '@shared/review/analysis'
import { sampleReviewInterval } from '@shared/review/timeline'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import type { ReviewPlayer } from '@shared/review/types'
const appCommon = useAppCommonStore()
const displayPlayer = (player: ReviewPlayer) =>
  appCommon.settings.streamerMode ? `${player.role ?? '?'} #${player.participantId}` : player.name
const props = defineProps<{ report: MatchReview; filter: HistoryFilter; ownPuuid?: string }>()
const emit = defineEmits<{ filter: [value: HistoryFilter] }>()
const { t, i18next } = useTranslation()
const participantId = ref(1),
  range = ref('full')
watch(
  () => props.report.dataset.key,
  () => {
    participantId.value =
      props.report.players.find((p) => p.player.puuid === props.ownPuuid)?.player.participantId ??
      props.report.players[0]?.player.participantId ??
      1
  },
  { immediate: true }
)
const player = computed(() =>
  props.report.players.find((p) => p.player.participantId === participantId.value)
)
const playerOptions = computed(() =>
  props.report.players.map((p) => ({
    value: p.player.participantId,
    label: `${p.player.role ?? '?'} · ${displayPlayer(p.player)}`
  }))
)
const rangeOptions = computed(() => [
  { value: 'full', label: t('review.fullGame') },
  { value: 'early', label: t('review.early') },
  { value: 'middle', label: t('review.middle') },
  { value: 'late', label: t('review.late') }
])
const bounds = computed(() =>
  range.value === 'early'
    ? [0, 840000]
    : range.value === 'middle'
      ? [840000, 1500000]
      : range.value === 'late'
        ? [1500000, Infinity]
        : [0, Infinity]
)
const inRange = (time: number) => time >= bounds.value[0] && time < bounds.value[1]
const selectedTime = ref(0)
const frameMetrics = ['gold', 'cs', 'xp', 'damage'] as const
const interval = computed(() =>
  sampleReviewInterval(
    props.report.dataset.frames,
    bounds.value[0],
    selectedTime.value > bounds.value[0]
      ? Math.min(selectedTime.value, bounds.value[1])
      : bounds.value[1]
  )
)
const nearbyEvents = (time: number) =>
  props.report.dataset.events.filter(
    (event) =>
      Math.abs(event.timestamp - time) <= 30000 &&
      ['CHAMPION_KILL', 'BUILDING_KILL', 'ELITE_MONSTER_KILL'].includes(event.type)
  )
function seekBookmark(time: number | null) {
  if (time !== null) {
    range.value = 'full'
    selectedTime.value = time * 1000
  }
}
const segments = computed(() => props.report.segments.filter((s) => inRange(s.start)))
const showAllSegments = ref(false)
const visibleSegments = computed(() =>
  showAllSegments.value
    ? segments.value
    : segments.value.filter((s) => s.recordedParticipants.includes(participantId.value)).slice(0, 6)
)
const objectiveEvents = computed(() =>
  props.report.dataset.events.filter(
    (e) => inRange(e.timestamp) && ['BUILDING_KILL', 'ELITE_MONSTER_KILL'].includes(e.type)
  )
)
const comparisonMetrics: ReviewMetric[] = [
  'csPerMinute',
  'goldPerMinute',
  'damagePerMinute',
  'killParticipation',
  'deaths',
  'visionPerMinute'
]
const metricName = (metric: ReviewMetric) =>
  metricDefinitions[metric][i18next.language.startsWith('zh') ? 'zh' : 'en']
const number = (value: number | null) =>
  value === null
    ? '—'
    : new Intl.NumberFormat(i18next.language, { maximumFractionDigits: 2 }).format(value)
const clock = (milliseconds: number) =>
  `${Math.floor(milliseconds / 60000)}:${String(Math.floor(milliseconds / 1000) % 60).padStart(2, '0')}`
const eventName = (event: { name: string; type: string }) =>
  t(`review.eventNames.${event.name || event.type}`, { defaultValue: event.name || event.type })
const eventPlayer = (id: number | null) => {
  const player = props.report.dataset.players.find((p) => p.participantId === id)
  return player ? displayPlayer(player) : '—'
}
const dateRange = computed<[number, number] | null>(() =>
  props.filter.from !== undefined && props.filter.to !== undefined
    ? [props.filter.from, props.filter.to]
    : null
)
const updateFilter = (patch: Partial<HistoryFilter>) =>
  emit('filter', { ...props.filter, ...patch })
const updateDates = (value: [number, number] | null) =>
  updateFilter({ from: value?.[0], to: value ? value[1] + 86399999 : undefined })
const goldPoints = computed(() => {
  const team = player.value?.player.teamId
  const points = props.report.dataset.frames
    .filter((f) => inRange(f.timestamp))
    .flatMap((frame) => {
      const values = props.report.dataset.players.map((p) => ({
        team: p.teamId,
        gold: frame.players[p.participantId]?.gold
      }))
      if (values.length !== 10 || values.some((p) => p.gold === null || p.gold === undefined))
        return []
      return [
        {
          time: frame.timestamp,
          gold: values.reduce((sum, p) => sum + (p.team === team ? 1 : -1) * p.gold!, 0)
        }
      ]
    })
  const max = Math.max(1, ...points.map((p) => Math.abs(p.gold))),
    start = points[0]?.time ?? 0,
    end = points.at(-1)?.time ?? 1
  return points.map((p) => ({
    ...p,
    x: 30 + ((p.time - start) / Math.max(1, end - start)) * 750,
    y: 95 - (p.gold / max) * 75
  }))
})
const goldPath = computed(() => goldPoints.value.map((p) => `${p.x},${p.y}`).join(' '))
const selectedGoldPoint = computed(() =>
  goldPoints.value.filter((point) => point.time <= selectedTime.value).at(-1)
)
const selectedX = computed(
  () =>
    30 +
    Math.max(
      0,
      Math.min(
        1,
        (selectedTime.value - (goldPoints.value[0]?.time ?? 0)) /
          Math.max(1, (goldPoints.value.at(-1)?.time ?? 0) - (goldPoints.value[0]?.time ?? 0))
      )
    ) *
      750
)
watch(goldPoints, (points) => {
  if (points.length)
    selectedTime.value = Math.max(points[0].time, Math.min(points.at(-1)!.time, selectedTime.value))
})
</script>

<style scoped>
.report {
  display: flex;
  flex-direction: column;
  gap: 16px;
  color: var(--la-color-text-primary);
  font-variant-numeric: tabular-nums;
}
.controls {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  align-items: center;
}
.controls > * {
  flex: 1;
  min-width: 180px;
}
.controls .player-select {
  flex: 2;
}
section {
  padding-top: 20px;
  border-top: 1px solid rgb(var(--la-card-border-rgb) / 0.15);
}
h2 {
  font-size: 18px;
  font-weight: 600;
  line-height: 1.4;
  margin: 0 0 16px;
}
h3 {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
  margin: 12px 0 8px;
}
p {
  margin: 8px 0;
  line-height: 1.75;
  max-width: 75ch;
}
.highlights {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 20px;
  margin-bottom: 12px;
}
.highlight {
  padding: 16px;
  background: var(--la-card-muted-surface);
  border-radius: 6px;
}
.finding + .finding {
  margin-top: 20px;
  padding-top: 12px;
  border-top: 1px solid rgb(var(--la-card-border-rgb) / 0.15);
}
.event-row {
  display: flex;
  gap: 20px;
  padding: 8px 0;
  line-height: 1.5;
}
.opponent-names {
  margin-bottom: 12px;
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.gold-chart {
  display: block;
  width: 100%;
  min-height: 180px;
  color: var(--la-color-link);
}
</style>
