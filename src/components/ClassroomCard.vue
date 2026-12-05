<script setup>
import { computed } from 'vue'
import { Users, ClipboardList, Clock, User } from 'lucide-vue-next'

const props = defineProps({
  name: { type: String, required: true },        // ชื่อวิชา
  gradeLevel: { type: String, default: '' },     // ระดับชั้น เช่น ปวส.2/3
  teacherName: { type: String, default: '' },    // ชื่อครูผู้สอน
  avatarImg: { type: String, default: '' },      // รูปโปรไฟล์ครู
  colorFrom: { type: String, required: true },
  colorTo: { type: String, required: true },
  memberCount: { type: Number, default: 0 },
  badges: { type: Array, default: () => [] },
  emptyLabel: { type: String, default: '' },
  hasActions: { type: Boolean, default: false },
})

const badgeClass = {
  pending: 'bg-orange text-dark',
  alert: 'bg-danger text-white',
  done: 'bg-green-100 text-green-dark',
}

const teacherInitials = computed(() => {
  const parts = String(props.teacherName ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ''
  return parts.slice(0, 2).map((p) => p[0]).join('').toUpperCase()
})

function formatCount(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M'
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K'
  return n.toString()
}
</script>

<template>
  <div
    class="bg-white border-3 border-dark rounded-2xl shadow-offset overflow-hidden transition-all duration-150 hover:-translate-y-1 hover:shadow-offset-lg flex flex-col h-full"
  >
    <!-- Banner -->
    <div
      class="relative h-[104px] border-b-3 border-dark px-4 pt-3.5 pb-3"
      :style="{ background: `linear-gradient(135deg, ${colorFrom} 0%, ${colorTo} 100%)` }"
    >
      <h3
        class="font-mali font-bold text-lg text-dark leading-snug line-clamp-1"
        :class="hasActions ? 'pr-24 md:pr-14 md:group-hover:pr-24 transition-[padding] duration-200' : 'pr-14'"
      >
        {{ name }}
      </h3>
      <span
        v-if="gradeLevel"
        class="block text-[12px] text-dark/85 font-semibold mt-1 truncate"
        :class="hasActions ? 'pr-24 md:pr-14' : 'pr-14'"
      >
        {{ gradeLevel }}
      </span>
      <span
        v-if="teacherName"
        class="block font-mono text-[11.5px] text-dark/80 font-medium mt-1 truncate pr-16"
      >
        {{ teacherName }}
      </span>

      <!-- รูปครู ทับขอบล่าง banner -->
      <div
        class="absolute -bottom-[24px] right-4 w-[52px] h-[52px] rounded-full bg-purple-light border-3 border-dark overflow-hidden flex items-center justify-center shadow-offset-xs"
      >
        <img
          v-if="avatarImg"
          :src="avatarImg"
          class="w-full h-full object-cover"
          :alt="teacherName ? `รูปโปรไฟล์ ${teacherName}` : 'รูปโปรไฟล์ครูผู้สอน'"
        />
        <span v-else-if="teacherInitials" aria-hidden="true" class="font-mali font-bold text-sm text-dark">
          {{ teacherInitials }}
        </span>
        <User v-else :size="22" :stroke-width="2.5" aria-hidden="true" class="text-dark" />
      </div>
    </div>

    <!-- Body spacer clearing floating teacher avatar -->
    <div class="flex-1 min-h-[48px]"></div>

    <!-- Footer -->
    <div class="border-t-2 border-dashed border-gray-300 px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
      <span class="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-gray shrink-0">
        <Users :size="14" :stroke-width="2.5" aria-hidden="true" />
        {{ formatCount(memberCount) }} คน
      </span>

      <div v-if="badges.length > 0" class="flex flex-wrap items-center justify-end gap-1.5">
        <span
          v-for="(badge, idx) in badges"
          :key="`${badge.type}-${idx}`"
          class="inline-flex items-center gap-1 border-2 border-dark rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold whitespace-nowrap"
          :class="badgeClass[badge.type] || 'bg-white text-dark'"
        >
          <component
            :is="badge.type === 'pending' && badge.label.includes('ต้องส่ง') ? Clock : ClipboardList"
            :size="12"
            :stroke-width="2.5"
            aria-hidden="true"
          />
          {{ badge.label }}
        </span>
      </div>

      <span
        v-else-if="emptyLabel"
        class="inline-flex items-center gap-1.5 border-2 border-dark rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold text-gray bg-white whitespace-nowrap"
      >
        <ClipboardList :size="12" :stroke-width="2.5" aria-hidden="true" />
        {{ emptyLabel }}
      </span>
    </div>
  </div>
</template>
