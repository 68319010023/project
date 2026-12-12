<script setup>
import { computed } from 'vue'
import { Pencil, Trash2 } from 'lucide-vue-next'
import { getClassroomColorById } from '../lib/classroomColors'
import { formatFullName, getNameInitials } from '../lib/formatName'

const props = defineProps({
  classroom: { type: Object, required: true },
  classroomId: { type: String, required: true },
  canManage: { type: Boolean, default: false },
})

const emit = defineEmits(['edit', 'delete'])

const roomColor = computed(() => getClassroomColorById(props.classroomId))

// ข้อมูลครูเจ้าของห้อง (จาก select profiles:teacher_id(name, lastname, img))
const teacher = computed(() => props.classroom.profiles ?? null)
const teacherName = computed(() =>
  teacher.value ? formatFullName(teacher.value.name, teacher.value.lastname) : ''
)
const teacherInitials = computed(() =>
  getNameInitials(teacher.value?.name, teacher.value?.lastname)
)
</script>

<template>
  <div
    class="relative overflow-hidden border-b-3 border-dark px-4 sm:px-6 py-6 sm:py-9"
    :style="{ background: `linear-gradient(135deg, ${roomColor.from} 0%, ${roomColor.to} 100%)` }"
  >
    <!-- ลายตกแต่งพื้นหลัง (ไม่รับคลิก) -->
    <div
      aria-hidden="true"
      class="absolute inset-0 pointer-events-none opacity-[0.12]"
      style="background-image: radial-gradient(#1a1a1a 1.5px, transparent 1.5px); background-size: 18px 18px;"
    />
    <div
      aria-hidden="true"
      class="absolute -right-10 -bottom-16 w-52 h-52 rounded-full border-3 border-dark/20 bg-white/30 pointer-events-none"
    />
    <div
      aria-hidden="true"
      class="absolute right-24 -top-8 w-24 h-24 rounded-full border-3 border-dark/20 bg-white/20 pointer-events-none"
    />

    <div class="max-w-[1000px] mx-auto relative flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
      <div class="min-w-0 flex-1">
        <h1 class="font-mali text-2xl sm:text-3xl font-bold text-dark break-words">
          {{ classroom.name }}
        </h1>

        <!-- แถวชิป: ระดับชั้น / ครู -->
        <div class="mt-3 flex flex-wrap items-center gap-2.5 [overflow-wrap:anywhere]">
          <span
            v-if="classroom.grade_level"
            class="inline-block max-w-full -rotate-2 font-bold text-[12px] sm:text-[13px] border-3 border-dark rounded-full px-3 py-1 bg-white shadow-offset-sm text-dark"
          >
            {{ classroom.grade_level }}
          </span>

          <span
            v-if="teacherName"
            class="inline-flex max-w-full items-center gap-2 border-2 border-dark rounded-full pl-1 pr-3 py-1 bg-white/85 text-[12px] sm:text-[13px] font-semibold text-dark"
          >
            <span
              class="w-6 h-6 rounded-full border-2 border-dark overflow-hidden bg-purple-light flex items-center justify-center text-[10px] font-bold font-mali shrink-0"
            >
              <img v-if="teacher?.img" :src="teacher.img" class="w-full h-full object-cover" alt="" />
              <span v-else aria-hidden="true">{{ teacherInitials }}</span>
            </span>
            ครู{{ teacherName }}
          </span>
        </div>
      </div>

      <div v-if="canManage" class="flex flex-wrap items-center gap-2.5 shrink-0">
        <button
          type="button"
          @click="emit('edit')"
          aria-label="แก้ไขห้องเรียน"
          title="แก้ไขห้องเรียน"
          class="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3.5 rounded-xl border-2 border-dark bg-white text-[13px] font-bold text-dark shadow-offset-sm transition hover:-translate-y-0.5 hover:bg-purple-light active:translate-y-0.5 active:shadow-none"
        >
          <Pencil :size="15" :stroke-width="2.5" aria-hidden="true" />
          <span>แก้ไข</span>
        </button>
        <button
          type="button"
          @click="emit('delete')"
          aria-label="ลบห้องเรียน"
          title="ลบห้องเรียน"
          class="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3.5 rounded-xl border-2 border-dark bg-white text-[13px] font-bold text-danger-text shadow-offset-sm transition hover:-translate-y-0.5 hover:bg-danger hover:text-white active:translate-y-0.5 active:shadow-none"
        >
          <Trash2 :size="15" :stroke-width="2.5" aria-hidden="true" />
          <span>ลบห้อง</span>
        </button>
      </div>
    </div>
  </div>
</template>
