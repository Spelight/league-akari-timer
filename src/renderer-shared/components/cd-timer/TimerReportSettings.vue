<template>
  <NCheckboxGroup
    :value="ctws.settings.reportKinds"
    :title="t('cdTimer.window.reportHelp')"
    @update:value="(values) => wm.cdTimerWindow.setReportKinds(values as TimerReportKind[])"
  >
    <div class="flex flex-wrap gap-x-2 gap-y-1">
      <NCheckbox v-for="kind in kinds" :key="kind" :value="kind" size="small">
        {{ t(`cdTimer.window.reportOptions.${kind}`) }}
      </NCheckbox>
    </div>
  </NCheckboxGroup>
</template>
<script setup lang="ts">
import { useInstance } from '@renderer-shared/shards'
import { WindowManagerRenderer } from '@renderer-shared/shards/window-manager'
import { useCdTimerWindowStore } from '@renderer-shared/shards/window-manager/store'
import type { TimerReportKind } from '@shared/cd-timer'
import { useTranslation } from 'i18next-vue'
import { NCheckbox, NCheckboxGroup } from 'naive-ui'

const kinds: TimerReportKind[] = ['flash', 'summoner']
const { t } = useTranslation()
const ctws = useCdTimerWindowStore()
const wm = useInstance(WindowManagerRenderer)
</script>
