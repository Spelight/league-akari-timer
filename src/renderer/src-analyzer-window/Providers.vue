<template>
  <NConfigProvider
    :theme="getNaiveUiTheme(store.colorTheme)"
    :theme-overrides="getNaiveUiThemeOverrides(store.themeId, true)"
    :locale="locale.locale"
    :date-locale="locale.dateLocale"
  >
    <NMessageProvider
      ><NDialogProvider
        ><AkariResourceProvider :value="resources"><App /></AkariResourceProvider></NDialogProvider
    ></NMessageProvider>
  </NConfigProvider>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import {
  AkariResourceProvider,
  createAkariResourceProvider
} from '@renderer-shared/providers/akari-resource'
import { NConfigProvider, NMessageProvider, NDialogProvider } from 'naive-ui'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import { useColorThemeAttr } from '@renderer-shared/composables/useColorThemeAttr'
import {
  getNaiveUiTheme,
  getNaiveUiThemeOverrides,
  getNaiveUiLocale
} from '@renderer-shared/theme/naive-ui'
import App from './App.vue'
const store = useAppCommonStore()
const resources = createAkariResourceProvider()
const locale = computed(() => getNaiveUiLocale(store.settings.locale))
useColorThemeAttr(
  () => store.colorTheme,
  () => store.themeId
)
</script>
