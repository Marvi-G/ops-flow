import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { User, Organization, Notification } from '~/types'
import { api, ApiError } from '~/services/api'
import { notificationRepository } from '~/services/repository'
import { mapSession, type ApiMe, type ApiOrganization } from '~/services/mappers'

// Components read user/organization without null checks. The auth middleware keeps
// protected pages from rendering until fetchMe() has filled these in.
const emptyUser = (): User => ({ id: '', name: '', email: '', role: 'viewer', organizationId: '' })
const emptyOrganization = (): Organization => ({
  id: '', name: '', slug: '', plan: 'free', memberCount: 0, createdAt: ''
})

export const useSessionStore = defineStore('session', () => {
  const user = ref<User>(emptyUser())
  const organization = ref<Organization>(emptyOrganization())
  const allOrganizations = ref<Organization[]>([])
  const notificationsList = ref<Notification[]>([])
  // Comes from the server: it also counts unread ones older than the list shows
  const unreadCount = ref(0)

  const isAuthenticated = ref(false)
  // True once fetchMe() has run, so the middleware only checks the session once per load
  const initialized = ref(false)

  function reset() {
    notificationsList.value = []
    unreadCount.value = 0
    user.value = emptyUser()
    organization.value = emptyOrganization()
    allOrganizations.value = []
    isAuthenticated.value = false
  }

  /** Loads the current session from the API. Returns false when not signed in. */
  async function fetchMe(): Promise<boolean> {
    try {
      const me = await api.get<ApiMe>('/auth/me')
      // Plan and member counts for the organization switcher. Fetched only once the
      // session is known to be valid, and the session still works if this fails.
      const organizations = await api.get<ApiOrganization[]>('/organizations').catch(() => [])
      const session = mapSession(me, organizations)
      user.value = session.user
      organization.value = session.organization
      allOrganizations.value = session.allOrganizations
      isAuthenticated.value = true
      return true
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        reset()
        return false
      }
      throw err
    } finally {
      initialized.value = true
    }
  }

  async function expireSession() {
    reset()
    const route = useRoute()
    if (route.path !== '/login') {
      await navigateTo({ path: '/login', query: { redirect: route.fullPath } })
    }
  }

  async function login(email: string, password: string) {
    await api.post('/auth/login', { email, password })
    await fetchMe()
  }

  async function logout() {
    try {
      await api.post('/auth/logout')
    } finally {
      reset()
      await navigateTo('/login')
    }
  }

  async function switchOrganization(orgId: string) {
    await api.post('/auth/switch-organization', { organizationId: orgId })
    await fetchMe()
    // The other organization has its own notifications
    await fetchNotifications()
  }

  function setUserName(name: string) {
    user.value = { ...user.value, name }
  }

  /** Replaces the current organization after it was edited, in the switcher list too. */
  function setOrganization(updated: Organization) {
    organization.value = updated
    allOrganizations.value = allOrganizations.value.map(o => o.id === updated.id ? updated : o)
  }

  // The bell is a side feature: if any of these fail, the page carries on as it was
  async function fetchNotifications() {
    try {
      const { items, unreadCount: unread } = await notificationRepository.list()
      notificationsList.value = items
      unreadCount.value = unread
    } catch {
      // Keep what is already shown
    }
  }

  async function markRead(id: string) {
    const notification = notificationsList.value.find(n => n.id === id)
    if (!notification || notification.read) return
    try {
      await notificationRepository.markRead(id)
      notification.read = true
      unreadCount.value = Math.max(0, unreadCount.value - 1)
    } catch {
      // It stays unread and can be clicked again
    }
  }

  async function markAllRead() {
    try {
      await notificationRepository.markAllRead()
      notificationsList.value.forEach(n => { n.read = true })
      unreadCount.value = 0
    } catch {
      // Nothing changes, so the button stays available
    }
  }

  return {
    user,
    organization,
    allOrganizations,
    notificationsList,
    isAuthenticated,
    initialized,
    unreadCount,
    fetchMe,
    expireSession,
    login,
    logout,
    switchOrganization,
    setOrganization,
    setUserName,
    fetchNotifications,
    markRead,
    markAllRead
  }
})
