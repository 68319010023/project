// src/lib/themes.js
// นิยามชุดธีมสีของระบบทั้งหมด 5 แบบ — เปลี่ยนครบทั้งพื้นหลัง การ์ด แถบนำทาง เส้นขอบ และสีเน้นเพื่อความสบายตา

export const THEME_STORAGE_KEY = 'app_theme_v1'
export const DEFAULT_THEME_ID = 'classic'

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

const VALID_THEME_IDS = new Set(APP_THEMES.map((t) => t.id))

export function isValidThemeId(id) {
  return typeof id === 'string' && VALID_THEME_IDS.has(id)
}

export function normalizeThemeId(id) {
  if (typeof id !== 'string') return DEFAULT_THEME_ID
  const mapped = LEGACY_THEME_MAP[id] || id
  return VALID_THEME_IDS.has(mapped) ? mapped : DEFAULT_THEME_ID
}

export function getThemeMeta(id) {
  const normalized = normalizeThemeId(id)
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
