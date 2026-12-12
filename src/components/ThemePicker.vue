<script setup>
import { computed } from 'vue'
import { Check, Moon, Palette, RotateCcw, SlidersHorizontal, Sun } from 'lucide-vue-next'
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
      <div class="flex min-w-0 flex-col justify-center gap-3">
        <div class="flex items-center justify-between flex-wrap gap-x-2">
          <h2 class="font-mali text-[16px] font-bold">ตัวอย่างธีม</h2>
          <button type="button" @click="$emit('reset')" :disabled="current.isDefault"
            class="inline-flex items-center gap-1.5 min-h-11 text-[12.5px] font-semibold text-purple-dark hover:underline disabled:text-gray disabled:no-underline">
            <RotateCcw :size="14" :stroke-width="2.5" aria-hidden="true" />
            คืนค่าเริ่มต้น
          </button>
        </div>

        <div class="sample overflow-hidden rounded-2xl border-2 border-dark bg-gray-light text-dark shadow-offset-sm" aria-hidden="true">
          <div class="flex items-center gap-[2cqi] bg-nav px-[4cqi] text-white">
            <span class="size-[3.2cqi] bg-orange" />
            <span class="h-[2.4cqi] w-[13cqi] bg-current opacity-85" />
            <span class="ml-auto h-[2.4cqi] w-[6cqi] bg-current opacity-40" />
            <span class="size-[4cqi] border border-white/60 bg-purple-light" />
          </div>
          <div class="flex items-center justify-between border-b-2 border-dark bg-gradient-hero px-[4cqi]">
            <span class="h-[3.4cqi] w-[26cqi] bg-current opacity-80" />
            <span class="h-[4.8cqi] w-[13cqi] border border-dark bg-white" />
          </div>
          <div class="sample-body">
            <div class="sample-card bg-white">
              <span class="h-[2.5cqi] w-3/4 bg-current opacity-80" />
              <span class="h-[2.5cqi] w-1/2 bg-purple-dark opacity-65" />
              <div class="flex h-[5cqi] gap-[4%]">
                <span class="w-[30%] border border-dark bg-orange" />
                <span class="w-1/5 border border-dark bg-purple-light" />
              </div>
            </div>
            <div class="sample-card bg-purple-light">
              <span class="h-[2.5cqi] w-full bg-current opacity-65" />
              <span class="size-[6.5cqi] self-end border border-dark bg-orange" />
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
/* Keep the mini page proportional to its own width, including in the stacked layout. */
.sample {
  container-type: inline-size;
  display: grid;
  grid-template-rows: 16% 21% 1fr;
  aspect-ratio: 2.05;
  width: 100%;
}
.sample span { border-radius: 999px; }
.sample-body {
  display: grid;
  grid-template-columns: 2.1fr 1fr;
  gap: 3.4cqi;
  padding: 4cqi;
}
.sample-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 3cqi;
  border: clamp(1px, 0.55cqi, 2px) solid rgb(var(--border-rgb));
  border-radius: 3cqi;
  box-shadow: 0.8cqi 0.8cqi 0 var(--shadow-color);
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
}
</style>
