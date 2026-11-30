<template>
  <div class="history-chart">
    <div class="legend">
      <span><i class="current-key" />{{ t('review.current') }}</span
      ><span><i class="median-key" />{{ t('review.median') }}</span
      ><span><i class="range-key" />{{ t('review.middleHalf') }}</span>
    </div>
    <div v-for="item in visibleItems" :key="item.metric" class="history-row">
      <div class="metric-name">
        <strong>{{ metricName(item.metric) }}</strong
        ><span>{{ t('review.charts.validSamples', { count: item.count }) }}</span>
      </div>
      <div class="history-plot">
        <template v-if="item.count >= 10 && isMeasured(item.median)">
          <div class="plot-values">
            <strong>{{ value(item.current, item.metric) }}</strong
            ><span>{{ t('review.median') }} {{ value(item.median, item.metric) }}</span>
          </div>
          <div
            class="range-track"
            role="img"
            :aria-label="
              t('review.charts.historyDescription', {
                current: value(item.current, item.metric),
                median: value(item.median, item.metric),
                low: value(item.lowerQuartile, item.metric),
                high: value(item.upperQuartile, item.metric)
              })
            "
          >
            <span
              v-if="isMeasured(item.lowerQuartile) && isMeasured(item.upperQuartile)"
              class="quartile"
              :style="{
                left: position(item, item.lowerQuartile),
                width: `${((item.upperQuartile! - item.lowerQuartile!) / historyExtent(item)) * 100}%`
              }"
            />
            <i class="median-marker" :style="{ left: position(item, item.median) }" />
            <i
              v-if="isMeasured(item.current)"
              class="current-marker"
              :style="{ left: position(item, item.current) }"
            />
          </div>
          <div class="plot-labels">
            <span>0</span
            ><span
              >{{ value(item.lowerQuartile, item.metric) }} –
              {{ value(item.upperQuartile, item.metric) }}</span
            ><span>{{ value(historyExtent(item), item.metric) }}</span>
          </div>
        </template>
        <div v-else class="no-baseline">
          <strong>{{ value(item.current, item.metric) }}</strong
          ><span>{{ t('review.charts.needSamples') }}</span>
        </div>
      </div>
      <div class="recent-values">
        <span>{{ t('review.recentPrior') }}</span
        ><strong
          >{{ value(item.recentMedian, item.metric) }} <span>/</span>
          {{ value(item.priorMedian, item.metric) }}</strong
        >
      </div>
    </div>
    <NButton
      v-if="items.length > metrics.length"
      text
      class="more-metrics"
      @click="showAll = !showAll"
      >{{ t(showAll ? 'review.charts.lessMetrics' : 'review.charts.moreMetrics') }}</NButton
    >
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { NButton } from 'naive-ui'
import { useTranslation } from 'i18next-vue'
import { metricDefinitions } from '@shared/review/analysis'
import type { HistoryComparison, ReviewMetric } from '@shared/review/types'
import { formatMetric, historyExtent, isMeasured, isPercent } from './model'
const props = defineProps<{ items: HistoryComparison[]; metrics: ReviewMetric[] }>()
const showAll = ref(false)
const visibleItems = computed(() =>
  showAll.value
    ? props.items
    : props.metrics.flatMap((metric) => props.items.filter((item) => item.metric === metric))
)
const { t, i18next } = useTranslation()
const metricName = (metric: ReviewMetric) =>
  metricDefinitions[metric][i18next.language.startsWith('zh') ? 'zh' : 'en']
const value = (n: number | null, metric: ReviewMetric) =>
  formatMetric(n, i18next.language, isPercent(metric))
const position = (item: HistoryComparison, n: number | null) =>
  `${(Math.max(0, n ?? 0) / historyExtent(item)) * 100}%`
</script>

<style scoped>
.more-metrics {
  margin-top: 16px;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;
  margin: 10px 0 22px;
  font-size: 12px;
  color: var(--review-muted);
}
.legend span {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.current-key,
.current-marker {
  background: var(--review-self);
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
.median-key,
.median-marker {
  width: 2px;
  height: 14px;
  background: var(--la-color-text-primary);
}
.range-key,
.quartile {
  height: 12px;
  background: color-mix(in srgb, var(--review-self) 24%, transparent);
  border-radius: 3px;
}
.range-key {
  width: 24px;
}
.history-row {
  display: grid;
  grid-template-columns: 145px minmax(120px, 1fr) 165px;
  gap: 28px;
  padding: 12px 0;
  align-items: center;
  border-top: 1px solid var(--review-grid);
}
.metric-name,
.recent-values {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.metric-name strong {
  font-size: 13px;
  font-weight: 500;
}
.metric-name span,
.recent-values > span {
  font-size: 11px;
  color: var(--review-muted);
}
.recent-values {
  text-align: right;
}
.recent-values strong {
  font-size: 13px;
  font-weight: 500;
}
.recent-values strong span {
  color: var(--review-muted);
  padding: 0 4px;
}
.plot-values,
.plot-labels {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.plot-values strong,
.no-baseline strong {
  color: var(--review-self);
  font-size: 17px;
  font-weight: 600;
}
.plot-values span {
  font-size: 12px;
  color: var(--review-muted);
}
.range-track {
  height: 4px;
  margin: 12px 5px 10px;
  background: var(--review-grid);
  position: relative;
}
.quartile,
.median-marker,
.current-marker {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
}
.median-marker,
.current-marker {
  transform: translate(-50%, -50%);
}
.current-marker {
  outline: 3px solid var(--review-surface);
}
.median-marker {
  height: 18px;
}
.plot-labels {
  font-size: 10px;
  color: var(--review-muted);
}
.no-baseline {
  display: flex;
  align-items: center;
  gap: 20px;
}
.no-baseline span {
  color: var(--review-muted);
  font-size: 12px;
}
@media (max-width: 1050px) {
  .history-row {
    grid-template-columns: 125px minmax(120px, 1fr);
    gap: 18px;
  }
  .recent-values {
    grid-column: 2;
    flex-direction: row;
    justify-content: space-between;
    text-align: left;
  }
}
@media (max-width: 650px) {
  .history-row {
    grid-template-columns: 1fr;
  }
  .recent-values {
    grid-column: 1;
  }
  .metric-name {
    flex-direction: row;
    justify-content: space-between;
  }
}
</style>
