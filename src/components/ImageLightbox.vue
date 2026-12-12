<script setup>
import { onMounted, onBeforeUnmount } from 'vue'
import { X } from 'lucide-vue-next'

const props = defineProps({
  src: { type: String, default: '' },
  alt: { type: String, default: 'ภาพประกอบแบบทดสอบ' },
})

const emit = defineEmits(['close'])

function onKeydown(e) {
  if (e.key === 'Escape' && props.src) {
    emit('close')
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="src" role="dialog" aria-modal="true" aria-label="ดูรูปภาพขนาดใหญ่"
        class="fixed inset-0 h-dvh z-[100] bg-dark/80 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6"
        @click.self="emit('close')">
        <div class="relative min-w-0 max-w-4xl max-h-full flex flex-col items-center">
          <button type="button" @click="emit('close')" aria-label="ปิดรูปภาพ"
            class="absolute -top-3 -right-3 z-10 w-11 h-11 rounded-full border-3 border-dark bg-white text-dark
                   flex items-center justify-center shadow-offset-sm hover:bg-danger hover:text-white transition">
            <X :size="18" :stroke-width="3" />
          </button>
          <img :src="src" :alt="alt"
            class="max-w-full max-h-[calc(100dvh-3rem)] object-contain rounded-2xl border-3 border-dark bg-white shadow-offset-lg" />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
