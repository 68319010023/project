import test from 'node:test'
import assert from 'node:assert/strict'
import { useQuizAttemptTimer } from '../src/composables/useQuizAttemptTimer.js'

const origin = Date.parse('2026-12-12T08:00:00Z')
const options = { startedAt: new Date(origin).toISOString(), timeLimitMinutes: 1 }

test('an unsuccessful manual submit leaves the clock running and still sends once at expiry', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: origin })
  const calls = []
  const attempt = useQuizAttemptTimer(async (auto) => {
    calls.push(auto)
    return auto
  })
  t.after(attempt.dispose)
  attempt.start(options)
  await attempt.submit()
  t.mock.timers.tick(10_000)
  assert.equal(attempt.remainingSeconds.value, 50)
  t.mock.timers.tick(50_000)
  await Promise.resolve()
  assert.equal(attempt.remainingSeconds.value, 0)
  await attempt.submit()
  assert.deepEqual(calls, [false, true])
})

test('expiry waits for the current request and a failed auto-submit allows an explicit retry', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: origin })
  const calls = []
  let finish
  const attempt = useQuizAttemptTimer((auto) => {
    calls.push(auto)
    return new Promise((resolve) => { finish = resolve })
  })
  t.after(attempt.dispose)
  attempt.start({ ...options, dueDate: new Date(origin + 10_000).toISOString() })
  const manual = attempt.submit()
  t.mock.timers.tick(10_000)
  await attempt.submit()
  assert.deepEqual(calls, [false])
  assert.equal(attempt.remainingSeconds.value, 0)
  finish(false)
  await manual
  t.mock.timers.tick(1000)
  assert.deepEqual(calls, [false, true])
  finish(false)
  await Promise.resolve()
  t.mock.timers.tick(5000)
  assert.deepEqual(calls, [false, true])
  const retry = attempt.submit()
  await attempt.submit()
  assert.deepEqual(calls, [false, true, false])
  finish(true)
  await retry
  await attempt.submit()
  assert.deepEqual(calls, [false, true, false])
})

test('an unacknowledged request times out; leaving the page prevents later auto-submit', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: origin })
  let calls = 0
  const attempt = useQuizAttemptTimer((auto, signal) => {
    calls++
    return new Promise((resolve) => signal.addEventListener('abort', () => resolve(false), { once: true }))
  })
  attempt.start(options)
  const pending = attempt.submit()
  t.mock.timers.tick(30_000)
  await pending
  assert.equal(attempt.submitting.value, false)
  assert.equal(attempt.remainingSeconds.value, 30)
  attempt.dispose()
  t.mock.timers.tick(60_000)
  attempt.start(options)
  await attempt.submit()
  assert.equal(calls, 1)
})
