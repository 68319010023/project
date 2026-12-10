<script setup>
import { computed, toRef } from 'vue'
import {
  usePasswordStrength,
  defaultPasswordRules,
  defaultPasswordLabels,
} from '../composables/usePasswordStrength'

const props = defineProps({
  value: {
    type: String,
    default: '',
  },
  rules: {
    type: Array,
    default: () => defaultPasswordRules,
  },
  labels: {
    type: Array,
    default: () => defaultPasswordLabels,
  },
  announceDelay: {
    type: Number,
    default: 700,
  },
  showRules: {
    type: Boolean,
    default: true,
  },
  hideWhenEmpty: {
    type: Boolean,
    default: true,
  },
})

const { state, announcement } = usePasswordStrength(toRef(props, 'value'), {
  rules: toRef(props, 'rules'),
  labels: toRef(props, 'labels'),
  announceDelay: toRef(props, 'announceDelay'),
})

const isVisible = computed(() => !props.hideWhenEmpty || props.value.length > 0)

const TONES = {
  none: { bar: 'bg-stone-300', text: 'text-gray' },
  danger: { bar: 'bg-red-500', text: 'text-danger-text' },
  caution: { bar: 'bg-amber-500', text: 'text-orange-dark' },
  safe: { bar: 'bg-emerald-500', text: 'text-green-dark' },
}

const tone = computed(() => {
  const { score, max } = state.value
  if (score === 0 || max === 0) return TONES.none
  const ratio = score / max
  if (ratio <= 0.34) return TONES.danger
  if (ratio <= 0.67) return TONES.caution
  return TONES.safe
})

const activeLabelIndex = computed(() =>
  Math.min(state.value.score, props.labels.length - 1),
)
</script>

<template>
  <div
    class="pw-collapse grid w-full"
    :class="isVisible ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'"
    :aria-hidden="!isVisible"
  >
    <div class="overflow-hidden">
      <div class="pt-2.5">
        <!-- แถบวัดความแข็งแรงแบบแบ่งช่อง -->
        <div
          role="meter"
          aria-label="ระดับความปลอดภัยของรหัสผ่าน"
          :aria-valuemin="0"
          :aria-valuemax="state.max"
          :aria-valuenow="state.score"
          :aria-valuetext="state.label"
          class="grid gap-1.5"
          :style="{ gridTemplateColumns: `repeat(${state.max}, minmax(0, 1fr))` }"
        >
          <div
            v-for="i in state.max"
            :key="i"
            class="relative h-2 overflow-hidden rounded-[3px] border border-dark/25 bg-stone-200"
          >
            <span
              class="pw-meter-bar absolute inset-0 origin-left rounded-[2px]"
              :class="tone.bar"
              :style="{
                transform: i - 1 < state.score ? 'scaleX(1)' : 'scaleX(0)',
                transitionDelay: i - 1 < state.score ? `${(i - 1) * 30}ms` : '0ms',
              }"
            />
          </div>
        </div>

        <!-- ชื่อระดับ + แจ้งเตือนรหัสเดาง่าย -->
        <div class="mt-1.5 flex h-5 items-center justify-between gap-3">
          <span class="inline-grid text-[12px] font-semibold leading-5">
            <span
              v-for="(text, idx) in labels"
              :key="text"
              aria-hidden="true"
              class="pw-crossfade col-start-1 row-start-1 whitespace-nowrap"
              :class="[
                tone.text,
                idx === activeLabelIndex ? 'opacity-100' : 'opacity-0',
              ]"
            >
              {{ text }}
            </span>
          </span>

          <span
            aria-hidden="true"
            class="pw-crossfade whitespace-nowrap text-[11.5px] font-medium leading-5 text-orange-dark"
            :class="state.guessable ? 'opacity-100' : 'opacity-0'"
          >
            เดาง่ายเกินไป
          </span>
        </div>

        <!-- รายการเงื่อนไข -->
        <ul
          v-if="showRules"
          class="mt-2 grid grid-cols-1 min-[380px]:grid-cols-2 gap-x-3 gap-y-1.5"
        >
          <li
            v-for="rule in state.rules"
            :key="rule.id"
            class="flex items-center gap-2 min-w-0"
          >
            <span
              class="relative grid size-[15px] shrink-0 place-items-center rounded-[4px] border border-dark/30 bg-white text-white"
            >
              <span
                class="pw-crossfade absolute inset-0 rounded-[3px] bg-emerald-500"
                :class="rule.met ? 'opacity-100' : 'opacity-0'"
              />
              <svg
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                class="pw-check relative size-[10px]"
                :class="rule.met ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.6]'"
              >
                <path
                  d="M2 6.2 4.7 8.9 10 3.3"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </span>
            <span
              class="text-[12px] leading-5 truncate transition-colors duration-200"
              :class="rule.met ? 'text-dark font-medium' : 'text-gray'"
            >
              {{ rule.label }}
            </span>
            <span class="sr-only">{{ rule.met ? 'ผ่านแล้ว' : 'ยังไม่ผ่าน' }}</span>
          </li>
        </ul>

        <p aria-live="polite" class="sr-only">
          {{ announcement }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pw-collapse {
  transition:
    grid-template-rows 260ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 220ms ease;
}

.pw-meter-bar {
  transition:
    transform 300ms cubic-bezier(0.34, 1.4, 0.64, 1),
    background-color 200ms ease;
}

.pw-crossfade {
  transition:
    opacity 240ms cubic-bezier(0.22, 1, 0.36, 1),
    color 200ms ease;
}

.pw-check {
  transition:
    opacity 220ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 280ms cubic-bezier(0.34, 1.45, 0.64, 1);
}

@media (prefers-reduced-motion: reduce) {
  .pw-collapse,
  .pw-meter-bar,
  .pw-crossfade,
  .pw-check {
    transition-duration: 0ms !important;
    transition-delay: 0ms !important;
  }
}
</style>
