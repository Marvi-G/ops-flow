import type { ActivityEvent } from '~/types'

const PAGES: Partial<Record<ActivityEvent['resourceType'], string>> = {
  incident: 'incidents',
  project: 'projects',
  service: 'services',
  team: 'teams'
}

/**
 * Where an entry's subject lives in the app, or undefined when there is no page for it:
 * users and organizations have none, and a deleted record is gone.
 */
export function activityLink(event: Pick<ActivityEvent, 'resourceType' | 'resourceId' | 'action'>): string | undefined {
  const section = PAGES[event.resourceType]
  if (!section || event.action === 'deleted') return undefined
  return `/${section}/${event.resourceId}`
}
