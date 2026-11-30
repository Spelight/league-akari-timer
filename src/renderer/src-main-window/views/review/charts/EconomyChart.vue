<template>
  <div class="economy-chart">
    <div class="chart-readout">
      <div>
        <span>{{ t('review.charts.goldDifference') }}</span
        ><strong :class="{ negative: (activePoint?.gold ?? 0) < 0 }"
          >{{ signed(activePoint?.gold ?? null) }}<small>G</small></strong
        >
      </div>
      <div class="sample-time">
        <strong>{{ activePoint ? clock(activePoint.time) : '—' }}</strong
        ><span>{{ t('review.charts.recordedTime') }}</span>
      </div>
    </div>
    <div class="chart-legend">
      <span class="self"><i />{{ t('review.charts.teamAhead') }}</span
      ><span class="enemy"><i />{{ t('review.charts.teamBehind') }}</span
      ><span class="interaction-help">{{ t('review.charts.chartInteraction') }}</span>
    </div>
    <svg
      ref="svg"
      viewBox="0 0 880 330"
      class="gold-chart"
      role="group"
      :aria-label="t('review.economyCurve')"
      @mousemove="preview"
      @mouseleave="hoverTime = null"
      @click="selectAtPointer"
    >
      <defs>
        <clipPath :id="`${id}-positive`"><rect x="64" y="18" width="792" height="102" /></clipPath>
        <clipPath :id="`${id}-negative`"><rect x="64" y="120" width="792" height="102" /></clipPath>
        <linearGradient :id="`${id}-self`" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="var(--review-self)" stop-opacity=".24" />
          <stop offset="1" stop-color="var(--review-self)" stop-opacity=".03" />
        </linearGradient>
        <linearGradient :id="`${id}-enemy`" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="var(--review-enemy)" stop-opacity=".03" />
          <stop offset="1" stop-color="var(--review-enemy)" stop-opacity=".24" />
        </linearGradient>
      </defs>
      <g v-for="tick in [-extent, -extent / 2, 0, extent / 2, extent]" :key="tick">
        <line
          x1="64"
          :y1="y(tick)"
          x2="856"
          :y2="y(tick)"
          :class="tick === 0 ? 'zero-line' : 'grid-line'"
        />
        <text x="52" :y="y(tick) + 4" text-anchor="end" class="axis-text">{{ signed(tick) }}</text>
      </g>
      <g v-for="tick in timeTicks" :key="tick">
        <line :x1="x(tick)" y1="18" :x2="x(tick)" y2="222" class="grid-line vertical" />
        <text :x="x(tick)" y="244" text-anchor="middle" class="axis-text">{{ clock(tick) }}</text>
      </g>
      <path :d="area" :fill="`url(#${id}-self)`" :clip-path="`url(#${id}-positive)`" />
      <path :d="area" :fill="`url(#${id}-enemy)`" :clip-path="`url(#${id}-negative)`" />
      <path :d="line" class="gold-line self-line" :clip-path="`url(#${id}-positive)`" />
      <path :d="line" class="gold-line enemy-line" :clip-path="`url(#${id}-negative)`" />
      <text x="52" y="274" text-anchor="end" class="axis-text">{{ t('review.charts.kills') }}</text>
      <text x="52" y="299" text-anchor="end" class="axis-text">
        {{ t('review.charts.objectives') }}
      </text>
      <line x1="64" y1="270" x2="856" y2="270" class="grid-line" />
      <line x1="64" y1="295" x2="856" y2="295" class="grid-line" />
      <g
        v-for="cluster in eventMarkers"
        :key="cluster.key"
        class="event-marker"
        tabindex="0"
        role="button"
        :aria-label="cluster.label"
        @click.stop="emit('update:modelValue', cluster.time)"
        @keydown.enter.prevent="emit('update:modelValue', cluster.time)"
        @keydown.space.prevent="emit('update:modelValue', cluster.time)"
      >
        <title>{{ cluster.label }}</title>
        <rect
          :x="x(cluster.time) - 10"
          :y="cluster.y - 10"
          width="20"
          height="20"
          fill="transparent"
        />
        <path
          v-if="cluster.objective"
          :d="`M ${x(cluster.time)} ${cluster.y - 5} l 5 5 -5 5 -5 -5 Z`"
          class="objective-dot"
        />
        <circle v-else :cx="x(cluster.time)" :cy="cluster.y" r="3.5" class="kill-dot" />
        <text
          v-if="cluster.count > 1"
          :x="x(cluster.time) + 6"
          :y="cluster.y - 5"
          class="cluster-count"
        >
          {{ cluster.count }}
        </text>
      </g>
      <g v-if="activePoint" class="cursor" pointer-events="none">
        <line
          :x1="x(activePoint.time)"
          y1="18"
          :x2="x(activePoint.time)"
          y2="310"
          class="cursor-line"
        />
        <circle
          :cx="x(activePoint.time)"
          :cy="y(activePoint.gold)"
          r="5"
          :fill="activePoint.gold >= 0 ? 'var(--review-self)' : 'var(--review-enemy)'"
          class="active-dot"
        />
      </g>
    </svg>
    <NSlider
      :value="modelValue"
      :min="first"
      :max="last"
      :step="1000"
      :format-tooltip="clock"
      :aria-label="t('review.timelineTime')"
      @update:value="emit('update:modelValue', $event)"
    />
    <div class="timeline-caption">
      <span>{{ t('review.selectedTime', { time: clock(modelValue) }) }}</span
      ><span>{{ t('review.charts.samplingNote') }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useTranslation } from 'i18next-vue'
import { NSlider } from 'naive-ui'
import type { ReviewEvent } from '@shared/review/types'
import { symmetricGoldExtent } from './model'
const props = defineProps<{
  points: { time: number; gold: number }[]
  events: ReviewEvent[]
  modelValue: number
}>()
const emit = defineEmits<{ 'update:modelValue': [time: number] }>()
const { t, i18next } = useTranslation()
const id = useId().replace(/:/g, '')
const svg = ref<SVGSVGElement>()
const hoverTime = ref<number | null>(null)
const first = computed(() => props.points[0]?.time ?? 0)
const last = computed(() => props.points.at(-1)?.time ?? 1)
const extent = computed(() => symmetricGoldExtent(props.points.map((p) => p.gold)))
const x = (time: number) =>
  64 + ((time - first.value) / Math.max(1, last.value - first.value)) * 792
const y = (gold: number) => 120 - (gold / extent.value) * 102
const line = computed(() =>
  props.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(p.time)} ${y(p.gold)}`).join(' ')
)
const area = computed(() => `${line.value} L ${x(last.value)} 120 L ${x(first.value)} 120 Z`)
const timeTicks = computed(() =>
  Array.from({ length: 6 }, (_, i) => first.value + ((last.value - first.value) * i) / 5)
)
const activePoint = computed(
  () =>
    props.points.filter((p) => p.time <= (hoverTime.value ?? props.modelValue)).at(-1) ??
    props.points[0]
)
const clock = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`
const signed = (n: number | null) =>
  n === null
    ? '—'
    : new Intl.NumberFormat(i18next.language, {
        maximumFractionDigits: 0,
        signDisplay: 'exceptZero'
      }).format(n)
const pointerTime = (event: MouseEvent) => {
  if (!svg.value) return props.modelValue
  const matrix = svg.value.getScreenCTM()
  if (!matrix) return props.modelValue
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
  return Math.round(
    first.value + Math.max(0, Math.min(1, (point.x - 64) / 792)) * (last.value - first.value)
  )
}
const preview = (event: MouseEvent) => {
  hoverTime.value = pointerTime(event)
}
const selectAtPointer = (event: MouseEvent) => {
  emit('update:modelValue', pointerTime(event))
}
const eventMarkers = computed(() => {
  const groups = new Map<
    string,
    {
      key: string
      time: number
      y: number
      objective: boolean
      count: number
      names: string[]
      label: string
    }
  >()
  for (const event of props.events) {
    if (event.timestamp < first.value || event.timestamp > last.value) continue
    const objective = event.type !== 'CHAMPION_KILL'
    const bucket = Math.floor((x(event.timestamp) - 64) / 20)
    const key = `${objective}-${bucket}`
    const name = `${clock(event.timestamp)} · ${t(`review.eventNames.${event.name || event.type}`, { defaultValue: event.name || event.type })}`
    const prior = groups.get(key)
    if (prior) {
      prior.count++
      prior.names.push(name)
      prior.label = prior.names.join(' / ')
    } else
      groups.set(key, {
        key,
        time: event.timestamp,
        y: objective ? 295 : 270,
        objective,
        count: 1,
        names: [name],
        label: name
      })
  }
  return [...groups.values()]
})
</script>

<style scoped>
.chart-readout {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  margin-bottom: 20px;
}
.chart-readout > div {
  display: flex;
  align-items: baseline;
  gap: 16px;
}
.chart-readout span {
  color: var(--review-muted);
  font-size: 12px;
}
.chart-readout strong {
  font-size: 28px;
  font-weight: 600;
  color: var(--review-self);
}
.chart-readout strong.negative {
  color: var(--review-enemy);
}
.chart-readout small {
  font-size: 13px;
  font-weight: 400;
  margin-left: 6px;
  color: var(--review-muted);
}
.chart-readout .sample-time {
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}
.sample-time strong {
  font-size: 18px;
  color: var(--la-color-text-primary);
}
.chart-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  font-size: 12px;
  margin-bottom: 14px;
}
.chart-legend span {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.chart-legend i {
  width: 16px;
  height: 2px;
  background: currentColor;
}
.self {
  color: var(--review-self);
}
.enemy {
  color: var(--review-enemy);
}
.interaction-help {
  margin-left: auto;
  color: var(--review-muted);
}
.gold-chart {
  display: block;
  width: 100%;
  overflow: visible;
  cursor: crosshair;
}
.grid-line {
  stroke: var(--review-grid);
  stroke-width: 1;
}
.vertical {
  stroke-dasharray: 3 6;
}
.zero-line {
  stroke: var(--review-muted);
  stroke-opacity: 0.65;
}
.axis-text {
  fill: var(--review-muted);
  font: 11px inherit;
  font-family: inherit;
  font-size: 11px;
}
.gold-line {
  fill: none;
  stroke-width: 2.5;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.self-line {
  stroke: var(--review-self);
}
.enemy-line {
  stroke: var(--review-enemy);
}
.cursor-line {
  stroke: var(--review-muted);
  stroke-width: 1;
  stroke-dasharray: 4 4;
}
.active-dot {
  stroke: var(--review-surface);
  stroke-width: 2;
}
.kill-dot {
  fill: var(--review-muted);
}
.objective-dot {
  fill: var(--review-objective);
}
.cluster-count {
  fill: var(--review-muted);
  font-size: 9px;
}
.event-marker {
  cursor: pointer;
  outline: none;
}
.event-marker:focus-visible > rect {
  stroke: var(--review-self);
  stroke-width: 2;
}
.event-marker:hover > rect {
  fill: var(--review-grid);
}
.timeline-caption {
  display: flex;
  justify-content: space-between;
  gap: 20px;
  color: var(--review-muted);
  font-size: 11px;
  line-height: 1.6;
  margin-top: 10px;
}
@media (max-width: 700px) {
  .chart-readout > div {
    flex-direction: column;
    gap: 4px;
  }
  .interaction-help {
    display: none !important;
  }
  .timeline-caption {
    flex-direction: column;
    gap: 4px;
  }
}
</style>
