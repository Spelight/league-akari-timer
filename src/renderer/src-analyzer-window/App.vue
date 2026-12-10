<template>
  <div class="analyzer-shell">
    <header class="app-header">
      <div class="brand">
        <NIcon :size="24"><DataTrending24Regular /></NIcon>
        <h1>{{ t('analyzer.title') }}</h1>
      </div>
      <span class="connection" role="status"
        ><span class="status-dot" :class="{ connected: client.isConnected }" />{{
          client.isConnected
            ? t('analyzer.connected', { server: serverName })
            : t('analyzer.offline')
        }}</span
      >
      <NButton quaternary @click="toggleTheme">{{
        t(store.colorTheme === 'dark' ? 'analyzer.light' : 'analyzer.dark')
      }}</NButton>
    </header>
    <div class="workspace">
      <aside class="sidebar">
        <form @submit.prevent="search(false)">
          <label for="player-search">{{ t('analyzer.searchLabel') }}</label>
          <NInput
            id="player-search"
            v-model:value="query"
            :placeholder="t('analyzer.searchPlaceholder')"
            :disabled="busy"
            clearable
          />
          <div class="search-actions">
            <NButton
              type="primary"
              attr-type="submit"
              :loading="busy"
              :disabled="!client.isConnected || !query.trim()"
              >{{ t('analyzer.search') }}</NButton
            ><NButton :disabled="!client.isConnected || busy" @click="search(true)">{{
              t('analyzer.me')
            }}</NButton>
          </div>
          <p class="sidebar-note">
            {{ t(client.isConnected ? 'analyzer.currentRegion' : 'analyzer.connectHint') }}
          </p>
        </form>
        <NAlert v-if="error" type="warning" closable @close="error = ''">{{
          t(`analyzer.errors.${error}`)
        }}</NAlert>
        <div class="saved-heading">
          <h2>{{ t('analyzer.saved') }}</h2>
          <NButton text size="small" :loading="loading" @click="refresh">{{
            t('analyzer.refresh')
          }}</NButton>
        </div>
        <NSpin v-if="loading" size="small" />
        <p v-else-if="!saved.length" class="sidebar-note">{{ t('analyzer.noSaved') }}</p>
        <nav :aria-label="t('analyzer.saved')" class="saved-list">
          <button
            v-for="player in saved"
            :key="player.serverId + player.puuid"
            class="saved-player"
            :class="{
              selected: selected?.serverId === player.serverId && selected?.puuid === player.puuid
            }"
            :aria-current="
              selected?.serverId === player.serverId && selected?.puuid === player.puuid
                ? 'page'
                : undefined
            "
            @click="select(player)"
          >
            <strong>{{ playerName(player) }}</strong
            ><span>{{ player.serverId }} · {{ t('analyzer.games', { count: player.games }) }}</span
            ><small>{{ new Date(player.updatedAt).toLocaleString() }}</small>
          </button>
        </nav>
        <footer class="sidebar-footer">{{ t('analyzer.local') }}<br />{{ store.version }}</footer>
      </aside>
      <main ref="reportArea" class="report-area">
        <template v-if="selected">
          <div class="player-heading">
            <h2>{{ playerName(selected) }}</h2>
            <span>{{ selected.serverId }}</span>
          </div>
          <StrengthPanel
            :key="selected.serverId + selected.puuid"
            :puuid="selected.puuid"
            :server-id="selected.serverId"
            @updated="refresh"
            @preview="preview = $event"
          />
        </template>
        <div v-else class="welcome">
          <NIcon :size="48"><ChartMultiple24Regular /></NIcon>
          <h2>{{ t('analyzer.welcome') }}</h2>
          <p>{{ t('analyzer.welcomeText') }}</p>
          <NButton v-if="saved.length" type="primary" size="large" @click="select(saved[0])">{{
            t('analyzer.openLatest')
          }}</NButton>
          <NButton
            v-else
            type="primary"
            size="large"
            :disabled="!client.isConnected"
            :loading="busy"
            @click="search(true)"
            >{{ t('analyzer.me') }}</NButton
          >
          <p class="welcome-note">{{ t('analyzer.direct') }}</p>
        </div>
      </main>
    </div>
    <MatchDrawer
      v-if="preview && selected"
      :game="preview"
      :puuid="selected.puuid"
      @close="preview = null"
    />
  </div>
</template>
<script setup lang="ts">
import { shallowRef, computed, watch } from 'vue'
import { useTranslation } from 'i18next-vue'
import { NAlert, NButton, NIcon, NInput, NSpin } from 'naive-ui'
import { DataTrending24Regular, ChartMultiple24Regular } from '@vicons/fluent'
import { useInstance } from '@renderer-shared/shards'
import { SetupInAppScopeRenderer } from '@renderer-shared/shards/setup-in-app-scope'
import { AppCommonRenderer } from '@renderer-shared/shards/app-common'
import { useAppCommonStore } from '@renderer-shared/shards/app-common/store'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { useSgpStore } from '@renderer-shared/shards/sgp/store'
import StrengthPanel from '@renderer-shared/components/player-strength/StrengthPanel.vue'
import type { StrengthGame } from '@shared/player-strength/types'
import type { AnalyzerPlayer } from '@shared/player-strength/workspace'
import MatchDrawer from './MatchDrawer.vue'
import { useWorkspace } from './use-workspace'

useInstance(SetupInAppScopeRenderer).runSetupFns()
const { t } = useTranslation(),
  client = useLeagueClientStore(),
  sgp = useSgpStore(),
  store = useAppCommonStore()
const common = useInstance(AppCommonRenderer)
const { selected, saved, query, busy, error, loading, search, select, refresh } = useWorkspace()
const preview = shallowRef<StrengthGame | null>(null)
const reportArea = shallowRef<HTMLElement | null>(null)
watch(
  () => (selected.value ? `${selected.value.serverId}:${selected.value.puuid}` : ''),
  () => {
    preview.value = null
    reportArea.value?.scrollTo({ top: 0 })
  },
  { flush: 'post' }
)
const serverName = computed(() => sgp.availability.sgpServerId)
const playerName = (player: AnalyzerPlayer) =>
  player.name || t('analyzer.unnamed', { id: player.puuid.slice(-6) })
const toggleTheme = () => common.setTheme(store.colorTheme === 'dark' ? 'light' : 'dark')
</script>
