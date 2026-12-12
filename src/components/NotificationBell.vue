<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { Bell, ClipboardCheck, FileCheck, BookOpen, Trash2, CheckCheck, RefreshCw, AlertTriangle, Megaphone } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { useAuth } from '../composables/useAuth'
import { useTheme } from '../composables/useTheme'
import { useToast } from '../composables/useToast'
import { isSafeInternalPath } from '../lib/security'
import { isNotificationAllowed, playNotificationChime } from '../lib/userPreferences'
import BaseModal from './BaseModal.vue'

const { profile } = useAuth()
const { notifPrefs } = useTheme()
const { toast } = useToast()
const router = useRouter()

const rootRef = ref(null)
const notifications = ref([])
const isOpen = ref(false)
const loading = ref(true)
const loadError = ref('')

const PAGE_SIZE = 20
const hasMore = ref(true)
const loadingMore = ref(false)
const markingAll = ref(false)

const notificationsEnabled = computed(() => profile.value?.notifications_enabled !== false)

const visibleNotifications = computed(() => {
  const role = profile.value?.role || 'student'
  const prefs = notifPrefs.value
  return notifications.value.filter((n) =>
    isNotificationAllowed(n, role, prefs, notificationsEnabled.value)
  )
})

const unreadCount = computed(() => visibleNotifications.value.filter((n) => !n.is_read).length)
let channel = null

function subscribeToNotifications() {
  const userId = profile.value?.id
  if (!userId) return

  if (channel) {
    supabase.removeChannel(channel)
    channel = null
  }

  const channelName = `notifications-${userId}-${crypto.randomUUID()}`

  channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        const incoming = payload.new
        if (!incoming?.id) return
        if (notifications.value.some((n) => n.id === incoming.id)) return
        // Prepend without truncating previously paginated items
        notifications.value = [incoming, ...notifications.value]

        const role = profile.value?.role || 'student'
        if (
          notifPrefs.value?.sound &&
          isNotificationAllowed(incoming, role, notifPrefs.value, notificationsEnabled.value)
        ) {
          playNotificationChime()
        }
      }
    )
    .subscribe()
}

async function loadNotifications() {
  const userId = profile.value?.id
  if (!userId) {
    loading.value = false
    return
  }

  loading.value = true
  loadError.value = ''

  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(0, PAGE_SIZE - 1)

    if (error) {
      console.error('loadNotifications error:', error)
      loadError.value = 'โหลดการแจ้งเตือนไม่สำเร็จ'
      return
    }

    notifications.value = data ?? []
    hasMore.value = (data?.length ?? 0) === PAGE_SIZE
  } catch (err) {
    console.error('loadNotifications error:', err)
    loadError.value = 'โหลดการแจ้งเตือนไม่สำเร็จ'
  } finally {
    loading.value = false
  }
}

async function loadMore() {
  const userId = profile.value?.id
  if (!userId || !hasMore.value || loadingMore.value) return

  loadingMore.value = true

  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(notifications.value.length, notifications.value.length + PAGE_SIZE - 1)

    if (error) {
      console.error('loadMore error:', error)
      toast.error('โหลดการแจ้งเตือนเพิ่มเติมไม่สำเร็จ')
      return
    }

    const existingIds = new Set(notifications.value.map((n) => n.id))
    const fresh = (data ?? []).filter((n) => !existingIds.has(n.id))
    notifications.value = [...notifications.value, ...fresh]
    hasMore.value = (data?.length ?? 0) === PAGE_SIZE
  } catch (err) {
    console.error('loadMore error:', err)
    toast.error('โหลดการแจ้งเตือนเพิ่มเติมไม่สำเร็จ')
  } finally {
    loadingMore.value = false
  }
}

async function markAsRead(notification) {
  if (!notification?.id) return

  if (!notification.is_read) {
    notification.is_read = true
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notification.id)
    if (error) {
      console.error('markAsRead error:', error)
      notification.is_read = false
    }
  }
  isOpen.value = false
  if (isSafeInternalPath(notification.link)) router.push(notification.link)
}

async function markAllAsRead() {
  const userId = profile.value?.id
  if (!userId || unreadCount.value === 0 || markingAll.value) return

  markingAll.value = true
  const unreadIds = notifications.value.filter((n) => !n.is_read).map((n) => n.id)
  notifications.value.forEach((n) => {
    n.is_read = true
  })

  try {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false)

    if (error) {
      console.error('markAllAsRead error:', error)
      notifications.value.forEach((n) => {
        if (unreadIds.includes(n.id)) n.is_read = false
      })
      toast.error('ทำเครื่องหมายว่าอ่านแล้วไม่สำเร็จ')
    } else {
      toast.success('อ่านการแจ้งเตือนทั้งหมดแล้ว')
    }
  } catch (err) {
    console.error('markAllAsRead unexpected error:', err)
    notifications.value.forEach((n) => {
      if (unreadIds.includes(n.id)) n.is_read = false
    })
    toast.error('ทำเครื่องหมายว่าอ่านแล้วไม่สำเร็จ')
  } finally {
    markingAll.value = false
  }
}

async function deleteNotification(event, notification) {
  event.stopPropagation()
  if (!notification?.id) return

  const previous = notifications.value
  notifications.value = notifications.value.filter((n) => n.id !== notification.id)

  try {
    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('id', notification.id)

    if (error) {
      console.error('deleteNotification error:', error)
      notifications.value = previous
      toast.error('ลบการแจ้งเตือนไม่สำเร็จ')
    }
  } catch (err) {
    console.error('deleteNotification unexpected error:', err)
    notifications.value = previous
    toast.error('ลบการแจ้งเตือนไม่สำเร็จ')
  }
}

const showDeleteAllModal = ref(false)
const deletingAll = ref(false)
const dontAskAgain = ref(false)
const SKIP_CONFIRM_KEY = 'notif_skip_delete_all_confirm'

function requestDeleteAll() {
  if (localStorage.getItem(SKIP_CONFIRM_KEY) === 'true') {
    performDeleteAll()
    return
  }
  showDeleteAllModal.value = true
}

function cancelDeleteAll() {
  if (deletingAll.value) return
  showDeleteAllModal.value = false
  dontAskAgain.value = false
}

async function confirmDeleteAll() {
  if (dontAskAgain.value) {
    localStorage.setItem(SKIP_CONFIRM_KEY, 'true')
  }
  await performDeleteAll()
  showDeleteAllModal.value = false
  dontAskAgain.value = false
}

async function performDeleteAll() {
  const userId = profile.value?.id
  if (!userId || deletingAll.value) return

  deletingAll.value = true
  const previous = notifications.value
  notifications.value = []

  try {
    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('user_id', userId)

    if (error) {
      console.error('deleteAllNotifications error:', error)
      notifications.value = previous
      toast.error('ลบการแจ้งเตือนทั้งหมดไม่สำเร็จ')
    } else {
      hasMore.value = false
      isOpen.value = false
      toast.success('ลบการแจ้งเตือนทั้งหมดแล้ว')
    }
  } catch (err) {
    console.error('deleteAllNotifications unexpected error:', err)
    notifications.value = previous
    toast.error('ลบการแจ้งเตือนทั้งหมดไม่สำเร็จ')
  } finally {
    deletingAll.value = false
  }
}

function iconFor(type) {
  if (type === 'quiz_focus_alert') return AlertTriangle
  if (type === 'announcement') return Megaphone
  if (type === 'new_submission' || type === 'resubmission') return FileCheck
  if (type === 'graded') return ClipboardCheck
  return BookOpen
}

function formatRelativeTime(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
  if (diffSec < 60) return 'เมื่อสักครู่'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr} ชั่วโมงที่แล้ว`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 7) return `${diffDay} วันที่แล้ว`
  return date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
}

function onDocumentPointerDown(event) {
  if (!isOpen.value || showDeleteAllModal.value) return
  if (rootRef.value && !rootRef.value.contains(event.target)) {
    isOpen.value = false
  }
}

function onDocumentKeydown(event) {
  if (event.key === 'Escape' && isOpen.value && !showDeleteAllModal.value) {
    isOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeydown)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeydown)
  if (channel) supabase.removeChannel(channel)
})

// Single source of truth for loading & realtime subscription
watch(
  () => profile.value?.id,
  (userId) => {
    if (!userId) {
      notifications.value = []
      loading.value = false
      loadError.value = ''
      if (channel) {
        supabase.removeChannel(channel)
        channel = null
      }
      return
    }

    loadNotifications()
    subscribeToNotifications()
  },
  { immediate: true }
)
</script>

<template>
  <div ref="rootRef" class="relative">
    <button
      type="button"
      @click="isOpen = !isOpen"
      :aria-expanded="isOpen"
      aria-haspopup="dialog"
      :aria-label="unreadCount > 0 ? `การแจ้งเตือน ยังไม่อ่าน ${unreadCount} รายการ` : 'การแจ้งเตือน'"
      title="การแจ้งเตือน"
      class="relative w-11 h-11 rounded-xl flex items-center justify-center hover:bg-white/10 transition shrink-0"
    >
      <Bell
        :size="20"
        :stroke-width="2.3"
        class="text-white"
        :class="unreadCount > 0 ? 'motion-safe:animate-bell-ring' : ''"
      />
      <span
        v-if="unreadCount > 0"
        aria-hidden="true"
        class="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-orange border-2 border-dark text-[10px] font-bold text-dark flex items-center justify-center motion-safe:animate-pulse"
      >
        {{ unreadCount > 9 ? '9+' : unreadCount }}
      </span>
    </button>

    <Transition name="slide-down">
      <div
        v-if="isOpen"
        role="dialog"
        aria-label="รายการแจ้งเตือน"
        class="fixed inset-x-3 top-[calc(var(--navbar-height)+8px)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-[50px] sm:w-[360px] max-h-[min(440px,calc(100dvh-var(--navbar-height)-24px))] flex flex-col overflow-hidden bg-white border-3 border-dark rounded-2xl shadow-offset z-40 text-dark"
      >
        <!-- Sticky Header -->
        <div
          class="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b-2 border-dark bg-purple-light/50"
        >
          <div class="flex items-center gap-2 whitespace-nowrap">
            <span class="font-mali font-bold text-[14px] text-dark">การแจ้งเตือน</span>
            <span
              v-if="unreadCount > 0"
              class="px-2 py-0.5 rounded-full bg-orange border border-dark text-[11px] font-bold text-dark"
            >
              {{ unreadCount }} ใหม่
            </span>
          </div>

          <div v-if="notifications.length > 0" class="flex flex-wrap items-center gap-1.5 ml-auto">
            <button
              v-if="unreadCount > 0"
              type="button"
              @click="markAllAsRead"
              :disabled="markingAll"
              class="inline-flex items-center min-h-[40px] gap-1 text-[11.5px] font-semibold text-purple-dark border-2 border-purple-dark/40 bg-white rounded-lg px-2 py-1 hover:bg-purple-light/60 transition disabled:opacity-50"
            >
              <CheckCheck :size="13" :stroke-width="2.5" />
              อ่านทั้งหมด
            </button>
            <button
              type="button"
              @click="requestDeleteAll"
              class="inline-flex items-center min-h-[40px] gap-1 text-[11.5px] font-semibold text-danger-text border-2 border-danger bg-white rounded-lg px-2 py-1 hover:bg-red-50 transition"
            >
              <Trash2 :size="12" :stroke-width="2.5" />
              ลบทั้งหมด
            </button>
          </div>
        </div>

        <!-- Body -->
        <div class="overflow-y-auto overscroll-contain min-h-0 flex-1">
          <div v-if="loading" class="p-6 text-center text-gray text-[13px]">
            กำลังโหลดการแจ้งเตือน...
          </div>

          <div v-else-if="loadError" role="alert" class="p-5 text-center">
            <p class="text-[13px] font-semibold text-danger-text mb-3">{{ loadError }}</p>
            <button
              type="button"
              @click="loadNotifications"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border-2 border-dark bg-white text-[12.5px] font-bold text-dark shadow-offset-xs hover:bg-purple-light transition"
            >
              <RefreshCw :size="13" :stroke-width="2.5" />
              ลองใหม่อีกครั้ง
            </button>
          </div>

          <div v-else-if="!notificationsEnabled" class="p-6 text-center text-gray text-[13px] flex flex-col items-center gap-2">
            <p>คุณปิดการแจ้งเตือนไว้ในหน้าตั้งค่า</p>
            <router-link to="/settings?tab=notifications" @click="isOpen = false"
              class="text-[12px] font-bold text-purple-dark hover:underline">
              เปิดการแจ้งเตือนในตั้งค่า →
            </router-link>
          </div>

          <div v-else-if="visibleNotifications.length === 0" class="p-6 text-center text-gray text-[13px]">
            {{ notifications.length > 0 ? 'ไม่มีการแจ้งเตือนในหมวดที่เปิดไว้' : 'ยังไม่มีการแจ้งเตือน' }}
          </div>

          <ul v-else class="divide-y-2 divide-dashed divide-gray-200">
            <li
              v-for="n in visibleNotifications"
              :key="n.id"
              class="flex items-stretch group transition"
              :class="n.is_read ? 'bg-gray-50 hover:bg-purple-light/40' : 'bg-purple-light/30 hover:bg-purple-light/60'"
            >
              <button
                type="button"
                @click="markAsRead(n)"
                class="flex-1 min-w-0 text-left px-4 py-3 flex items-start gap-3 focus-visible:outline-inset"
              >
                <component
                  :is="iconFor(n.type)"
                  :size="16"
                  :stroke-width="2.5"
                  aria-hidden="true"
                  class="shrink-0 mt-0.5"
                  :class="n.is_read ? 'text-gray-600' : (n.type === 'quiz_focus_alert' ? 'text-danger-text' : 'text-purple-dark')"
                />
                <div class="flex-1 min-w-0 [overflow-wrap:anywhere]">
                  <p
                    class="text-[13px] font-semibold line-clamp-2 leading-snug"
                    :class="n.is_read ? 'text-gray-700' : 'text-dark'"
                  >
                    {{ n.title }}
                  </p>
                  <p
                    v-if="n.body"
                    class="text-[12px] line-clamp-2 mt-0.5 leading-snug"
                    :class="n.is_read ? 'text-gray-600' : 'text-dark/80'"
                  >
                    {{ n.body }}
                  </p>
                  <p v-if="n.created_at" class="text-[11px] text-gray mt-1">
                    {{ formatRelativeTime(n.created_at) }}
                  </p>
                </div>
                <span
                  v-if="!n.is_read"
                  aria-label="ยังไม่อ่าน"
                  class="w-2.5 h-2.5 rounded-full bg-orange border border-dark shrink-0 mt-1.5"
                />
              </button>

              <div class="flex items-center pr-2.5 shrink-0">
                <button
                  type="button"
                  @click="deleteNotification($event, n)"
                  aria-label="ลบการแจ้งเตือนนี้"
                  title="ลบการแจ้งเตือนนี้"
                  class="w-11 h-11 rounded-full border-2 border-danger/80 bg-white flex items-center justify-center text-danger-text hover:bg-danger hover:text-white hover:border-dark transition [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Trash2 :size="14" :stroke-width="2.5" />
                </button>
              </div>
            </li>
          </ul>

          <button
            v-if="hasMore && !loading && !loadError"
            type="button"
            @click="loadMore"
            :disabled="loadingMore"
            class="w-full py-3 text-[13px] text-purple-dark font-bold hover:bg-purple-light/40 border-t-2 border-dashed border-gray-200 transition disabled:opacity-50"
          >
            {{ loadingMore ? 'กำลังโหลด...' : 'โหลดเพิ่มเติม' }}
          </button>
        </div>
      </div>
    </Transition>
  </div>

  <BaseModal
    v-model="showDeleteAllModal"
    title="ลบการแจ้งเตือนทั้งหมด"
    header-bg="bg-red-50"
    max-width="max-w-[380px]"
    :busy="deletingAll"
    @close="cancelDeleteAll"
  >
    <template #icon>
      <div class="w-9 h-9 rounded-xl border-2 border-dark bg-danger/15 flex items-center justify-center shrink-0">
        <Trash2 :size="17" :stroke-width="2.5" class="text-danger-text" />
      </div>
    </template>

    <p class="text-[13.5px] text-dark/80 leading-relaxed mb-4">
      ต้องการลบการแจ้งเตือนทั้งหมดใช่ไหม? การกระทำนี้ไม่สามารถย้อนกลับได้
    </p>

    <label class="flex items-center gap-2.5 cursor-pointer select-none py-1">
      <input
        type="checkbox"
        v-model="dontAskAgain"
        :disabled="deletingAll"
        class="w-4 h-4 accent-danger"
      />
      <span class="text-[13px] text-gray">ไม่ต้องถามฉันอีก</span>
    </label>

    <template #footer>
      <div class="flex gap-3">
        <button
          data-autofocus
          type="button"
          @click="cancelDeleteAll"
          :disabled="deletingAll"
          class="flex-1 px-4 py-2.5 rounded-xl border-2 border-dark bg-white text-dark font-bold text-[13.5px] shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none disabled:opacity-50 transition"
        >
          ยกเลิก
        </button>
        <button
          type="button"
          @click="confirmDeleteAll"
          :disabled="deletingAll"
          class="flex-1 px-4 py-2.5 rounded-xl border-2 border-dark bg-danger text-white font-bold text-[13.5px] shadow-offset-sm hover:-translate-y-0.5 hover:bg-red-700 active:translate-y-0.5 active:shadow-none disabled:opacity-50 transition"
        >
          {{ deletingAll ? 'กำลังลบ...' : 'ลบทั้งหมด' }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>
