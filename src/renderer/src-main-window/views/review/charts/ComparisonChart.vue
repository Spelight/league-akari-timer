<template>
  <div class="comparison-chart" :class="{ 'with-radar': measuredRows.length >= 3 }">
    <div v-if="measuredRows.length >= 3" class="radar-wrap">
      <svg viewBox="0 0 360 320" role="img" :aria-label="t('review.charts.radar')" class="radar">
        <title>{{ t('review.charts.radarHelp') }}</title>
        <polygon
          v-for="level in [0.25, 0.5, 0.75, 1]"
          :key="level"
          :points="ring(level)"
          class="radar-grid"
        />
        <line
          v-for="(_, index) in measuredRows"
          :key="index"
          x1="180"
          y1="158"
          :x2="vertex(index, 1).x"
          :y2="vertex(index, 1).y"
          class="radar-grid"
        />
        <polygon :points="shape('opponent')" class="radar-area opponent" />
        <polygon :points="shape('self')" class="radar-area self" />
        <g v-for="(row, index) in measuredRows" :key="row.key">
          <circle
            :cx="vertex(index, comparisonScale(row, 'self')!).x"
            :cy="vertex(index, comparisonScale(row, 'self')!).y"
            r="3.5"
            class="self-dot"
          />
          <text
            :x="vertex(index, 1.28).x"
            :y="vertex(index, 1.28).y"
            text-anchor="middle"
            dominant-baseline="middle"
            class="axis-label"
          >
            {{ row.label }}
          </text>
        </g>
      </svg>
      <p class="chart-note">{{ t('review.charts.radarHelp') }}</p>
    </div>
    <div class="comparison-bars" role="table" :aria-label="t('review.opponent')">
      <div class="bar-heading" role="row">
        <span class="self-text">{{ selfName }}</span
        ><span>{{ t('review.charts.metric') }}</span
        ><span class="opponent-text">{{ opponentName }}</span>
      </div>
      <div v-for="row in rows" :key="row.key" class="comparison-row" role="row">
        <div class="bar-values">
          <strong class="self-text">{{
            formatMetric(row.self, i18next.language, row.percent)
          }}</strong>
          <span
            >{{ row.label
            }}<small v-if="row.lowerBetter">{{ t('review.charts.lowerBetter') }}</small></span
          >
          <strong class="opponent-text">{{
            formatMetric(row.opponent, i18next.language, row.percent)
          }}</strong>
        </div>
        <div v-if="comparisonScale(row, 'self') !== null" class="paired-track" aria-hidden="true">
          <div class="track self-track">
            <i :style="{ width: `${comparisonScale(row, 'self')! * 100}%` }" />
          </div>
          <div class="track opponent-track">
            <i :style="{ width: `${comparisonScale(row, 'opponent')! * 100}%` }" />
          </div>
        </div>
        <div v-else class="missing-track">{{ t('review.charts.pairUnavailable') }}</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useTranslation } from 'i18next-vue'
import { comparisonScale, formatMetric, isMeasured, type ComparisonRow } from './model'
const props = defineProps<{ rows: ComparisonRow[]; selfName: string; opponentName: string }>()
const { t, i18next } = useTranslation()
const measuredRows = computed(() =>
  props.rows.filter((row) => isMeasured(row.self) && isMeasured(row.opponent))
)
const vertex = (index: number, scale: number) => {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / measuredRows.value.length
  return { x: 180 + Math.cos(angle) * 105 * scale, y: 158 + Math.sin(angle) * 105 * scale }
}
const ring = (scale: number) =>
  measuredRows.value
    .map((_, i) => {
      const p = vertex(i, scale)
      return `${p.x},${p.y}`
    })
    .join(' ')
const shape = (side: 'self' | 'opponent') =>
  measuredRows.value
    .map((row, i) => {
      const p = vertex(i, comparisonScale(row, side)!)
      return `${p.x},${p.y}`
    })
    .join(' ')
</script>

<style scoped>
.comparison-chart {
  display: grid;
  align-items: center;
  gap: 28px;
  min-width: 0;
}
.with-radar {
  grid-template-columns: minmax(270px, 0.9fr) minmax(300px, 1.1fr);
}
.radar-wrap {
  min-width: 0;
  text-align: center;
}
.radar {
  display: block;
  width: 100%;
  max-width: 390px;
  margin: auto;
  overflow: visible;
}
.radar-grid {
  fill: none;
  stroke: var(--review-grid);
  stroke-width: 1;
}
.radar-area {
  stroke-width: 2;
  stroke-linejoin: round;
}
.radar-area.self {
  fill: var(--review-self);
  fill-opacity: 0.15;
  stroke: var(--review-self);
}
.radar-area.opponent {
  fill: var(--review-enemy);
  fill-opacity: 0.07;
  stroke: var(--review-enemy);
  stroke-dasharray: 5 4;
}
.self-dot {
  fill: var(--review-self);
  stroke: var(--review-surface);
  stroke-width: 1.5;
}
.axis-label {
  fill: var(--review-muted);
  font-size: 12px;
  font-family: inherit;
}
.chart-note {
  color: var(--review-muted);
  font-size: 12px;
  line-height: 1.6;
  margin: 0 auto;
  max-width: 35ch;
}
.bar-heading,
.bar-values {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 8px;
}
.bar-heading {
  color: var(--review-muted);
  font-size: 12px;
  margin-bottom: 20px;
}
.bar-heading span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bar-heading span:last-child,
.bar-values strong:last-child {
  text-align: right;
}
.comparison-row + .comparison-row {
  margin-top: 19px;
}
.bar-values strong {
  font-size: 17px;
  font-weight: 600;
}
.bar-values > span {
  color: var(--review-muted);
  text-align: center;
  font-size: 12px;
}
.bar-values small {
  font-size: 10px;
  display: block;
}
.self-text {
  color: var(--review-self);
}
.opponent-text {
  color: var(--review-enemy);
}
.paired-track {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  margin-top: 7px;
}
.track {
  background: var(--review-grid);
  height: 5px;
  border-radius: 2px;
  overflow: hidden;
  display: flex;
}
.self-track {
  justify-content: flex-end;
}
.track i {
  display: block;
  height: 100%;
  border-radius: inherit;
}
.self-track i {
  background: var(--review-self);
}
.opponent-track i {
  background: var(--review-enemy);
}
.missing-track {
  color: var(--review-muted);
  font-size: 11px;
  padding-top: 3px;
  text-align: center;
}
@media (max-width: 1000px) {
  .with-radar {
    grid-template-columns: 1fr;
    gap: 18px;
  }
  .radar {
    max-width: 340px;
  }
}
</style>
