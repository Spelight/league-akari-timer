<template>
  <!-- PURPOSE: Read a match report that explains measured performance and suggests one next step.
     STRUCTURE: An open written summary, matchup prose with its chart, team economy with
     explained changes, up to three selected moments, then personal history. Raw events are evidence.
     FIRST VIEWPORT: Match identity, scope control, a legible multi-paragraph assessment and next step.
     CONSTRAINTS: Deterministic worker rules, recorded times, no invented causes or opaque scores.
     FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review,
     the verdict, DESIGN.md, and every shipping raster carrying its provenance. -->
  <div class="report">
    <header v-if="player" class="report-hero">
      <div class="player-identity">
        <ChampionIcon :champion-id="player.player.championId" class="hero-champion" />
        <div>
          <div class="result-line">
            <strong :class="player.player.win ? 'victory' : 'defeat'">{{
              t(player.player.win ? 'review.win' : 'review.loss')
            }}</strong
            ><span
              >{{ player.player.role ?? '—' }} · {{ clock(report.dataset.duration * 1000) }}</span
            >
          </div>
          <h2>{{ displayPlayer(player.player) }}</h2>
          <p>
            {{ new Date(report.dataset.createdAt).toLocaleString() }} ·
            {{ report.dataset.gameVersion }}
          </p>
        </div>
      </div>
      <div class="hero-kda">
        <strong
          >{{ player.player.kills }} <span>/</span> {{ player.player.deaths }} <span>/</span>
          {{ player.player.assists }}</strong
        ><span>{{ t('review.charts.kda') }}</span>
      </div>
    </header>
    <div class="controls">
      <NSelect
        v-model:value="participantId"
        :aria-label="t('review.player')"
        :options="playerOptions"
        class="player-select"
      />
      <NRadioGroup
        v-model:value="range"
        :aria-label="t('review.scope')"
        class="range-select"
        size="small"
        ><NRadioButton v-for="option in rangeOptions" :key="option.value" :value="option.value">{{
          option.label
        }}</NRadioButton></NRadioGroup
      >
    </div>
    <NText depth="3">{{ t('review.scopeHelp') }}</NText>
    <NAlert v-if="!report.dataset.baselineEligible" type="info" :show-icon="false">{{
      t('review.notComparable')
    }}</NAlert>
    <template v-if="player">
      <section v-if="narrative" aria-labelledby="review-highlights" class="summary-section">
        <h2 id="review-highlights">{{ t('review.narrative.summary') }}</h2>
        <ReviewPassage :passage="narrative.overview" />
        <div v-if="nextStep" class="next-step">
          <strong>{{ t('review.narrative.nextStep') }}</strong>
          <p>{{ nextStep }}</p>
        </div>
      </section>
      <section class="comparison-section">
        <div class="section-heading">
          <h2>{{ t('review.opponent') }}</h2>
          <span>{{ t(range === 'full' ? 'review.fullGame' : 'review.intervalGain') }}</span>
        </div>
        <template v-if="player.opponent">
          <div class="matchup-heading">
            <div>
              <ChampionIcon :champion-id="player.player.championId" class="matchup-champion" /><span
                ><strong class="self-text">{{ displayPlayer(player.player) }}</strong
                ><small
                  >{{ player.player.kills }} / {{ player.player.deaths }} /
                  {{ player.player.assists }}</small
                ></span
              >
            </div>
            <span class="versus">VS</span>
            <div class="opponent-identity">
              <span
                ><strong class="enemy-text">{{ displayPlayer(player.opponent) }}</strong
                ><small
                  >{{ player.opponent.kills }} / {{ player.opponent.deaths }} /
                  {{ player.opponent.assists }}</small
                ></span
              ><ChampionIcon :champion-id="player.opponent.championId" class="matchup-champion" />
            </div>
          </div>
          <ReviewPassage
            v-if="narrative?.matchup"
            :passage="narrative.matchup"
            class="chart-analysis"
          />
          <ComparisonChart
            v-if="range === 'full' || interval"
            :rows="comparisonRows"
            :self-name="t('review.charts.selectedPlayer')"
            :opponent-name="t('review.charts.laneOpponent')"
          />
          <NText v-else depth="3">{{ t('review.noPhaseSamples') }}</NText>
          <p v-if="interval && range !== 'full'" class="section-note">
            {{
              t('review.sampledInterval', {
                start: clock(interval.start),
                end: clock(interval.end)
              })
            }}
          </p>
          <NCollapse v-if="range === 'full' && interval" class="detail-collapse"
            ><NCollapseItem :title="t('review.charts.intervalDetails')" name="interval">
              <p class="section-note">
                {{
                  t('review.sampledInterval', {
                    start: clock(interval.start),
                    end: clock(interval.end)
                  })
                }}
              </p>
              <ComparisonChart
                :rows="intervalRows"
                :self-name="t('review.charts.selectedPlayer')"
                :opponent-name="t('review.charts.laneOpponent')"
              /> </NCollapseItem
          ></NCollapse>
        </template>
        <NEmpty v-else :description="t('review.noOpponent')" size="small" />
      </section>
      <section class="economy-section">
        <h2>{{ t('review.economyCurve') }}</h2>
        <ReviewPassage
          v-if="narrative?.economy"
          :passage="narrative.economy"
          class="chart-analysis"
        />
        <NEmpty v-if="goldPoints.length < 2" :description="t('review.unavailable')" size="small" />
        <template v-else>
          <EconomyChart v-model="selectedTime" :points="goldPoints" :events="timelineEvents" />
          <div class="timeline-events">
            <h3>{{ t('review.charts.nearbyEvents') }}</h3>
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
          </div>
          <NCollapse v-if="objectiveEvents.length" class="detail-collapse"
            ><NCollapseItem name="objectives" :title="t('review.charts.allObjectives')"
              ><div class="objective-list">
                <NButton
                  v-for="event in objectiveEvents"
                  :key="event.id"
                  size="small"
                  secondary
                  @click="selectedTime = event.timestamp"
                  >{{ clock(event.timestamp) }} · {{ eventName(event) }}</NButton
                >
              </div></NCollapseItem
            ></NCollapse
          >
        </template>
      </section>
      <section class="moments-section">
        <h2>{{ t('review.narrative.moments') }}</h2>
        <p class="section-note">{{ t('review.narrative.momentsHelp') }}</p>
        <NEmpty
          v-if="!narrative?.moments.length"
          :description="t('review.narrative.noMoments')"
          size="small"
        />
        <div v-for="moment in narrative?.moments" :key="moment.id" class="moment-analysis">
          <div class="moment-time">
            {{ clock(moment.start!)
            }}<span v-if="moment.end !== moment.start">— {{ clock(moment.end!) }}</span>
          </div>
          <ReviewPassage :passage="moment">
            <div
              v-for="event in report.dataset.events.filter((e) => moment.eventIds.includes(e.id))"
              :key="event.id"
              class="event-row"
            >
              <span>{{ clock(event.timestamp) }}</span
              ><span
                >{{ eventName(event) }} · {{ eventPlayer(event.killerId)
                }}<template v-if="event.victimId">
                  → {{ eventPlayer(event.victimId) }}</template
                ></span
              >
            </div>
          </ReviewPassage>
        </div>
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
        <ReviewPassage v-if="narrative" :passage="narrative.history" class="chart-analysis" />
        <HistoryChart :items="player.history" :metrics="comparisonMetrics" />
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
              <p v-if="finding.suggestion" class="advice">{{ finding.suggestion }}</p>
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
  NEmpty,
  NCollapse,
  NCollapseItem,
  NAlert,
  NDatePicker,
  NButton,
  NRadioGroup,
  NRadioButton
} from 'naive-ui'
import type { MatchReview, HistoryFilter, ReviewMetric } from '@shared/review/types'
import { sampleReviewInterval } from '@shared/review/timeline'
import { reviewScopeBounds } from '@shared/review/narrative'
import type { ReviewScope } from '@shared/review/types'
import ReviewPassage from './ReviewPassage.vue'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import type { ReviewPlayer } from '@shared/review/types'
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import ComparisonChart from './charts/ComparisonChart.vue'
import HistoryChart from './charts/HistoryChart.vue'
import EconomyChart from './charts/EconomyChart.vue'
import { isPercent, type ComparisonRow } from './charts/model'
const appCommon = useAppCommonStore()
const displayPlayer = (player: ReviewPlayer) =>
  appCommon.settings.streamerMode ? `${player.role ?? '?'} #${player.participantId}` : player.name
const props = defineProps<{ report: MatchReview; filter: HistoryFilter; ownPuuid?: string }>()
const emit = defineEmits<{ filter: [value: HistoryFilter] }>()
const { t, i18next } = useTranslation()
const participantId = ref(1),
  range = ref<ReviewScope>('full')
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
  { value: 'early', label: t('review.charts.early') },
  { value: 'middle', label: t('review.charts.middle') },
  { value: 'late', label: t('review.charts.late') }
])
const bounds = computed(() => reviewScopeBounds[range.value])
const narrative = computed(() => player.value?.narratives[range.value])
const nextStep = computed(() =>
  range.value === 'full' && player.value?.focus
    ? player.value.focus.suggestion
    : narrative.value?.nextStep
)
const inRange = (time: number) => time >= bounds.value[0] && time < bounds.value[1]
const selectedTime = ref(0)
const frameMetrics = ['gold', 'cs', 'xp', 'damage'] as const
const interval = computed(() =>
  sampleReviewInterval(
    props.report.dataset.frames,
    bounds.value[0],
    bounds.value[1] === Infinity ? Infinity : bounds.value[1] - 1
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
const objectiveEvents = computed(() =>
  props.report.dataset.events.filter(
    (e) => inRange(e.timestamp) && ['BUILDING_KILL', 'ELITE_MONSTER_KILL'].includes(e.type)
  )
)
const comparisonMetrics = computed<ReviewMetric[]>(() => [
  player.value?.player.role === 'UTILITY' ? 'controlSeconds' : 'csPerMinute',
  'goldPerMinute',
  'damagePerMinute',
  'killParticipation',
  'deaths',
  'visionPerMinute'
])
const intervalRows = computed<ComparisonRow[]>(() =>
  frameMetrics.map((metric) => ({
    key: metric,
    label: t(`review.frame.${metric}`),
    self: interval.value?.delta(player.value!.player.participantId, metric) ?? null,
    opponent: player.value?.opponent
      ? (interval.value?.delta(player.value.opponent.participantId, metric) ?? null)
      : null
  }))
)
const comparisonRows = computed<ComparisonRow[]>(() =>
  range.value !== 'full'
    ? intervalRows.value
    : comparisonMetrics.value.map((metric) => ({
        key: metric,
        label: t(`review.charts.metrics.${metric}`),
        self: player.value?.player.metrics[metric] ?? null,
        opponent: player.value?.opponent?.metrics[metric] ?? null,
        percent: isPercent(metric),
        lowerBetter: metric === 'deaths'
      }))
)
const timelineEvents = computed(() =>
  props.report.dataset.events.filter(
    (event) =>
      inRange(event.timestamp) &&
      ['CHAMPION_KILL', 'BUILDING_KILL', 'ELITE_MONSTER_KILL'].includes(event.type)
  )
)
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
  return points
})
watch(
  () => props.report.dataset.key,
  () => {
    selectedTime.value = goldPoints.value.at(-1)?.time ?? 0
  },
  { immediate: true }
)
watch(goldPoints, (points) => {
  if (points.length)
    selectedTime.value = Math.max(points[0].time, Math.min(points.at(-1)!.time, selectedTime.value))
})
</script>

<style scoped>
.next-step {
  margin-top: 22px;
  padding-top: 18px;
  border-top: 1px solid var(--review-grid);
  max-width: var(--report-reading-width);
}
.next-step > strong {
  font-size: 13px;
  color: var(--review-self);
}
.next-step p {
  margin: 6px 0 0;
  font-size: 14px;
  line-height: 1.9;
}
.chart-analysis {
  margin: 24px 0 30px;
}
.moment-analysis {
  display: grid;
  grid-template-columns: 78px minmax(0, 1fr);
  gap: 20px;
  padding: 26px 0;
}
.moment-analysis + .moment-analysis {
  border-top: 1px solid var(--review-grid);
}
.moment-analysis:last-child {
  padding-bottom: 0;
}
.moment-time {
  font-size: 18px;
  font-weight: 600;
  color: var(--review-muted);
  line-height: 1.5;
}
.moment-time span {
  display: block;
  font-size: 12px;
  font-weight: 400;
}
@media (max-width: 1100px) {
  .moment-analysis {
    grid-template-columns: 1fr;
    gap: 8px;
  }
  .moment-time {
    font-size: 13px;
  }
  .moment-time span {
    display: inline;
    margin-left: 4px;
  }
}

.report {
  --report-reading-width: 76ch;
  --review-self: #087d72;
  --review-enemy: #b54759;
  --review-objective: #947026;
  --review-surface: var(--la-card-surface-95);
  --review-muted: color-mix(in srgb, var(--la-color-text-primary) 72%, var(--review-surface));
  --review-grid: rgb(var(--la-card-border-rgb) / 0.12);
  display: flex;
  flex-direction: column;
  gap: 24px;
  color: var(--la-color-text-primary);
  font-variant-numeric: tabular-nums;
  line-height: 1.65;
  min-width: 0;
}
:global([data-theme='dark'] .report) {
  --review-self: #6bd6c4;
  --review-enemy: #ee9aa6;
  --review-objective: #d5b875;
}
.report-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 8px 0 16px;
  border-bottom: 1px solid var(--review-grid);
}
.player-identity {
  display: flex;
  align-items: center;
  gap: 20px;
  min-width: 0;
}
.player-identity > div {
  min-width: 0;
}
.hero-champion {
  width: 64px;
  height: 64px;
  border-radius: 12px;
  flex-shrink: 0;
}
.result-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px;
}
.result-line strong {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.02em;
}
.result-line span,
.player-identity p {
  color: var(--review-muted);
  font-size: 12px;
}
.player-identity h2 {
  font-size: 16px;
  margin: 2px 0;
  overflow-wrap: anywhere;
}
.player-identity p {
  margin: 0;
}
.victory,
.self-text {
  color: var(--review-self);
}
.defeat,
.enemy-text {
  color: var(--review-enemy);
}
.hero-kda {
  display: flex;
  flex-direction: column;
  text-align: right;
  flex-shrink: 0;
}
.hero-kda strong {
  font-size: 28px;
  font-weight: 600;
  letter-spacing: -0.02em;
}
.hero-kda strong span {
  color: var(--review-muted);
  font-weight: 400;
  margin: 0 4px;
  font-size: 20px;
}
.hero-kda > span {
  font-size: 11px;
  color: var(--review-muted);
}
.controls {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  align-items: center;
}
.controls > * {
  flex: 1;
  min-width: 150px;
}
.controls .player-select {
  flex: 1;
  min-width: 180px;
}
.controls .range-select {
  flex: 0 0 auto;
}
section {
  padding: 30px 32px;
  border: 1px solid var(--review-grid);
  border-radius: 14px;
  background: var(--review-surface);
  min-width: 0;
}
h2 {
  font-size: 18px;
  font-weight: 600;
  line-height: 1.4;
  margin: 0 0 20px;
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
.section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 24px;
}
.section-heading h2 {
  margin: 0;
}
.section-heading > span {
  font-size: 12px;
  color: var(--review-muted);
}
.summary-section {
  background: transparent;
  border: none;
  border-radius: 0;
  padding: 4px 0 8px;
}
.matchup-heading {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 18px;
  padding-bottom: 24px;
  border-bottom: 1px solid var(--review-grid);
  margin-bottom: 16px;
}
.matchup-heading > div {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.matchup-heading span:not(.versus) {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.matchup-heading strong {
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.matchup-heading small {
  font-size: 11px;
  color: var(--review-muted);
  margin-top: 4px;
}
.matchup-champion {
  width: 42px;
  height: 42px;
  border-radius: 8px;
  flex-shrink: 0;
}
.opponent-identity {
  justify-content: flex-end;
  text-align: right;
}
.versus {
  font-size: 12px;
  color: var(--review-muted);
  font-weight: 600;
}
.section-note {
  font-size: 12px;
  color: var(--review-muted);
}
.detail-collapse {
  margin-top: 24px;
  padding-top: 14px;
  border-top: 1px solid var(--review-grid);
}
.finding + .finding {
  margin-top: 20px;
  padding-top: 12px;
  border-top: 1px solid var(--review-grid);
}
.event-row {
  display: flex;
  gap: 20px;
  padding: 9px 0;
  line-height: 1.5;
  font-size: 13px;
}
.event-row > span:first-child {
  color: var(--review-muted);
  flex-shrink: 0;
}
.timeline-events {
  margin-top: 24px;
  border-top: 1px solid var(--review-grid);
  padding-top: 6px;
}
.timeline-events p {
  color: var(--review-muted);
  font-size: 12px;
}
.objective-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.bookmark + .bookmark {
  border-top: 1px solid var(--review-grid);
  margin-top: 12px;
  padding-top: 12px;
}
@media (max-width: 760px) {
  section {
    padding: 20px;
  }
  .report-hero {
    align-items: flex-start;
    gap: 16px;
  }
  .hero-kda strong {
    font-size: 21px;
  }
  .hero-champion {
    width: 56px;
    height: 56px;
  }
  .player-identity {
    gap: 12px;
  }
  .hero-kda strong span {
    margin: 0;
  }
}
</style>
