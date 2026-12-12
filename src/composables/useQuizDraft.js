import { ref, watch } from 'vue'

export function useQuizDraft({ quizId, studentId, canSave, getStorage = () => sessionStorage }) {
  const key = quizId && studentId ? `quiz-draft-${quizId}-${studentId}` : null
  const answers = ref({})
  const draftRestored = ref(false)
  let ready = false

  function restoreDraft() {
    if (!key || ready) return
    try {
      const raw = getStorage().getItem(key)
      if (raw) {
        const saved = JSON.parse(raw)
        if (saved && typeof saved === 'object' && !Array.isArray(saved) && Object.keys(saved).length) {
          answers.value = saved
          draftRestored.value = true
        }
      }
    } catch (error) {
      console.warn('loadDraft failed:', error)
    }
    ready = true
  }

  watch(answers, (value) => {
    if (!ready || !canSave()) return
    try {
      if (Object.keys(value).length) {
        getStorage().setItem(key, JSON.stringify(value))
      } else {
        getStorage().removeItem(key)
      }
    } catch (error) {
      console.warn('saveDraft failed:', error)
    }
  }, { deep: true, flush: 'sync' })

  function clearDraft() {
    ready = false
    draftRestored.value = false
    if (!key) return
    try {
      getStorage().removeItem(key)
    } catch (error) {
      console.warn('clearDraft failed:', error)
    }
  }

  return { answers, draftRestored, restoreDraft, clearDraft }
}
