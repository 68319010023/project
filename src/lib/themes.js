// src/lib/themes.js
// ธีมสำเร็จรูปและธีมส่วนตัวใช้ชุดสีเดียวกันในการแสดงตัวอย่างและใช้งานจริง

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

// สีพรีวิวและตัวแปร CSS ต้องมาจากค่าสีชุดเดียวกัน รวมทั้งสีที่ปรับความชัดแล้ว
function buildTokens(colors, isDark, isClassic = false) {
  const preview = Object.fromEntries(
    Object.entries(colors).map(([key, rgb]) => [key, rgbToHex(rgb)])
  )
  preview.dark = preview.ink

  const vars = {
    '--dark-rgb': rgbSpace(colors.ink),
    '--control-dark-rgb': rgbSpace(colors.control),
    '--nav-bg-rgb': rgbSpace(colors.nav),
    '--border-rgb': rgbSpace(colors.border),
    '--surface-rgb': rgbSpace(colors.surface),
    '--gray-light-rgb': rgbSpace(colors.bg),
    '--gray-rgb': rgbSpace(colors.gray),
    '--purple-light-rgb': rgbSpace(colors.primaryLight),
    '--purple-rgb': rgbSpace(colors.primary),
    '--purple-dark-rgb': rgbSpace(colors.primaryDark),
    '--orange-rgb': rgbSpace(colors.accent),
    '--orange-dark-rgb': rgbSpace(colors.accentDark),
    '--accent-soft-rgb': rgbSpace(colors.accentSoft),
    '--green-dark-rgb': isDark ? '134 239 172' : '27 94 32',
    '--danger-rgb': isDark ? '248 113 113' : '220 38 38',
    '--danger-text-rgb': isDark ? '252 165 165' : '185 28 28',
    '--shadow-color': isDark ? 'rgb(2 6 23 / 0.85)' : `rgb(${rgbSpace(colors.border)} / 0.48)`,
    '--shadow-soft': isDark ? 'rgb(2 6 23 / 0.5)' : `rgb(${rgbSpace(colors.nav)} / 0.14)`,
    '--auth-bg': preview.bg,
    '--accent-ink': preview.accentInk,
  }

  if (isClassic) {
    vars['--shadow-color'] = 'rgb(26 26 26)'
    vars['--shadow-soft'] = 'rgb(26 26 26 / 0.16)'
    vars['--auth-bg'] = '#faf6ee'
  }
  return { isDark, themeColor: preview.nav, vars, preview }
}

export function buildCustomThemeTokens(rawCustom) {
  const custom = normalizeCustomTheme(rawCustom)
  const isDark = custom.mode === 'dark'
  const white = [255, 255, 255]
  const nearBlack = [15, 23, 42]
  const navInput = hexToRgb(custom.nav)
  const bgInput = hexToRgb(custom.bg)
  const primaryInput = hexToRgb(custom.primary)
  const accent = hexToRgb(custom.accent)

  const nav = tuneContrast(navInput, white, 7, [11, 17, 32])
  const ink = isDark ? [241, 245, 249] : mixRgb(nav, nearBlack, 0.65)
  const bg = isDark
    ? tuneContrast(bgInput, white, 12, [12, 18, 32])
    : tuneContrast(bgInput, ink, 8, white)
  const surface = mixRgb(bg, white, isDark ? 0.08 : 0.85)
  const control = isDark ? tuneContrast(mixRgb(surface, white, 0.14), white, 7, bg) : nav
  const border = isDark
    ? tuneContrast(mixRgb(primaryInput, [100, 116, 139], 0.62), surface, 3, ink)
    : tuneContrast(mixRgb(nav, [26, 26, 26], 0.4), bg, 5.5, ink)

  const primary = tuneContrast(isDark ? mixRgb(primaryInput, bg, 0.45) : primaryInput, ink, 5, surface)
  const primaryLight = tuneContrast(mixRgb(primaryInput, surface, 0.7), ink, 8, surface)
  const accentSoft = tuneContrast(mixRgb(accent, surface, 0.8), ink, 8, surface)

  // สีข้อความรองและลิงก์ต้องอ่านได้ทั้งบนพื้นหน้าเว็บ การ์ด และแถบสีอ่อน
  const weakestSurface = [bg, surface, primaryLight, accentSoft].reduce((a, b) =>
    contrastRatio(ink, a) < contrastRatio(ink, b) ? a : b
  )
  const gray = tuneContrast(mixRgb(ink, surface, 0.4), weakestSurface, 4.8, ink)
  const primaryDark = tuneContrast(primaryInput, weakestSurface, 5.2, ink)
  const accentDark = tuneContrast(accent, weakestSurface, 4.8, ink)

  // สีระดับกลางบางสีอ่านยากทั้งกับขาวและกรมท่า จึงขยับสีข้อความให้เข้มขึ้นได้ถึงดำสนิท
  const accentInk = contrastRatio(white, accent) >= 4.5
    ? white
    : tuneContrast(nearBlack, accent, 4.5, [0, 0, 0])

  return buildTokens({
    nav, bg, surface, control, border, ink, gray, primary, primaryLight, primaryDark,
    accent, accentInk, accentDark, accentSoft,
  }, isDark)
}

function preset(id, name, desc, colors) {
  return { id, name, shortName: name, desc, isDefault: false, ...buildCustomThemeTokens(colors) }
}

const classicInk = [26, 26, 26]
export const APP_THEMES = [
  {
    id: DEFAULT_THEME_ID,
    name: 'คลาสสิก',
    shortName: 'คลาสสิก',
    desc: 'ม่วงพาสเทลกับปุ่มสีส้ม',
    isDefault: true,
    ...buildTokens({
      nav: classicInk, control: classicInk, border: classicInk, ink: classicInk,
      bg: [245, 245, 245], surface: [255, 255, 255], gray: [102, 102, 102],
      primary: [196, 167, 214], primaryLight: [232, 213, 242], primaryDark: [91, 58, 122],
      accent: [255, 152, 0], accentInk: classicInk, accentDark: [180, 83, 9], accentSoft: [255, 240, 214],
    }, false, true),
  },
  preset('ocean', 'ฟ้าทะเล', 'ฟ้าใสกับปุ่มสีมะม่วง', {
    nav: '#123660', bg: '#e8f3ff', primary: '#70baff', accent: '#ffb938',
  }),
  preset('matcha', 'มัทฉะ', 'เขียวใบชากับปุ่มสีแอปริคอต', {
    nav: '#133f35', bg: '#e7f5ec', primary: '#86dbb7', accent: '#ffa875',
  }),
  preset('warm', 'คาราเมล', 'ครีมกาแฟกับปุ่มสีทอง', {
    nav: '#452819', bg: '#fff3df', primary: '#e5ad79', accent: '#ffce55',
  }),
  preset('rose', 'กุหลาบ', 'ชมพูกุหลาบกับปุ่มสีพีช', {
    nav: '#601839', bg: '#ffedf3', primary: '#ff94b9', accent: '#ffac87',
  }),
  preset('lavender', 'ลาเวนเดอร์', 'ม่วงลาเวนเดอร์กับปุ่มสีมิ้นต์', {
    nav: '#332062', bg: '#f0edff', primary: '#b19aff', accent: '#62e4be',
  }),
  preset('midnight', 'มิดไนต์', 'กรมท่าเข้มกับปุ่มสีฟ้าอมเขียว', {
    mode: 'dark', nav: '#070f20', bg: '#0e192e', primary: '#4597ff', accent: '#48e1ee',
  }),
  preset('dusk', 'พลบค่ำ', 'ม่วงเข้มกับปุ่มสีชมพู', {
    mode: 'dark', nav: '#1b0e28', bg: '#24172f', primary: '#bd8aff', accent: '#ff95c2',
  }),
]

const LEGACY_THEME_MAP = { academic: 'ocean', slate: 'midnight' }
const VALID_THEME_IDS = new Set([...APP_THEMES.map((t) => t.id), CUSTOM_THEME_ID])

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

export function applyThemeToDom(id, customTheme, doc = globalThis.document) {
  const theme = getThemeMeta(id, customTheme)
  if (!doc) return theme

  const root = doc.documentElement
  if (theme.isDefault) delete root.dataset.theme
  else root.dataset.theme = theme.id
  if (theme.isDark) root.dataset.colorMode = 'dark'
  else delete root.dataset.colorMode

  // Tailwind supplies the first paint. Always replace the entire palette at runtime,
  // even when a running dev server still serves CSS without the preset variables.
  root.style.colorScheme = theme.isDark ? 'dark' : 'light'
  for (const [key, value] of Object.entries(theme.vars)) {
    root.style.setProperty(key, value)
  }
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.themeColor)
  return theme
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
  const normalized = normalizeThemeId(id)
  if (!storage) return normalized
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
