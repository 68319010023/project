<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import {
  Bot, Send, Trash2, BookOpen, Copy, Check, Maximize2,
  AlertTriangle, X, ClipboardList, FileText, Calendar,
  Paperclip, Pin, ArrowLeft, ArrowRight, Sparkles,
  GraduationCap, MessageSquare,
} from 'lucide-vue-next'
import { useAuth } from '../../composables/useAuth.js'
import { toast } from '../../composables/useToast.js'
import {
  clearInMemoryTutorSessions,
  clearSessionHistory,
  getTutorSession,
  loadSessionHistory,
  sendSessionMessage,
  setSessionDraft,
  setSessionFocus,
} from '../../composables/useTutorChat.js'
import { parseBlocks } from '../../lib/tutorMarkdown.js'
import { isWorkVisibleToStudents } from '../../lib/workPublish.js'
import BaseModal from '../BaseModal.vue'

const props = defineProps({
  classroomId: { type: String, required: true },
  classroom: { type: Object, default: null },
  assignments: { type: Array, default: () => [] },
  assignmentsLoading: { type: Boolean, default: false },
  announcements: { type: Array, default: () => [] },
  announcementsLoading: { type: Boolean, default: false },
  initialAssignmentId: { type: String, default: null },
  initialAnnouncementId: { type: String, default: null },
  standalone: { type: Boolean, default: false },
  active: { type: Boolean, default: true },
})

const MAX_MESSAGE_LENGTH = 1500
const { user } = useAuth()

const session = computed(() => getTutorSession(user.value?.id, props.classroomId))

const messages = computed(() => session.value?.messages ?? [])
const loadingHistory = computed(() => (session.value ? session.value.loadingHistory : false))
const loadError = computed(() => session.value?.loadError ?? '')
const sending = computed(() => session.value?.sending ?? false)
const sendError = computed(() => session.value?.sendError ?? '')
const clearing = computed(() => session.value?.clearing ?? false)
const clearError = computed(() => session.value?.clearError ?? '')

const inputText = computed({
  get: () => session.value?.draft ?? '',
  set: (val) => setSessionDraft(session.value, val),
})

const selectedFocus = computed({
  get: () => session.value?.selectedFocus ?? null,
  set: (val) => setSessionFocus(session.value, val),
})

// ขั้นตอนหน้าจอ: 'pick' (เลือกการ์ดก่อน) -> 'chat' (เลือกสิ่งที่อยากให้ทำ + แชท)
const viewStep = ref(selectedFocus.value ? 'chat' : 'pick')
const showSwitchActions = ref(false)
const copiedId = ref(null)
const showClearModal = ref(false)
const scrollContainer = ref(null)
const textareaRef = ref(null)
const pendingScrollOnShow = ref(false)

// เฉพาะการบ้านที่ครูเผยแพร่แล้ว เรียงจากใหม่ไปเก่า
const visibleAssignments = computed(() =>
  [...props.assignments]
    .filter((a) => isWorkVisibleToStudents(a))
    .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
)

// เฉพาะสื่อการสอน/ประกาศที่ครูอัปให้ (ปักหมุดมาก่อน แล้วเรียงจากใหม่ไปเก่า)
const visibleAnnouncements = computed(() =>
  [...props.announcements].sort((a, b) => {
    if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) {
      return a.is_pinned ? -1 : 1
    }
    return new Date(b.created_at || 0) - new Date(a.created_at || 0)
  })
)

const topicsLoading = computed(() => props.assignmentsLoading || props.announcementsLoading)
const totalTopicCount = computed(() => visibleAssignments.value.length + visibleAnnouncements.value.length)

const activeCard = computed(() => {
  const f = selectedFocus.value
  if (!f) return null
  if (f.kind === 'assignment') {
    const item = visibleAssignments.value.find((a) => a.id === f.id)
    if (!item) return null
    return {
      kind: 'assignment',
      id: item.id,
      title: item.title,
      snippet: item.description?.trim() || '',
      dueDate: item.due_date || null,
      maxScore: item.max_score ?? null,
      attachmentNames: item.attachment_name ? [item.attachment_name] : [],
    }
  }
  if (f.kind === 'announcement') {
    const item = visibleAnnouncements.value.find((ann) => ann.id === f.id)
    if (!item) return null
    const attNames = Array.isArray(item.attachments)
      ? item.attachments.map((att) => att?.label || att?.url).filter(Boolean)
      : []
    return {
      kind: 'announcement',
      id: item.id,
      title: item.title,
      snippet: item.content?.trim() || '',
      createdAt: item.created_at || null,
      isPinned: Boolean(item.is_pinned),
      attachmentNames: attNames,
    }
  }
  return null
})

// ตัวเลือกสิ่งที่อยากให้ AI ทำ หลังนักเรียนเลือกการ์ดแล้ว
const cardActions = computed(() => {
  const card = activeCard.value
  if (!card) return []
  if (card.kind === 'assignment') {
    return [
      {
        id: 'tutor-homework',
        icon: GraduationCap,
        tone: 'orange',
        label: 'ติวการบ้าน',
        desc: 'อธิบายโจทย์และใบ้แนวทางทีละขั้น',
        prompt: `ช่วยติวการบ้าน "${card.title}" อธิบายโจทย์และใบ้แนวทางเริ่มทำทีละขั้นหน่อย`,
      },
      {
        id: 'summarize-homework',
        icon: BookOpen,
        tone: 'purple',
        label: 'สรุปเนื้อหา',
        desc: 'สรุปประเด็นสำคัญที่ต้องรู้ก่อนทำ',
        prompt: `ช่วยสรุปเนื้อหาและประเด็นสำคัญที่ต้องรู้ก่อนทำการบ้าน "${card.title}" ให้เข้าใจง่ายๆ หน่อย`,
      },
    ]
  }
  return [
    {
      id: 'summarize-material',
      icon: BookOpen,
      tone: 'orange',
      label: 'สรุปเนื้อหา',
      desc: 'สรุปใจความสำคัญจากสื่อนี้ให้อ่านง่าย',
      prompt: `ช่วยสรุปเนื้อหาสำคัญของสื่อ "${card.title}" ให้เข้าใจง่ายๆ หน่อย`,
    },
    {
      id: 'explain-material',
      icon: Sparkles,
      tone: 'purple',
      label: 'ติวทำความเข้าใจ',
      desc: 'อธิบายส่วนที่เข้าใจยากพร้อมยกตัวอย่าง',
      prompt: `ช่วยติวและอธิบายเนื้อหาของสื่อ "${card.title}" พร้อมยกตัวอย่างให้เข้าใจง่ายขึ้นหน่อย`,
    },
  ]
})

const fullscreenRoute = computed(() => {
  const query = {}
  if (selectedFocus.value?.kind === 'assignment') {
    query.assignment = selectedFocus.value.id
  } else if (selectedFocus.value?.kind === 'announcement') {
    query.announcement = selectedFocus.value.id
  }
  return {
    name: 'student-tutor-chat',
    params: { id: props.classroomId },
    query,
  }
})

const composerPlaceholder = computed(() => {
  if (activeCard.value?.kind === 'assignment') {
    return `พิมพ์คำถามเพิ่มเติมเกี่ยวกับการบ้าน "${activeCard.value.title}"...`
  }
  if (activeCard.value?.kind === 'announcement') {
    return `พิมพ์คำถามเพิ่มเติมเกี่ยวกับสื่อ "${activeCard.value.title}"...`
  }
  return 'พิมพ์คำถามเกี่ยวกับการ์ดนี้...'
})

const canSend = computed(() => {
  const len = inputText.value.trim().length
  return len > 0 && len <= MAX_MESSAGE_LENGTH && !sending.value && Boolean(activeCard.value)
})

function pickCard(kind, id) {
  const isChanged = selectedFocus.value?.kind !== kind || selectedFocus.value?.id !== id
  selectedFocus.value = { kind, id }
  viewStep.value = 'chat'
  // ถ้ามีแชทเก่าอยู่แล้วและเพิ่งเลือกการ์ดใหม่ ให้โชว์ 2 ตัวเลือกด้านล่างแชททันที
  showSwitchActions.value = messages.value.length > 0 && isChanged
  nextTick(() => scrollToBottom(false))
}

function goBackToPicker() {
  viewStep.value = 'pick'
}

function returnToCurrentChat() {
  if (!activeCard.value) return
  viewStep.value = 'chat'
  nextTick(() => scrollToBottom(false))
}

function isCardSelected(kind, id) {
  return selectedFocus.value?.kind === kind && selectedFocus.value?.id === id
}

function formatShortDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })
}

function formatTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function attachmentCount(ann) {
  return Array.isArray(ann?.attachments) ? ann.attachments.length : 0
}

// รองรับการเปิดแชทจากลิงก์เฉพาะการบ้านหรือเฉพาะสื่อ
watch(
  [() => props.initialAssignmentId, () => props.initialAnnouncementId],
  ([assignId, annId]) => {
    if (!session.value) return
    if (assignId) {
      setSessionFocus(session.value, { kind: 'assignment', id: assignId })
      viewStep.value = 'chat'
      showSwitchActions.value = messages.value.length > 0
    } else if (annId) {
      setSessionFocus(session.value, { kind: 'announcement', id: annId })
      viewStep.value = 'chat'
      showSwitchActions.value = messages.value.length > 0
    }
  },
  { immediate: true }
)

// หากการ์ดที่เคยเลือกไว้ถูกลบออกไปจากห้องหลังโหลดเสร็จ ให้กลับไปหน้าเลือกการ์ด
watch(
  [visibleAssignments, () => props.assignmentsLoading],
  ([list, loading]) => {
    if (loading) return
    if (selectedFocus.value?.kind === 'assignment' && !list.some((a) => a.id === selectedFocus.value.id)) {
      selectedFocus.value = null
      viewStep.value = 'pick'
      showSwitchActions.value = false
    }
  }
)

watch(
  [visibleAnnouncements, () => props.announcementsLoading],
  ([list, loading]) => {
    if (loading) return
    if (selectedFocus.value?.kind === 'announcement' && !list.some((ann) => ann.id === selectedFocus.value.id)) {
      selectedFocus.value = null
      viewStep.value = 'pick'
      showSwitchActions.value = false
    }
  }
)

async function scrollToBottom(smooth = true) {
  await nextTick()
  const el = scrollContainer.value
  if (!el) return
  el.scrollTo({
    top: el.scrollHeight,
    behavior: smooth ? 'smooth' : 'auto',
  })
}

async function loadHistory(force = false) {
  const s = session.value
  if (!s) return
  await loadSessionHistory(s, { force })
  if (props.active && viewStep.value === 'chat') {
    scrollToBottom(false)
  } else {
    pendingScrollOnShow.value = true
  }
}

async function runCardAction(action) {
  if (!action?.prompt || sending.value) return
  showSwitchActions.value = false
  await sendMessage(action.prompt)
}

async function sendMessage(presetText = null) {
  const s = session.value
  if (!s || !activeCard.value) return
  showSwitchActions.value = false
  scrollToBottom(true)
  const result = await sendSessionMessage(s, presetText)
  if (result?.ok) {
    if (props.active && viewStep.value === 'chat') {
      scrollToBottom(true)
    } else {
      pendingScrollOnShow.value = true
    }
  }
  if (props.active && viewStep.value === 'chat' && typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches) {
    nextTick(() => textareaRef.value?.focus())
  }
}

function handleKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    if (canSend.value) sendMessage()
  }
}

function autoResizeTextarea() {
  const el = textareaRef.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 112)}px`
}

watch(inputText, () => nextTick(autoResizeTextarea))

async function copyReply(msg) {
  try {
    await navigator.clipboard.writeText(msg.content)
    copiedId.value = msg.id
    toast.success('คัดลอกคำตอบแล้ว')
    setTimeout(() => {
      if (copiedId.value === msg.id) copiedId.value = null
    }, 1500)
  } catch (err) {
    console.error('copyReply failed:', err)
    toast.error('คัดลอกไม่สำเร็จ กรุณาลองใหม่')
  }
}

function openClearModal() {
  if (session.value) session.value.clearError = ''
  showClearModal.value = true
}

async function clearHistory() {
  const s = session.value
  if (!s) return
  const result = await clearSessionHistory(s)
  if (result?.ok) {
    showClearModal.value = false
    showSwitchActions.value = false
    toast.success('ล้างประวัติแชทเรียบร้อยแล้ว')
  }
}

watch(
  [() => user.value?.id, () => props.classroomId],
  ([uid, cid]) => {
    if (!uid) {
      clearInMemoryTutorSessions()
      return
    }
    if (!cid) return
    const s = getTutorSession(uid, cid)
    if (s) {
      if (props.initialAssignmentId) {
        setSessionFocus(s, { kind: 'assignment', id: props.initialAssignmentId })
      } else if (props.initialAnnouncementId) {
        setSessionFocus(s, { kind: 'announcement', id: props.initialAnnouncementId })
      }
      viewStep.value = s.selectedFocus ? 'chat' : 'pick'
    }
    loadHistory(false)
  },
  { immediate: true }
)

watch(
  () => messages.value.length,
  (nextLen, prevLen) => {
    if (nextLen > (prevLen || 0)) {
      if (props.active && viewStep.value === 'chat') {
        scrollToBottom(true)
      } else {
        pendingScrollOnShow.value = true
      }
    }
  }
)

watch(
  () => props.active,
  (isActive) => {
    if (isActive && viewStep.value === 'chat' && pendingScrollOnShow.value) {
      pendingScrollOnShow.value = false
      scrollToBottom(false)
    }
  }
)

onMounted(() => {
  if (messages.value.length > 0 && props.active && viewStep.value === 'chat') {
    scrollToBottom(false)
  }
})
</script>

<template>
  <div class="tutor-shell w-full max-w-[960px] mx-auto px-3 sm:px-6 [overflow-wrap:anywhere]" :class="standalone ? 'flex-1 flex flex-col min-h-[192px] py-2 sm:py-4' : 'py-4 sm:py-7'">
    <section
      class="bg-white border-3 border-dark rounded-2xl shadow-offset overflow-hidden flex flex-col"
      :class="standalone
        ? 'flex-1 min-h-0'
        : 'h-[min(680px,calc(100dvh-var(--navbar-height)-104px))] min-h-[224px]'">

      <!-- ========================================================= -->
      <!-- ขั้นตอนที่ 1: เลือกการ์ด (เฉพาะการบ้าน กับ สื่อที่ครูอัปให้) -->
      <!-- ========================================================= -->
      <template v-if="viewStep === 'pick' || !activeCard">
        <div class="tutor-toolbar shrink-0 px-2.5 sm:px-6 py-2 sm:py-3.5 bg-white border-b-3 border-dark flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 shrink-0 rounded-xl border-2 border-dark bg-orange flex items-center justify-center shadow-offset-xs">
              <Bot :size="20" :stroke-width="2.5" class="text-dark" />
            </div>
            <div class="min-w-0">
              <h2 class="font-mali font-bold text-[16px] sm:text-[17px] text-dark truncate">
                AI ติวเตอร์ · {{ classroom?.name || 'ห้องเรียน' }}
              </h2>
              <p class="text-[12px] text-gray truncate">
                เลือกการบ้านหรือสื่อที่ครูอัปให้เพื่อเริ่มติว
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <button v-if="activeCard" type="button" @click="returnToCurrentChat" aria-label="กลับไปแชท"
              class="inline-flex items-center justify-center gap-1.5 min-w-11 h-11 sm:h-9 px-3 rounded-xl border-2 border-dark bg-purple-light text-[12px] font-bold text-dark
                     shadow-offset-xs hover:-translate-y-0.5 transition">
              <MessageSquare :size="13.5" :stroke-width="2.5" />
              <span class="hidden sm:inline">กลับไปแชท</span>
            </button>

            <router-link v-if="!standalone" :to="fullscreenRoute"
              aria-label="เปิด AI ติวเตอร์แบบเต็มหน้าจอ"
              class="inline-flex items-center justify-center gap-1.5 min-w-11 h-11 sm:h-9 px-2.5 sm:px-3 rounded-xl border-2 border-dark bg-white text-[12px] font-bold text-dark
                     shadow-offset-xs hover:-translate-y-0.5 hover:bg-gray-light transition">
              <Maximize2 :size="13.5" :stroke-width="2.5" />
              <span class="hidden sm:inline">หน้าเต็ม</span>
            </router-link>
          </div>
        </div>

        <div class="tutor-canvas tutor-scroll flex-1 min-h-0 overflow-y-auto px-4 sm:px-7 py-6">
          <div class="max-w-[820px] mx-auto">
            <!-- กำลังโหลดรายการการ์ด -->
            <div v-if="topicsLoading" class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 animate-pulse">
              <div v-for="n in 4" :key="n" class="h-[124px] rounded-2xl border-2 border-dark/20 bg-white p-4 flex flex-col gap-2.5">
                <div class="h-5 w-20 rounded-full bg-gray-200" />
                <div class="h-4 w-3/4 rounded bg-gray-200" />
                <div class="h-3.5 w-full rounded bg-gray-100" />
              </div>
            </div>

            <!-- กรณีครูยังไม่ได้สร้างการบ้านหรืออัปสื่อเลย -->
            <div v-else-if="totalTopicCount === 0"
              class="py-16 flex flex-col items-center text-center gap-3 max-w-sm mx-auto">
              <div class="w-14 h-14 rounded-2xl border-3 border-dark bg-purple-light flex items-center justify-center shadow-offset-sm">
                <BookOpen :size="26" :stroke-width="2.5" class="text-dark" />
              </div>
              <h3 class="font-mali font-bold text-[17px] text-dark">
                ยังไม่มีการบ้านหรือสื่อการสอน
              </h3>
              <p class="text-[13px] text-gray leading-relaxed">
                เมื่อครูเพิ่มการบ้านหรืออัปสื่อการสอนในห้องนี้ การ์ดจะมาแสดงที่นี่ให้เลือกติวได้ทันที
              </p>
            </div>

            <!-- รายการการ์ดที่ครูสร้าง (แบ่งการบ้านกับสื่อชัดเจน โดยไม่มีตัวกรอง) -->
            <div v-else class="flex flex-col gap-6">
              <!-- ส่วนที่ 1: การบ้าน -->
              <div v-if="visibleAssignments.length > 0" class="flex flex-col gap-3">
                <h3 class="font-mali font-bold text-[14.5px] text-dark flex items-center gap-2">
                  <span class="w-6 h-6 rounded-lg border-2 border-dark bg-orange flex items-center justify-center">
                    <ClipboardList :size="13" :stroke-width="2.5" class="text-dark" />
                  </span>
                  การบ้าน
                  <span class="text-[12px] font-mono text-gray font-semibold tabular-nums">({{ visibleAssignments.length }})</span>
                </h3>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <button v-for="a in visibleAssignments" :key="`a-${a.id}`" type="button"
                    @click="pickCard('assignment', a.id)"
                    class="group text-left p-4 rounded-2xl border-2 border-dark bg-white shadow-offset-xs
                           hover:-translate-y-0.5 hover:bg-accent-soft transition flex flex-col gap-2"
                    :class="isCardSelected('assignment', a.id) ? 'ring-2 ring-purple-dark bg-accent-soft' : ''">
                    <div class="flex items-center justify-between gap-2">
                      <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-dark/30 bg-accent-soft text-[11px] font-bold text-dark">
                        <ClipboardList :size="11" :stroke-width="2.5" />
                        การบ้าน
                      </span>
                      <span v-if="a.due_date" class="inline-flex items-center gap-1 text-[11px] font-mono text-gray tabular-nums">
                        <Calendar :size="11" :stroke-width="2.5" />
                        {{ formatShortDate(a.due_date) }}
                      </span>
                    </div>

                    <p class="font-mali font-bold text-[15px] text-dark line-clamp-1">
                      {{ a.title }}
                    </p>

                    <p class="text-[12.5px] text-gray line-clamp-2 leading-relaxed">
                      {{ a.description?.trim() || 'กดเพื่อเลือกให้ AI ติวหรือสรุปเนื้อหาของการบ้านนี้' }}
                    </p>

                    <div class="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-dark/10 text-[11.5px]">
                      <span class="font-mono text-gray tabular-nums">
                        {{ a.max_score ? `${a.max_score} คะแนน` : 'การบ้านในห้อง' }}
                      </span>
                      <span class="inline-flex items-center gap-1 font-bold text-dark group-hover:translate-x-0.5 transition-transform">
                        เลือกการ์ดนี้
                        <ArrowRight :size="13" :stroke-width="2.5" />
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              <!-- ส่วนที่ 2: สื่อการสอน / ประกาศจากครู -->
              <div v-if="visibleAnnouncements.length > 0" class="flex flex-col gap-3">
                <h3 class="font-mali font-bold text-[14.5px] text-dark flex items-center gap-2">
                  <span class="w-6 h-6 rounded-lg border-2 border-dark bg-purple-light flex items-center justify-center">
                    <FileText :size="13" :stroke-width="2.5" class="text-dark" />
                  </span>
                  สื่อที่ครูอัปให้
                  <span class="text-[12px] font-mono text-gray font-semibold tabular-nums">({{ visibleAnnouncements.length }})</span>
                </h3>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <button v-for="ann in visibleAnnouncements" :key="`ann-${ann.id}`" type="button"
                    @click="pickCard('announcement', ann.id)"
                    class="group text-left p-4 rounded-2xl border-2 border-dark bg-white shadow-offset-xs
                           hover:-translate-y-0.5 hover:bg-purple-light/40 transition flex flex-col gap-2"
                    :class="isCardSelected('announcement', ann.id) ? 'ring-2 ring-purple-dark bg-purple-light/40' : ''">
                    <div class="flex items-center justify-between gap-2">
                      <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-dark/30 bg-purple-light text-[11px] font-bold text-dark">
                        <Pin v-if="ann.is_pinned" :size="10.5" :stroke-width="2.5" />
                        <FileText v-else :size="11" :stroke-width="2.5" />
                        สื่อการสอน
                      </span>
                      <span v-if="ann.created_at" class="text-[11px] font-mono text-gray tabular-nums">
                        {{ formatShortDate(ann.created_at) }}
                      </span>
                    </div>

                    <p class="font-mali font-bold text-[15px] text-dark line-clamp-1">
                      {{ ann.title }}
                    </p>

                    <p class="text-[12.5px] text-gray line-clamp-2 leading-relaxed">
                      {{ ann.content?.trim() || 'กดเพื่อเลือกให้ AI สรุปหรือติวเนื้อหาจากสื่อนี้' }}
                    </p>

                    <div class="mt-auto pt-2 flex items-center justify-between gap-2 border-t border-dark/10 text-[11.5px]">
                      <span class="inline-flex items-center gap-1 font-mono text-gray tabular-nums">
                        <template v-if="attachmentCount(ann) > 0">
                          <Paperclip :size="11.5" :stroke-width="2.5" />
                          {{ attachmentCount(ann) }} ไฟล์/ลิงก์
                        </template>
                        <template v-else>
                          สื่อประกอบในห้อง
                        </template>
                      </span>
                      <span class="inline-flex items-center gap-1 font-bold text-dark group-hover:translate-x-0.5 transition-transform">
                        เลือกการ์ดนี้
                        <ArrowRight :size="13" :stroke-width="2.5" />
                      </span>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>

      <!-- ========================================================= -->
      <!-- ขั้นตอนที่ 2: หน้าแชทของการ์ดที่เลือก + ตัวเลือกสิ่งที่อยากให้ทำ -->
      <!-- ========================================================= -->
      <template v-else>
        <!-- หัวแชทแบบใหม่: กะทัดรัด ชัดเจน เปลี่ยนการ์ดได้ในคลิกเดียว -->
        <div class="tutor-toolbar shrink-0 px-2.5 sm:px-5 py-2 sm:py-3 bg-white border-b-3 border-dark flex items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            <button type="button" @click="goBackToPicker" aria-label="เปลี่ยนการ์ด"
              class="inline-flex items-center justify-center gap-1.5 min-w-11 h-11 sm:h-9 px-3 rounded-xl border-2 border-dark bg-white text-[12px] font-bold text-dark
                     shadow-offset-xs hover:-translate-y-0.5 hover:bg-gray-light transition shrink-0">
              <ArrowLeft :size="14" :stroke-width="2.8" />
              <span class="hidden sm:inline">เปลี่ยนการ์ด</span>
            </button>

            <div class="hidden sm:block w-[2px] h-5 bg-dark/15 shrink-0" />

            <div class="flex items-center gap-2 min-w-0 flex-1">
              <span class="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full border-2 border-dark text-[11px] font-bold shrink-0"
                :class="activeCard.kind === 'assignment' ? 'bg-accent-soft text-dark' : 'bg-purple-light text-dark'">
                <ClipboardList v-if="activeCard.kind === 'assignment'" :size="11.5" :stroke-width="2.5" />
                <FileText v-else :size="11.5" :stroke-width="2.5" />
                {{ activeCard.kind === 'assignment' ? 'การบ้าน' : 'สื่อ' }}
              </span>
              <h2 class="font-mali font-bold text-[14.5px] sm:text-[15.5px] text-dark truncate">
                {{ activeCard.title }}
              </h2>
            </div>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <router-link v-if="!standalone" :to="fullscreenRoute"
              aria-label="เปิด AI ติวเตอร์แบบเต็มหน้าจอ"
              class="inline-flex items-center justify-center gap-1.5 min-w-11 h-11 sm:h-9 px-2.5 sm:px-3 rounded-xl border-2 border-dark bg-white text-[12px] font-bold text-dark
                     shadow-offset-xs hover:-translate-y-0.5 hover:bg-gray-light transition">
              <Maximize2 :size="13.5" :stroke-width="2.5" />
              <span class="hidden sm:inline">หน้าเต็ม</span>
            </router-link>

            <button v-if="messages.length > 0" type="button" @click="openClearModal"
              aria-label="ล้างประวัติแชท"
              class="inline-flex items-center justify-center gap-1.5 min-w-11 h-11 sm:h-9 px-2.5 sm:px-3 rounded-xl border-2 border-dark bg-white text-[12px] font-bold text-danger-text
                     shadow-offset-xs hover:-translate-y-0.5 hover:bg-red-50 transition">
              <Trash2 :size="13.5" :stroke-width="2.5" />
              <span class="hidden sm:inline">ล้างแชท</span>
            </button>
          </div>
        </div>

        <!-- พื้นที่แชทกลาง -->
        <div ref="scrollContainer"
          class="tutor-canvas tutor-scroll flex-1 min-h-0 overflow-y-auto px-4 sm:px-7 py-5 flex flex-col gap-4">

          <!-- Skeleton โหลดประวัติแชท -->
          <div v-if="loadingHistory" class="w-full max-w-[740px] mx-auto flex flex-col gap-4 py-2 animate-pulse">
            <div class="flex items-start gap-2.5">
              <div class="w-8 h-8 rounded-full bg-gray-200 shrink-0" />
              <div class="h-16 w-2/3 max-w-sm rounded-2xl bg-white border-2 border-dark/15" />
            </div>
            <div class="flex justify-end">
              <div class="h-11 w-1/2 max-w-xs rounded-2xl bg-gray-200" />
            </div>
          </div>

          <!-- โหลดประวัติไม่สำเร็จ -->
          <div v-else-if="loadError" class="flex-1 flex flex-col items-center justify-center gap-3 py-10 text-center">
            <p class="text-[13px] text-danger-text font-medium bg-red-50 border-2 border-danger rounded-xl px-4 py-2.5">
              {{ loadError }}
            </p>
            <button type="button" @click="loadHistory(true)"
              class="px-4 py-2 rounded-xl border-2 border-dark bg-white text-[13px] font-bold shadow-offset-sm hover:-translate-y-0.5 transition">
              ลองใหม่อีกครั้ง
            </button>
          </div>

          <!-- ยังไม่มีข้อความ: แสดงสรุปการ์ดที่เลือก + ตัวเลือกว่าจะให้ทำอะไร -->
          <div v-else-if="messages.length === 0"
            class="my-auto py-4 w-full max-w-[560px] mx-auto flex flex-col items-center text-center gap-5">

            <!-- แถบยืนยันการ์ดที่กำลังติว -->
            <div class="w-full rounded-2xl border-2 border-dark/25 bg-white px-4 py-3.5 text-left flex items-start gap-3">
              <span class="w-10 h-10 rounded-xl border-2 border-dark flex items-center justify-center shrink-0"
                :class="activeCard.kind === 'assignment' ? 'bg-orange text-dark' : 'bg-purple-light text-dark'">
                <ClipboardList v-if="activeCard.kind === 'assignment'" :size="18" :stroke-width="2.5" />
                <FileText v-else :size="18" :stroke-width="2.5" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="font-mali font-bold text-[15px] text-dark line-clamp-1">
                  {{ activeCard.title }}
                </p>
                <p v-if="activeCard.snippet" class="text-[12.5px] text-gray line-clamp-2 mt-0.5 leading-relaxed">
                  {{ activeCard.snippet }}
                </p>
                <div v-if="activeCard.dueDate || activeCard.attachmentNames.length > 0"
                  class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-gray tabular-nums">
                  <span v-if="activeCard.dueDate" class="inline-flex items-center gap-1">
                    <Calendar :size="11" :stroke-width="2.5" />
                    ส่งภายใน {{ formatShortDate(activeCard.dueDate) }}
                  </span>
                  <span v-if="activeCard.attachmentNames.length > 0" class="inline-flex items-center gap-1 text-purple-dark font-semibold">
                    <Paperclip :size="11" :stroke-width="2.5" />
                    {{ activeCard.attachmentNames.length }} ไฟล์/ลิงก์แนบ
                  </span>
                </div>
              </div>
            </div>

            <!-- หัวข้อ + 2 ตัวเลือกหลัก (สรุปเนื้อหา / ติวการบ้าน) -->
            <div class="w-full flex flex-col gap-3">
              <h3 class="font-mali font-bold text-[17px] text-dark">
                อยากให้ AI ช่วยอะไรกับการ์ดนี้?
              </h3>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                <button v-for="act in cardActions" :key="act.id" type="button"
                  @click="runCardAction(act)" :disabled="sending"
                  class="group p-4 rounded-2xl border-2 border-dark bg-white shadow-offset-sm
                         hover:-translate-y-0.5 transition flex items-start gap-3 disabled:opacity-50"
                  :class="act.tone === 'orange' ? 'hover:bg-accent-soft' : 'hover:bg-purple-light/40'">
                  <span class="w-10 h-10 rounded-xl border-2 border-dark flex items-center justify-center shrink-0"
                    :class="act.tone === 'orange' ? 'bg-orange text-dark' : 'bg-purple-light text-dark'">
                    <component :is="act.icon" :size="18" :stroke-width="2.5" />
                  </span>
                  <div class="min-w-0 flex-1">
                    <p class="font-mali font-bold text-[15px] text-dark flex items-center justify-between gap-1">
                      {{ act.label }}
                      <ArrowRight :size="14" :stroke-width="2.5" class="opacity-60 group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </p>
                    <p class="text-[12px] text-gray mt-0.5 leading-relaxed">
                      {{ act.desc }}
                    </p>
                  </div>
                </button>
              </div>

              <p class="text-[12px] text-gray mt-0.5">
                หรือพิมพ์คำถามที่สงสัยในช่องด้านล่างได้เลย
              </p>
            </div>
          </div>

          <!-- รายการข้อความแชท -->
          <div v-else class="w-full max-w-[740px] mx-auto flex flex-col gap-4">
            <div v-for="msg in messages" :key="msg.id"
              class="flex items-start gap-2.5"
              :class="msg.role === 'user' ? 'justify-end' : 'justify-start'">

              <div v-if="msg.role !== 'user'"
                class="w-8 h-8 shrink-0 rounded-xl border-2 border-dark bg-purple-light flex items-center justify-center mt-0.5">
                <Bot :size="15" :stroke-width="2.5" class="text-dark" />
              </div>

              <div class="flex flex-col gap-1 min-w-0"
                :class="msg.role === 'user' ? 'max-w-[min(84%,54ch)] items-end' : 'max-w-[min(88%,66ch)] items-start'">

                <div v-if="msg.role === 'user'"
                  class="max-w-full px-3 sm:px-4 py-2.5 rounded-2xl rounded-br-sm border-2 border-dark bg-accent-soft text-dark text-[13.5px] leading-relaxed whitespace-pre-wrap shadow-offset-xs">
                  {{ msg.content }}
                </div>

                <div v-else
                  class="max-w-full px-3 sm:px-4 py-3 rounded-2xl rounded-bl-sm border-2 border-dark bg-white text-dark text-[13.5px] leading-[1.7] shadow-offset-xs flex flex-col gap-1.5">
                  <template v-for="(block, bi) in parseBlocks(msg.content)" :key="bi">
                    <div v-if="block.kind === 'spacer'" class="h-1" />

                    <hr v-else-if="block.kind === 'hr'" class="my-1.5 border-0 border-t-2 border-dark/15" />

                    <div v-else-if="block.kind === 'table'"
                      class="my-1.5 w-full overflow-x-auto rounded-xl border-2 border-dark/35">
                      <table class="w-full border-collapse text-left text-[12.5px]">
                        <thead>
                          <tr class="bg-purple-light/60 border-b-2 border-dark/25">
                            <th v-for="(hTokens, hi) in block.headers" :key="hi"
                              class="px-3 py-2 font-bold text-dark border-r border-dark/15 last:border-r-0 whitespace-nowrap">
                              <template v-for="(tok, ti) in hTokens" :key="ti">
                                <strong v-if="tok.type === 'bold'" class="font-bold">{{ tok.text }}</strong>
                                <em v-else-if="tok.type === 'italic'" class="italic">{{ tok.text }}</em>
                                <code v-else-if="tok.type === 'code'" class="px-1 py-0.5 rounded bg-gray-light border border-dark/20 font-code text-[11.5px]">{{ tok.text }}</code>
                                <span v-else>{{ tok.text }}</span>
                              </template>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr v-for="(row, ri) in block.rows" :key="ri"
                            class="border-b border-dark/15 last:border-b-0 odd:bg-white even:bg-gray-light/50">
                            <td v-for="(cTokens, ci) in row" :key="ci"
                              class="px-3 py-2 align-top text-dark border-r border-dark/15 last:border-r-0">
                              <template v-for="(tok, ti) in cTokens" :key="ti">
                                <strong v-if="tok.type === 'bold'" class="font-bold">{{ tok.text }}</strong>
                                <em v-else-if="tok.type === 'italic'" class="italic">{{ tok.text }}</em>
                                <code v-else-if="tok.type === 'code'" class="px-1 py-0.5 rounded bg-gray-light border border-dark/20 font-code text-[11.5px]">{{ tok.text }}</code>
                                <span v-else>{{ tok.text }}</span>
                              </template>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <blockquote v-else-if="block.kind === 'quote'"
                      class="my-0.5 rounded-xl border border-dark/20 bg-purple-light/20 px-3 py-2 text-dark/90">
                      <template v-for="(tok, ti) in block.tokens" :key="ti">
                        <strong v-if="tok.type === 'bold'" class="font-bold">{{ tok.text }}</strong>
                        <em v-else-if="tok.type === 'italic'" class="italic">{{ tok.text }}</em>
                        <code v-else-if="tok.type === 'code'" class="px-1.5 py-0.5 rounded bg-gray-light border border-dark/20 font-code text-[12px]">{{ tok.text }}</code>
                        <span v-else>{{ tok.text }}</span>
                      </template>
                    </blockquote>

                    <pre v-else-if="block.kind === 'codeblock'"
                      class="my-1 p-3 rounded-xl bg-dark text-white font-code text-[12px] leading-relaxed overflow-x-auto border-2 border-dark"><code>{{ block.code }}</code></pre>

                    <p v-else-if="block.kind === 'heading'"
                      class="font-mali font-bold text-dark mt-1"
                      :class="block.level === 1 ? 'text-[16px]' : block.level === 2 ? 'text-[15px]' : 'text-[14px]'">
                      <template v-for="(tok, ti) in block.tokens" :key="ti">
                        <strong v-if="tok.type === 'bold'" class="font-bold">{{ tok.text }}</strong>
                        <em v-else-if="tok.type === 'italic'" class="italic">{{ tok.text }}</em>
                        <code v-else-if="tok.type === 'code'" class="px-1.5 py-0.5 rounded bg-gray-light border border-dark/20 font-code text-[12px]">{{ tok.text }}</code>
                        <span v-else>{{ tok.text }}</span>
                      </template>
                    </p>

                    <div v-else-if="block.kind === 'bullet'" class="flex items-start gap-2 pl-1">
                      <span class="mt-2.5 w-1.5 h-1.5 rounded-full bg-dark shrink-0" />
                      <p class="min-w-0">
                        <template v-for="(tok, ti) in block.tokens" :key="ti">
                          <strong v-if="tok.type === 'bold'" class="font-bold">{{ tok.text }}</strong>
                          <em v-else-if="tok.type === 'italic'" class="italic">{{ tok.text }}</em>
                          <code v-else-if="tok.type === 'code'" class="px-1.5 py-0.5 rounded bg-gray-light border border-dark/20 font-code text-[12px]">{{ tok.text }}</code>
                          <span v-else>{{ tok.text }}</span>
                        </template>
                      </p>
                    </div>

                    <div v-else-if="block.kind === 'numbered'" class="flex items-start gap-1.5 pl-1">
                      <span class="font-bold shrink-0 tabular-nums">{{ block.num }}</span>
                      <p class="min-w-0">
                        <template v-for="(tok, ti) in block.tokens" :key="ti">
                          <strong v-if="tok.type === 'bold'" class="font-bold">{{ tok.text }}</strong>
                          <em v-else-if="tok.type === 'italic'" class="italic">{{ tok.text }}</em>
                          <code v-else-if="tok.type === 'code'" class="px-1.5 py-0.5 rounded bg-gray-light border border-dark/20 font-code text-[12px]">{{ tok.text }}</code>
                          <span v-else>{{ tok.text }}</span>
                        </template>
                      </p>
                    </div>

                    <p v-else class="min-w-0">
                      <template v-for="(tok, ti) in block.tokens" :key="ti">
                        <strong v-if="tok.type === 'bold'" class="font-bold">{{ tok.text }}</strong>
                        <em v-else-if="tok.type === 'italic'" class="italic">{{ tok.text }}</em>
                        <code v-else-if="tok.type === 'code'" class="px-1.5 py-0.5 rounded bg-gray-light border border-dark/20 font-code text-[12px]">{{ tok.text }}</code>
                        <span v-else>{{ tok.text }}</span>
                      </template>
                    </p>
                  </template>
                </div>

                <!-- เวลา + คัดลอก -->
                <div class="flex items-center gap-2 px-1">
                  <span class="text-[11px] text-gray font-mono tabular-nums">{{ formatTime(msg.created_at) }}</span>
                  <button v-if="msg.role !== 'user'" type="button" @click="copyReply(msg)"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-gray hover:text-dark hover:bg-white transition">
                    <Check v-if="copiedId === msg.id" :size="12" :stroke-width="3" class="text-green-dark" />
                    <Copy v-else :size="12" :stroke-width="2.5" />
                    {{ copiedId === msg.id ? 'คัดลอกแล้ว' : 'คัดลอก' }}
                  </button>
                </div>
              </div>
            </div>

            <!-- กำลังคิดคำตอบ -->
            <div v-if="sending" class="flex items-start gap-2.5" aria-live="polite">
              <div class="w-8 h-8 shrink-0 rounded-xl border-2 border-dark bg-purple-light flex items-center justify-center mt-0.5">
                <Bot :size="15" :stroke-width="2.5" class="text-dark" />
              </div>
              <div class="max-w-full px-3 sm:px-4 py-3 rounded-2xl rounded-bl-sm border-2 border-dark bg-white shadow-offset-xs inline-flex items-center gap-2.5 text-[13px] text-gray">
                <span class="pending-dots"><i></i><i></i><i></i></span>
                AI ติวเตอร์กำลังคิดคำตอบ...
              </div>
            </div>

            <!-- ตัวเลือกด่วนเมื่อเพิ่งสลับมาเลือกการ์ดใหม่ระหว่างมีแชทเดิม -->
            <div v-if="showSwitchActions && !sending"
              class="mt-1 rounded-2xl border-2 border-dark bg-white p-3.5 sm:p-4 shadow-offset-xs flex flex-col gap-2.5">
              <div class="flex items-center justify-between gap-2">
                <p class="text-[12.5px] font-bold text-dark truncate">
                  เปลี่ยนมาที่ "{{ activeCard.title }}" — อยากให้ AI ทำอะไร?
                </p>
                <button type="button" @click="showSwitchActions = false" aria-label="ปิดตัวเลือก"
                  class="w-11 h-11 sm:w-6 sm:h-6 rounded-lg flex items-center justify-center text-gray hover:text-dark hover:bg-gray-light transition shrink-0">
                  <X :size="13" :stroke-width="2.8" />
                </button>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button v-for="act in cardActions" :key="act.id" type="button"
                  @click="runCardAction(act)"
                  class="px-3.5 py-2.5 rounded-xl border-2 border-dark bg-white text-left flex items-center gap-2.5 transition"
                  :class="act.tone === 'orange' ? 'hover:bg-accent-soft' : 'hover:bg-purple-light/40'">
                  <span class="w-8 h-8 rounded-lg border-2 border-dark flex items-center justify-center shrink-0"
                    :class="act.tone === 'orange' ? 'bg-orange text-dark' : 'bg-purple-light text-dark'">
                    <component :is="act.icon" :size="15" :stroke-width="2.5" />
                  </span>
                  <div class="min-w-0">
                    <p class="text-[13px] font-bold text-dark">{{ act.label }}</p>
                    <p class="text-[11px] text-gray truncate">{{ act.desc }}</p>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- กล่องพิมพ์ข้อความแบบใหม่: รวมช่องพิมพ์กับปุ่มส่งในกรอบเดียวดูสะอาดตา -->
        <div class="tutor-composer shrink-0 px-2 sm:px-6 py-2 sm:py-3 bg-white border-t-3 border-dark">
          <div class="max-w-[740px] mx-auto flex flex-col gap-1.5">
            <p v-if="sendError" role="alert"
              class="max-h-16 overflow-y-auto flex items-start gap-1.5 text-[12.5px] text-danger-text font-medium bg-red-50 border-2 border-danger rounded-xl px-3 py-2">
              <AlertTriangle :size="14" :stroke-width="2.5" class="shrink-0" />
              {{ sendError }}
            </p>

            <form @submit.prevent="sendMessage()"
              class="flex items-end gap-2 rounded-2xl border-2 border-dark bg-gray-light focus-within:bg-white focus-within:ring-2 focus-within:ring-purple-dark focus-within:shadow-offset-xs px-3 py-2 transition">
              <textarea ref="textareaRef" v-model="inputText" rows="1" :maxlength="MAX_MESSAGE_LENGTH"
                :disabled="sending" @keydown="handleKeydown" @input="autoResizeTextarea"
                aria-label="พิมพ์คำถามถึง AI ติวเตอร์"
                :placeholder="composerPlaceholder"
                class="flex-1 min-w-0 max-h-[min(20dvh,7rem)] min-h-[38px] py-1.5 bg-transparent text-base sm:text-[13.5px] text-dark leading-relaxed resize-none outline-none focus-visible:outline-none disabled:opacity-60" />

              <button type="submit" :disabled="!canSend" aria-label="ส่งข้อความ"
                class="h-11 sm:h-10 min-w-11 px-3.5 sm:px-4 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[13px]
                       inline-flex items-center justify-center gap-1.5 shrink-0
                       shadow-offset-xs hover:-translate-y-0.5 transition disabled:opacity-40 disabled:pointer-events-none">
                <Send :size="14.5" :stroke-width="2.5" />
                <span class="hidden sm:inline">ส่ง</span>
              </button>
            </form>

            <div class="flex items-center justify-between gap-2 text-[11px] text-gray px-1">
              <span class="hidden sm:inline">Enter ส่ง · Shift+Enter ขึ้นบรรทัดใหม่</span>
              <span class="ml-auto font-mono tabular-nums"
                :class="inputText.length > MAX_MESSAGE_LENGTH - 100 ? 'text-danger-text font-bold' : ''">
                {{ inputText.length }}/{{ MAX_MESSAGE_LENGTH }}
              </span>
            </div>
          </div>
        </div>
      </template>
    </section>

    <!-- Modal ยืนยันล้างประวัติแชท -->
    <BaseModal v-model="showClearModal" title="ล้างประวัติแชทในห้องนี้?" :busy="clearing" header-bg="bg-red-50" max-width="max-w-sm">
      <div class="flex flex-col gap-3">
        <p class="text-[13.5px] text-dark leading-relaxed">
          ข้อความทั้งหมดที่คุณคุยกับ AI ติวเตอร์ในห้องนี้จะถูกลบ และไม่สามารถกู้คืนได้
        </p>
        <p v-if="clearError" role="alert"
          class="text-[12.5px] text-danger-text font-medium bg-red-50 border-2 border-danger rounded-lg px-3 py-2">
          {{ clearError }}
        </p>
      </div>
      <template #footer>
        <div class="flex items-center justify-end gap-2">
          <button type="button" @click="showClearModal = false" :disabled="clearing"
            class="px-4 py-2 rounded-xl border-2 border-dark bg-white text-[13px] font-semibold hover:bg-gray-light transition disabled:opacity-50">
            ยกเลิก
          </button>
          <button type="button" @click="clearHistory" :disabled="clearing"
            class="px-4 py-2 rounded-xl border-2 border-dark bg-danger text-white text-[13px] font-bold hover:bg-red-700 transition disabled:opacity-50">
            {{ clearing ? 'กำลังลบ...' : 'ล้างแชท' }}
          </button>
        </div>
      </template>
    </BaseModal>
  </div>
</template>

<style scoped>
@media (max-height: 480px) {
  .tutor-shell,
  .tutor-toolbar,
  .tutor-composer {
    padding-block: 4px;
  }

  .tutor-scroll {
    padding-block: 8px;
  }

  .tutor-composer form {
    padding-block: 4px;
  }

  .tutor-composer textarea,
  .tutor-composer [role="alert"] {
    max-height: 44px;
  }
}
</style>
