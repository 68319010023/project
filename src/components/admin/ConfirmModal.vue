<script setup>
import { computed } from 'vue'
import { AlertTriangle, CheckCircle2 } from 'lucide-vue-next'
import BaseModal from '../BaseModal.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: 'ยืนยันการทำรายการ?' },
  confirmText: { type: String, default: 'ยืนยัน' },
  cancelText: { type: String, default: 'ยกเลิก' },
  danger: { type: Boolean, default: false },
  variant: { type: String, default: '' }, // 'danger' | 'success' | 'default'
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue', 'confirm'])

const resolvedVariant = computed(() => {
  if (props.variant) return props.variant
  return props.danger ? 'danger' : 'default'
})

const iconBgClass = computed(() => {
  if (resolvedVariant.value === 'danger') return 'bg-red-100'
  if (resolvedVariant.value === 'success') return 'bg-green-100'
  return 'bg-purple-light'
})

const confirmBtnClass = computed(() => {
  if (resolvedVariant.value === 'danger') return 'bg-danger text-white hover:bg-red-700'
  if (resolvedVariant.value === 'success') return 'bg-green-dark text-white hover:bg-green-800'
  return 'bg-purple text-dark hover:bg-purple-light'
})

function onUpdate(val) {
  if (!val && props.loading) return
  emit('update:modelValue', val)
}
</script>

<template>
  <BaseModal
    :model-value="modelValue"
    :busy="loading"
    :aria-label="title"
    max-width="max-w-[400px]"
    body-class="px-6 pt-8 pb-6 text-center"
    @update:model-value="onUpdate"
  >
    <template #default="{ titleId, close }">
      <div
        class="mx-auto w-16 h-16 rounded-full border-3 border-dark shadow-offset-sm flex items-center justify-center"
        :class="iconBgClass"
        aria-hidden="true"
      >
        <CheckCircle2
          v-if="resolvedVariant === 'success'"
          :size="28"
          :stroke-width="2.5"
          class="text-green-dark"
        />
        <AlertTriangle
          v-else
          :size="26"
          :stroke-width="2.5"
          :class="resolvedVariant === 'danger' ? 'text-danger' : 'text-dark'"
        />
      </div>

      <h3 :id="titleId" class="font-mali font-bold text-[20px] text-dark mt-5">
        {{ title }}
      </h3>

      <div class="text-[13.5px] text-gray mt-2 leading-relaxed break-words">
        <slot />
      </div>

      <div class="flex flex-col min-[400px]:flex-row gap-3 mt-6">
        <button
          type="button"
          data-autofocus
          @click="close"
          :disabled="loading"
          class="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl border-2 border-dark bg-white text-dark text-[13.5px] font-bold
                 shadow-offset-sm hover:-translate-y-0.5 hover:bg-gray-light
                 active:translate-y-0.5 active:shadow-none disabled:opacity-50 transition"
        >
          {{ cancelText }}
        </button>
        <button
          type="button"
          @click="emit('confirm')"
          :disabled="loading"
          class="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl border-2 border-dark text-[13.5px] font-bold
                 shadow-offset-sm hover:-translate-y-0.5
                 active:translate-y-0.5 active:shadow-none disabled:opacity-50 transition"
          :class="confirmBtnClass"
        >
          {{ loading ? 'กำลังดำเนินการ...' : confirmText }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>
