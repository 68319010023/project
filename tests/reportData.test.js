import assert from 'node:assert/strict'
import test from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { createServer } from 'vite'
import { buildGradebook } from '../src/lib/gradebook.js'
import { readClassroomSubmissions, readClassroomWork } from '../supabase/functions/_shared/reportData.js'

function mockDatabase(fetch) {
  return createClient('https://reports.example', 'test-key', {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

function page(data, count, offset = 0) {
  const range = data.length ? `${offset}-${offset + data.length - 1}` : '*'
  return Response.json(data, { headers: { 'Content-Range': `${range}/${count}` } })
}

test('gradebook retains a submission beyond the configured API row cap', async () => {
  const submissions = [1, 2, 3].map((id) => ({
    id, assignment_id: 'work', student_id: String(id), submitted_at: '2025-01-01', score: 6,
  }))
  const offsets = []
  const db = mockDatabase((input, init) => {
    const { searchParams } = new URL(input)
    assert.equal(searchParams.get('order'), 'id.asc')
    assert.equal(searchParams.get('assignments.classroom_id'), 'eq.room')
    assert.match(searchParams.get('select'), /assignments!inner\(classroom_id\)/)
    assert.match(new Headers(init.headers).get('prefer'), /count=exact/)
    const offset = Number(searchParams.get('offset'))
    offsets.push(offset)
    return page(submissions.slice(offset, offset + 2), submissions.length, offset)
  })
  const all = await readClassroomSubmissions(db, 'assignment_submissions', 'room',
    'assignment_id, student_id, submitted_at, score')
  const book = buildGradebook({
    members: [{ student_id: '3' }],
    assignments: [{ id: 'work', max_score: 10, due_date: '2025-01-02' }],
    submissions: all,
  })
  assert.deepEqual(offsets, [0, 2])
  assert.equal(book.rows[0].cells[0].status, 'graded')
})

test('a failure on a later page rejects the whole report and the next load retries from the start', async () => {
  let fail = true
  const db = mockDatabase((input) => {
    const { searchParams } = new URL(input)
    assert.equal(searchParams.get('student_id'), 'eq.student')
    const offset = Number(searchParams.get('offset'))
    if (offset && fail) return Response.json({ message: 'unavailable', code: 'XX000' }, { status: 400 })
    return page([{ id: offset + 1 }], 2, offset)
  })
  const read = () => readClassroomSubmissions(db, 'quiz_submissions', 'room', 'score', 'student')
  await assert.rejects(read, { message: 'unavailable' })
  fail = false
  assert.deepEqual(await read(), [{ id: 1 }, { id: 2 }])
})

test('zero rows is a valid report only when the database confirms the count', async () => {
  const empty = mockDatabase(() => page([], 0))
  assert.deepEqual(await readClassroomWork(empty, 'assignments', 'room'), [])
  const incomplete = mockDatabase(() => page([], 1))
  await assert.rejects(() => readClassroomWork(incomplete, 'assignments', 'room'), /โหลดข้อมูลรายงานไม่ครบ/)
})

test('a changing result set is rejected instead of counting the same result twice', async () => {
  const db = mockDatabase(() => page([{ id: 'same' }], 2))
  await assert.rejects(() => readClassroomWork(db, 'quizzes', 'room'), /ข้อมูลรายงานเปลี่ยนแปลง/)
})

test('a failed submissions read stops both Edge reports before result generation or cache writes', async (t) => {
  const server = await createServer({
    configFile: false, envDir: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    plugins: [{
      name: 'edge-test-runtime',
      resolveId(id) {
        if (id === '@supabase/server' || id === '@supabase/functions-js/edge-runtime.d.ts') return '\0' + id
      },
      load(id) {
        if (id === '\0@supabase/server') return 'export const withSupabase = (_, handler) => handler'
        if (id === '\0@supabase/functions-js/edge-runtime.d.ts') return ''
      },
    }],
  })
  t.after(() => server.close())
  const writes = []
  const db = mockDatabase((input, init) => {
    const table = new URL(input).pathname.split('/').pop()
    if (init.method !== 'HEAD' && init.method !== 'GET') writes.push(table)
    if (init.method === 'HEAD') {
      return new Response(null, { headers: { 'Content-Range': table === 'classroom_enrollments' ? '0-0/1' : '*/0' } })
    }
    if (table === 'classrooms') return Response.json({ id: 'room', teacher_id: 'teacher' })
    if (table === 'classroom_enrollments') return page([{ id: 'enrollment' }], 1)
    if (table === 'assignments') return page([{ id: 'work', due_date: '2025-01-01' }], 1)
    if (table === 'assignment_submissions') return Response.json({ message: 'read failed' }, { status: 400 })
    return page([], 0)
  })
  db.auth.getUser = async () => ({ data: { user: { id: 'teacher' } } })
  const ctx = { supabase: db, supabaseAdmin: db }
  const request = () => new Request('https://reports.example', {
    method: 'POST', body: JSON.stringify({ classroom_id: 'room', student_id: 'student' }),
  })
  const load = async (name) => (await server.ssrLoadModule(`/supabase/functions/${name}/index.ts`)).default
  const student = await (await load('analyze-weakness')).fetch(request(), ctx)
  assert.equal(student.status, 503)
  assert.ok((await student.json()).error)
  const classroom = await (await load('summarize-classroom')).fetch(request(), ctx)
  const events = (await classroom.text()).trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(events.at(-1).type, 'error')
  assert.ok(events.every((event) => event.type !== 'result'))
  assert.deepEqual(writes, [])
})
