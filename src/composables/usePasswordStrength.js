import { computed, ref, watch, unref } from 'vue'
import { MIN_PASSWORD_LENGTH } from '../lib/security.js'

const COMMON =
  /^(?:password|passw0rd|qwerty|letmein|welcome|admin|iloveyou|monkey|dragon|abc123|111111|123123|123456)/i
const RUN = /(.)\1{3,}/
const RUN_UP =
  /(?:0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|defg|qwer|wert|erty|asdf)/i
const SYMBOL = /[!-/:-@[-`{-~]/

export const defaultPasswordRules = Object.freeze([
  {
    id: 'length',
    label: `อย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`,
    test: (v) => v.length >= MIN_PASSWORD_LENGTH,
  },
  {
    id: 'case',
    label: 'ตัวพิมพ์ใหญ่และเล็ก',
    test: (v) => /[a-z]/.test(v) && /[A-Z]/.test(v),
  },
  {
    id: 'digit',
    label: 'มีตัวเลข',
    test: (v) => /\d/.test(v),
  },
  {
    id: 'symbol',
    label: 'มีสัญลักษณ์พิเศษ',
    test: (v) => SYMBOL.test(v),
  },
])

export const defaultPasswordLabels = Object.freeze([
  'ยังไม่ได้กรอก',
  'อ่อน',
  'พอใช้',
  'ดี',
  'แข็งแรง',
])

export function usePasswordStrength(
  valueSource,
  {
    rules = defaultPasswordRules,
    labels = defaultPasswordLabels,
    announceDelay = 700,
  } = {},
) {
  const state = computed(() => {
    const value = String(unref(valueSource) ?? '')
    const activeRules = unref(rules) ?? defaultPasswordRules
    const activeLabels = unref(labels) ?? defaultPasswordLabels

    const evaluated = activeRules.map((rule) => ({
      ...rule,
      met: rule.test(value),
    }))
    const passed = evaluated.reduce((n, r) => n + (r.met ? 1 : 0), 0)
    const guessable =
      value.length > 0 &&
      (COMMON.test(value) || RUN.test(value) || RUN_UP.test(value))

    const score =
      value.length === 0
        ? 0
        : guessable
          ? 1
          : Math.min(activeRules.length, Math.max(1, passed))

    const label = activeLabels[Math.min(score, activeLabels.length - 1)] ?? ''
    const unmet = evaluated.filter((r) => !r.met)

    const announcement =
      value.length === 0
        ? ''
        : [
            `ระดับความปลอดภัยของรหัสผ่าน: ${label}`,
            guessable ? 'รูปแบบนี้เดาได้ง่ายเกินไป' : '',
            unmet.length === 0
              ? 'ครบทุกเงื่อนไขแล้ว'
              : `ยังขาด: ${unmet.map((r) => r.label).join(', ')}`,
          ]
            .filter(Boolean)
            .join(' ')

    return {
      score,
      max: activeRules.length,
      label,
      rules: evaluated,
      guessable,
      announcement,
    }
  })

  const settledAnnouncement = ref('')

  watch(
    () => state.value.announcement,
    (next, _, onCleanup) => {
      if (!next) {
        settledAnnouncement.value = ''
        return
      }
      const delay = unref(announceDelay) ?? 700
      const id = setTimeout(() => {
        settledAnnouncement.value = next
      }, delay)
      onCleanup(() => clearTimeout(id))
    },
    { immediate: true },
  )

  return {
    state,
    announcement: settledAnnouncement,
  }
}
