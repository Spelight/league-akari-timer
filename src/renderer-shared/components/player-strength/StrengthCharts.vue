<template>
  <div class="charts">
    <div v-if="report.range" class="range-chart" role="img" :aria-label="rangeText">
      <div class="range-track">
        <span
          class="range-band"
          :style="{
            left: `${(report.range.lower / 28) * 100}%`,
            width: `${((report.range.upper - report.range.lower) / 28) * 100}%`
          }"
        ></span
        ><span
          class="range-center"
          :style="{ left: `${(report.range.center / 28) * 100}%` }"
        ></span>
      </div>
      <div class="rank-labels">
        <span v-for="rank in [0, 4, 8, 12, 16, 20, 24, 28]" :key="rank">{{
          rankLabel(rank, t).replace(' IV', '')
        }}</span>
      </div>
      <p>{{ t('strength.rangeNote') }}</p>
    </div>
    <div class="trend-heading">
      <h4>{{ t('strength.trend') }}</h4>
      <span
        ><i class="legend-baseline"></i>{{ t('strength.lobbyStrength')
        }}<i class="legend-performance"></i>{{ t('strength.relativePerformance') }}</span
      >
    </div>
    <svg
      v-if="points.length"
      class="trend-chart"
      viewBox="0 0 600 180"
      role="img"
      :aria-label="t('strength.trendDescription')"
    >
      <g v-for="rank in ticks" :key="rank">
        <line x1="60" x2="575" :y1="y(rank)" :y2="y(rank)" class="grid-line" />
        <text x="52" :y="y(rank) + 4" text-anchor="end">{{ rankLabel(rank, t) }}</text>
      </g>
      <polyline :points="line('anchor')" class="baseline" />
      <polyline :points="line('value')" class="performance" />
      <circle
        v-for="(p, i) in points"
        :key="p.gameId"
        :cx="x(i)"
        :cy="y(p.value)"
        r="3.5"
        class="point"
      >
        <title>{{ new Date(p.playedAt).toLocaleDateString() }} · {{ rankLabel(p.value, t) }}</title>
      </circle>
      <text x="60" y="174">{{ new Date(points[0].playedAt).toLocaleDateString() }}</text>
      <text x="575" y="174" text-anchor="end">
        {{ new Date(points.at(-1)!.playedAt).toLocaleDateString() }}
      </text>
    </svg>
    <p v-else class="chart-empty">{{ t('strength.noTrend') }}</p>
  </div>
</template>
<script setup lang="ts">
import type { StrengthQueueReport } from '@shared/player-strength/types'
import { useTranslation } from 'i18next-vue'
import { computed } from 'vue'
import { rankLabel } from './format'
const { report } = defineProps<{ report: StrengthQueueReport }>(),
  { t } = useTranslation()
const rangeText = computed(() =>
  report.range ? `${rankLabel(report.range.lower, t)} — ${rankLabel(report.range.upper, t)}` : ''
)
const points = computed(() =>
  report.games
    .filter((g) => g.eligible)
    .toReversed()
    .map((g) => ({
      gameId: g.gameId,
      playedAt: g.playedAt,
      anchor: g.anchor!,
      value: Math.max(
        0,
        Math.min(
          28,
          g.anchor! + ((4 * report.effectiveCount) / (report.effectiveCount + 20)) * g.performance!
        )
      )
    }))
)
const minimum = computed(() =>
  Math.max(0, Math.floor(Math.min(...points.value.flatMap((p) => [p.value, p.anchor]))) - 2)
)
const maximum = computed(() =>
  Math.min(
    28,
    Math.max(
      minimum.value + 4,
      Math.ceil(Math.max(...points.value.flatMap((p) => [p.value, p.anchor]))) + 2
    )
  )
)
const ticks = computed(() => [minimum.value, (minimum.value + maximum.value) / 2, maximum.value])
const x = (i: number) => 60 + (i * 515) / Math.max(1, points.value.length - 1)
const y = (v: number) =>
  148 - ((v - minimum.value) / Math.max(1, maximum.value - minimum.value)) * 128
const line = (key: 'anchor' | 'value') =>
  points.value.map((p, i) => `${x(i)},${y(p[key])}`).join(' ')
</script>
<style scoped>
.charts {
  --chart-color: var(--n-primary-color, #2a947d);
  --chart-muted: color-mix(in srgb, var(--la-color-text-primary) 66%, var(--la-color-bg-primary));
}
.range-track {
  height: 10px;
  border-radius: 5px;
  position: relative;
  background: var(--la-card-muted-surface);
  margin: 16px 5px 12px;
}
.range-band {
  position: absolute;
  height: 100%;
  border-radius: 5px;
  background: color-mix(in srgb, var(--chart-color) 38%, var(--la-card-surface-95));
}
.range-center {
  position: absolute;
  width: 3px;
  top: -5px;
  height: 20px;
  background: var(--chart-color);
  border-radius: 2px;
  transform: translateX(-50%);
}
.rank-labels {
  display: flex;
  justify-content: space-between;
  font-size: 10px;
  gap: 4px;
  color: var(--chart-muted);
}
.range-chart p {
  font-size: 11px;
  color: var(--chart-muted);
  margin: 10px 0 22px;
  line-height: 1.7;
}
.trend-heading {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: baseline;
  flex-wrap: wrap;
}
.trend-heading h4 {
  font-size: 14px;
  font-weight: 600;
  margin: 0;
}
.trend-heading span {
  font-size: 10px;
  color: var(--chart-muted);
  display: flex;
  gap: 6px;
  align-items: center;
}
.trend-heading i {
  display: inline-block;
  width: 12px;
  height: 2px;
  margin-left: 5px;
}
.legend-baseline {
  background: var(--chart-muted);
}
.legend-performance {
  background: var(--chart-color);
}
.trend-chart {
  display: block;
  width: 100%;
  height: auto;
  margin: 12px 0 0;
  overflow: visible;
}
.trend-chart text {
  font-size: 10px;
  fill: var(--chart-muted);
}
.grid-line {
  stroke: color-mix(in srgb, var(--la-color-text-primary) 12%, transparent);
  stroke-dasharray: 3 5;
}
.baseline,
.performance {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.baseline {
  stroke: var(--chart-muted);
  stroke-dasharray: 5 5;
}
.performance {
  stroke: var(--chart-color);
  stroke-width: 2.5;
}
.point {
  fill: var(--chart-color);
  stroke: var(--la-card-surface-95);
  stroke-width: 1.5;
}
.chart-empty {
  font-size: 12px;
  line-height: 1.8;
  color: var(--chart-muted);
  padding: 20px 0;
}
</style>
