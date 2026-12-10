<script setup>
import { computed } from 'vue'
import { Gauge } from 'lucide-vue-next'

const props = defineProps({
  // รับได้ทั้งสเกล 0..1 (เช่น 0.82) หรือ 0..100 (เช่น 82)
  confidence: {
    type: [Number, String],
    default: null,
  },
  reason: {
    type: String,
    default: '',
  },
  source: {
    type: String,
    default: 'ai',
  },
})

const pct = computed(() => {
  if (props.confidence === null || props.confidence === undefined || props.confidence === '') {
    return null
  }
  const n = Number(props.confidence)
  if (!Number.isFinite(n) || n < 0) return null
  const normalized = n <= 1 ? Math.round(n * 100) : Math.round(n)
  return Math.max(0, Math.min(100, normalized))
})

const tier = computed(() => {
  const p = pct.value ?? 0
  if (p >= 75) {
    return {
      label: 'ความมั่นใจสูง',
      badgeCls: 'bg-[#c8e6c9] text-dark',
      barCls: 'bg-emerald-500',
      textCls: 'text-green-dark',
    }
  }
  if (p >= 50) {
    return {
      label: 'ความมั่นใจปานกลาง',
      badgeCls: 'bg-[#fff0d6] text-dark',
      barCls: 'bg-amber-500',
      textCls: 'text-orange-dark',
    }
  }
  return {
    label: 'ความมั่นใจต่ำ (ข้อมูลน้อย)',
    badgeCls: 'bg-[#ffcdd2] text-danger-text',
    barCls: 'bg-red-500',
    textCls: 'text-danger-text',
  }
})
</script>

<template>
  <div
    v-if="pct !== null"
    class="bg-white border-2 border-dark rounded-xl px-3.5 py-2.5 flex flex-col gap-2"
  >
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <span class="inline-flex items-center gap-1.5 text-[12px] font-bold text-dark">
        <Gauge :size="14" :stroke-width="2.5" aria-hidden="true" />
        {{ source === 'local_analytics' ? 'ความมั่นใจ (ระบบสถิติสำรอง)' : 'ความมั่นใจของ AI' }}
      </span>
      <div class="inline-flex items-center gap-2">
        <span
          class="px-2 py-0.5 rounded-full border-2 border-dark text-[11px] font-bold"
          :class="tier.badgeCls"
        >
          {{ tier.label }}
        </span>
        <span class="font-mono font-bold text-[14px] tabular-nums" :class="tier.textCls">
          {{ pct }}%
        </span>
      </div>
    </div>

    <div
      role="meter"
      aria-label="คะแนนความมั่นใจของ AI"
      :aria-valuemin="0"
      :aria-valuemax="100"
      :aria-valuenow="pct"
      :aria-valuetext="`${pct}% ${tier.label}`"
      class="h-2 w-full rounded-full border border-dark/40 bg-gray-light overflow-hidden"
    >
      <div
        class="h-full rounded-full transition-all duration-500 ease-out"
        :class="tier.barCls"
        :style="{ width: `${pct}%` }"
      />
    </div>

    <p v-if="reason" class="text-[11.5px] text-gray leading-snug">
      {{ reason }}
    </p>
  </div>
</template>
