<script setup lang="ts">
import { useActivity } from '~/composables/useActivity'
import { userRepository } from '~/services/repository'
import type { User } from '~/types'

definePageMeta({ layout: 'default' })

const { events, total, page, pageSize, loading, error, filters, fetch: fetchActivity } = useActivity()

const people = ref<User[]>([])
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const hasFilters = computed(() => !!(filters.search || filters.userId || filters.resourceType))

// Typing searches after a short pause; the dropdowns search straight away
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(() => filters.search, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(applyFilters, 300)
})
watch(() => [filters.userId, filters.resourceType], applyFilters)
onBeforeUnmount(() => clearTimeout(searchTimer))

function applyFilters() {
  // Page 1 of the new result, not wherever the old one was. If the page number
  // changes, its own watcher does the loading; otherwise load here.
  if (page.value !== 1) {
    page.value = 1
  } else {
    fetchActivity()
  }
}

watch(page, () => fetchActivity())

function reset() {
  filters.search = ''
  filters.userId = ''
  filters.resourceType = ''
}

onMounted(async () => {
  fetchActivity()
  try {
    people.value = await userRepository.list()
  } catch {
    // The filter by person is a convenience; the page works without it
  }
})
</script>

<template>
  <div>
    <SharedPageHeader title="Activity" description="Audit log of all organization activity" />

    <!-- Filters -->
    <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
      <div class="relative max-w-xs flex-1">
        <UIcon name="i-lucide-search" class="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
        <input
          v-model="filters.search"
          type="text"
          placeholder="Search activity..."
          class="h-8 w-full rounded-md border border-neutral-200 bg-white pl-8 pr-3 text-[13px] text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-neutral-300 dark:bg-neutral-100 dark:text-neutral-800"
        >
      </div>
      <select
        v-model="filters.userId"
        aria-label="Filter by person"
        class="h-8 rounded-md border border-neutral-200 bg-white px-2.5 text-[13px] text-neutral-700 dark:border-neutral-300 dark:bg-neutral-100 dark:text-neutral-600"
      >
        <option value="">All users</option>
        <option v-for="user in people" :key="user.id" :value="user.id">{{ user.name }}</option>
      </select>
      <select
        v-model="filters.resourceType"
        aria-label="Filter by type"
        class="h-8 rounded-md border border-neutral-200 bg-white px-2.5 text-[13px] text-neutral-700 dark:border-neutral-300 dark:bg-neutral-100 dark:text-neutral-600"
      >
        <option value="">All resources</option>
        <option value="incident">Incidents</option>
        <option value="project">Projects</option>
        <option value="service">Services</option>
        <option value="team">Teams</option>
        <option value="user">People</option>
        <option value="organization">Organization</option>
      </select>
    </div>

    <div v-if="loading && !events.length">
      <SharedLoadingSkeleton :rows="8" :columns="3" />
    </div>

    <div v-else-if="error" class="rounded-md bg-danger-50 p-3 text-[13px] text-danger-500 dark:bg-danger-50/20">
      {{ error }}
    </div>

    <div v-else-if="events.length === 0" class="rounded-lg border border-neutral-200 bg-white dark:border-neutral-300 dark:bg-neutral-100">
      <SharedEmptyState
        icon="i-lucide-activity"
        :title="hasFilters ? 'No activity found' : 'No activity yet'"
        :description="hasFilters ? 'Try adjusting your filters.' : 'Changes to incidents, projects, services, teams and members will show up here.'"
      >
        <template #actions>
          <button
            v-if="hasFilters"
            class="rounded-md bg-primary-500 px-3 py-1.5 text-[13px] font-medium text-white hover:bg-primary-600"
            @click="reset"
          >
            Clear filters
          </button>
        </template>
      </SharedEmptyState>
    </div>

    <div v-else :class="['rounded-lg border border-neutral-200 bg-white transition-opacity dark:border-neutral-300 dark:bg-neutral-100', loading ? 'opacity-60' : '']">
      <div class="divide-y divide-neutral-200 dark:divide-neutral-300">
        <ActivityRow v-for="event in events" :key="event.id" :event="event" show-type />
      </div>

      <div class="flex flex-col items-center gap-2 border-t border-neutral-200 px-4 py-3 sm:flex-row sm:justify-between dark:border-neutral-300">
        <p class="text-[12px] text-neutral-500">{{ total }} {{ total === 1 ? 'entry' : 'entries' }}</p>
        <div class="flex items-center gap-1">
          <button
            class="rounded-md px-2.5 py-1 text-[12px] font-medium text-neutral-500 hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-200"
            :disabled="page <= 1 || loading"
            @click="page--"
          >
            Previous
          </button>
          <span class="px-2 text-[12px] text-neutral-500">Page {{ page }} of {{ totalPages }}</span>
          <button
            class="rounded-md px-2.5 py-1 text-[12px] font-medium text-neutral-500 hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-neutral-200"
            :disabled="page >= totalPages || loading"
            @click="page++"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
