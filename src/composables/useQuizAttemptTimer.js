import { ref } from 'vue'
import { computeRemainingSeconds } from '../lib/quizShuffle.js'

export function useQuizAttemptTimer(sendAnswers) {
  const remainingSeconds = ref(null)
  const submitting = ref(false)
  let clock = null
  let submitted = false
  let disposed = false
  let request = null

  function stopClock() {
    clearInterval(clock)
    clock = null
  }

  async function submit(auto = false) {
    if (disposed || submitted || submitting.value) return
    submitting.value = true
    request = new AbortController()
    const timeout = setTimeout(() => request.abort(), 30_000)
    try {
      submitted = await sendAnswers(auto, request.signal)
      if (submitted) stopClock()
    } finally {
      clearTimeout(timeout)
      request = null
      submitting.value = false
    }
  }

  function start({ startedAt, timeLimitMinutes, dueDate, serverNow }) {
    if (disposed || submitted) return
    stopClock()
    const offset = serverNow ? new Date(serverNow).getTime() - Date.now() : 0
    function tick() {
      remainingSeconds.value = computeRemainingSeconds({
        startedAt, timeLimitMinutes, dueDate, nowMs: Date.now() + offset,
      })
      if (remainingSeconds.value === 0 && !submitting.value) {
        // Try once on expiry. If the server is unreachable the student can retry the frozen answers.
        stopClock()
        void submit(true)
      }
    }
    clock = setInterval(tick, 1000)
    tick()
  }

  function dispose() {
    disposed = true
    stopClock()
    request?.abort()
  }

  return { remainingSeconds, submitting, submit, start, dispose }
}
