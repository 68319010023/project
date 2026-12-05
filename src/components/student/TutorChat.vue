<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import {
  Bot, Sparkles, Send, Trash2, BookOpen, Copy, Check,
  Maximize2, AlertTriangle, X, RefreshCw,
} from 'lucide-vue-next'
import { supabase } from '../../lib/supabase.js'
import { useAuth } from '../../composables/useAuth.js'
import { toast } from '../../composables/useToast.js'
import BaseModal from '../BaseModal.vue'

const props = defineProps({
  classroomId: { type: String, required: true },
  classroom: { type: Object, default: null },
  assignments: { type: Array, default: () => [] },
  initialAssignmentId: { type: String, default: null },
  standalone: { type: Boolean, default: false },
})

const MAX_MESSAGE_LENGTH = 1500
const { user } = useAuth()

const messages = ref([])
const loadingHistory = ref(true)
const loadError = ref('')
const inputText = ref('')
const sending = ref(false)
const sendError = ref('')
const copiedId = ref(null)
const selectedAssignmentId = ref(props.initialAssignmentId || null)

const showClearModal = ref(false)
const clearing = ref(false)
const clearError = ref('')

const scrollContainer = ref(null)
const textareaRef = ref(null)

watch(
  () => props.initialAssignmentId,
  (val) => {
    if (val) selectedAssignmentId.value = val
  }
)

// เรียงงานใหม่สุดขึ้นก่อนเพื่อแสดงในแถบโฟกัส (ไม่ตัดงานใหม่ทิ้ง)
const recentAssignments = computed(() =>
  [...props.assignments].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
)

const selectedAssignment = computed(() =>
  selectedAssignmentId.value
    ? props.assignments.find((a) => a.id === selectedAssignmentId.value) ?? null
    : null
)

watch(
  () => props.assignments,
  (list) => {
    if (selectedAssignmentId.value && list.length > 0 && !list.some((a) => a.id === selectedAssignmentId.value)) {
      selectedAssignmentId.value = null
    }
  }
)

const starterPrompts = computed(() => {
  const focus = selectedAssignment.value ?? recentAssignments.value[0] ?? null
  const roomName = props.classroom?.name || 'วิชานี้'

  if (focus) {
    return [
      `ช่วยอธิบายแนวคิดสำคัญของงาน "${focus.title}" ให้เข้าใจง่ายๆ หน่อย`,
      `ไม่รู้จะเริ่มทำ "${focus.title}" ยังไงดี ขอคำใบ้ทีละขั้นหน่อย`,
      `ช่วยสรุปเนื้อหาสำคัญของวิชา ${roomName} ให้หน่อย`,
      `ช่วยออกโจทย์ฝึกหัดทบทวนสั้นๆ 3 ข้อพร้อมคำใบ้หน่อย`,
    ]
  }
  return [
    `ช่วยสรุปเนื้อหาสำคัญของวิชา ${roomName} ให้เข้าใจง่ายๆ หน่อย`,
    `ช่วยอธิบายพื้นฐานสำคัญที่ควรรู้ก่อนเริ่มเรียน ${roomName}`,
    `ช่วยออกคำถามทบทวนความรู้ 3 ข้อพร้อมคำใบ้ให้ลองทำหน่อย`,
  ]
})

const canSend = computed(() => {
  const len = inputText.value.trim().length
  return len > 0 && len <= MAX_MESSAGE_LENGTH && !sending.value
})

function formatTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

async function scrollToBottom(smooth = true) {
  await nextTick()
  const el = scrollContainer.value
  if (!el) return
  el.scrollTo({
    top: el.scrollHeight,
    behavior: smooth ? 'smooth' : 'auto',
  })
}

// แปลงข้อความ AI แบบปลอดภัย (ไม่ใช้ v-html จึงไม่เสี่ยง XSS)
// รองรับ **ตัวหนา**, *ตัวเอียง*, `โค้ด`, หัวข้อ ###, รายการ, และ fenced code block ```
function parseInline(line) {
  const segments = []
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g
  let lastIndex = 0
  let match

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: line.slice(lastIndex, match.index) })
    }
    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      segments.push({ type: 'bold', text: token.slice(2, -2) })
    } else if (token.startsWith('`') && token.endsWith('`')) {
      segments.push({ type: 'code', text: token.slice(1, -1) })
    } else if (token.startsWith('*') && token.endsWith('*')) {
      segments.push({ type: 'italic', text: token.slice(1, -1) })
    }
    lastIndex = regex.lastIndex
  }

  if (lastIndex < line.length) {
    segments.push({ type: 'text', text: line.slice(lastIndex) })
  }
  return segments.length ? segments : [{ type: 'text', text: line }]
}

function parseBlocks(content) {
  const rawLines = String(content ?? '').split('\n')
  const blocks = []
  let inCode = false
  let codeLang = ''
  let codeBuf = []

  for (const raw of rawLines) {
    const trimmed = raw.trim()
    if (trimmed.startsWith('```')) {
      if (!inCode) {
        inCode = true
        codeLang = trimmed.slice(3).trim()
        codeBuf = []
      } else {
        blocks.push({ kind: 'codeblock', lang: codeLang, code: codeBuf.join('\n') })
        inCode = false
        codeLang = ''
        codeBuf = []
      }
      continue
    }

    if (inCode) {
      codeBuf.push(raw)
      continue
    }

    if (!trimmed) {
      blocks.push({ kind: 'spacer' })
      continue
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.*)$/)
    if (headingMatch) {
      blocks.push({ kind: 'heading', level: headingMatch[1].length, tokens: parseInline(headingMatch[2]) })
      continue
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      blocks.push({ kind: 'bullet', tokens: parseInline(trimmed.replace(/^[-*•]\s+/, '')) })
      continue
    }

    const numMatch = trimmed.match(/^(\d+\.)\s+(.*)$/)
    if (numMatch) {
      blocks.push({ kind: 'numbered', num: numMatch[1], tokens: parseInline(numMatch[2]) })
      continue
    }

    blocks.push({ kind: 'text', tokens: parseInline(raw) })
  }

  if (inCode && codeBuf.length > 0) {
    blocks.push({ kind: 'codeblock', lang: codeLang, code: codeBuf.join('\n') })
  }

  return blocks
}

async function loadHistory() {
  if (!user.value?.id) {
    loadingHistory.value = false
    return
  }
  loadingHistory.value = true
  loadError.value = ''

  try {
    // ดึง 60 ข้อความล่าสุด (DESC) แล้ว reverse กลับมาเรียงเก่า -> ใหม่
    const { data, error } = await supabase
      .from('ai_chat_messages')
      .select('id, role, content, created_at')
      .eq('classroom_id', props.classroomId)
      .eq('student_id', user.value.id)
      .order('created_at', { ascending: false })
      .limit(60)

    if (error) {
      console.error('loadChatHistory error:', error)
      loadError.value = 'โหลดประวัติแชทไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
      messages.value = []
    } else {
      messages.value = [...(data ?? [])].reverse()
    }
  } catch (err) {
    console.error('loadChatHistory unexpected error:', err)
    loadError.value = 'โหลดประวัติแชทไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  } finally {
    loadingHistory.value = false
    scrollToBottom(false)
  }
}

async function sendMessage(presetText = null) {
  const text = (typeof presetText === 'string' ? presetText : inputText.value).trim()
  if (!text || sending.value) return
  if (text.length > MAX_MESSAGE_LENGTH) {
    sendError.value = `ข้อความยาวเกินไป (สูงสุด ${MAX_MESSAGE_LENGTH} ตัวอักษร)`
    return
  }

  sendError.value = ''
  sending.value = true
  if (typeof presetText !== 'string') {
    inputText.value = ''
  }

  const tempId = `temp-${crypto.randomUUID()}`
  const optimistic = {
    id: tempId,
    role: 'user',
    content: text,
    created_at: new Date().toISOString(),
  }
  messages.value.push(optimistic)
  scrollToBottom(true)

  try {
    const { data, error } = await supabase.functions.invoke('tutor-chat', {
      body: {
        classroom_id: props.classroomId,
        message: text,
        assignment_id: selectedAssignmentId.value || null,
      },
    })

    if (error) {
      const serverBody = await error?.context?.json?.().catch(() => null)
      throw new Error(serverBody?.error || 'ส่งคำถามไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
    }

    if (!data?.ok) {
      throw new Error(data?.error || 'AI ตอบกลับไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
    }

    const idx = messages.value.findIndex((m) => m.id === tempId)
    if (idx !== -1 && data.user_message) {
      messages.value.splice(idx, 1, data.user_message)
    }
    if (data.assistant_message) {
      messages.value.push(data.assistant_message)
    }
    scrollToBottom(true)
  } catch (err) {
    console.error('tutor-chat error:', err)
    messages.value = messages.value.filter((m) => m.id !== tempId)
    if (!inputText.value) inputText.value = text
    sendError.value = err?.message || 'เชื่อมต่อ AI ติวเตอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  } finally {
    sending.value = false
    // Auto-focus เฉพาะอุปกรณ์ desktop (pointer: fine) เพื่อไม่ให้คีย์บอร์ดมือถือเด้งบังคำตอบ AI
    if (typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches) {
      nextTick(() => textareaRef.value?.focus())
    }
  }
}

function handleKeydown(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    if (canSend.value) sendMessage()
  }
}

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
  clearError.value = ''
  showClearModal.value = true
}

async function clearHistory() {
  if (!user.value?.id || clearing.value) return
  clearing.value = true
  clearError.value = ''

  try {
    const { error } = await supabase
      .from('ai_chat_messages')
      .delete()
      .eq('classroom_id', props.classroomId)
      .eq('student_id', user.value.id)

    if (error) {
      console.error('clearHistory error:', error)
      clearError.value = 'ล้างประวัติแชทไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    } else {
      messages.value = []
      showClearModal.value = false
      toast.success('ล้างประวัติแชทเรียบร้อยแล้ว')
    }
  } finally {
    clearing.value = false
  }
}

onMounted(loadHistory)
watch(() => props.classroomId, loadHistory)
</script>

<template>
  <div class="max-w-[1000px] mx-auto px-3 sm:px-6" :class="standalone ? 'py-3 sm:py-5' : 'py-6 sm:py-8'">
    <section
      class="bg-white border-3 border-dark rounded-2xl shadow-offset overflow-hidden flex flex-col"
      :class="standalone
        ? 'h-[calc(100dvh-var(--navbar-height)-108px)] min-h-[420px]'
        : 'h-[min(72dvh,640px)] min-h-[460px]'">

      <!-- ===== หัวแชทติวเตอร์ ===== -->
      <div class="shrink-0 px-4 sm:px-6 py-3.5 bg-purple-light/60 border-b-3 border-dark flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 sm:w-11 sm:h-11 shrink-0 rounded-xl border-3 border-dark bg-orange flex items-center justify-center shadow-offset-sm -rotate-3">
            <Bot :size="20" :stroke-width="2.5" class="text-dark" />
          </div>
          <div class="min-w-0">
            <h2 class="font-mali font-bold text-[16px] sm:text-[18px] text-dark flex items-center gap-1.5">
              AI ติวเตอร์ประจำห้อง
              <Sparkles :size="15" :stroke-width="2.5" class="text-dark shrink-0" />
            </h2>
            <p class="text-[12px] text-dark/70 truncate">
              อ้างอิงเนื้อหาจริงของห้อง {{ classroom?.name || '' }}
              <template v-if="assignments.length > 0"> · {{ assignments.length }} บทเรียน/การบ้าน</template>
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <router-link v-if="!standalone"
            :to="{ name: 'student-tutor-chat', params: { id: classroomId }, query: selectedAssignmentId ? { assignment: selectedAssignmentId } : {} }"
            aria-label="เปิด AI ติวเตอร์แบบเต็มหน้าจอ"
            class="inline-flex items-center justify-center gap-1.5 min-w-[40px] h-10 px-3 rounded-xl border-2 border-dark bg-white text-[12px] font-bold text-dark
                   shadow-offset-xs hover:-translate-y-0.5 hover:bg-gray-light transition">
            <Maximize2 :size="14" :stroke-width="2.5" />
            <span class="hidden sm:inline">เปิดหน้าเต็ม</span>
          </router-link>

          <button v-if="messages.length > 0" type="button" @click="openClearModal"
            aria-label="ล้างประวัติแชท"
            class="inline-flex items-center justify-center gap-1.5 min-w-[40px] h-10 px-3 rounded-xl border-2 border-dark bg-white text-[12px] font-bold text-danger-text
                   shadow-offset-xs hover:-translate-y-0.5 hover:bg-red-50 transition">
            <Trash2 :size="14" :stroke-width="2.5" />
            <span class="hidden sm:inline">ล้างแชท</span>
          </button>
        </div>
      </div>

      <!-- ===== แถบเลือกหัวข้อบทเรียน/การบ้านเพื่อโฟกัส ===== -->
      <div v-if="recentAssignments.length > 0"
        class="shrink-0 px-4 sm:px-6 py-2 bg-gray-light border-b-2 border-dark/20 flex items-center gap-2 overflow-x-auto">
        <span class="inline-flex items-center gap-1 text-[11.5px] font-bold text-gray shrink-0">
          <BookOpen :size="13" :stroke-width="2.5" />
          โฟกัสเรื่อง:
        </span>
        <button type="button" @click="selectedAssignmentId = null"
          class="px-3 py-1.5 rounded-full border-2 border-dark text-[11.5px] font-bold whitespace-nowrap transition"
          :class="!selectedAssignmentId ? 'bg-dark text-white' : 'bg-white text-dark hover:bg-purple-light/60'">
          ทั้งหมดในห้อง
        </button>
        <button v-for="a in recentAssignments.slice(0, 12)" :key="a.id" type="button"
          @click="selectedAssignmentId = selectedAssignmentId === a.id ? null : a.id"
          class="px-3 py-1.5 rounded-full border-2 border-dark text-[11.5px] font-semibold whitespace-nowrap max-w-[200px] truncate transition"
          :class="selectedAssignmentId === a.id ? 'bg-orange text-dark font-bold' : 'bg-white text-dark hover:bg-purple-light/60'"
          :title="a.title">
          {{ a.title }}
        </button>
      </div>

      <!-- แบนเนอร์บอกหัวข้อที่โฟกัสอยู่ -->
      <div v-if="selectedAssignment"
        class="shrink-0 px-4 sm:px-6 py-2 bg-[#fff0d6] border-b-2 border-dark/20 flex items-center justify-between gap-2 text-[12px]">
        <p class="text-dark truncate">
          <span class="font-bold">กำลังอ้างอิงงาน:</span> {{ selectedAssignment.title }}
        </p>
        <button type="button" @click="selectedAssignmentId = null" aria-label="ยกเลิกการโฟกัสงาน"
          class="shrink-0 w-7 h-7 rounded-full border-2 border-dark bg-white flex items-center justify-center hover:bg-gray-light transition">
          <X :size="13" :stroke-width="3" />
        </button>
      </div>

      <!-- ===== พื้นที่ข้อความแชท ===== -->
      <div ref="scrollContainer"
        class="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-5 flex flex-col gap-4 bg-[#faf9fc]">

        <!-- กำลังโหลดประวัติ -->
        <div v-if="loadingHistory" class="flex-1 flex flex-col items-center justify-center gap-2 py-12 text-gray text-[13px]">
          <RefreshCw :size="20" :stroke-width="2.5" class="animate-spin text-dark" />
          กำลังโหลดประวัติแชท...
        </div>

        <!-- โหลดประวัติไม่สำเร็จ -->
        <div v-else-if="loadError" class="flex-1 flex flex-col items-center justify-center gap-3 py-10 text-center">
          <p class="text-[13px] text-danger-text font-medium bg-red-50 border-2 border-danger rounded-xl px-4 py-2.5">
            {{ loadError }}
          </p>
          <button type="button" @click="loadHistory"
            class="px-4 py-2 rounded-xl border-2 border-dark bg-white text-[13px] font-bold shadow-offset-sm hover:-translate-y-0.5 transition">
            ลองใหม่อีกครั้ง
          </button>
        </div>

        <!-- ยังไม่มีข้อความ -->
        <div v-else-if="messages.length === 0" class="my-auto py-4 flex flex-col items-center text-center gap-4">
          <div class="w-16 h-16 rounded-2xl border-3 border-dark bg-purple-light flex items-center justify-center shadow-offset-sm -rotate-3">
            <Bot :size="30" :stroke-width="2.5" class="text-dark" />
          </div>
          <div class="max-w-md">
            <h3 class="font-mali font-bold text-[18px] text-dark">สวัสดี! มีเรื่องไหนในห้องเรียนที่อยากถามไหม?</h3>
            <p class="text-[13px] text-gray mt-1.5 leading-relaxed">
              ฉันช่วยอธิบายบทเรียน สรุปเนื้อหา และใบ้แนวทางทำการบ้านทีละขั้นได้ โดยอ้างอิงจากเนื้อหาในห้องนี้โดยตรง
            </p>
          </div>

          <div class="w-full max-w-xl grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-1">
            <button v-for="(prompt, i) in starterPrompts" :key="i" type="button"
              @click="sendMessage(prompt)" :disabled="sending"
              class="text-left px-3.5 py-2.5 rounded-xl border-2 border-dark bg-white text-[12.5px] font-semibold text-dark
                     shadow-offset-sm hover:-translate-y-0.5 hover:bg-purple-light/40 transition disabled:opacity-50">
              {{ prompt }}
            </button>
          </div>
        </div>

        <!-- รายการข้อความ -->
        <template v-else>
          <div v-for="msg in messages" :key="msg.id"
            class="flex items-start gap-2.5"
            :class="msg.role === 'user' ? 'justify-end' : 'justify-start'">

            <div v-if="msg.role !== 'user'"
              class="w-8 h-8 shrink-0 rounded-full border-2 border-dark bg-purple-light flex items-center justify-center mt-0.5">
              <Bot :size="16" :stroke-width="2.5" class="text-dark" />
            </div>

            <div class="max-w-[88%] sm:max-w-[78%] flex flex-col gap-1"
              :class="msg.role === 'user' ? 'items-end' : 'items-start'">

              <div v-if="msg.role === 'user'"
                class="px-4 py-2.5 rounded-2xl rounded-tr-none border-2 border-dark bg-[#fff0d6] text-dark text-[13.5px] leading-relaxed whitespace-pre-wrap break-words shadow-offset-sm">
                {{ msg.content }}
              </div>

              <div v-else
                class="px-4 py-3 rounded-2xl rounded-tl-none border-2 border-dark bg-white text-dark text-[13.5px] leading-relaxed break-words shadow-offset-sm flex flex-col gap-1.5">
                <template v-for="(block, bi) in parseBlocks(msg.content)" :key="bi">
                  <div v-if="block.kind === 'spacer'" class="h-1" />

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
                    <span class="mt-2 w-1.5 h-1.5 rounded-full bg-dark shrink-0" />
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

              <!-- เวลา + ปุ่มคัดลอก -->
              <div class="flex items-center gap-2 px-1">
                <span class="text-[11px] text-gray font-mono tabular-nums">{{ formatTime(msg.created_at) }}</span>
                <button v-if="msg.role !== 'user'" type="button" @click="copyReply(msg)"
                  class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-gray hover:text-dark hover:bg-gray-light transition">
                  <Check v-if="copiedId === msg.id" :size="12" :stroke-width="3" class="text-green-dark" />
                  <Copy v-else :size="12" :stroke-width="2.5" />
                  {{ copiedId === msg.id ? 'คัดลอกแล้ว' : 'คัดลอก' }}
                </button>
              </div>
            </div>
          </div>

          <!-- กำลังคิดคำตอบ -->
          <div v-if="sending" class="flex items-start gap-2.5" aria-live="polite">
            <div class="w-8 h-8 shrink-0 rounded-full border-2 border-dark bg-purple-light flex items-center justify-center mt-0.5">
              <Bot :size="16" :stroke-width="2.5" class="text-dark" />
            </div>
            <div class="px-4 py-3 rounded-2xl rounded-tl-none border-2 border-dark bg-white shadow-offset-sm inline-flex items-center gap-2.5 text-[13px] text-gray">
              <span class="pending-dots"><i></i><i></i><i></i></span>
              AI ติวเตอร์กำลังคิดคำตอบ...
            </div>
          </div>
        </template>
      </div>

      <!-- ===== กล่องพิมพ์ข้อความ ===== -->
      <div class="shrink-0 px-3.5 sm:px-6 py-3 bg-white border-t-3 border-dark flex flex-col gap-2">
        <p v-if="sendError" role="alert"
          class="flex items-center gap-1.5 text-[12.5px] text-danger-text font-medium bg-red-50 border-2 border-danger rounded-xl px-3 py-2">
          <AlertTriangle :size="14" :stroke-width="2.5" class="shrink-0" />
          {{ sendError }}
        </p>

        <form @submit.prevent="sendMessage()" class="flex items-end gap-2">
          <div class="flex-1 min-w-0 relative">
            <textarea ref="textareaRef" v-model="inputText" rows="2" :maxlength="MAX_MESSAGE_LENGTH"
              :disabled="sending" @keydown="handleKeydown" aria-label="พิมพ์คำถามถึง AI ติวเตอร์"
              placeholder="พิมพ์คำถามเกี่ยวกับบทเรียนหรือการบ้าน..."
              class="w-full px-3.5 py-2.5 rounded-xl border-2 border-dark text-[13.5px] text-dark leading-relaxed resize-none outline-none focus:bg-gray-light transition disabled:opacity-60" />
          </div>
          <button type="submit" :disabled="!canSend" aria-label="ส่งข้อความ"
            class="h-[46px] min-w-[46px] px-4 sm:px-5 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[13.5px]
                   inline-flex items-center justify-center gap-1.5 shrink-0
                   shadow-offset-sm hover:-translate-y-0.5 transition disabled:opacity-40 disabled:pointer-events-none">
            <Send :size="15" :stroke-width="2.5" />
            <span class="hidden sm:inline">ส่ง</span>
          </button>
        </form>

        <div class="flex items-center justify-between gap-2 text-[11px] text-gray flex-wrap">
          <span>AI ติวเตอร์ช่วยอธิบายและใบ้แนวทาง (ไม่เฉลยคำตอบตรงๆ) · ควรตรวจสอบความถูกต้องอีกครั้ง</span>
          <span class="font-mono tabular-nums" :class="inputText.length > MAX_MESSAGE_LENGTH - 100 ? 'text-danger-text font-bold' : ''">
            {{ inputText.length }}/{{ MAX_MESSAGE_LENGTH }}
          </span>
        </div>
      </div>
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
