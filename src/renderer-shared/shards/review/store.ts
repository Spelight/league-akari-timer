import { defineStore } from 'pinia'
import { shallowReactive } from 'vue'

export const useReviewStore = defineStore('shard:review-renderer', () => {
  const settings = shallowReactive({
    enabled: true,
    bookmarkEnabled: true,
    bookmarkShortcut: 'Control+Alt+M' as string | null,
    cacheLimitMb: 2048
  })
  return { settings }
})
