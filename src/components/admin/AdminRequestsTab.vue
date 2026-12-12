<script setup>
// แท็บ "คำขอครู": อนุมัติ / ปฏิเสธผู้ขอเป็นครู
import { ref, computed, onMounted } from 'vue'
import { Check, X, RefreshCw } from 'lucide-vue-next'
import { supabase } from '../../lib/supabase.js'
import { toast } from '../../composables/useToast.js'
import { fmtDateTime, fullName, userInitials, card } from '../../lib/adminFormat.js'
import ConfirmModal from './ConfirmModal.vue'

const emit = defineEmits(['changed', 'count'])

const error = ref('')
const loading = ref(true)
const requests = ref([])
const target = ref(null) // { user, approve }
const working = ref(false)

const dlgOpen = computed({
  get: () => !!target.value,
  set: (v) => {
    if (!v && !working.value) target.value = null
  },
})

async function load() {
  loading.value = true
  error.value = ''
  const { data, error: e } = await supabase.rpc('admin_list_teacher_requests')
  loading.value = false
  if (e) {
    console.error('loadRequests error:', e)
    error.value = 'โหลดคำขอเป็นครูไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    return
  }
  requests.value = data ?? []
  emit('count', requests.value.length)
}

function ask(user, approve) {
  target.value = { user, approve }
}

async function confirmAction() {
  if (!target.value || working.value) return
  const { user, approve } = target.value
  const userName = fullName(user)
  working.value = true
  error.value = ''
  const { error: e } = await supabase.rpc(
    approve ? 'admin_approve_teacher' : 'admin_reject_teacher',
    { p_user_id: user.id },
  )
  working.value = false
  target.value = null

  if (e) {
    console.error('review error:', e)
    const msg = e.message?.includes('not pending')
      ? 'คำขอนี้ถูกดำเนินการไปแล้ว'
      : 'ดำเนินการไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    error.value = msg
    toast.error(msg)
  } else {
    toast.success(approve ? `อนุมัติ ${userName} เป็นครูแล้ว` : `ปฏิเสธคำขอของ ${userName} แล้ว`)
  }
  await load()
  emit('changed', requests.value.length)
}

onMounted(load)
</script>

<template>
  <div class="flex flex-col gap-5">
    <div
      v-if="error"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-danger bg-red-50 px-4 py-3 text-[13px] text-danger-text"
    >
      <span>{{ error }}</span>
      <button
        type="button"
        @click="load"
        class="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border-2 border-dark bg-white text-dark font-bold text-[12.5px] shadow-offset-xs hover:bg-gray-light transition"
      >
        <RefreshCw :size="14" :stroke-width="2.5" aria-hidden="true" />
        ลองใหม่
      </button>
    </div>

    <section :class="card" class="flex flex-col gap-3">
      <!-- Skeleton loading -->
      <template v-if="loading && requests.length === 0">
        <div
          v-for="n in 3"
          :key="n"
          class="flex items-center gap-3 border-2 border-dark/20 rounded-xl px-4 py-3 animate-pulse"
        >
          <div class="w-10 h-10 rounded-full bg-dark/10 shrink-0"></div>
          <div class="flex-1 min-w-0 flex flex-col gap-2">
            <div class="h-4 w-40 max-w-full bg-dark/10 rounded"></div>
            <div class="h-3 w-56 max-w-full bg-dark/10 rounded"></div>
          </div>
          <div class="hidden sm:flex gap-2">
            <div class="h-10 w-24 bg-dark/10 rounded-lg"></div>
            <div class="h-10 w-24 bg-dark/10 rounded-lg"></div>
          </div>
        </div>
      </template>

      <p
        v-else-if="requests.length === 0"
        class="border-2 border-dashed border-dark/30 rounded-xl p-8 text-center text-gray text-[13.5px]"
      >
        ไม่มีคำขอที่รออนุมัติในขณะนี้
      </p>

      <div
        v-for="u in requests"
        :key="u.id"
        class="flex flex-col sm:flex-row sm:items-center gap-3 border-2 border-dark rounded-xl px-4 py-3 bg-white"
      >
        <div class="flex items-center gap-3 flex-1 min-w-0">
          <div class="w-11 h-11 shrink-0 rounded-full border-2 border-dark overflow-hidden bg-purple-light flex items-center justify-center font-mali font-bold text-[13px] text-dark">
            <img v-if="u.img" :src="u.img" class="w-full h-full object-cover" :alt="`รูปโปรไฟล์ ${fullName(u)}`" />
            <span v-else aria-hidden="true">{{ userInitials(u) }}</span>
          </div>

          <div class="flex-1 min-w-0">
            <p class="font-semibold text-[14px] text-dark [overflow-wrap:anywhere]">{{ fullName(u) }}</p>
            <p class="text-[12px] text-gray [overflow-wrap:anywhere] tabular-nums">
              {{ u.email }} · ขอเมื่อ {{ u.teacher_requested_at ? fmtDateTime(u.teacher_requested_at) : '-' }}
            </p>
          </div>
        </div>

        <div class="flex items-center justify-end gap-2 shrink-0 sm:ml-auto">
          <button
            type="button"
            @click="ask(u, false)"
            class="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-2 sm:px-4 py-2 rounded-xl border-2 border-dark bg-white text-danger-text text-[13px] font-bold hover:bg-red-50 active:translate-y-0.5 transition"
          >
            <X :size="15" :stroke-width="3" aria-hidden="true" />
            ปฏิเสธ
          </button>
          <button
            type="button"
            @click="ask(u, true)"
            class="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-2 sm:px-4 py-2 rounded-xl border-2 border-dark bg-green-dark text-white text-[13px] font-bold shadow-offset-xs hover:bg-green-800 hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none transition"
          >
            <Check :size="15" :stroke-width="3" aria-hidden="true" />
            อนุมัติ
          </button>
        </div>
      </div>
    </section>

    <ConfirmModal
      v-model="dlgOpen"
      :title="target?.approve ? 'อนุมัติเป็นครู?' : 'ปฏิเสธคำขอ?'"
      :confirm-text="target?.approve ? 'อนุมัติสิทธิ์ครู' : 'ปฏิเสธคำขอ'"
      :variant="target?.approve ? 'success' : 'danger'"
      :loading="working"
      @confirm="confirmAction"
    >
      <template v-if="target">
        <span class="font-semibold text-dark">{{ fullName(target.user) }}</span>
        <template v-if="target.approve"> จะได้รับสิทธิ์ครูทันทีและมีแจ้งเตือนในแอป</template>
        <template v-else> จะไม่ได้รับสิทธิ์ครูและยังคงสถานะเดิม</template>
      </template>
    </ConfirmModal>
  </div>
</template>
