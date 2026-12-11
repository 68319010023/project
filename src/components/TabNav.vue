<script setup>
import { ref } from 'vue'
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

const tabRefs = ref([])

function selectTab(id, el) {
  emit('update:activeTab', id)
  el?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' })
}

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
    selectTab(nextTab.id, nextEl)
    nextEl?.focus()
  }
}
</script>

<template>
  <nav
    aria-label="เมนูภายในห้องเรียน"
    class="theme-tabnav border-b-3 border-dark bg-nav sticky top-[var(--navbar-height)] z-20 transition-colors duration-200"
  >
    <div class="relative max-w-[1000px] mx-auto">
      <div
        role="tablist"
        aria-orientation="horizontal"
        class="no-scrollbar px-3 sm:px-6 flex gap-1.5 overflow-x-auto overflow-y-hidden scroll-smooth"
      >
        <button
          v-for="(tab, index) in tabs"
          :key="tab.id"
          :ref="(el) => { tabRefs[index] = el }"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          :tabindex="activeTab === tab.id ? 0 : -1"
          @click="selectTab(tab.id, $event.currentTarget)"
          @keydown="onKeydown($event, index)"
          class="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 sm:px-4 py-2 my-2 text-[13px] sm:text-[14px] font-bold whitespace-nowrap rounded-lg transition shrink-0"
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
