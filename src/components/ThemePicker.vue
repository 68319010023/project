<script setup>
import { computed } from 'vue'
import { BookOpen, Check, ClipboardList, Moon, Palette, RotateCcw, SlidersHorizontal, Sun } from 'lucide-vue-next'
import { APP_THEMES, CUSTOM_THEME_ID } from '../lib/themes'

const props = defineProps({
  current: { type: Object, required: true },
  custom: { type: Object, required: true },
  hasCustom: Boolean,
  editing: Boolean,
  syncing: Boolean,
  localOnly: Boolean,
})

defineEmits(['select', 'edit', 'reset'])

const groups = [
  { label: 'โทนสว่าง', icon: Sun, options: APP_THEMES.filter(t => !t.isDark) },
  { label: 'โทนมืด', icon: Moon, options: APP_THEMES.filter(t => t.isDark) },
]

const status = computed(() => {
  if (props.editing) return 'กำลังลองสี'
  if (props.syncing) return 'กำลังบันทึก…'
  if (props.localOnly) return 'บันทึกในเครื่องแล้ว'
  return 'ใช้งานอยู่'
})
</script>

<template>
  <div class="theme-picker">
    <div class="picker-layout">
      <div class="flex min-w-0 flex-col gap-3">
        <div class="flex items-center justify-between flex-wrap gap-x-2">
          <h2 class="font-mali text-[16px] font-bold">ตัวอย่างธีม</h2>
          <button type="button" @click="$emit('reset')" :disabled="current.isDefault"
            class="inline-flex items-center gap-1.5 min-h-11 text-[12.5px] font-semibold text-purple-dark hover:underline disabled:text-gray disabled:no-underline">
            <RotateCcw :size="14" :stroke-width="2.5" aria-hidden="true" />
            คืนค่าเริ่มต้น
          </button>
        </div>

        <!-- A single sample uses the same theme variables as the classroom. -->
        <div class="sample" aria-hidden="true">
          <div class="sample-nav">
            <BookOpen :size="17" :stroke-width="2.5" />
            <span class="font-mali text-[13px] font-bold">ห้องเรียนของฉัน</span>
            <span class="ml-auto size-5 rounded-full bg-purple border-2 border-white" />
          </div>
          <div class="sample-hero">
            <div class="relative z-10">
              <div class="font-mali text-[20px] font-bold">วิทยาศาสตร์</div>
              <div class="text-[12.5px] mt-1">มัธยมศึกษาปีที่ 2</div>
            </div>
            <svg class="planet" viewBox="0 0 166 114" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round">
              <g transform="rotate(-25 85 57)">
                <ellipse cx="85" cy="57" rx="70" ry="15" fill="var(--orange)" />
                <circle cx="85" cy="57" r="41" fill="var(--purple)" />
                <path d="M51 34q29 14 68 0M45 50q24 12 80 1M55 85q30 8 60 0" opacity=".3" />
                <path d="M15 57a70 15 0 0 0 140 0q-20 8-70 8T15 57Z" fill="var(--orange)" />
                <path d="M62 33q5-6 15-7" stroke="white" stroke-width="5" stroke-linecap="round" />
              </g>
              <path d="m25 8 3 9 9 3-9 3-3 9-3-9-9-3 9-3Zm113 68 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" fill="var(--orange)" stroke-width="2.5" />
              <circle cx="35" cy="49" r="3" fill="currentColor" stroke="none" />
              <circle cx="151" cy="63" r="3" fill="currentColor" stroke="none" />
            </svg>
          </div>
          <div class="sample-content">
            <div class="sample-task">
              <ClipboardList :size="18" :stroke-width="2.5" />
              <span class="text-[13px] font-semibold">การบ้านวันนี้</span>
              <span class="ml-auto px-2 py-0.5 rounded-full border-2 border-dark bg-orange text-[12px] font-bold">2 งาน</span>
            </div>
          </div>
        </div>
        <div role="status" class="flex items-center justify-between gap-x-2 flex-wrap text-[13px]">
          <span class="inline-flex items-center gap-1.5 font-semibold">
            <component :is="current.isDark ? Moon : Sun" :size="15" aria-hidden="true" />
            {{ current.shortName }}
          </span>
          <div class="flex items-center flex-wrap gap-x-2">
            <span class="text-gray text-[12px]">{{ status }}</span>
            <button v-if="localOnly && !editing && !syncing" type="button" @click="$emit('select', current.id)"
              class="min-h-11 text-purple-dark font-semibold underline underline-offset-2">
              ลองบันทึกอีกครั้ง
            </button>
          </div>
        </div>
      </div>

      <fieldset class="palette-options min-w-0">
        <legend class="sr-only">เลือกธีมสีของเว็บไซต์</legend>
        <div v-for="group in groups" :key="group.label" class="palette-section">
          <h3 class="flex items-center gap-2 font-mali font-bold text-[14px]">
            <component :is="group.icon" :size="17" :stroke-width="2.4" aria-hidden="true" />
            {{ group.label }}
          </h3>
          <div class="grid grid-cols-3 gap-x-1 gap-y-3">
            <label v-for="theme in group.options" :key="theme.id" class="palette-option">
              <input class="sr-only" type="radio" name="app-theme" :value="theme.id"
                :checked="current.id === theme.id" @change="$emit('select', theme.id)" />
              <span class="swatch interactive-card" aria-hidden="true"
                :style="{ '--nav': theme.preview.nav, '--base': theme.preview.primary, '--accent': theme.preview.accent }">
                <span v-if="current.id === theme.id" class="swatch-check">
                  <Check :size="12" :stroke-width="3.5" />
                </span>
              </span>
              <span class="text-[13px] font-medium" :class="current.id === theme.id && 'text-purple-dark font-bold'">
                {{ theme.shortName }}
              </span>
            </label>
          </div>
        </div>
      </fieldset>
    </div>

    <div class="mt-5 flex flex-wrap items-center gap-3 border-t-2 border-dark/10 pt-4">
      <div class="flex items-center gap-2">
        <Palette :size="18" :stroke-width="2.5" aria-hidden="true" />
        <span class="font-mali font-bold text-[14px]">ธีมของฉัน</span>
        <div v-if="hasCustom || editing" aria-hidden="true" class="flex -space-x-1">
          <span v-for="key in ['nav', 'primary', 'accent']" :key="key"
            class="size-4 rounded-full border border-dark" :style="{ backgroundColor: custom.preview[key] }" />
        </div>
      </div>
      <div class="ml-auto flex flex-wrap items-center gap-3">
        <button v-if="hasCustom && !editing" type="button" @click="$emit('select', CUSTOM_THEME_ID)"
          :aria-pressed="current.id === CUSTOM_THEME_ID" class="inline-flex min-h-11 items-center gap-1 text-[13px] font-semibold text-purple-dark hover:underline">
          <Check v-if="current.id === CUSTOM_THEME_ID" :size="15" :stroke-width="3" aria-hidden="true" />
          {{ current.id === CUSTOM_THEME_ID ? 'ใช้งานอยู่' : 'ใช้ธีมของฉัน' }}
        </button>
        <button type="button" :aria-expanded="editing" aria-controls="custom-theme-editor" @click="$emit('edit')"
          class="inline-flex min-h-11 items-center gap-2 rounded-xl border-2 border-dark bg-white px-3 text-[13px] font-bold shadow-offset-xs hover:bg-purple-light active:shadow-none">
          <SlidersHorizontal :size="15" :stroke-width="2.5" aria-hidden="true" />
          {{ editing ? 'ปิดตัวปรับแต่ง' : hasCustom ? 'ปรับแต่งสี' : 'สร้างธีมของฉัน' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.theme-picker { container-type: inline-size; }
.picker-layout { display: grid; gap: 1.5rem; }
.sample {
  display: flex;
  flex-direction: column;
  flex: 1;
  overflow: hidden;
  background: var(--gray-light);
  border: 3px solid rgb(var(--border-rgb));
  border-radius: 1rem;
  box-shadow: 4px 4px 0 var(--shadow-color);
}
.sample-nav, .sample-task, .sample-hero {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.sample-nav { background: rgb(var(--nav-bg-rgb)); color: white; padding: 0.6rem 1rem; }
.sample-hero {
  position: relative;
  justify-content: space-between;
  flex: 1;
  min-height: 6rem;
  padding-inline: 1rem 0.5rem;
  background: var(--purple-light);
  border-bottom: 2px solid rgb(var(--border-rgb));
}
.planet { width: 43%; max-width: 164px; }
.sample-content { padding: 0.875rem; }
.sample-task {
  background: var(--surface);
  border: 2px solid rgb(var(--border-rgb));
  border-radius: 0.75rem;
  padding: 0.65rem;
  box-shadow: 2px 2px 0 var(--shadow-color);
}
.palette-options { display: flex; flex-direction: column; gap: 1rem; }
.palette-section { display: grid; gap: 0.75rem; }
.palette-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  text-align: center;
  cursor: pointer;
}
.swatch {
  position: relative;
  width: 46px;
  aspect-ratio: 1;
  border: 2px solid rgb(var(--border-rgb));
  border-radius: 50%;
  background: conic-gradient(from -45deg, var(--base) 0 50%, var(--accent) 50% 75%, var(--nav) 75%);
}
.swatch-check {
  position: absolute;
  top: -4px;
  right: -5px;
  display: grid;
  place-items: center;
  width: 21px;
  height: 21px;
  border-radius: 50%;
  background: var(--dark);
  color: var(--surface);
  border: 2px solid var(--surface);
}
@container (min-width: 610px) {
  .picker-layout { grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: clamp(24px, 5cqi, 56px); }
  .palette-options { justify-content: center; }
  .sample-hero { min-height: 8rem; }
}
@container (max-width: 349px) {
  .sample-content { padding: 0.625rem; }
  .sample-hero { padding-inline: 0.75rem 0.25rem; }
  .planet { width: 38%; }
}
</style>
