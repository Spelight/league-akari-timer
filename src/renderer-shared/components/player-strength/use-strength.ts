import { useInstance } from '@renderer-shared/shards'
import { AkariIpcRenderer } from '@renderer-shared/shards/ipc'
import {
  STRENGTH_NAMESPACE,
  type StrengthProgress,
  type StrengthReport,
  type StrengthRequest
} from '@shared/player-strength/types'
import { onScopeDispose, ref, shallowRef, watch } from 'vue'

export function useStrength(identity: () => { serverId: string; puuid: string }) {
  const ipc = useInstance(AkariIpcRenderer)
  const report = shallowRef<StrengthReport | null>(null),
    progress = shallowRef<StrengthProgress | null>(null)
  const busy = ref(false),
    error = ref(''),
    cached = ref(false)
  let id: string | null = null,
    revision = 0
  const cancel = () => {
    revision++
    if (id) void ipc.call(STRENGTH_NAMESPACE, 'cancel', id).catch(() => {})
    id = null
    busy.value = false
    progress.value = null
  }
  const invalidate = () => {
    cancel()
    report.value = null
    error.value = ''
    cached.value = false
  }
  ipc.onEventVue(STRENGTH_NAMESPACE, 'progress', (value: StrengthProgress) => {
    if (value.jobId === id) progress.value = value
  })
  watch(
    identity,
    async (value) => {
      invalidate()
      const version = revision
      try {
        const saved = await ipc.call<StrengthReport | null>(
          STRENGTH_NAMESPACE,
          'latest',
          value.serverId,
          value.puuid
        )
        if (version === revision) {
          report.value = saved
          cached.value = !!saved
        }
      } catch {
        /* A missing cache must never prevent an online analysis. */
      }
    },
    { immediate: true }
  )
  const analyze = async (request: StrengthRequest) => {
    invalidate()
    busy.value = true
    id = crypto.randomUUID()
    const version = revision
    try {
      const result = await ipc.call<StrengthReport>(STRENGTH_NAMESPACE, 'analyze', id, request)
      if (version === revision) report.value = result
    } catch (e) {
      if (version === revision) {
        const message = e instanceof Error ? e.message : ''
        error.value =
          ['clientDisconnected', 'crossRegionUnavailable', 'cacheClearing', 'cancelled'].find(
            (code) => message.includes(code)
          ) ?? 'failed'
      }
    } finally {
      if (version === revision) {
        busy.value = false
        id = null
        progress.value = null
      }
    }
  }
  const clear = async () => {
    invalidate()
    await ipc.call(STRENGTH_NAMESPACE, 'clearCache')
  }
  onScopeDispose(cancel)
  return { report, progress, busy, error, cached, analyze, cancel, invalidate, clear }
}
