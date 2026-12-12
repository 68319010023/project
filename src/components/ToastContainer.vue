<script setup>
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-vue-next'
import { useToast } from '../composables/useToast'

const { toasts, dismissToast, pauseToast, resumeToast } = useToast()

const typeConfig = {
  success: {
    icon: CheckCircle2,
    card: 'bg-green-50 border-dark text-dark',
    badge: 'bg-green-100 border-dark text-green-dark',
    role: 'status',
  },
  error: {
    icon: AlertCircle,
    card: 'bg-red-50 border-dark text-dark',
    badge: 'bg-danger border-dark text-white',
    role: 'alert',
  },
  warning: {
    icon: AlertTriangle,
    card: 'bg-accent-soft border-dark text-dark',
    badge: 'bg-orange border-dark text-dark',
    role: 'alert',
  },
  info: {
    icon: Info,
    card: 'bg-white border-dark text-dark',
    badge: 'bg-purple-light border-dark text-purple-dark',
    role: 'status',
  },
}

function configFor(type) {
  return typeConfig[type] || typeConfig.info
}
</script>

<template>
  <Teleport to="body">
    <div
      aria-live="polite"
      aria-relevant="additions text"
      class="pointer-events-none fixed right-3 left-3 sm:left-auto sm:right-5 top-[calc(var(--navbar-height)+12px)] z-[70] flex flex-col items-end gap-2.5 sm:w-[360px]"
    >
      <TransitionGroup name="toast">
        <div
          v-for="item in toasts"
          :key="item.id"
          :role="configFor(item.type).role"
          @mouseenter="pauseToast(item.id)"
          @mouseleave="resumeToast(item.id)"
          @focusin="pauseToast(item.id)"
          @focusout="resumeToast(item.id)"
          class="pointer-events-auto w-full flex items-start gap-3 px-3.5 py-3 rounded-xl border-3 shadow-offset-sm font-mitr"
          :class="configFor(item.type).card"
        >
          <span
            class="w-7 h-7 rounded-lg border-2 flex items-center justify-center shrink-0 mt-0.5"
            :class="configFor(item.type).badge"
            aria-hidden="true"
          >
            <component :is="configFor(item.type).icon" :size="15" :stroke-width="2.5" />
          </span>

          <p class="flex-1 min-w-0 text-[13.5px] font-medium leading-snug break-words pt-0.5">
            {{ item.message }}
          </p>

          <button
            type="button"
            @click="dismissToast(item.id)"
            aria-label="ปิดการแจ้งเตือน"
            class="w-11 h-11 -mr-2 -my-1.5 rounded-lg border-2 border-transparent hover:border-dark hover:bg-dark/5 flex items-center justify-center shrink-0 text-dark/70 hover:text-dark transition"
          >
            <X :size="15" :stroke-width="2.75" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
