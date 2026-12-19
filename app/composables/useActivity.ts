import { reactive, ref } from 'vue'
import type { ActivityEvent } from '~/types'
import { activityRepository } from '~/services/repository'

export function useActivity(pageSize = 25) {
  const events = ref<ActivityEvent[]>([])
  const total = ref(0)
  const page = ref(1)
  const loading = ref(false)
  const error = ref('')
  const filters = reactive({ search: '', userId: '', resourceType: '' as ActivityEvent['resourceType'] | '' })

  // A slow earlier request must never overwrite the answer to a newer one
  let latest = 0

  async function fetch() {
    const request = ++latest
    loading.value = true
    error.value = ''

    try {
      const result = await activityRepository.list({ ...filters }, { page: page.value, pageSize })
      if (request !== latest) return
      events.value = result.data
      total.value = result.total
    } catch (err) {
      if (request !== latest) return
      events.value = []
      total.value = 0
      error.value = err instanceof Error ? err.message : 'Failed to load the activity'
    } finally {
      if (request === latest) loading.value = false
    }
  }

  return { events, total, page, pageSize, loading, error, filters, fetch }
}
