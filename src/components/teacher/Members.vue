<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '../../lib/supabase'
import { toast } from '../../composables/useToast.js'
import BaseModal from '../BaseModal.vue'
import { Users, Search, KeyRound, Copy, Check, UserX, TriangleAlert, X, ChevronRight } from 'lucide-vue-next'

const props = defineProps({
  classroomId: { type: String, required: true },
  classCode: { type: String, default: '' },
  members: { type: Array, default: () => [] },
  membersLoading: { type: Boolean, default: false },
})

const emit = defineEmits(['reload-members'])
const router = useRouter()

function openStudent(studentId) {
  router.push({
    name: 'teacher-student-overview',
    params: { id: props.classroomId, studentId },
  })
}

const search = ref('')
const copied = ref(false)

const filteredMembers = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return props.members
  return props.members.filter((m) => {
    const fullName = `${m.profiles?.name ?? ''} ${m.profiles?.lastname ?? ''}`.toLowerCase()
    return fullName.includes(q)
  })
})

function initials(m) {
  const text = `${m.profiles?.name?.[0] ?? ''}${m.profiles?.lastname?.[0] ?? ''}`.trim()
  return text || '?'
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(props.classCode)
    copied.value = true
    toast.success('คัดลอกรหัสเข้าห้องเรียนแล้ว')
    setTimeout(() => (copied.value = false), 1500)
  } catch (err) {
    console.error('copyCode failed:', err)
    toast.error('คัดลอกรหัสไม่สำเร็จ กรุณาคัดลอกด้วยตนเอง')
  }
}

// --- Modal ยืนยันการลบสมาชิก ---
const showRemoveModal = ref(false)
const memberToRemove = ref(null)
const removing = ref(false)
const removeError = ref('')

function requestRemoveMember(studentId, studentName) {
  removeError.value = ''
  memberToRemove.value = { studentId, studentName }
  showRemoveModal.value = true
}

function cancelRemoveMember() {
  if (removing.value) return
  showRemoveModal.value = false
  memberToRemove.value = null
  removeError.value = ''
}

async function confirmRemoveMember() {
  if (!memberToRemove.value || removing.value) return
  const { studentId, studentName } = memberToRemove.value

  removing.value = true
  removeError.value = ''

  try {
    const { error } = await supabase
      .from('classroom_enrollments')
      .delete()
      .eq('classroom_id', props.classroomId)
      .eq('student_id', studentId)

    if (error) {
      console.error('removeMember error:', error)
      removeError.value = 'ลบสมาชิกออกจากห้องไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
      return
    }

    showRemoveModal.value = false
    memberToRemove.value = null
    toast.success(`ลบ "${studentName}" ออกจากห้องเรียนแล้ว`)
    emit('reload-members')
  } catch (err) {
    console.error('removeMember unexpected error:', err)
    removeError.value = 'เกิดข้อผิดพลาดในการเชื่อมต่อ กรุณาลองใหม่อีกครั้ง'
  } finally {
    removing.value = false
  }
}
</script>

<template>
  <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
    <!-- รหัสเข้าห้อง -->
    <div class="bg-purple-light border-3 border-dark rounded-2xl shadow-offset p-5 mb-6
                flex items-center justify-between gap-4 flex-wrap">
      <div class="flex items-center gap-4 min-w-0">
        <div class="w-12 h-12 shrink-0 rounded-full border-3 border-dark bg-white flex items-center justify-center">
          <KeyRound :size="20" :stroke-width="2.5" />
        </div>
        <div class="min-w-0">
          <p class="text-[11px] font-bold text-dark/70 font-mono uppercase">รหัสเข้าห้องเรียน</p>
          <p class="font-code font-bold text-[18px] sm:text-[22px] text-dark tracking-wider break-all">{{ classCode }}</p>
        </div>
      </div>
      <button type="button" @click="copyCode"
        class="inline-flex items-center gap-1.5 border-2 border-dark rounded-xl px-4 py-2.5
               font-bold text-[13px] bg-white shadow-offset-xs hover:bg-orange hover:-translate-y-0.5 transition">
        <component :is="copied ? Check : Copy" :size="14" :stroke-width="2.5" />
        {{ copied ? 'คัดลอกแล้ว' : 'คัดลอกรหัส' }}
      </button>
    </div>

    <!-- หัวข้อ + ค้นหา -->
    <div class="flex items-center justify-between gap-4 mb-4 flex-wrap">
      <div>
        <h2 class="font-mali text-xl font-bold text-dark flex items-center gap-2">
          <Users :size="20" :stroke-width="2.5" />
          สมาชิก
          <span class="text-[13px] text-gray font-mitr font-normal tabular-nums">({{ members.length }} คน)</span>
        </h2>
        <p v-if="members.length > 0" class="text-[12px] text-gray mt-0.5">
          คลิกที่ชื่อนักเรียนเพื่อดูภาพรวมคะแนนและวิเคราะห์จุดอ่อนด้วย AI
        </p>
      </div>

      <div class="relative w-full sm:w-auto">
        <Search :size="15" class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none" />
        <input v-model="search" type="text" placeholder="ค้นหาชื่อนักเรียน..." aria-label="ค้นหาชื่อนักเรียน"
          class="pl-9 pr-9 py-2 text-[13.5px] border-3 border-dark rounded-xl
                 bg-white focus:outline-none focus:bg-purple-light/30 transition w-full sm:w-[230px]" />
        <button v-if="search" type="button" @click="search = ''" aria-label="ล้างคำค้นหา"
          class="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-dark hover:bg-orange transition">
          <X :size="13" :stroke-width="3" />
        </button>
      </div>
    </div>

    <!-- Grid สมาชิก -->
    <div v-if="membersLoading" class="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      <div v-for="n in 8" :key="n" class="h-[68px] border-3 border-dark rounded-xl bg-white animate-pulse" />
    </div>

    <p v-else-if="members.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
      ยังไม่มีสมาชิกในห้องนี้ แชร์รหัส <span class="font-code font-bold text-dark">{{ classCode }}</span> ให้นักเรียนเข้าร่วมได้เลย
    </p>

    <p v-else-if="filteredMembers.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-gray text-[13.5px] text-center">
      ไม่พบชื่อ "{{ search }}"
    </p>

    <div v-else class="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      <div v-for="member in filteredMembers" :key="member.student_id"
        role="link" tabindex="0"
        :aria-label="`ดูภาพรวมของ ${member.profiles?.name ?? ''} ${member.profiles?.lastname ?? ''}`"
        @click="openStudent(member.student_id)"
        @keydown.enter="openStudent(member.student_id)"
        @keydown.space.prevent="openStudent(member.student_id)"
        class="group bg-white border-3 border-dark rounded-xl shadow-offset-sm p-3 cursor-pointer
               flex items-center gap-2.5 hover:-translate-y-1 hover:shadow-offset transition">
        <div class="w-9 h-9 shrink-0 rounded-full border-2 border-dark bg-purple-light overflow-hidden
                    flex items-center justify-center font-mali font-bold text-[13px] text-dark">
          <img v-if="member.profiles?.img" :src="member.profiles.img"
            :alt="`${member.profiles?.name ?? ''} ${member.profiles?.lastname ?? ''}`"
            class="w-full h-full object-cover" />
          <template v-else>{{ initials(member) }}</template>
        </div>
        <div class="flex-1 min-w-0">
          <p class="text-[13px] sm:text-[13.5px] font-medium text-dark truncate">
            {{ member.profiles?.name }} {{ member.profiles?.lastname }}
          </p>
          <span class="inline-flex items-center gap-0.5 text-[11px] text-purple-dark font-semibold">
            ดูภาพรวม
            <ChevronRight :size="11" :stroke-width="2.5" class="group-hover:translate-x-0.5 transition" />
          </span>
        </div>
        <button type="button"
          :aria-label="`ลบ ${member.profiles?.name ?? ''} ${member.profiles?.lastname ?? ''} ออกจากห้อง`"
          title="ลบออกจากห้อง"
          @click.stop="requestRemoveMember(member.student_id, `${member.profiles?.name ?? ''} ${member.profiles?.lastname ?? ''}`.trim())"
          class="shrink-0 w-9 h-9 rounded-full border-2 border-dark flex items-center justify-center
                 text-danger-text bg-white hover:bg-red-50 transition">
          <UserX :size="15" :stroke-width="2.5" />
        </button>
      </div>
    </div>

    <BaseModal v-model="showRemoveModal" title="ลบสมาชิกออกจากห้อง" :busy="removing" header-bg="bg-red-50"
      max-width="max-w-[380px]" @close="cancelRemoveMember">
      <template #icon>
        <div class="w-8 h-8 rounded-full border-2 border-danger bg-white flex items-center justify-center shrink-0">
          <TriangleAlert :size="16" :stroke-width="2.5" class="text-danger" />
        </div>
      </template>

      <div class="flex flex-col gap-3">
        <p class="text-[13.5px] text-dark leading-relaxed">
          ต้องการลบ <span class="font-bold">"{{ memberToRemove?.studentName }}"</span>
          ออกจากห้องเรียนใช่ไหม?
        </p>
        <p v-if="removeError" role="alert"
          class="text-[12.5px] text-danger-text font-medium bg-red-50 border-2 border-danger rounded-lg px-3 py-2">
          {{ removeError }}
        </p>
      </div>

      <template #footer>
        <div class="flex gap-3">
          <button type="button" @click="cancelRemoveMember" :disabled="removing"
            class="flex-1 px-4 py-2.5 rounded-xl border-2 border-dark bg-white font-semibold text-[13px] shadow-offset-xs hover:-translate-y-0.5 transition disabled:opacity-50">
            ยกเลิก
          </button>
          <button type="button" @click="confirmRemoveMember" :disabled="removing"
            class="flex-1 px-4 py-2.5 rounded-xl border-2 border-dark bg-danger text-white font-bold text-[13px] shadow-offset-xs hover:bg-red-700 hover:-translate-y-0.5 transition disabled:opacity-50">
            {{ removing ? 'กำลังลบ...' : 'ลบออกจากห้อง' }}
          </button>
        </div>
      </template>
    </BaseModal>
  </div>
</template>
