<script setup>
import { ref, computed, watch } from 'vue'
import { Trash2, Pencil, Plus, RefreshCw, AlertCircle } from 'lucide-vue-next'
import { supabase } from '../lib/supabase'
import { useAuth } from '../composables/useAuth'
import { useToast } from '../composables/useToast'
import { getClassroomColorById } from '../lib/classroomColors'
import { formatFirstName, formatFullName } from '../lib/formatName'
import ClassroomCard from './ClassroomCard.vue'
import DeleteModal from './teacher/DeleteModal.vue'
import EditClassroomModal from './teacher/EditModal.vue'
import { deleteClassroom } from '../composables/classroomActions.js'

const hoveredDeleteId = ref(null)
const hoveredEditId = ref(null)

const emit = defineEmits(['open-create', 'open-join'])
const { profile } = useAuth()
const { toast } = useToast()

const props = defineProps({
  searchQuery: { type: String, default: '' },
})

const classrooms = ref([])
const loading = ref(true)
const loadError = ref('')

const filteredClassrooms = computed(() => {
  const q = props.searchQuery.trim().toLowerCase()
  return classrooms.value
    .filter((room) => {
      if (!q) return true
      const name = String(room.name ?? '').toLowerCase()
      const grade = String(room.gradeLevel ?? '').toLowerCase()
      const teacher = String(room.teacherName ?? '').toLowerCase()
      return name.includes(q) || grade.includes(q) || teacher.includes(q)
    })
    .map((room) => {
      const color = getClassroomColorById(room.id)
      return {
        ...room,
        colorFrom: color.from,
        colorTo: color.to,
      }
    })
})

// --- แก้ไขห้องเรียน (ครูเท่านั้น) ---
const showEditModal = ref(false)
const classroomToEdit = ref(null)

function openEditModal(room) {
  hoveredEditId.value = null
  classroomToEdit.value = room
  showEditModal.value = true
}

async function handleEditSaved() {
  showEditModal.value = false
  classroomToEdit.value = null
  toast.success('บันทึกข้อมูลห้องเรียนแล้ว')
  await loadClassrooms()
}

function getColorPair(id) {
  const { from, to } = getClassroomColorById(id)
  return { colorFrom: from, colorTo: to }
}

async function loadTeacherClassrooms() {
  const { data: rooms, error } = await supabase.rpc('get_teacher_classrooms')

  if (error) {
    console.error('loadTeacherClassrooms error:', error)
    throw error
  }

  return (rooms ?? []).map((room) => {
    const badges = []
    if (room.ungraded > 0) badges.push({ label: `รอตรวจงาน ${room.ungraded}`, type: 'pending' })
    if (room.pending_requests > 0) badges.push({ label: `คำขอเข้าร่วม ${room.pending_requests}`, type: 'alert' })

    return {
      id: room.id,
      name: room.name,
      gradeLevel: room.grade_level,
      teacherName: formatFullName(profile.value.name, profile.value.lastname),
      avatarImg: profile.value.img,
      memberCount: room.member_count ?? 0,
      badges,
      emptyLabel: 'ไม่มีงานให้ตรวจ',
      ...getColorPair(room.id),
    }
  })
}

async function loadStudentClassrooms() {
  const { data: rooms, error } = await supabase.rpc('get_student_classrooms')

  if (error) {
    console.error('loadStudentClassrooms error:', error)
    throw error
  }

  return (rooms ?? []).map((room) => {
    const badges =
      room.pending_count > 0
        ? [{ label: `งานที่ต้องส่ง ${room.pending_count}`, type: 'pending' }]
        : [{ label: 'ส่งครบแล้ว', type: 'done' }]

    return {
      id: room.id,
      name: room.name,
      gradeLevel: room.grade_level,
      teacherName: formatFirstName(room.teacher_name),
      avatarImg: room.teacher_img,
      memberCount: room.member_count ?? 0,
      badges,
      emptyLabel: 'ไม่มีงานให้ส่ง',
      ...getColorPair(room.id),
    }
  })
}

async function loadClassrooms() {
  loading.value = true
  loadError.value = ''
  try {
    classrooms.value =
      profile.value?.role === 'teacher'
        ? await loadTeacherClassrooms()
        : await loadStudentClassrooms()
  } catch (err) {
    console.error('loadClassrooms unexpected error:', err)
    loadError.value = 'โหลดรายชื่อห้องเรียนไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่'
    classrooms.value = []
  } finally {
    loading.value = false
  }
}

watch(
  () => profile.value?.id,
  (id) => {
    if (!id) return
    loadClassrooms()
  },
  { immediate: true }
)

// --- ลบห้องเรียน (ครูเท่านั้น) ---
const showDeleteModal = ref(false)
const classroomToDelete = ref(null)
const deleting = ref(false)
const deleteError = ref('')

function openDeleteModal(room) {
  hoveredDeleteId.value = null
  classroomToDelete.value = room
  deleteError.value = ''
  showDeleteModal.value = true
}

function closeDeleteModal() {
  if (deleting.value) return
  showDeleteModal.value = false
}

async function handleDeleteConfirm() {
  if (!classroomToDelete.value) return

  deleting.value = true
  deleteError.value = ''

  try {
    const result = await deleteClassroom(classroomToDelete.value.id)

    if (!result.success) {
      deleteError.value = result.error
      return
    }

    showDeleteModal.value = false
    classroomToDelete.value = null
    toast.success('ลบห้องเรียนเรียบร้อยแล้ว')
    await loadClassrooms()
  } catch (err) {
    console.error('handleDeleteConfirm error:', err)
    deleteError.value = 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง'
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <!-- Structural Skeletons matching real ClassroomCard height (~208px) -->
  <div
    v-if="loading"
    aria-busy="true"
    aria-label="กำลังโหลดห้องเรียน"
    class="grid gap-6 sm:gap-7"
    style="grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));"
  >
    <div
      v-for="n in 3"
      :key="n"
      class="bg-white border-3 border-dark/25 rounded-2xl overflow-hidden flex flex-col animate-pulse"
    >
      <div class="relative h-[104px] bg-gray-200 border-b-3 border-dark/20 px-4 pt-4">
        <div class="h-5 w-3/5 rounded-md bg-gray-300 mb-2.5" />
        <div class="h-3.5 w-1/3 rounded-md bg-gray-300/80 mb-2" />
        <div class="h-3 w-2/5 rounded-md bg-gray-300/60" />
        <div class="absolute -bottom-[24px] right-4 w-[52px] h-[52px] rounded-full bg-gray-200 border-3 border-dark/20" />
      </div>
      <div class="min-h-[48px]" />
      <div class="border-t-2 border-dashed border-gray-200 px-4 py-3.5 flex items-center justify-between">
        <div class="h-4 w-16 rounded bg-gray-200" />
        <div class="h-6 w-24 rounded-full bg-gray-200" />
      </div>
    </div>
  </div>

  <!-- API Error State with Retry -->
  <div
    v-else-if="loadError"
    role="alert"
    class="bg-white border-3 border-dark rounded-2xl shadow-offset p-6 sm:p-8 text-center max-w-[480px] mx-auto"
  >
    <div class="mx-auto w-12 h-12 rounded-2xl border-2 border-dark bg-red-50 flex items-center justify-center mb-3">
      <AlertCircle :size="24" :stroke-width="2.5" class="text-danger-text" />
    </div>
    <h3 class="font-mali font-bold text-lg text-dark">ไม่สามารถโหลดห้องเรียนได้</h3>
    <p class="text-[13.5px] text-gray mt-1.5 mb-5">{{ loadError }}</p>
    <button
      type="button"
      @click="loadClassrooms"
      class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border-2 border-dark bg-orange text-dark font-bold text-[14px] shadow-offset-sm hover:-translate-y-0.5 active:translate-y-0.5 active:shadow-none transition"
    >
      <RefreshCw :size="15" :stroke-width="2.5" />
      ลองใหม่อีกครั้ง
    </button>
  </div>

  <template v-else>
    <div
      class="grid gap-6 sm:gap-7 pb-20 sm:pb-6"
      style="grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));"
    >
      <div
        v-for="room in filteredClassrooms"
        :key="room.id"
        class="relative group transition-transform duration-200"
        :class="(hoveredDeleteId === room.id || hoveredEditId === room.id) ? '-translate-x-0.5 -translate-y-0.5' : ''"
      >
        <router-link :to="`/classroom/${room.id}`" class="block h-full rounded-2xl">
          <ClassroomCard v-bind="room" :has-actions="profile?.role === 'teacher'" />
        </router-link>

        <div
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 z-[5] rounded-2xl border-4 border-danger bg-danger/10 shadow-[6px_6px_0_0_#dc2626] transition-opacity duration-200"
          :class="hoveredDeleteId === room.id ? 'opacity-100' : 'opacity-0'"
        />

        <div
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 z-[5] rounded-2xl border-4 border-purple-dark bg-purple-light/30 transition-opacity duration-200"
          :class="hoveredEditId === room.id ? 'opacity-100' : 'opacity-0'"
        />

        <div v-if="profile?.role === 'teacher'" class="absolute top-2.5 right-2.5 z-10 flex gap-1.5">
          <button
            type="button"
            :aria-label="`แก้ไขห้องเรียน ${room.name}`"
            title="แก้ไขห้องเรียน"
            @click="openEditModal(room)"
            @mouseenter="hoveredEditId = room.id"
            @mouseleave="hoveredEditId = null"
            @focus="hoveredEditId = room.id"
            @blur="hoveredEditId = null"
            class="w-10 h-10 rounded-full border-2 border-dark flex items-center justify-center shadow-offset-xs md:opacity-0 md:translate-x-3 md:group-hover:transition-all md:group-hover:duration-200 md:group-hover:opacity-100 md:group-hover:translate-x-0 md:focus-visible:opacity-100 md:focus-visible:translate-x-0 transition"
            :class="hoveredEditId === room.id ? 'bg-purple text-dark scale-105' : 'bg-white/90 text-dark'"
          >
            <Pencil
              :size="15"
              :stroke-width="2.5"
              class="transition-transform duration-200"
              :class="hoveredEditId === room.id ? '-rotate-12' : ''"
            />
          </button>

          <button
            type="button"
            :aria-label="`ลบห้องเรียน ${room.name}`"
            title="ลบห้องเรียน"
            @click="openDeleteModal(room)"
            @mouseenter="hoveredDeleteId = room.id"
            @mouseleave="hoveredDeleteId = null"
            @focus="hoveredDeleteId = room.id"
            @blur="hoveredDeleteId = null"
            class="w-10 h-10 rounded-full border-2 border-dark flex items-center justify-center shadow-offset-xs md:opacity-0 md:translate-x-3 md:group-hover:transition-all md:group-hover:duration-200 md:group-hover:opacity-100 md:group-hover:translate-x-0 md:focus-visible:opacity-100 md:focus-visible:translate-x-0 transition"
            :class="hoveredDeleteId === room.id ? 'bg-danger text-white scale-105' : 'bg-white/90 text-danger-text'"
          >
            <Trash2 :size="15" :stroke-width="2.5" />
          </button>
        </div>
      </div>

      <button
        v-if="classrooms.length === 0"
        type="button"
        @click="emit(profile?.role === 'teacher' ? 'open-create' : 'open-join')"
        class="border-3 border-dashed border-dark rounded-2xl min-h-[208px] flex flex-col items-center justify-center gap-2.5 text-dark/80 bg-white/60 hover:bg-purple-light/60 hover:-translate-y-0.5 transition p-6"
      >
        <span class="w-12 h-12 rounded-full border-2 border-dark bg-orange flex items-center justify-center text-dark shadow-offset-xs">
          <Plus :size="24" :stroke-width="2.75" />
        </span>
        <span class="font-mali text-[15px] font-bold text-dark">
          {{ profile?.role === 'teacher' ? 'สร้างห้องเรียนใหม่' : 'เข้าร่วมห้องเรียน' }}
        </span>
      </button>
    </div>

    <p v-if="filteredClassrooms.length === 0" class="text-center text-gray text-[14px] mt-4">
      {{
        searchQuery.trim()
          ? `ไม่พบห้องเรียนที่ตรงกับ "${searchQuery.trim()}" — ลองค้นหาด้วยชื่อวิชา ระดับชั้น หรือชื่อครู`
          : `ยังไม่มีห้องเรียน ${
              profile?.role === 'teacher'
                ? 'ลองสร้างห้องแรกของคุณเลย!'
                : 'ลองเข้าร่วมด้วยรหัสจากครูผู้สอน'
            }`
      }}
    </p>

    <DeleteModal
      v-if="showDeleteModal && classroomToDelete"
      :classroom="classroomToDelete"
      :loading="deleting"
      :error="deleteError"
      @confirm="handleDeleteConfirm"
      @close="closeDeleteModal"
    />
    <EditClassroomModal
      v-if="showEditModal && classroomToEdit"
      :classroom="classroomToEdit"
      @saved="handleEditSaved"
      @close="showEditModal = false"
    />
  </template>
</template>
