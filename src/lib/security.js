// src/lib/security.js
// รวมตัวช่วยด้านความปลอดภัยฝั่ง Frontend (URL, ไฟล์อัปโหลด, เส้นทางภายใน, สุ่มรหัส)

export const MIN_PASSWORD_LENGTH = 8
export const MAX_UPLOAD_FILE_SIZE = 10 * 1024 * 1024 // 10 MB ต่อไฟล์
export const MAX_UPLOAD_ITEMS = 10

// อนุญาตเฉพาะรูปภาพที่ไม่สามารถฝังสคริปต์ได้ (ตัด svg ออกเพื่อป้องกัน Stored XSS)
export const IMAGE_PREVIEW_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp']

// Allowlist นามสกุลไฟล์ที่อนุญาตสำหรับเอกสาร/การบ้าน (ไม่มี .svg, .html, .js, .exe ฯลฯ)
export const ALLOWED_UPLOAD_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp',
  'pdf',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'txt', 'csv', 'md', 'rtf',
  'zip', 'rar', '7z',
  'mp3', 'mp4', 'm4a', 'wav',
])

const BLOCKED_MIME_TYPES = new Set([
  'image/svg+xml',
  'text/html',
  'application/xhtml+xml',
  'application/javascript',
  'text/javascript',
  'application/x-javascript',
  'application/x-msdownload',
  'application/x-sh',
  'application/x-httpd-php',
  'text/xml',
  'application/xml',
])

export function getFileExtension(filename) {
  if (typeof filename !== 'string' || !filename.includes('.')) return ''
  const raw = filename.slice(filename.lastIndexOf('.') + 1).toLowerCase().trim()
  return /^[a-z0-9]{1,10}$/.test(raw) ? raw : ''
}

export function isPreviewableImage(label) {
  const ext = getFileExtension(label)
  return !!ext && IMAGE_PREVIEW_EXTENSIONS.includes(ext)
}

export function validateUploadFile(file, { maxSizeBytes = MAX_UPLOAD_FILE_SIZE } = {}) {
  if (!file) return { ok: false, error: 'ไม่พบไฟล์' }

  if (file.size > maxSizeBytes) {
    const mb = Math.round(maxSizeBytes / (1024 * 1024))
    return { ok: false, error: `"${file.name}" ใหญ่เกิน ${mb} MB จึงไม่ถูกเพิ่ม` }
  }

  const mime = (file.type || '').toLowerCase().trim()
  if (mime && BLOCKED_MIME_TYPES.has(mime)) {
    return { ok: false, error: `ไม่อนุญาตให้อัปโหลดไฟล์ประเภท "${file.name}" เพื่อความปลอดภัย` }
  }

  const ext = getFileExtension(file.name)
  if (!ext || !ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `ไม่รองรับนามสกุลไฟล์ "${file.name}" (รองรับรูปภาพ JPG/PNG/WebP, PDF, เอกสาร Office, TXT, ZIP)`,
    }
  }

  return { ok: true, ext }
}

// ยอมรับเฉพาะ http:// และ https:// เท่านั้น (ป้องกัน javascript:, data:, file: URL injection)
export function isSafeHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false
  const trimmed = rawUrl.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function openExternalUrl(rawUrl) {
  if (!isSafeHttpUrl(rawUrl)) return false
  window.open(rawUrl.trim(), '_blank', 'noopener,noreferrer')
  return true
}

// ตรวจสอบ internal path สำหรับ router.push (กัน protocol-relative "//evil.com" หรือ scheme อื่น)
export function isSafeInternalPath(path) {
  if (typeof path !== 'string') return false
  return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\')
}

// สุ่มรหัสห้องด้วย Web Crypto API แทน Math.random()
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // 32 ตัวอักษร (หาร 256 ลงตัว ไม่เกิด modulo bias)

export function generateSecureCode(len = 6) {
  const bytes = new Uint8Array(len)
  crypto.getRandomValues(bytes)
  let code = ''
  for (let i = 0; i < len; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length]
  }
  return code
}
