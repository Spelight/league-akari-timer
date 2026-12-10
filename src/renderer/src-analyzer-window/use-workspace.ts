import { useInstance } from '@renderer-shared/shards'
import { AkariIpcRenderer } from '@renderer-shared/shards/ipc'
import { useLeagueClientStore } from '@renderer-shared/shards/league-client/store'
import { useSgpStore } from '@renderer-shared/shards/sgp/store'
import { ANALYZER_NAMESPACE, type AnalyzerPlayer } from '@shared/player-strength/workspace'
import { ref, shallowRef, watch, onScopeDispose } from 'vue'

export function useWorkspace() {
  const ipc = useInstance(AkariIpcRenderer),
    client = useLeagueClientStore(),
    sgp = useSgpStore()
  const selected = shallowRef<AnalyzerPlayer | null>(null),
    saved = shallowRef<AnalyzerPlayer[]>([])
  const query = ref(''),
    busy = ref(false),
    error = ref(''),
    loading = ref(true)
  let revision = 0,
    listRevision = 0
  const invalidate = () => {
    revision++
    busy.value = false
    void ipc.call(ANALYZER_NAMESPACE, 'cancel').catch(() => {})
  }
  const refresh = async () => {
    const version = ++listRevision
    try {
      const list = await ipc.call<AnalyzerPlayer[]>(ANALYZER_NAMESPACE, 'list')
      if (version === listRevision) saved.value = list
    } catch {
      if (version === listRevision) error.value = 'cacheFailed'
    } finally {
      if (version === listRevision) loading.value = false
    }
  }
  const search = async (self = false) => {
    invalidate()
    const version = revision
    error.value = ''
    busy.value = true
    try {
      const player = await ipc.call<AnalyzerPlayer>(
        ANALYZER_NAMESPACE,
        'query',
        self ? '' : query.value
      )
      if (revision === version) {
        selected.value = player
        await refresh()
      }
    } catch (e) {
      if (revision === version)
        error.value =
          ['invalidName', 'clientDisconnected', 'notFound'].find((code) =>
            String(e).includes(code)
          ) || 'queryFailed'
    } finally {
      if (revision === version) busy.value = false
    }
  }
  const select = (player: AnalyzerPlayer) => {
    invalidate()
    error.value = ''
    selected.value = player
  }
  watch(
    () => [client.connectionState, client.summoner.me?.puuid, sgp.availability.sgpServerId],
    invalidate
  )
  onScopeDispose(() => {
    invalidate()
    listRevision++
  })
  void refresh()
  return { selected, saved, query, busy, error, loading, search, select, refresh }
}
