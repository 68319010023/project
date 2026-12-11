// src/lib/themes.js
// นิยามชุดธีมสีของระบบทั้งหมด 5 แบบ + 1 ธีมกำหนดสีเอง (Custom Theme) พร้อมคำนวณสีตัดกันอัตโนมัติ (WCAG Auto-Contrast)

export const THEME_STORAGE_KEY = 'app_theme_v1'
export const CUSTOM_THEME_STORAGE_KEY = 'app_custom_theme_v1'
export const CUSTOM_VARS_STORAGE_KEY = 'app_custom_theme_vars_v1'
export const DEFAULT_THEME_ID = 'classic'
export const CUSTOM_THEME_ID = 'custom'

export const DEFAULT_CUSTOM_THEME = Object.freeze({
  mode: 'light',
  nav: '#2d1b4e',
  bg: '#f4eefc',
  primary: '#c084fc',
  accent: '#fb923c',
})

export const CUSTOM_THEME_STARTERS = [
  {
    label: 'ซากุระหวาน',
    mode: 'light',
    nav: '#4a1d3a',
    bg: '#fdf2f8',
    primary: '#f472b6',
    accent: '#fb923c',
  },
  {
    label: 'ลาเวนเดอร์-มิ้นต์',
    mode: 'light',
    nav: '#2e1f5e',
    bg: '#f3f0ff',
    primary: '#a78bfa',
    accent: '#34d399',
  },
  {
    label: 'ครีมน้ำผึ้ง',
    mode: 'light',
    nav: '#3f2e18',
    bg: '#fef9e7',
    primary: '#f5b942',
    accent: '#f97316',
  },
  {
    label: 'ม่วงนีออนกลางคืน',
    mode: 'dark',
    nav: '#120b24',
    bg: '#130f26',
    primary: '#a855f7',
    accent: '#22d3ee',
  },
]

export const APP_THEMES = [
  {
    id: 'classic',
    name: 'คลาสสิก (ม่วง-ส้ม)',
    shortName: 'คลาสสิก',
    desc: 'โทนสีเอกลักษณ์เดิมของระบบ พื้นเทาอ่อน-การ์ดขาว สดใสโดดเด่น',
    isDefault: true,
    isDark: false,
    themeColor: '#1a1a1a',
    preview: {
      nav: '#1a1a1a',
      bg: '#f5f5f5',
      surface: '#ffffff',
      primaryLight: '#e8d5f2',
      primary: '#c4a7d6',
      primaryDark: '#5b3a7a',
      accent: '#ff9800',
      accentInk: '#1a1a1a',
      ink: '#1a1a1a',
      border: '#1a1a1a',
      dark: '#1a1a1a',
    },
  },
  {
    id: 'ocean',
    name: 'ฟ้าสบายตา (Soft Ocean)',
    shortName: 'ฟ้าสบายตา',
    desc: 'พื้นหลังฟ้าหมอก แถบกรมท่า การ์ดขาวนวล ดูสุภาพวิชาการและสบายตา',
    isDefault: false,
    isDark: false,
    themeColor: '#16324f',
    preview: {
      nav: '#16324f',
      bg: '#dce9f7',
      surface: '#f9fcff',
      primaryLight: '#cfe5fc',
      primary: '#93c5fd',
      primaryDark: '#1d4ed8',
      accent: '#5bb8f5',
      accentInk: '#0f2540',
      ink: '#162c46',
      border: '#1e3a5f',
      dark: '#162c46',
    },
  },
  {
    id: 'matcha',
    name: 'มัทฉะถนอมสายตา (Matcha Calm)',
    shortName: 'มัทฉะถนอมสายตา',
    desc: 'พื้นเขียวใบชาอ่อน แถบเขียวสน การ์ดครีมใบชา อ่านบทเรียนยาวๆ ไม่ล้าตา',
    isDefault: false,
    isDark: false,
    themeColor: '#1c3b2c',
    preview: {
      nav: '#1c3b2c',
      bg: '#ddebe0',
      surface: '#fafdf8',
      primaryLight: '#cde8d5',
      primary: '#93cca7',
      primaryDark: '#166534',
      accent: '#7ce0ae',
      accentInk: '#14291e',
      ink: '#183024',
      border: '#1f3d2b',
      dark: '#183024',
    },
  },
  {
    id: 'warm',
    name: 'กระดาษถนอมสายตา (Warm Sepia)',
    shortName: 'กระดาษถนอมสายตา',
    desc: 'พื้นครีมกระดาษอุ่น การ์ดงาช้าง แถบน้ำตาลเอสเพรสโซ ลดแสงขาวจ้าได้ดี',
    isDefault: false,
    isDark: false,
    themeColor: '#3c2a1e',
    preview: {
      nav: '#3c2a1e',
      bg: '#ede1cf',
      surface: '#fdf8ef',
      primaryLight: '#e6d3b8',
      primary: '#d6ba94',
      primaryDark: '#7c471e',
      accent: '#f0b376',
      accentInk: '#2b1c12',
      ink: '#2d1f16',
      border: '#3d2b1f',
      dark: '#2d1f16',
    },
  },
  {
    id: 'midnight',
    name: 'โหมดกลางคืน (Midnight Dark)',
    shortName: 'โหมดกลางคืน',
    desc: 'พื้นหลังสีกรมเข้ม-สเลท ลดแสงจ้าตอนกลางคืน อ่านง่ายสบายตาสุดๆ',
    isDefault: false,
    isDark: true,
    themeColor: '#0b1120',
    preview: {
      nav: '#0b1120',
      bg: '#0f172a',
      surface: '#1e293b',
      primaryLight: '#1e3a5f',
      primary: '#2b5587',
      primaryDark: '#7dd3fc',
      accent: '#38bdf8',
      accentInk: '#0f172a',
      ink: '#f1f5f9',
      border: '#475569',
      dark: '#f1f5f9',
    },
  },
]

const LEGACY_THEME_MAP = {
  academic: 'ocean',
  slate: 'midnight',
}

const VALID_THEME_IDS = new Set([...APP_THEMES.map((t) => t.id), CUSTOM_THEME_ID])
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

export const CUSTOM_CSS_VAR_KEYS = [
  '--dark-rgb',
  '--control-dark-rgb',
  '--nav-bg-rgb',
  '--border-rgb',
  '--surface-rgb',
  '--gray-light-rgb',
  '--gray-rgb',
  '--purple-light-rgb',
  '--purple-rgb',
  '--purple-dark-rgb',
  '--orange-rgb',
  '--orange-dark-rgb',
  '--accent-soft-rgb',
  '--green-dark-rgb',
  '--danger-rgb',
  '--danger-text-rgb',
  '--shadow-color',
  '--shadow-soft',
  '--auth-bg',
  '--accent-ink',
]

// ============ ฟังก์ชันคำนวณสีและค่าความตัดกัน (WCAG 2.1) ============

export function isValidHexColor(val) {
  return typeof val === 'string' && HEX_COLOR_RE.test(val.trim())
}

export function normalizeHexColor(val, fallback) {
  if (typeof val !== 'string') return fallback
  const trimmed = val.trim().toLowerCase()
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback
}

export function hexToRgb(hex) {
  const clean = normalizeHexColor(hex, '#1a1a1a').slice(1)
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

export function rgbToHex([r, g, b]) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)))
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  )
}

function rgbSpace([r, g, b]) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)))
  return `${clamp(r)} ${clamp(g)} ${clamp(b)}`
}

export function mixRgb(a, b, ratio) {
  const t = Math.max(0, Math.min(1, ratio))
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ]
}

export function relativeLuminance([r, g, b]) {
  const toLinear = (c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

export function contrastRatio(rgb1, rgb2) {
  const l1 = relativeLuminance(rgb1)
  const l2 = relativeLuminance(rgb2)
  const hi = Math.max(l1, l2)
  const lo = Math.min(l1, l2)
  return (hi + 0.05) / (lo + 0.05)
}

function tuneContrast(fg, bg, minRatio, toward) {
  if (contrastRatio(fg, bg) >= minRatio) return fg
  let low = 0
  let high = 1
  let best = toward
  for (let i = 0; i < 12; i++) {
    const mid = (low + high) / 2
    const candidate = mixRgb(fg, toward, mid)
    if (contrastRatio(candidate, bg) >= minRatio) {
      best = candidate
      high = mid
    } else {
      low = mid
    }
  }
  return best
}

export function normalizeCustomTheme(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const mode = src.mode === 'dark' ? 'dark' : 'light'
  return {
    mode,
    nav: normalizeHexColor(src.nav, DEFAULT_CUSTOM_THEME.nav),
    bg: normalizeHexColor(src.bg, DEFAULT_CUSTOM_THEME.bg),
    primary: normalizeHexColor(src.primary, DEFAULT_CUSTOM_THEME.primary),
    accent: normalizeHexColor(src.accent, DEFAULT_CUSTOM_THEME.accent),
  }
}

export function normalizeThemeConfigPayload(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = normalizeThemeId(raw.id)
  const custom = raw.custom ? normalizeCustomTheme(raw.custom) : null
  return { id, custom }
}

/**
 * แปลงค่าสีหลัก 4 สี + โหมดสว่าง/มืด เป็นชุด CSS variables ครบทั้งระบบ
 * พร้อมบังคับเกณฑ์ WCAG Contrast อัตโนมัติไม่ให้ตัวหนังสือจมหรือหาย
 */
export function buildCustomThemeTokens(rawCustom) {
  const custom = normalizeCustomTheme(rawCustom)
  const isDark = custom.mode === 'dark'
  const WHITE = [255, 255, 255]
  const NEAR_BLACK = [15, 23, 42]
  const DEEP_INK = [17, 24, 39]

  const navInput = hexToRgb(custom.nav)
  const bgInput = hexToRgb(custom.bg)
  const primaryInput = hexToRgb(custom.primary)
  const accentInput = hexToRgb(custom.accent)

  // แถบนำทางมีตัวอักษรสีขาว จึงต้องเข้มพอให้อ่านชัดเสมอ (>= 5.5:1 กับสีขาว)
  const navRgb = tuneContrast(
    isDark ? mixRgb(navInput, [6, 10, 20], 0.45) : navInput,
    WHITE,
    5.5,
    [11, 17, 32]
  )

  // สีตัวอักษรบนปุ่ม accent เลือกอัตโนมัติระหว่างขาวกับเข้ม (เอาที่ตัดกันสูงกว่า)
  const accentInkRgb = contrastRatio(WHITE, accentInput) > contrastRatio(NEAR_BLACK, accentInput)
    ? WHITE
    : NEAR_BLACK

  if (isDark) {
    // โหมดมืด: คงโทนสีพื้นหลังที่เลือกไว้แต่คุมความเข้มให้อยู่ในระดับถนอมสายตา
    const bgRgb = relativeLuminance(bgInput) > 0.055
      ? tuneContrast(bgInput, WHITE, 11.5, [12, 18, 32])
      : bgInput
    const surfaceRgb = mixRgb(bgRgb, WHITE, 0.085)
    const darkInkRgb = [241, 245, 249]
    const grayRgb = tuneContrast(mixRgb(bgRgb, WHITE, 0.62), surfaceRgb, 5.0, [203, 213, 225])
    const borderRgb = mixRgb(primaryInput, [100, 116, 139], 0.62)
    const controlDarkRgb = tuneContrast(mixRgb(surfaceRgb, WHITE, 0.14), WHITE, 6.5, [30, 41, 59])

    const primaryLightRgb = tuneContrast(mixRgb(primaryInput, surfaceRgb, 0.7), darkInkRgb, 6.5, surfaceRgb)
    const primaryRgb = tuneContrast(mixRgb(primaryInput, bgRgb, 0.45), darkInkRgb, 5.0, surfaceRgb)
    const primaryDarkRgb = tuneContrast(mixRgb(primaryInput, WHITE, 0.45), surfaceRgb, 5.5, WHITE)
    const accentSoftRgb = tuneContrast(mixRgb(accentInput, surfaceRgb, 0.76), darkInkRgb, 6.5, surfaceRgb)
    const orangeDarkRgb = tuneContrast(mixRgb(accentInput, WHITE, 0.42), surfaceRgb, 5.5, WHITE)

    const vars = {
      '--dark-rgb': rgbSpace(darkInkRgb),
      '--control-dark-rgb': rgbSpace(controlDarkRgb),
      '--nav-bg-rgb': rgbSpace(navRgb),
      '--border-rgb': rgbSpace(borderRgb),
      '--surface-rgb': rgbSpace(surfaceRgb),
      '--gray-light-rgb': rgbSpace(bgRgb),
      '--gray-rgb': rgbSpace(grayRgb),
      '--purple-light-rgb': rgbSpace(primaryLightRgb),
      '--purple-rgb': rgbSpace(primaryRgb),
      '--purple-dark-rgb': rgbSpace(primaryDarkRgb),
      '--orange-rgb': rgbSpace(accentInput),
      '--orange-dark-rgb': rgbSpace(orangeDarkRgb),
      '--accent-soft-rgb': rgbSpace(accentSoftRgb),
      '--green-dark-rgb': '134 239 172',
      '--danger-rgb': '248 113 113',
      '--danger-text-rgb': '252 165 165',
      '--shadow-color': 'rgb(2 6 23 / 0.85)',
      '--shadow-soft': 'rgb(2 6 23 / 0.5)',
      '--auth-bg': rgbToHex(bgRgb),
      '--accent-ink': rgbToHex(accentInkRgb),
    }

    return {
      isDark: true,
      themeColor: rgbToHex(navRgb),
      vars,
      preview: {
        nav: rgbToHex(navRgb),
        bg: rgbToHex(bgRgb),
        surface: rgbToHex(surfaceRgb),
        primaryLight: rgbToHex(primaryLightRgb),
        primary: rgbToHex(primaryRgb),
        primaryDark: rgbToHex(primaryDarkRgb),
        accent: rgbToHex(accentInput),
        accentInk: rgbToHex(accentInkRgb),
        ink: rgbToHex(darkInkRgb),
        border: rgbToHex(borderRgb),
        dark: rgbToHex(darkInkRgb),
      },
    }
  }

  // โหมดสว่าง: คุมให้พื้นหลังสว่างพอให้อ่านตัวหนังสือเข้มสบายตา และการ์ดขาวนวลตัดขอบชัด
  const darkInkRgb = tuneContrast(mixRgb(navRgb, DEEP_INK, 0.65), WHITE, 11.0, DEEP_INK)
  const bgRgb = tuneContrast(bgInput, darkInkRgb, 7.2, WHITE)
  const surfaceRgb = mixRgb(bgRgb, WHITE, 0.84)
  const grayRgb = tuneContrast(mixRgb(darkInkRgb, bgRgb, 0.36), bgRgb, 4.8, DEEP_INK)
  const borderRgb = tuneContrast(mixRgb(navRgb, [26, 26, 26], 0.4), bgRgb, 5.5, [26, 26, 26])
  const controlDarkRgb = navRgb

  const primaryLightRgb = tuneContrast(mixRgb(primaryInput, WHITE, 0.68), darkInkRgb, 7.0, WHITE)
  const primaryRgb = tuneContrast(primaryInput, darkInkRgb, 4.8, WHITE)
  const primaryDarkRgb = tuneContrast(primaryInput, surfaceRgb, 5.2, DEEP_INK)
  const accentSoftRgb = tuneContrast(mixRgb(accentInput, WHITE, 0.78), darkInkRgb, 7.0, WHITE)
  const orangeDarkRgb = tuneContrast(accentInput, surfaceRgb, 4.8, DEEP_INK)

  const vars = {
    '--dark-rgb': rgbSpace(darkInkRgb),
    '--control-dark-rgb': rgbSpace(controlDarkRgb),
    '--nav-bg-rgb': rgbSpace(navRgb),
    '--border-rgb': rgbSpace(borderRgb),
    '--surface-rgb': rgbSpace(surfaceRgb),
    '--gray-light-rgb': rgbSpace(bgRgb),
    '--gray-rgb': rgbSpace(grayRgb),
    '--purple-light-rgb': rgbSpace(primaryLightRgb),
    '--purple-rgb': rgbSpace(primaryRgb),
    '--purple-dark-rgb': rgbSpace(primaryDarkRgb),
    '--orange-rgb': rgbSpace(accentInput),
    '--orange-dark-rgb': rgbSpace(orangeDarkRgb),
    '--accent-soft-rgb': rgbSpace(accentSoftRgb),
    '--green-dark-rgb': '27 94 32',
    '--danger-rgb': '220 38 38',
    '--danger-text-rgb': '185 28 28',
    '--shadow-color': `rgb(${rgbSpace(borderRgb)} / 0.34)`,
    '--shadow-soft': `rgb(${rgbSpace(navRgb)} / 0.14)`,
    '--auth-bg': rgbToHex(bgRgb),
    '--accent-ink': rgbToHex(accentInkRgb),
  }

  return {
    isDark: false,
    themeColor: rgbToHex(navRgb),
    vars,
    preview: {
      nav: rgbToHex(navRgb),
      bg: rgbToHex(bgRgb),
      surface: rgbToHex(surfaceRgb),
      primaryLight: rgbToHex(primaryLightRgb),
      primary: rgbToHex(primaryRgb),
      primaryDark: rgbToHex(primaryDarkRgb),
      accent: rgbToHex(accentInput),
      accentInk: rgbToHex(accentInkRgb),
      ink: rgbToHex(darkInkRgb),
      border: rgbToHex(borderRgb),
      dark: rgbToHex(darkInkRgb),
    },
  }
}

export function buildCustomThemeMeta(rawCustom) {
  const custom = normalizeCustomTheme(rawCustom)
  const built = buildCustomThemeTokens(custom)
  return {
    id: CUSTOM_THEME_ID,
    name: 'ธีมของฉัน (กำหนดสีเอง)',
    shortName: 'ธีมของฉัน',
    desc: 'ปรับเลือกโหมดสว่าง/มืดและสีทั้ง 4 จุดได้เองตามสไตล์ พร้อมปรับความชัดตัวอักษรให้อัตโนมัติ',
    isDefault: false,
    isCustom: true,
    isDark: built.isDark,
    themeColor: built.themeColor,
    preview: built.preview,
    vars: built.vars,
  }
}

// ============ ตัวช่วยอ่าน/เขียนธีม ============

export function isValidThemeId(id) {
  return typeof id === 'string' && VALID_THEME_IDS.has(id)
}

export function normalizeThemeId(id) {
  if (typeof id !== 'string') return DEFAULT_THEME_ID
  const mapped = LEGACY_THEME_MAP[id] || id
  return VALID_THEME_IDS.has(mapped) ? mapped : DEFAULT_THEME_ID
}

export function getThemeMeta(id, customTheme = DEFAULT_CUSTOM_THEME) {
  const normalized = normalizeThemeId(id)
  if (normalized === CUSTOM_THEME_ID) {
    return buildCustomThemeMeta(customTheme)
  }
  return APP_THEMES.find((t) => t.id === normalized) || APP_THEMES[0]
}

export function readStoredTheme(storage) {
  if (!storage) return DEFAULT_THEME_ID
  try {
    return normalizeThemeId(storage.getItem(THEME_STORAGE_KEY))
  } catch {
    return DEFAULT_THEME_ID
  }
}

export function writeStoredTheme(storage, id) {
  if (!storage) return DEFAULT_THEME_ID
  const normalized = normalizeThemeId(id)
  try {
    storage.setItem(THEME_STORAGE_KEY, normalized)
  } catch {
    // เพิกเฉยกรณีโหมดส่วนตัวหรือ localStorage ถูกปิด
  }
  return normalized
}

export function readStoredCustomTheme(storage) {
  if (!storage) return { ...DEFAULT_CUSTOM_THEME }
  try {
    const raw = storage.getItem(CUSTOM_THEME_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_CUSTOM_THEME }
    return normalizeCustomTheme(JSON.parse(raw))
  } catch {
    return { ...DEFAULT_CUSTOM_THEME }
  }
}

export function hasStoredCustomTheme(storage) {
  if (!storage) return false
  try {
    return Boolean(storage.getItem(CUSTOM_THEME_STORAGE_KEY))
  } catch {
    return false
  }
}

export function writeStoredCustomTheme(storage, rawCustom) {
  const normalized = normalizeCustomTheme(rawCustom)
  const built = buildCustomThemeTokens(normalized)
  if (storage) {
    try {
      storage.setItem(CUSTOM_THEME_STORAGE_KEY, JSON.stringify(normalized))
      storage.setItem(
        CUSTOM_VARS_STORAGE_KEY,
        JSON.stringify({ isDark: built.isDark, themeColor: built.themeColor, vars: built.vars })
      )
    } catch {
      // เพิกเฉยกรณีโหมดส่วนตัวหรือพื้นที่เต็ม
    }
  }
  return normalized
}
