<script>
// Module-level ref counter so stacked modals never prematurely unlock body scroll
let openModalCount = 0
let previousBodyOverflow = ''
let uidCounter = 1

function lockBodyScroll() {
  if (openModalCount === 0) {
    previousBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  openModalCount++
}

function unlockBodyScroll() {
  if (openModalCount <= 0) return
  openModalCount--
  if (openModalCount === 0) {
    document.body.style.overflow = previousBodyOverflow
  }
}
</script>

<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { X } from 'lucide-vue-next'

const props = defineProps({
  modelValue: { type: Boolean, default: true },
  title: { type: String, default: '' },
  ariaLabel: { type: String, default: '' },
  maxWidth: { type: String, default: 'max-w-[440px]' },
  closeOnBackdrop: { type: Boolean, default: true },
  busy: { type: Boolean, default: false },
  showClose: { type: Boolean, default: true },
  headerBg: { type: String, default: 'bg-purple-light' },
  bodyClass: { type: String, default: 'p-4 sm:p-6' },
})

const emit = defineEmits(['update:modelValue', 'close'])

const titleId = `base-modal-title-${uidCounter++}`
const dialogRef = ref(null)
let previouslyFocused = null
let isLocked = false

const isCssWidth = computed(() => !props.maxWidth.includes('max-w-'))
const widthClass = computed(() => (isCssWidth.value ? '' : props.maxWidth))
const widthStyle = computed(() => (isCssWidth.value ? { maxWidth: props.maxWidth } : undefined))

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function getFocusableElements() {
  if (!dialogRef.value) return []
  return Array.from(dialogRef.value.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  )
}

function requestClose() {
  if (props.busy) return
  emit('update:modelValue', false)
  emit('close')
}

function onBackdropClick() {
  if (!props.closeOnBackdrop) return
  requestClose()
}

function onKeydown(e) {
  if (!props.modelValue) return

  if (e.key === 'Escape') {
    e.stopPropagation()
    requestClose()
    return
  }

  if (e.key === 'Tab') {
    const focusables = getFocusableElements()
    if (focusables.length === 0) {
      e.preventDefault()
      dialogRef.value?.focus()
      return
    }
    const first = focusables[0]
    const last = focusables[focusables.length - 1]
    if (e.shiftKey) {
      if (document.activeElement === first || !dialogRef.value?.contains(document.activeElement)) {
        e.preventDefault()
        last.focus()
      }
    } else {
      if (document.activeElement === last || !dialogRef.value?.contains(document.activeElement)) {
        e.preventDefault()
        first.focus()
      }
    }
  }
}

async function activate() {
  if (isLocked) return
  previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
  lockBodyScroll()
  isLocked = true
  window.addEventListener('keydown', onKeydown)

  await nextTick()
  if (!dialogRef.value) return

  const autoTarget = dialogRef.value.querySelector('[data-autofocus]')
  if (autoTarget instanceof HTMLElement && !autoTarget.hasAttribute('disabled')) {
    autoTarget.focus()
    return
  }
  const focusables = getFocusableElements()
  const firstInput = focusables.find((el) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
  if (firstInput) {
    firstInput.focus()
  } else if (focusables[0]) {
    focusables[0].focus()
  } else {
    dialogRef.value.focus()
  }
}

function deactivate() {
  if (!isLocked) return
  window.removeEventListener('keydown', onKeydown)
  unlockBodyScroll()
  isLocked = false

  if (previouslyFocused && document.contains(previouslyFocused)) {
    previouslyFocused.focus()
  }
  previouslyFocused = null
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) activate()
    else deactivate()
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  deactivate()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="modal" appear>
      <div
        v-if="modelValue"
        class="fixed inset-0 z-50 flex items-center justify-center h-dvh p-3 sm:p-6 bg-dark/55 backdrop-blur-[2px]"
        @click.self="onBackdropClick"
      >
        <div
          ref="dialogRef"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="title || $slots.header ? titleId : undefined"
          :aria-label="!title && !$slots.header ? (ariaLabel || 'กล่องข้อความ') : undefined"
          tabindex="-1"
          class="modal-card relative w-full min-w-0 max-h-full flex flex-col overflow-clip bg-white border-3 border-dark rounded-2xl shadow-offset font-mitr focus:outline-none"
          :class="widthClass"
          :style="widthStyle"
        >
          <!-- Custom header slot -->
          <slot v-if="$slots.header" name="header" :title-id="titleId" :close="requestClose" />

          <!-- Default Neubrutalism header when title is provided -->
          <div
            v-else-if="title"
            class="shrink-0 flex items-center justify-between gap-2 sm:gap-3 px-4 sm:px-6 py-3 sm:py-4 border-b-3 border-dark"
            :class="headerBg"
          >
            <div class="flex items-center gap-2.5 min-w-0">
              <slot name="icon" />
              <h2 :id="titleId" class="font-mali font-bold text-[17px] sm:text-[18px] text-dark [overflow-wrap:anywhere]">
                {{ title }}
              </h2>
            </div>
            <button
              v-if="showClose"
              type="button"
              @click="requestClose"
              :disabled="busy"
              aria-label="ปิดหน้าต่าง"
              class="shrink-0 w-11 h-11 -mr-1 rounded-full border-2 border-dark bg-white flex items-center justify-center text-dark hover:bg-orange disabled:opacity-40 disabled:pointer-events-none transition"
            >
              <X :size="16" :stroke-width="3" />
            </button>
          </div>

          <!-- Floating close button when no header/title -->
          <button
            v-else-if="showClose"
            type="button"
            @click="requestClose"
            :disabled="busy"
            aria-label="ปิดหน้าต่าง"
            class="absolute top-3 right-3 z-10 w-11 h-11 rounded-full border-2 border-dark bg-white flex items-center justify-center text-dark hover:bg-gray-light disabled:opacity-40 disabled:pointer-events-none transition"
          >
            <X :size="16" :stroke-width="3" />
          </button>

          <!-- Scrollable content body -->
          <div class="modal-body min-h-0 overflow-y-auto overscroll-contain flex-1" :class="bodyClass">
            <slot :title-id="titleId" :close="requestClose" />
          </div>

          <!-- Optional footer slot -->
          <div
            v-if="$slots.footer"
            class="shrink-0 px-4 sm:px-6 py-3 sm:py-4 border-t-2 border-dark/15 bg-gray-light"
          >
            <slot name="footer" :close="requestClose" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* In landscape or above a keyboard, scroll the header and footer with the form. */
@media (max-height: 480px) {
  .modal-card {
    overflow: auto;
    overscroll-behavior: contain;
  }

  .modal-body {
    flex: none;
    overflow: visible;
  }
}
</style>
