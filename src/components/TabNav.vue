<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { Sparkles } from 'lucide-vue-next'

const props = defineProps({
  activeTab: { type: String, required: true },
  tabs: {
    type: Array,
    default: () => [
      { id: 'overview', label: 'ภาพรวม' },
      { id: 'members', label: 'สมาชิก' },
      { id: 'assignments', label: 'การบ้าน' },
    ],
  },
})

const emit = defineEmits(['update:activeTab'])

const tabList = ref(null)
const tabRefs = ref([])
let resizeObserver

// Keep deep-linked tabs visible without scrolling the classroom page vertically.
function revealActiveTab() {
  const list = tabList.value
  const active = tabRefs.value[props.tabs.findIndex(tab => tab.id === props.activeTab)]
  if (!list || !active || list.scrollWidth <= list.clientWidth) return
  list.scrollLeft = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2
}

onMounted(() => {
  resizeObserver = new ResizeObserver(revealActiveTab)
  resizeObserver.observe(tabList.value)
  for (const tab of tabRefs.value) resizeObserver.observe(tab)
})
onBeforeUnmount(() => resizeObserver?.disconnect())
watch(() => props.activeTab, revealActiveTab, { flush: 'post' })

function onKeydown(event, index) {
  const count = props.tabs.length
  if (!count) return

  let nextIndex = null
  if (event.key === 'ArrowRight') nextIndex = (index + 1) % count
  else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count
  else if (event.key === 'Home') nextIndex = 0
  else if (event.key === 'End') nextIndex = count - 1
  else return

  event.preventDefault()
  const nextTab = props.tabs[nextIndex]
  const nextEl = tabRefs.value[nextIndex]
  if (nextTab) {
    emit('update:activeTab', nextTab.id)
    nextEl?.focus({ preventScroll: true })
  }
}
</script>

<template>
  <nav
    aria-label="เมนูภายในห้องเรียน"
    class="theme-tabnav border-b-3 border-dark bg-nav sticky top-[var(--navbar-height)] [@media(max-height:420px)]:static z-20 transition-colors duration-200"
  >
    <div class="relative max-w-[1000px] mx-auto">
      <div
        ref="tabList"
        role="tablist"
        aria-orientation="horizontal"
        class="no-scrollbar relative px-3 sm:px-6 flex gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain"
      >
        <button
          v-for="(tab, index) in tabs"
          :key="tab.id"
          :ref="(el) => { tabRefs[index] = el }"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          :tabindex="activeTab === tab.id ? 0 : -1"
          @click="emit('update:activeTab', tab.id)"
          @keydown="onKeydown($event, index)"
          class="inline-flex items-center gap-1.5 min-h-[44px] px-2 min-[440px]:px-3 sm:px-4 py-2 my-1.5 text-[13px] sm:text-[14px] font-bold whitespace-nowrap rounded-lg transition shrink-0"
          :class="activeTab === tab.id
            ? (tab.accent
              ? 'bg-orange text-dark border-2 border-white shadow-[3px_3px_0_rgba(255,255,255,0.3)]'
              : 'bg-purple text-dark border-2 border-white shadow-[3px_3px_0_rgba(255,255,255,0.3)]')
            : 'text-gray-300 border-2 border-transparent hover:text-white hover:bg-white/10'"
        >
          <Sparkles v-if="tab.icon === 'sparkles'" :size="14" :stroke-width="2.5" aria-hidden="true" />
          {{ tab.label }}
        </button>
      </div>
    </div>
  </nav>
</template>
