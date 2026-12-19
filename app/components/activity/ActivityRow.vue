<script setup lang="ts">
import type { ActivityEvent } from '~/types'
import { activityLink } from '~/utils/activity'
import { formatRelativeTime, getInitials } from '~/utils'

const props = defineProps<{
  event: ActivityEvent
  /** Show the kind of thing it was done to (incident, project, ...) on the right. */
  showType?: boolean
}>()

const link = computed(() => activityLink(props.event))
const who = computed(() => props.event.user?.name ?? 'Someone')
</script>

<template>
  <div class="flex items-start gap-3 px-4 py-3">
    <div class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-[10px] font-semibold text-neutral-600 dark:bg-neutral-200 dark:text-neutral-500">
      {{ getInitials(who) }}
    </div>

    <div class="min-w-0 flex-1">
      <p class="break-words text-[13px] text-neutral-700 dark:text-neutral-600">
        <span class="font-medium text-neutral-900 dark:text-neutral-800">{{ who }}</span>
        {{ event.action }}
        <template v-if="event.resourceLabel">
          <NuxtLink
            v-if="link"
            :to="link"
            class="font-medium text-neutral-900 hover:text-primary-500 dark:text-neutral-800 dark:hover:text-primary-400"
          >
            {{ event.resourceLabel }}
          </NuxtLink>
          <span v-else class="font-medium text-neutral-900 dark:text-neutral-800">{{ event.resourceLabel }}</span>
        </template>
        <span v-if="event.details" class="text-neutral-500"> &middot; {{ event.details }}</span>
      </p>
      <p class="mt-0.5 text-[12px] text-neutral-400">{{ formatRelativeTime(event.createdAt) }}</p>
    </div>

    <span
      v-if="showType"
      class="hidden shrink-0 rounded-md bg-neutral-100 px-2 py-0.5 text-[11px] font-medium capitalize text-neutral-500 sm:inline dark:bg-neutral-200 dark:text-neutral-500"
    >
      {{ event.resourceType }}
    </span>
  </div>
</template>
