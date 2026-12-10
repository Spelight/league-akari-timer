<template>
  <article class="strength-report">
    <header class="report-heading">
      <h3>{{ t(report.queue === 420 ? 'strength.solo' : 'strength.flex') }}</h3>
      <NTag size="small" :bordered="false">{{ t('strength.experimental') }}</NTag>
    </header>
    <section class="conclusion">
      <span class="section-label">{{ t('strength.recentRange') }}</span>
      <h4>
        {{
          report.range
            ? `${rankLabel(report.range.lower, t)} — ${rankLabel(report.range.upper, t)}`
            : t(report.selectedCount ? 'strength.noRankReference' : 'strength.noMatches')
        }}
      </h4>
      <p v-if="report.range">
        {{
          t('strength.rangeSummary', {
            rank: rankLabel(report.anchor, t),
            count: report.validCount
          })
        }}
      </p>
      <p v-else>
        {{
          t(report.selectedCount ? 'strength.noRankReferenceSummary' : 'strength.noMatchesSummary')
        }}
      </p>
      <p v-if="report.range" class="muted">{{ t('strength.sampleNote') }}</p>
      <div class="sample-line">
        <span>{{ t('strength.samples', { count: report.selectedCount }) }}</span
        ><span>{{ t('strength.validSamples', { count: report.validCount }) }}</span
        ><span>{{ t('strength.timelineSamples', { count: report.timelineCount }) }}</span
        ><span>{{
          t('strength.coverageSummary', { value: Math.round(report.coverage * 100) })
        }}</span>
      </div>
      <p class="muted" v-if="report.selectedCount">
        {{
          t('strength.recordSummary', {
            wins: report.wins,
            count: report.selectedCount,
            effective: report.effectiveCount.toFixed(1)
          })
        }}
      </p>
      <p v-if="report.saturated" class="important-note">{{ t('strength.saturated') }}</p>
    </section>
    <StrengthCharts :report="report" />
    <section class="report-section potential-section">
      <h4>{{ t('strength.potential') }}</h4>
      <strong v-if="report.potential.range"
        >{{ rankLabel(report.potential.range.lower, t) }} —
        {{ rankLabel(report.potential.range.upper, t) }}</strong
      >
      <p>
        {{
          t(`strength.potentialText.${report.potential.status}`, {
            count: report.potential.count,
            position: report.potential.position
              ? t(`strength.positions.${report.potential.position}`)
              : '—'
          })
        }}
      </p>
      <div v-if="report.potential.blocks.length" class="blocks">
        <NButton
          v-for="block in report.potential.blocks"
          :key="block.from"
          text
          size="small"
          @click="filterBlock(block.gameIds)"
          >{{ date(block.from) }} — {{ date(block.to) }} ·
          {{ t('strength.blockEvidence', { count: block.gameIds.length }) }}</NButton
        >
      </div>
    </section>
    <section class="report-section">
      <div class="section-heading">
        <h4>{{ t('strength.dimensions') }}</h4>
        <span>{{ t('strength.dimensionLegend') }}</span>
      </div>
      <div class="dimension-rows">
        <button
          v-for="dimension in DIMENSIONS"
          :key="dimension"
          class="dimension-row"
          :class="{ active: evidenceDimension === dimension }"
          @click="evidenceDimension = dimension"
          :aria-pressed="evidenceDimension === dimension"
        >
          <span>{{ t(`strength.dimension.${dimension}`) }}</span>
          <div class="diverging-track">
            <i></i
            ><b
              v-if="report.dimensions[dimension].score !== null"
              :class="{ negative: report.dimensions[dimension].score! < 0 }"
              :style="bar(report.dimensions[dimension].score!)"
            ></b>
          </div>
          <strong>{{ verdict(report.dimensions[dimension].score) }}</strong
          ><small>{{ t('strength.samples', { count: report.dimensions[dimension].count }) }}</small>
        </button>
      </div>
      <div class="narrative">
        <p v-if="strongest">
          {{
            t('strength.strongDimension', {
              dimension: t(`strength.dimension.${strongest}`),
              count: report.dimensions[strongest].count
            })
          }}
        </p>
        <p v-if="weakest">
          {{
            t('strength.weakDimension', {
              dimension: t(`strength.dimension.${weakest}`),
              count: report.dimensions[weakest].count
            })
          }}
          {{ t(`strength.advice.${weakest}`) }}
        </p>
        <p v-if="!strongest && !weakest">{{ t('strength.balanced') }}</p>
      </div>
      <div class="metric-heading">
        <strong
          >{{ t(`strength.dimension.${evidenceDimension}`) }} ·
          {{ t('strength.averageEvidence') }}</strong
        ><span>{{ t('strength.self') }} / {{ t('strength.opponent') }}</span>
      </div>
      <div v-for="metric in dimensionMetrics" :key="metric.key" class="metric-row">
        <span
          >{{ t(`strength.metrics.${metric.key}`)
          }}<small> · {{ t('strength.samples', { count: metric.count }) }}</small></span
        ><strong
          >{{ numberLabel(metric.self, metric.unit) }} <span>/</span>
          {{ numberLabel(metric.opponent, metric.unit) }}</strong
        >
      </div>
      <p v-if="!dimensionMetrics.length" class="muted">{{ t('strength.noMetrics') }}</p>
    </section>
    <section v-if="report.validation" class="report-section">
      <h4>{{ t('strength.validation') }}</h4>
      <p>
        {{
          t('strength.validationText', {
            date: date(report.validation.generatedAt),
            count: report.validation.nextGames
          })
        }}
      </p>
      <p v-if="report.validation.observedRange">
        {{
          t('strength.validationRange', {
            before: `${rankLabel(report.validation.originalRange.lower, t)} — ${rankLabel(report.validation.originalRange.upper, t)}`,
            after: `${rankLabel(report.validation.observedRange.lower, t)} — ${rankLabel(report.validation.observedRange.upper, t)}`
          })
        }}
      </p>
    </section>
    <section class="report-section evidence-section">
      <div class="section-heading">
        <h4>{{ t('strength.evidence') }}</h4>
        <NButton v-if="blockFilter" size="tiny" text @click="filterBlock(null)">{{
          t('strength.allGames')
        }}</NButton>
      </div>
      <p>{{ t('strength.evidenceHint') }}</p>
      <div class="table-scroll">
        <table class="game-table">
          <thead>
            <tr>
              <th>{{ t('strength.match') }}</th>
              <th>{{ t('strength.lobbyStrength') }}</th>
              <th>{{ t('strength.availableRanks') }}</th>
              <th>{{ t('strength.included') }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="game in pageGames"
              :key="game.gameId"
              :class="{ selected: selected?.gameId === game.gameId }"
            >
              <td>
                <div class="match-cell">
                  <ChampionIcon :champion-id="game.championId" class="champion-icon" />
                  <div>
                    <strong>{{ champion(game.championId) }}</strong
                    ><small
                      >{{ date(game.playedAt) }} ·
                      {{ t(game.win ? 'strength.win' : 'strength.loss') }}</small
                    >
                  </div>
                </div>
              </td>
              <td>{{ rankLabel(game.anchor, t) }}</td>
              <td>{{ game.rankCount }} / 9</td>
              <td>{{ t(game.eligible ? 'strength.yes' : 'strength.no') }}</td>
              <td>
                <NButton
                  text
                  size="small"
                  @click="selected = selected?.gameId === game.gameId ? null : game"
                  >{{ t('strength.viewEvidence') }}</NButton
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <NPagination
        v-if="filteredGames.length > 10"
        v-model:page="page"
        :page-size="10"
        :item-count="filteredGames.length"
        size="small"
        class="pagination"
      />
      <div v-if="selected" class="game-evidence">
        <div class="section-heading">
          <h4>
            {{ champion(selected.championId) }} /
            {{ selected.opponentChampionId ? champion(selected.opponentChampionId) : '—' }}
          </h4>
          <NButton size="small" @click="$emit('preview', selected)">{{
            t('strength.openMatch')
          }}</NButton>
        </div>
        <p>
          {{
            t('strength.matchContext', {
              position: selected.position ? t(`strength.positions.${selected.position}`) : '—',
              patch: selected.patch,
              kda: selected.kda.map((v) => v ?? '—').join('/'),
              source: selected.source.toUpperCase()
            })
          }}
        </p>
        <p>
          {{
            t('strength.teamsContext', {
              ally: rankLabel(selected.allyRank, t),
              enemy: rankLabel(selected.enemyRank, t),
              coverage: Math.round(selected.coverage * 100)
            })
          }}
        </p>
        <ul v-if="selected.reasons.length" class="reason-list">
          <li v-for="reason in selected.reasons" :key="reason">
            {{ t(`strength.reasons.${reason}`) }}
          </li>
        </ul>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{{ t('strength.metric') }}</th>
                <th>{{ t('strength.self') }}</th>
                <th>{{ t('strength.opponent') }}</th>
                <th>{{ t('strength.dataStatus') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="metric in selected.metrics" :key="metric.key">
                <td>
                  {{ t(`strength.metrics.${metric.key}`)
                  }}<small v-if="metric.sampledAt"> · {{ time(metric.sampledAt) }}</small>
                </td>
                <td>{{ numberLabel(metric.self, metric.unit) }}</td>
                <td>{{ numberLabel(metric.opponent, metric.unit) }}</td>
                <td>{{ t(`strength.metricStatus.${metric.status}`) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <h5>{{ t('strength.rankEvidence') }}</h5>
        <p class="muted">{{ t('strength.rankEvidenceNote') }}</p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{{ t('strength.champion') }}</th>
                <th>{{ t('strength.side') }}</th>
                <th>{{ t('strength.rankTitle') }}</th>
                <th>{{ t('strength.sampledAt') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="rank in selected.ranks" :key="rank.puuid">
                <td>{{ champion(rank.championId) }}</td>
                <td>
                  {{ t(rank.teamId === selected.teamId ? 'strength.ally' : 'strength.enemy') }}
                </td>
                <td>
                  {{
                    rank.snapshot?.provisional
                      ? t('strength.provisional')
                      : rankLabel(rank.ordinal, t)
                  }}
                </td>
                <td>{{ rank.snapshot ? date(rank.snapshot.sampledAt) : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
    <footer class="report-footer">
      <details>
        <summary>{{ t('strength.coverageAndLimits') }}</summary>
        <p>{{ t('strength.limits') }}</p>
        <p>{{ t('strength.modelRules') }}</p>
        <p>{{ t('strength.roleWeights') }}</p>
        <ul v-if="report.warnings.length">
          <li v-for="warning in report.warnings" :key="warning">
            {{ t(`strength.warnings.${warning}`) }}
          </li>
        </ul>
      </details>
    </footer>
  </article>
</template>

<script setup lang="ts">
import ChampionIcon from '@renderer-shared/components/widgets/ChampionIcon.vue'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { mean } from '@shared/player-strength/math'
import {
  DIMENSIONS,
  type Dimension,
  type StrengthGame,
  type StrengthQueueReport
} from '@shared/player-strength/types'
import { useTranslation } from 'i18next-vue'
import { NButton, NPagination, NTag } from 'naive-ui'
import { computed, ref, shallowRef } from 'vue'
import StrengthCharts from './StrengthCharts.vue'
import { numberLabel, rankLabel } from './format'
const { report } = defineProps<{ report: StrengthQueueReport }>()
defineEmits<{ preview: [game: StrengthGame] }>()
const { t } = useTranslation(),
  lcs = useLeagueClientStore()
const page = ref(1),
  selected = shallowRef<StrengthGame | null>(null),
  blockFilter = ref<number[] | null>(null),
  evidenceDimension = ref<Dimension>('lane')
const filterBlock = (ids: number[] | null) => {
  blockFilter.value = ids
  page.value = 1
  selected.value = null
}
const filteredGames = computed(() =>
  blockFilter.value
    ? report.games.filter((g) => blockFilter.value!.includes(g.gameId))
    : report.games
)
const pageGames = computed(() => filteredGames.value.slice((page.value - 1) * 10, page.value * 10))
const comparable = computed(() => DIMENSIONS.filter((d) => report.dimensions[d].score !== null))
const strongest = computed(
  () =>
    comparable.value
      .filter((d) => report.dimensions[d].score! > 0.1)
      .toSorted(
        (a, b) => (report.dimensions[b].impact ?? 0) - (report.dimensions[a].impact ?? 0)
      )[0]
)
const weakest = computed(
  () =>
    comparable.value
      .filter((d) => report.dimensions[d].score! < -0.1)
      .toSorted(
        (a, b) => (report.dimensions[a].impact ?? 0) - (report.dimensions[b].impact ?? 0)
      )[0]
)
const dimensionMetrics = computed(() => {
  const metrics = report.games.flatMap((g) =>
    g.metrics.filter(
      (m) =>
        m.dimension === evidenceDimension.value &&
        (m.status === 'available' || m.status === 'context')
    )
  )
  return [...new Set(metrics.map((m) => m.key))].map((key) => {
    const items = metrics.filter((m) => m.key === key)
    return {
      key,
      unit: items[0].unit,
      self: mean(items.map((m) => m.self!)),
      opponent: mean(items.map((m) => m.opponent!)),
      count: items.length
    }
  })
})
const bar = (value: number) => ({
  left: `${value < 0 ? 50 + value * 50 : 50}%`,
  width: `${Math.abs(value) * 50}%`
})
const verdict = (value: number | null) =>
  t(
    `strength.verdict.${value === null ? 'missing' : value > 0.1 ? 'ahead' : value < -0.1 ? 'behind' : 'even'}`
  )
const champion = (id: number) => lcs.gameData.championName(id)
const date = (stamp: number) => new Date(stamp).toLocaleDateString()
const time = (stamp: number) =>
  `${Math.floor(stamp / 60000)}:${String(Math.floor(stamp / 1000) % 60).padStart(2, '0')}`
</script>

<style scoped>
.strength-report {
  --report-muted: color-mix(in srgb, var(--la-color-text-primary) 73%, var(--la-color-bg-primary));
  --report-line: color-mix(in srgb, var(--la-color-text-primary) 14%, transparent);
  --report-accent: #268573;
  --report-negative: #b96445;
  background: var(--la-card-surface-95);
  border-radius: 14px;
  padding: 24px;
  min-width: 0;
  container-type: inline-size;
  font-variant-numeric: tabular-nums;
}
:global([data-theme='dark']) .strength-report {
  --report-accent: #64c9ad;
  --report-negative: #eaa386;
}
.report-heading,
.section-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}
.report-heading h3 {
  font-size: 18px;
  margin: 0;
  font-weight: 650;
}
.conclusion {
  padding: 24px 0 16px;
}
.section-label {
  font-size: 12px;
  color: var(--report-muted);
}
.conclusion h4 {
  font-size: 28px;
  letter-spacing: -0.02em;
  line-height: 1.35;
  margin: 8px 0 12px;
  font-weight: 650;
}
.strength-report p {
  font-size: 13px;
  line-height: 1.85;
  margin: 10px 0;
  color: var(--report-muted);
  max-width: 74ch;
}
.sample-line {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--report-muted);
  margin-top: 14px;
}
.important-note {
  color: var(--report-negative) !important;
}
.report-section {
  border-top: 1px solid var(--report-line);
  padding-top: 24px;
  margin-top: 24px;
}
.report-section h4 {
  font-size: 15px;
  margin: 0;
  font-weight: 650;
}
.potential-section > strong {
  display: block;
  margin-top: 12px;
  font-size: 20px;
  font-weight: 600;
}
.blocks {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}
.section-heading > span {
  font-size: 11px;
  color: var(--report-muted);
}
.dimension-rows {
  margin: 18px 0;
}
.dimension-row {
  display: grid;
  grid-template-columns: 70px minmax(50px, 1fr) 66px 55px;
  align-items: center;
  gap: 12px;
  width: 100%;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  padding: 10px 8px;
  text-align: left;
  cursor: pointer;
}
.dimension-row:hover,
.dimension-row.active {
  background: var(--la-card-muted-surface);
}
.dimension-row:focus-visible {
  outline: 2px solid var(--report-accent);
  outline-offset: 2px;
}
.dimension-row strong {
  font-weight: 500;
  text-align: right;
}
.dimension-row small {
  font-size: 10px;
  text-align: right;
  color: var(--report-muted);
}
.diverging-track {
  height: 7px;
  background: color-mix(in srgb, var(--la-color-text-primary) 7%, transparent);
  border-radius: 4px;
  position: relative;
}
.diverging-track i {
  position: absolute;
  left: 50%;
  width: 1px;
  height: 13px;
  top: -3px;
  background: color-mix(in srgb, var(--la-color-text-primary) 30%, transparent);
}
.diverging-track b {
  position: absolute;
  height: 100%;
  background: var(--report-accent);
  border-radius: 3px;
}
.diverging-track b.negative {
  background: var(--report-negative);
}
.narrative {
  margin: 16px 0 20px;
}
.narrative p {
  color: var(--la-color-text-primary);
}
.metric-heading {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 11px;
  margin-bottom: 8px;
  color: var(--report-muted);
}
.metric-heading strong {
  font-weight: 500;
}
.metric-row {
  display: flex;
  justify-content: space-between;
  gap: 14px;
  padding: 9px 0;
  font-size: 12px;
  border-bottom: 1px solid var(--report-line);
}
.metric-row small {
  font-size: 10px;
  color: var(--report-muted);
}
.metric-row strong {
  font-weight: 500;
  white-space: nowrap;
}
.metric-row strong span {
  margin: 0 5px;
  color: var(--report-muted);
}
.table-scroll {
  overflow-x: auto;
  margin: 14px 0;
}
.strength-report table {
  border-collapse: collapse;
  width: 100%;
  text-align: left;
  font-size: 11px;
  white-space: nowrap;
}
.strength-report th {
  font-weight: 500;
  color: var(--report-muted);
  padding: 10px 8px;
  border-bottom: 1px solid var(--report-line);
}
.strength-report td {
  padding: 11px 8px;
  border-bottom: 1px solid var(--report-line);
}
.strength-report tr.selected {
  background: var(--la-card-muted-surface);
}
.match-cell {
  display: flex;
  align-items: center;
  gap: 10px;
}
.champion-icon {
  width: 28px;
  height: 28px;
  border-radius: 5px;
  flex-shrink: 0;
}
.match-cell strong {
  font-weight: 500;
}
.match-cell small {
  display: block;
  font-size: 10px;
  color: var(--report-muted);
  margin-top: 3px;
}
.pagination {
  justify-content: flex-end;
  margin-top: 16px;
}
.game-evidence {
  border-top: 1px solid var(--report-line);
  margin-top: 20px;
  padding-top: 20px;
}
.game-evidence h5 {
  font-size: 13px;
  margin: 24px 0 8px;
}
.game-evidence td small {
  color: var(--report-muted);
}
.reason-list {
  padding-left: 18px;
  margin: 12px 0;
  line-height: 1.9;
  font-size: 12px;
  color: var(--report-muted);
}
.report-footer {
  margin-top: 24px;
  padding-top: 16px;
  border-top: 1px solid var(--report-line);
  font-size: 11px;
  color: var(--report-muted);
}
.report-footer summary {
  cursor: pointer;
  padding: 4px 0;
  font-size: 12px;
}
.report-footer summary:focus-visible {
  outline: 2px solid var(--report-accent);
  outline-offset: 3px;
}
.report-footer ul {
  padding-left: 18px;
  line-height: 1.9;
}
.report-footer p {
  font-size: 11px;
}
.muted {
  color: var(--report-muted);
}
@container (max-width:450px) {
  .dimension-row {
    grid-template-columns: 62px minmax(40px, 1fr) 62px;
    gap: 8px;
  }
  .dimension-row small {
    display: none;
  }
  .conclusion h4 {
    font-size: 24px;
  }
  .metric-row {
    font-size: 11px;
  }
  .section-heading > span {
    display: none;
  }
}
</style>
