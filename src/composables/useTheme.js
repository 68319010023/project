// src/composables/useTheme.js
// จัดการธีมสี การแสดงผล (ขนาดตัวอักษร/ลดแอนิเมชัน) และตั้งค่าแจ้งเตือน
// ซิงก์ทั้ง localStorage (โหลดทันทีไม่กระพริบ) และ Supabase profiles.theme_config (ข้ามอุปกรณ์)
import { ref, computed } from 'vue'
import { supabase } from '../lib/supabase.js'
import {
  APP_THEMES,
  CUSTOM_CSS_VAR_KEYS,
  CUSTOM_THEME_ID,
  CUSTOM_THEME_STORAGE_KEY,
  DEFAULT_CUSTOM_THEME,
  DEFAULT_THEME_ID,
  THEME_STORAGE_KEY,
  buildCustomThemeMeta,
  getThemeMeta,
  hasStoredCustomTheme,
  normalizeCustomTheme,
  normalizeThemeConfigPayload,
  normalizeThemeId,
  readStoredCustomTheme,
  readStoredTheme,
  writeStoredCustomTheme,
  writeStoredTheme,
} from '../lib/themes.js'
import {
  DEFAULT_DISPLAY_PREFS,
  DEFAULT_NOTIF_PREFS,
  DISPLAY_PREFS_STORAGE_KEY,
  NOTIF_PREFS_STORAGE_KEY,
  normalizeDisplayPrefs,
  normalizeNotifPrefs,
  readStoredDisplayPrefs,
  readStoredNotifPrefs,
  writeStoredDisplayPrefs,
  writeStoredNotifPrefs,
} from '../lib/userPreferences.js'

const currentThemeId = ref(DEFAULT_THEME_ID)
const customTheme = ref({ ...DEFAULT_CUSTOM_THEME })
const hasSavedCustom = ref(false)
const previewCustomDraft = ref(null)
const displayPrefs = ref({ ...DEFAULT_DISPLAY_PREFS })
const notifPrefs = ref({ ...DEFAULT_NOTIF_PREFS, mutedCategories: [] })
const syncingTheme = ref(false)
let lastThemeWrite = Promise.resolve()
let initialized = false

function getStorage() {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function clearCustomInlineVars(root) {
  for (const key of CUSTOM_CSS_VAR_KEYS) {
    root.style.removeProperty(key)
  }
  root.style.removeProperty('color-scheme')
}

function applyDisplayPrefsToDom(prefs = displayPrefs.value) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const normalized = normalizeDisplayPrefs(prefs)

  if (normalized.fontScale === 'md') {
    root.removeAttribute('data-font-scale')
  } else {
    root.dataset.fontScale = normalized.fontScale
  }

  if (normalized.reduceMotion) {
    root.dataset.reduceMotion = 'true'
  } else {
    root.removeAttribute('data-reduce-motion')
  }
}

function applyThemeToDom(themeId, customPalette = customTheme.value) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const normalizedId = normalizeThemeId(themeId)

  clearCustomInlineVars(root)

  if (normalizedId === CUSTOM_THEME_ID) {
    const meta = buildCustomThemeMeta(customPalette)
    root.dataset.theme = CUSTOM_THEME_ID
    if (meta.isDark) {
      root.dataset.colorMode = 'dark'
      root.style.colorScheme = 'dark'
    } else {
      root.removeAttribute('data-color-mode')
    }
    for (const [key, val] of Object.entries(meta.vars)) {
      root.style.setProperty(key, val)
    }
    const metaTag = document.querySelector('meta[name="theme-color"]')
    if (metaTag) metaTag.setAttribute('content', meta.themeColor)
    return
  }

  const meta = getThemeMeta(normalizedId)
  if (meta.id === DEFAULT_THEME_ID) {
    root.removeAttribute('data-theme')
  } else {
    root.dataset.theme = meta.id
  }
  if (meta.isDark) {
    root.dataset.colorMode = 'dark'
  } else {
    root.removeAttribute('data-color-mode')
  }
  const metaTag = document.querySelector('meta[name="theme-color"]')
  if (metaTag) {
    metaTag.setAttribute('content', meta.themeColor)
  }
}

function buildFullCloudPayload() {
  return {
    id: currentThemeId.value,
    custom: hasSavedCustom.value || currentThemeId.value === CUSTOM_THEME_ID
      ? { ...customTheme.value }
      : null,
    display: { ...displayPrefs.value },
    notifications: {
      sound: notifPrefs.value.sound,
      mutedCategories: [...notifPrefs.value.mutedCategories],
    },
  }
}

function isMissingThemeColumnError(error) {
  if (!error) return false
  const code = String(error.code || '')
  const msg = String(error.message || '').toLowerCase()
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('theme_config') && (msg.includes('column') || msg.includes('schema cache')))
  )
}

function syncThemeToCloud(userId, payload = buildFullCloudPayload()) {
  if (!userId) return Promise.resolve({ synced: false, reason: 'guest' })

  // ทุกการตั้งค่าเขียนทับ theme_config ทั้งก้อน จึงต้องส่งตามลำดับที่ผู้ใช้แก้
  const write = lastThemeWrite.then(() => updateThemeConfig(userId, payload))
  lastThemeWrite = write
  syncingTheme.value = true
  return write.finally(() => {
    if (lastThemeWrite === write) syncingTheme.value = false
  })
}

async function updateThemeConfig(userId, payload) {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .update({ theme_config: payload })
      .eq('id', userId)
      .select('id')
      .maybeSingle()

    if (error) {
      if (isMissingThemeColumnError(error)) {
        return { synced: false, missingColumn: true }
      }
      console.error('syncThemeToCloud error:', error)
      return { synced: false, error }
    }
    if (data?.id !== userId) {
      return { synced: false, error: new Error('ไม่พบโปรไฟล์ที่บันทึกการตั้งค่าได้') }
    }
    return { synced: true }
  } catch (err) {
    console.error('syncThemeToCloud unexpected error:', err)
    return { synced: false, error: err }
  }
}

export function initTheme() {
  if (initialized) return currentThemeId.value
  initialized = true

  const storage = getStorage()
  const savedCustom = readStoredCustomTheme(storage)
  customTheme.value = savedCustom
  hasSavedCustom.value = hasStoredCustomTheme(storage)

  const savedId = readStoredTheme(storage)
  currentThemeId.value = savedId
  applyThemeToDom(savedId, savedCustom)

  displayPrefs.value = readStoredDisplayPrefs(storage)
  applyDisplayPrefsToDom(displayPrefs.value)

  notifPrefs.value = readStoredNotifPrefs(storage)

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (event) => {
      if (event.key === THEME_STORAGE_KEY || event.key === CUSTOM_THEME_STORAGE_KEY) {
        const nextCustom = readStoredCustomTheme(getStorage())
        const nextId = readStoredTheme(getStorage())
        customTheme.value = nextCustom
        hasSavedCustom.value = hasStoredCustomTheme(getStorage())
        currentThemeId.value = nextId
        if (!previewCustomDraft.value) {
          applyThemeToDom(nextId, nextCustom)
        }
      } else if (event.key === DISPLAY_PREFS_STORAGE_KEY) {
        displayPrefs.value = readStoredDisplayPrefs(getStorage())
        applyDisplayPrefsToDom(displayPrefs.value)
      } else if (event.key === NOTIF_PREFS_STORAGE_KEY) {
        notifPrefs.value = readStoredNotifPrefs(getStorage())
      }
    })
  }

  return savedId
}

/**
 * ซิงก์ธีมสี การแสดงผล และตั้งค่าแจ้งเตือนจากโปรไฟล์ Supabase (เรียกตอนล็อกอิน)
 */
export function syncThemeFromProfile(themeConfig) {
  if (!themeConfig || typeof themeConfig !== 'object') return false

  const storage = getStorage()
  const parsed = normalizeThemeConfigPayload(themeConfig)
  if (parsed) {
    if (parsed.custom) {
      customTheme.value = writeStoredCustomTheme(storage, parsed.custom)
      hasSavedCustom.value = true
    }
    currentThemeId.value = writeStoredTheme(storage, parsed.id)
    if (!previewCustomDraft.value) {
      applyThemeToDom(currentThemeId.value, customTheme.value)
    }
  }

  if (themeConfig.display && typeof themeConfig.display === 'object') {
    displayPrefs.value = writeStoredDisplayPrefs(storage, themeConfig.display)
    applyDisplayPrefsToDom(displayPrefs.value)
  }

  if (themeConfig.notifications && typeof themeConfig.notifications === 'object') {
    notifPrefs.value = writeStoredNotifPrefs(storage, themeConfig.notifications)
  }

  return true
}

export function setTheme(themeId) {
  previewCustomDraft.value = null
  const next = writeStoredTheme(getStorage(), themeId)
  currentThemeId.value = next
  applyThemeToDom(next, customTheme.value)
  return getThemeMeta(next, customTheme.value)
}

export async function saveThemeSelection(themeId, userId = null) {
  const meta = setTheme(themeId)
  const cloud = await syncThemeToCloud(userId, buildFullCloudPayload())
  return { meta, ...cloud }
}

export function previewCustomTheme(rawDraft) {
  const normalized = normalizeCustomTheme(rawDraft)
  previewCustomDraft.value = normalized
  applyThemeToDom(CUSTOM_THEME_ID, normalized)
  return buildCustomThemeMeta(normalized)
}

export function cancelCustomPreview() {
  if (!previewCustomDraft.value) return
  previewCustomDraft.value = null
  applyThemeToDom(currentThemeId.value, customTheme.value)
}

export async function saveCustomTheme(rawDraft, userId = null) {
  previewCustomDraft.value = null
  const storage = getStorage()
  const saved = writeStoredCustomTheme(storage, rawDraft)
  customTheme.value = saved
  hasSavedCustom.value = true
  currentThemeId.value = writeStoredTheme(storage, CUSTOM_THEME_ID)
  applyThemeToDom(CUSTOM_THEME_ID, saved)

  const meta = buildCustomThemeMeta(saved)
  const cloud = await syncThemeToCloud(userId, buildFullCloudPayload())
  return { meta, custom: saved, ...cloud }
}

export async function saveDisplayPrefs(partial, userId = null) {
  const next = writeStoredDisplayPrefs(getStorage(), {
    ...displayPrefs.value,
    ...(partial && typeof partial === 'object' ? partial : {}),
  })
  displayPrefs.value = next
  applyDisplayPrefsToDom(next)
  const cloud = await syncThemeToCloud(userId, buildFullCloudPayload())
  return { display: next, ...cloud }
}

export async function saveNotifPrefs(partial, userId = null) {
  const next = writeStoredNotifPrefs(getStorage(), {
    ...notifPrefs.value,
    ...(partial && typeof partial === 'object' ? partial : {}),
  })
  notifPrefs.value = next
  const cloud = await syncThemeToCloud(userId, buildFullCloudPayload())
  return { notifications: next, ...cloud }
}

export function resetTheme() {
  return setTheme(DEFAULT_THEME_ID)
}

export async function resetThemeAndSync(userId = null) {
  return saveThemeSelection(DEFAULT_THEME_ID, userId)
}

export function useTheme() {
  if (!initialized && typeof window !== 'undefined') {
    initTheme()
  }

  const effectiveCustom = computed(() => previewCustomDraft.value || customTheme.value)
  const customThemeMeta = computed(() => buildCustomThemeMeta(effectiveCustom.value))
  const currentTheme = computed(() =>
    previewCustomDraft.value
      ? buildCustomThemeMeta(previewCustomDraft.value)
      : getThemeMeta(currentThemeId.value, customTheme.value)
  )
  const isDefaultTheme = computed(() => currentThemeId.value === DEFAULT_THEME_ID && !previewCustomDraft.value)
  const isDarkTheme = computed(() => !!currentTheme.value.isDark)

  return {
    themes: APP_THEMES,
    themeId: currentThemeId,
    customTheme,
    customThemeMeta,
    hasSavedCustom,
    isPreviewingCustom: computed(() => !!previewCustomDraft.value),
    displayPrefs,
    notifPrefs,
    syncingTheme,
    currentTheme,
    isDefaultTheme,
    isDarkTheme,
    setTheme,
    saveThemeSelection,
    previewCustomTheme,
    cancelCustomPreview,
    saveCustomTheme,
    saveDisplayPrefs,
    saveNotifPrefs,
    resetTheme,
    resetThemeAndSync,
  }
}
