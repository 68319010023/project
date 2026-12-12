import assert from 'node:assert/strict'
import test from 'node:test'
import { saveQuizEdit } from '../src/lib/quizEdit.js'

const params = { p_quiz_id: 'quiz', p_questions: [{ question: 'Edited question' }] }
const draft = { is_published: false, publish_at: null }
const published = { is_published: true, publish_at: null }

function mockClient(responses = {}) {
  const calls = []
  return {
    calls,
    async rpc(name, args) {
      calls.push(name)
      if (name === 'update_quiz') assert.equal(args, params)
      if (responses[name]) return responses[name]
      if (name === 'set_work_publish_state') {
        return { data: { ok: true, is_published: args.p_is_published, publish_at: args.p_publish_at } }
      }
      return { error: null }
    },
  }
}

test('a draft or scheduled transition is confirmed before sending edited questions', async () => {
  for (const visibility of [draft, { is_published: true, publish_at: '2099-01-01T00:00:00Z' }]) {
    const client = mockClient()
    const result = await saveQuizEdit(client, params, visibility)
    assert.deepEqual(client.calls, ['set_work_publish_state', 'update_quiz'])
    assert.equal(result.visibilitySaved, true)
    assert.equal(result.keepUploads, true)
  }
  const offline = mockClient({ set_work_publish_state: { error: { message: 'offline' }, status: 0 } })
  const failure = await saveQuizEdit(offline, params, draft)
  assert.deepEqual(offline.calls, ['set_work_publish_state'])
  assert.equal(failure.error.message, 'offline')
  assert.equal(failure.keepUploads, false)
  const unexpectedReceipt = mockClient({ set_work_publish_state: { data: { ok: true, ...published } } })
  const mismatch = await saveQuizEdit(unexpectedReceipt, params, draft)
  assert.deepEqual(unexpectedReceipt.calls, ['set_work_publish_state'])
  assert.equal(mismatch.visibilitySaved, false)
})

test('a failed content write reports the confirmed draft and retains files after a lost response', async () => {
  const client = mockClient({ update_quiz: { error: { message: 'offline' }, status: 0 } })
  const result = await saveQuizEdit(client, params, draft)
  assert.equal(result.visibilitySaved, true)
  assert.match(result.error.message, /เปลี่ยนเป็นฉบับร่างแล้ว/)
  assert.equal(result.keepUploads, true)
  const rejected = mockClient({ update_quiz: { error: { code: '23514', message: 'invalid' }, status: 400 } })
  assert.equal((await saveQuizEdit(rejected, params, draft)).keepUploads, false)
})

test('publishing follows content, preserves its media on failure, and ordinary edits make one RPC', async () => {
  const client = mockClient({ set_work_publish_state: { error: { message: 'offline' } } })
  const result = await saveQuizEdit(client, params, published)
  assert.deepEqual(client.calls, ['update_quiz', 'set_work_publish_state'])
  assert.equal(result.keepUploads, true)
  assert.match(result.error.message, /บันทึกโจทย์แล้ว/)
  const unchanged = mockClient()
  assert.equal((await saveQuizEdit(unchanged, params, null)).error, undefined)
  assert.deepEqual(unchanged.calls, ['update_quiz'])
})
