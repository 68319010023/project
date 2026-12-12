<script setup>
import { ref, computed } from 'vue'
import { Users, Search, X } from 'lucide-vue-next'
import { formatFullName, getNameInitials } from '../../lib/formatName'

const props = defineProps({
  classroom: { type: Object, default: null },
  members: { type: Array, default: () => [] },
  membersLoading: { type: Boolean, default: false },
  currentUserId: { type: String, default: null },
})

const search = ref('')

const isMe = (m) => !!props.currentUserId && m.student_id === props.currentUserId

const filteredMembers = computed(() => {
  const q = search.value.trim().toLowerCase()
  const list = !q
    ? props.members
    : props.members.filter((m) => {
        const fullName = `${m.profiles?.name ?? ''} ${m.profiles?.lastname ?? ''}`.toLowerCase()
        return fullName.includes(q)
      })

  return [...list].sort((a, b) => Number(isMe(b)) - Number(isMe(a)))
})

function initialsOf(profile) {
  return getNameInitials(profile?.name, profile?.lastname)
}
</script>

<template>
  <div class="max-w-[1000px] mx-auto px-4 sm:px-6 py-6 sm:py-8 [overflow-wrap:anywhere]">
    <div v-if="classroom" class="bg-purple-light border-3 border-dark rounded-2xl shadow-offset p-5 mb-6
                                  flex items-center gap-4">
      <div class="w-12 h-12 shrink-0 rounded-full border-3 border-dark bg-white overflow-hidden
                  flex items-center justify-center font-mali font-bold text-[15px] text-dark">
        <img v-if="classroom.profiles?.img" :src="classroom.profiles.img" class="w-full h-full object-cover"
          alt="ครูประจำวิชา" />
        <span v-else>{{ initialsOf(classroom.profiles) }}</span>
      </div>
      <div class="min-w-0">
        <p class="text-[11px] font-bold text-dark/70 font-mono uppercase">ครูประจำวิชา</p>
        <p class="font-mali font-bold text-[16px] sm:text-[17px] text-dark line-clamp-2">
          {{ formatFullName(classroom.profiles?.name, classroom.profiles?.lastname) }}
        </p>
      </div>
    </div>

    <div class="flex items-center justify-between gap-4 mb-4 flex-wrap">
      <h2 class="font-mali text-xl font-bold text-dark flex items-center gap-2">
        <Users :size="20" :stroke-width="2.5" />
        เพื่อนร่วมห้อง
        <span class="text-[13px] text-gray font-mitr font-normal tabular-nums">({{ members.length }} คน)</span>
      </h2>

      <div class="relative w-full sm:w-auto">
        <Search :size="15" class="absolute left-3 top-1/2 -translate-y-1/2 text-gray pointer-events-none" />
        <input v-model="search" type="text" placeholder="ค้นหาชื่อเพื่อน..." aria-label="ค้นหาชื่อเพื่อนร่วมห้อง"
          class="pl-9 pr-11 py-2 text-[13.5px] border-3 border-dark rounded-xl
                 bg-white focus:outline-none focus:bg-purple-light/30 transition w-full sm:w-[230px]" />
        <button v-if="search" type="button" @click="search = ''" aria-label="ล้างคำค้นหา"
          class="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 sm:right-2 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-dark hover:bg-orange transition">
          <X :size="13" :stroke-width="3" />
        </button>
      </div>
    </div>

    <div v-if="membersLoading" class="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      <div v-for="n in 8" :key="n" class="h-[68px] border-3 border-dark rounded-xl bg-white animate-pulse" />
    </div>

    <p v-else-if="members.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-center text-gray text-[13.5px]">
      ยังไม่มีเพื่อนในห้องนี้
    </p>

    <p v-else-if="filteredMembers.length === 0"
      class="bg-white border-3 border-dashed border-dark/30 rounded-2xl p-8 text-gray text-[13.5px] text-center">
      ไม่พบชื่อ "{{ search }}"
    </p>

    <div v-else class="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      <div v-for="member in filteredMembers" :key="member.student_id"
        class="relative bg-white border-3 border-dark rounded-xl p-3 flex items-center gap-3 hover:-translate-y-0.5 transition"
        :class="isMe(member) ? 'shadow-offset bg-purple-light/20' : 'shadow-offset-sm'">
        <span v-if="isMe(member)"
          class="absolute -top-2.5 right-3 font-mono text-[12px] font-bold bg-orange text-dark border-2 border-dark rounded-md px-1.5 py-px rotate-2">
          คุณ
        </span>
        <div class="w-9 h-9 shrink-0 rounded-full border-2 border-dark bg-purple-light overflow-hidden
                    flex items-center justify-center font-mali font-bold text-[13px] text-dark">
          <img v-if="member.profiles?.img" :src="member.profiles.img" class="w-full h-full object-cover"
            :alt="formatFullName(member.profiles?.name, member.profiles?.lastname)" />
          <span v-else>{{ initialsOf(member.profiles) }}</span>
        </div>
        <p class="min-w-0 text-[13.5px] font-medium text-dark line-clamp-2">
          {{ formatFullName(member.profiles?.name, member.profiles?.lastname) }}
        </p>
      </div>
    </div>
  </div>
</template>
