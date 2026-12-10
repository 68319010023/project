// src/composables/useTheme.js
// จัดการธีมสีของแอปทั้งระบบแบบ reactive พร้อมซิงก์ localStorage และ <html data-theme="...">
import { ref, computed } from 'vue'
import {
  APP_THEMES,
  DEFAULT_THEME_ID,
  THEME_STORAGE_KEY,
  getThemeMeta,
  normalizeThemeId,
  readStoredTheme,
  writeStoredTheme,
} from '../lib/themes.js'

const currentThemeId = ref(DEFAULT_THEME_ID)
let initialized = false

function getStorage() {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function applyThemeToDom(themeId) {
  if (typeof document === 'undefined') return
  const meta = getThemeMeta(themeId)
  if (meta.id === DEFAULT_THEME_ID) {
    document.documentElement.removeAttribute('data-theme')
  } else {
    document.documentElement.dataset.theme = meta.id
  }
  const metaTag = document.querySelector('meta[name="theme-color"]')
  if (metaTag) {
    metaTag.setAttribute('content', meta.themeColor)
  }
}

export function initTheme() {
  if (initialized) return currentThemeId.value
  initialized = true

  const saved = readStoredTheme(getStorage())
  currentThemeId.value = saved
  applyThemeToDom(saved)

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key !== THEME_STORAGE_KEY) return
      const next = normalizeThemeId(event.newValue)
      currentThemeId.value = next
      applyThemeToDom(next)
    })
  }

  return saved
}

export function setTheme(themeId) {
  const next = writeStoredTheme(getStorage(), themeId)
  currentThemeId.value = next
  applyThemeToDom(next)
  return getThemeMeta(next)
}

export function resetTheme() {
  return setTheme(DEFAULT_THEME_ID)
}

export function useTheme() {
  if (!initialized && typeof window !== 'undefined') {
    initTheme()
  }

  const currentTheme = computed(() => getThemeMeta(currentThemeId.value))
  const isDefaultTheme = computed(() => currentThemeId.value === DEFAULT_THEME_ID)
  const isDarkTheme = computed(() => !!currentTheme.value.isDark)

  return {
    themes: APP_THEMES,
    themeId: currentThemeId,
    currentTheme,
    isDefaultTheme,
    isDarkTheme,
    setTheme,
    resetTheme,
  }
}
