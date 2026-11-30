<template>
  <article class="report-passage">
    <h3>{{ passage.title }}</h3>
    <p v-for="(paragraph, index) in passage.paragraphs" :key="index" class="narrative-prose">
      <template
        v-for="(part, partIndex) in paragraph.split(/(\d[\d,.]*(?::\d{2})?%?)/g)"
        :key="partIndex"
      >
        <strong v-if="partIndex % 2">{{ part }}</strong
        ><template v-else>{{ part }}</template>
      </template>
    </p>
    <p v-if="passage.suggestion" class="narrative-advice">
      <strong>{{ t('review.narrative.suggestion') }}</strong
      >{{ passage.suggestion }}
    </p>
    <NCollapse
      v-if="passage.evidence.length || passage.eventIds.length || passage.limitation"
      class="passage-evidence"
    >
      <NCollapseItem :name="passage.id" :title="t('review.narrative.evidence')">
        <dl v-if="passage.evidence.length" class="evidence-values">
          <div v-for="(item, index) in passage.evidence" :key="index">
            <dt>{{ item.label }}</dt>
            <dd>{{ item.value }}</dd>
          </div>
        </dl>
        <p v-if="passage.limitation" class="evidence-note">{{ passage.limitation }}</p>
        <slot />
      </NCollapseItem>
    </NCollapse>
  </article>
</template>

<script setup lang="ts">
import { NCollapse, NCollapseItem } from 'naive-ui'
import { useTranslation } from 'i18next-vue'
import type { ReviewParagraph } from '@shared/review/types'
defineProps<{ passage: ReviewParagraph }>()
const { t } = useTranslation()
</script>

<style scoped>
.report-passage {
  min-width: 0;
}
h3 {
  margin: 0 0 16px;
  font-size: 19px;
  font-weight: 600;
  line-height: 1.5;
  text-wrap: pretty;
}
.narrative-prose {
  margin: 10px 0;
  max-width: 76ch;
  font-size: 14px;
  line-height: 1.95;
  color: var(--review-muted);
  overflow-wrap: anywhere;
}
.narrative-prose strong {
  color: var(--la-color-text-primary);
  font-weight: 600;
}
.narrative-advice {
  margin: 18px 0 0;
  padding: 14px 18px;
  background: color-mix(in srgb, var(--review-self) 7%, transparent);
  border-radius: 8px;
  font-size: 13px;
  line-height: 1.85;
}
.narrative-advice strong {
  color: var(--review-self);
  display: block;
  font-size: 12px;
  margin-bottom: 4px;
}
.passage-evidence {
  margin-top: 16px;
  font-size: 12px;
}
.evidence-values {
  display: flex;
  flex-wrap: wrap;
  gap: 16px 28px;
  margin: 0 0 8px;
}
.evidence-values div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
dt,
.evidence-note {
  color: var(--review-muted);
}
dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
}
.evidence-note {
  margin: 6px 0;
  font-size: 12px;
  line-height: 1.7;
}
</style>
