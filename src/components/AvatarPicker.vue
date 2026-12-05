<script setup>
import { reactive } from 'vue'
import { Check, User } from 'lucide-vue-next'

defineProps({
  modelValue: { type: String, default: null },
})
const emit = defineEmits(['update:modelValue'])

// avatar1.jpg - avatar8.jpg ตามไฟล์จริงใน public/avatars/
const avatars = Array.from({ length: 8 }, (_, i) => `/avatars/avatar${i + 1}.jpg`)
const failedImages = reactive({})

function select(path) {
  emit('update:modelValue', path)
}

function onImageError(path) {
  failedImages[path] = true
}
</script>

<template>
  <div class="grid grid-cols-2 min-[360px]:grid-cols-4 gap-3 p-1">
    <button
      v-for="(avatar, i) in avatars"
      :key="avatar"
      type="button"
      @click="select(avatar)"
      :aria-pressed="modelValue === avatar"
      :aria-label="`อวตาร ${i + 1}`"
      class="relative aspect-square rounded-xl border-2 overflow-hidden transition hover:-translate-y-0.5 bg-purple-light/40 flex items-center justify-center focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-purple-dark"
      :class="modelValue === avatar ? 'border-dark ring-4 ring-orange' : 'border-dark/30 hover:border-dark'"
    >
      <img
        v-if="!failedImages[avatar]"
        :src="avatar"
        loading="lazy"
        decoding="async"
        @error="onImageError(avatar)"
        class="w-full h-full object-cover"
        alt=""
      />
      <div v-else class="flex flex-col items-center justify-center text-purple-dark">
        <User :size="22" :stroke-width="2.5" aria-hidden="true" />
        <span class="text-[11px] font-bold mt-0.5">#{{ i + 1 }}</span>
      </div>

      <span
        v-if="modelValue === avatar"
        aria-hidden="true"
        class="absolute top-1 right-1 bg-orange border-2 border-dark rounded-full p-0.5 flex items-center justify-center"
      >
        <Check :size="12" :stroke-width="3.5" class="text-dark" />
      </span>
    </button>
  </div>
</template>
