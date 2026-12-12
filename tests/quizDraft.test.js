import assert from 'node:assert/strict'
import test from 'node:test'
import { effectScope, nextTick } from 'vue'
import { useQuizDraft } from '../src/composables/useQuizDraft.js'

function memoryStorage() {
  const entries = new Map()
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  }
}

function openQuiz(t, storage, quizId = 'math', studentId = 'student', canSave = () => true) {
  const scope = effectScope()
  t.after(() => scope.stop())
  const draft = scope.run(() => useQuizDraft({ quizId, studentId, canSave, getStorage: () => storage }))
  return { ...draft, close: () => scope.stop() }
}

test('refresh restores both a choice at index zero and an essay after page data loads', async (t) => {
  const storage = memoryStorage()
  const first = openQuiz(t, storage)
  first.restoreDraft()
  first.answers.value.choice = 0
  first.answers.value.essay = 'คำตอบที่ยังไม่ได้ส่ง'
  await nextTick()
  first.close()

  const reopened = openQuiz(t, storage)
  await nextTick()
  reopened.restoreDraft()
  assert.equal(reopened.draftRestored.value, true)
  assert.deepEqual(reopened.answers.value, { choice: 0, essay: 'คำตอบที่ยังไม่ได้ส่ง' })
})

test('initializing an empty form preserves a draft previously saved by the app', async (t) => {
  const storage = memoryStorage()
  const key = 'quiz-draft-math-student'
  const saved = JSON.stringify({ essay: 'ร่างเดิม' })
  storage.setItem(key, saved)
  const draft = openQuiz(t, storage)
  draft.answers.value = {}
  await nextTick()
  assert.equal(storage.getItem(key), saved)

  draft.restoreDraft()
  assert.deepEqual(draft.answers.value, { essay: 'ร่างเดิม' })
  draft.answers.value.essay = 'แก้ไขแล้ว'
  await nextTick()
  assert.equal(storage.getItem(key), JSON.stringify({ essay: 'แก้ไขแล้ว' }))
})

test('switching quizzes or users keeps each draft isolated', async (t) => {
  const storage = memoryStorage()
  const first = openQuiz(t, storage)
  first.restoreDraft()
  first.answers.value.one = 'answer'
  const second = openQuiz(t, storage, 'science')
  const otherStudent = openQuiz(t, storage, 'math', 'other')
  second.restoreDraft()
  otherStudent.restoreDraft()
  assert.deepEqual(second.answers.value, {})
  assert.deepEqual(otherStudent.answers.value, {})
  second.answers.value.two = 1
  first.clearDraft()
  await nextTick()
  assert.equal(storage.getItem('quiz-draft-math-student'), null)
  assert.equal(storage.getItem('quiz-draft-science-student'), '{"two":1}')
})

test('a locked quiz leaves its last saved answers intact', async (t) => {
  let editable = true
  const storage = memoryStorage()
  const draft = openQuiz(t, storage, 'math', 'student', () => editable)
  draft.restoreDraft()
  draft.answers.value.choice = 1
  await nextTick()
  editable = false
  draft.answers.value.choice = 2
  await nextTick()
  assert.equal(storage.getItem('quiz-draft-math-student'), '{"choice":1}')
})

test('a confirmed submission clears a saved draft even before it is restored', (t) => {
  const storage = memoryStorage()
  const key = 'quiz-draft-math-student'
  storage.setItem(key, '{"choice":0}')
  const draft = openQuiz(t, storage)
  draft.clearDraft()
  assert.equal(storage.getItem(key), null)
  assert.equal(draft.draftRestored.value, false)
})
