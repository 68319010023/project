import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { createServer } from 'vite'

let server
let auth
let client
let emitAuth
const student = { id: 'student-1' }
const profile = { id: student.id, name: 'Student' }

before(async () => {
  const clientPath = '/src/lib/supabase.js'
  server = await createServer({
    configFile: false,
    envDir: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
    plugins: [{
      name: 'mock-logout-client',
      enforce: 'pre',
      load(id) {
        if (id.endsWith(clientPath)) return 'export const supabase = { auth: {} }'
      },
    }],
  })
  client = (await server.ssrLoadModule(clientPath)).supabase
  client.auth.onAuthStateChange = (listener) => { emitAuth = listener }
  client.auth.getSession = async () => ({ data: { session: null } })
  auth = (await server.ssrLoadModule('/src/composables/useAuth.js')).useAuth()
  await auth.initAuth()
})

after(async () => { await server?.close() })

beforeEach(() => {
  auth.user.value = student
  auth.profile.value = profile
  auth.passwordRecovery.value = true
})

for (const scope of ['local', 'global']) {
  test(`confirmed ${scope} logout clears the active session`, async () => {
    client.auth.signOut = async (options) => {
      assert.deepEqual(options, { scope })
      emitAuth('SIGNED_OUT', null)
      return { error: null }
    }
    const result = scope === 'local' ? await auth.signOut() : await auth.signOut('global')
    assert.equal(result.error, null)
    assert.equal(auth.user.value, null)
    assert.equal(auth.profile.value, null)
    assert.equal(auth.passwordRecovery.value, false)
  })
}

test('revocation failure preserves an active session and is returned to the caller', async () => {
  const error = new Error('offline')
  client.auth.signOut = async () => ({ error })
  assert.equal((await auth.signOut()).error, error)
  assert.equal(auth.user.value.id, student.id)
  assert.equal(auth.profile.value.id, student.id)
  assert.equal(auth.passwordRecovery.value, true)
})

test('failed global revocation can still end the local session', async () => {
  const error = new Error('revocation failed')
  client.auth.signOut = async () => {
    emitAuth('SIGNED_OUT', null)
    return { error }
  }
  assert.equal((await auth.signOut('global')).error, error)
  assert.equal(auth.user.value, null)
  assert.equal(auth.profile.value, null)
})

test('a profile fetch in flight cannot restore the profile after logout', async () => {
  let finishRead
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: () => new Promise((resolve) => { finishRead = resolve }),
  }
  client.from = () => query
  const reading = auth.fetchProfile(student.id)
  emitAuth('SIGNED_OUT', null)
  finishRead({ data: profile, error: null })
  assert.equal(await reading, null)
  assert.equal(auth.profile.value, null)
})
