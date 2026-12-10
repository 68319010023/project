// src/composables/useQuizFocusGuard.js
// ตรวจจับเมื่อนักเรียนสลับแท็บ/หน้าต่างระหว่างทำข้อสอบ (เฉพาะตอนเปิดข้อสอบแล้ว และยังไม่หมดเวลาส่ง)
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { supabase } from '../lib/supabase.js'
import { isQuizFocusActive } from '../lib/quizFocus.js'

const BLUR_DEFER_MS = 120
const LEAVE_COOLDOWN_MS = 1500

export function useQuizFocusGuard({
  quizId,
  userId,
  quizDetail,
  questionCount,
  hasSubmitted,
  onReturnAlert = null,
  onExpired = null,
}) {
  const leaveCount = ref(0)
  const totalAwaySec = ref(0)
  const lastReturnWarning = ref(null) // { count, durationSec }

  let isAway = false
  let awayStartedAt = null
  let lastLeaveAt = 0
  let blurTimer = null
  let rpcUnavailable = false

  const isMonitoring = computed(() =>
    isQuizFocusActive({
      hasQuiz: !!quizDetail.value,
      questionCount: Number(questionCount.value) || 0,
      hasSubmitted: !!hasSubmitted.value,
      dueDate: quizDetail.value?.due_date ?? null,
    })
  )

  // ตรวจเวลาจริงทุกครั้งก่อนบันทึก — ถ้าหมดเวลาส่งแล้วจะหยุดทันทีและไม่แจ้งครู
  function canRecordNow() {
    if (!quizId.value || !userId.value) return false
    const due = quizDetail.value?.due_date ?? null
    if (due) {
      const dueMs = new Date(due).getTime()
      if (Number.isFinite(dueMs) && Date.now() > dueMs) {
        if (typeof onExpired === 'function') onExpired()
        return false
      }
    }
    return isQuizFocusActive({
      hasQuiz: !!quizDetail.value,
      questionCount: Number(questionCount.value) || 0,
      hasSubmitted: !!hasSubmitted.value,
      dueDate: due,
    })
  }

  async function syncExistingLog() {
    if (!quizId.value || !userId.value || rpcUnavailable) return
    try {
      const { data, error } = await supabase
        .from('quiz_focus_logs')
        .select('leave_count, total_away_sec')
        .eq('quiz_id', quizId.value)
        .eq('student_id', userId.value)
        .maybeSingle()

      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205') rpcUnavailable = true
        return
      }
      if (data) {
        leaveCount.value = Math.max(leaveCount.value, Number(data.leave_count) || 0)
        totalAwaySec.value = Math.max(totalAwaySec.value, Number(data.total_away_sec) || 0)
      }
    } catch {
      // non-fatal
    }
  }

  async function reportLeave(reason) {
    if (!canRecordNow()) return
    const now = Date.now()
    if (isAway || now - lastLeaveAt < LEAVE_COOLDOWN_MS) return

    clearTimeout(blurTimer)
    blurTimer = null
    isAway = true
    awayStartedAt = now
    lastLeaveAt = now
    leaveCount.value += 1

    if (rpcUnavailable) return
    try {
      const { data, error } = await supabase.rpc('log_quiz_focus_event', {
        p_quiz_id: quizId.value,
        p_action: 'leave',
        p_reason: reason,
        p_duration_sec: 0,
      })
      if (error) {
        if (error.code === '42883' || error.code === 'PGRST202') {
          rpcUnavailable = true
        }
        console.warn('log_quiz_focus_event(leave) warning:', error.message)
        return
      }
      if (data?.reason === 'expired' && typeof onExpired === 'function') {
        onExpired()
        return
      }
      if (typeof data?.leave_count === 'number') {
        leaveCount.value = data.leave_count
      }
    } catch (err) {
      console.warn('log_quiz_focus_event(leave) failed:', err)
    }
  }

  async function reportReturn() {
    clearTimeout(blurTimer)
    blurTimer = null
    if (!isAway) return

    const started = awayStartedAt
    isAway = false
    awayStartedAt = null

    if (!started || !canRecordNow()) return

    const durationSec = Math.max(1, Math.round((Date.now() - started) / 1000))
    totalAwaySec.value += durationSec

    const info = { count: leaveCount.value, durationSec }
    lastReturnWarning.value = info
    if (typeof onReturnAlert === 'function') {
      onReturnAlert(info)
    }

    if (rpcUnavailable) return
    try {
      const { data, error } = await supabase.rpc('log_quiz_focus_event', {
        p_quiz_id: quizId.value,
        p_action: 'return',
        p_reason: 'tab_switch',
        p_duration_sec: durationSec,
      })
      if (!error && typeof data?.total_away_sec === 'number') {
        totalAwaySec.value = data.total_away_sec
      }
    } catch (err) {
      console.warn('log_quiz_focus_event(return) failed:', err)
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      reportLeave('tab_switch')
    } else {
      reportReturn()
    }
  }

  function handleWindowBlur() {
    if (!canRecordNow() || isAway) return
    clearTimeout(blurTimer)
    // รอ 120ms เพื่อแยกการสลับแท็บ (ที่ visibilitychange จะยิงทันที) ออกจากการคลิกไปหน้าต่างอื่น
    blurTimer = setTimeout(() => {
      if (!document.hidden && !document.hasFocus() && !isAway && canRecordNow()) {
        reportLeave('window_blur')
      }
    }, BLUR_DEFER_MS)
  }

  function handleWindowFocus() {
    clearTimeout(blurTimer)
    blurTimer = null
    if (!document.hidden && isAway) {
      reportReturn()
    }
  }

  function resetFocusState() {
    clearTimeout(blurTimer)
    blurTimer = null
    isAway = false
    awayStartedAt = null
    lastLeaveAt = 0
    leaveCount.value = 0
    totalAwaySec.value = 0
    lastReturnWarning.value = null
  }

  watch(
    [() => quizId.value, () => userId.value],
    () => {
      resetFocusState()
      syncExistingLog()
    },
    { immediate: true },
  )

  watch(
    () => hasSubmitted.value,
    (submitted) => {
      if (submitted) {
        clearTimeout(blurTimer)
        blurTimer = null
        isAway = false
        awayStartedAt = null
        lastReturnWarning.value = null
      }
    },
  )

  onMounted(() => {
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('blur', handleWindowBlur)
    window.addEventListener('focus', handleWindowFocus)
  })

  onBeforeUnmount(() => {
    clearTimeout(blurTimer)
    document.removeEventListener('visibilitychange', handleVisibilityChange)
    window.removeEventListener('blur', handleWindowBlur)
    window.removeEventListener('focus', handleWindowFocus)
  })

  return {
    isMonitoring,
    leaveCount,
    totalAwaySec,
    lastReturnWarning,
    syncExistingLog,
    resetFocusState,
  }
}
