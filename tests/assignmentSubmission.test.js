import assert from 'node:assert/strict'
import test from 'node:test'
import { prepareAssignmentSubmission, commitAssignmentSubmission } from '../src/lib/assignmentSubmission.js'

function storageFixture(failFile) {
  const uploads = []
  const removed = []
  const storage = {
    from(bucket) {
      assert.equal(bucket, 'submission-files')
      return {
        async upload(path, file) {
          if (file.name === failFile) return { error: new Error('upload failed') }
          uploads.push(path)
          return { error: null }
        },
        async remove(paths) {
          removed.push(...paths)
          return { error: null }
        },
      }
    },
  }
  return { storage, uploads, removed }
}

const oldFile = { existingUrl: 'assignment/student/old.pdf', label: 'เก่า.pdf' }
const newFile = { file: { name: 'ใหม่.pdf' } }
const link = { url: 'https://example.com/', label: 'เว็บไซต์' }
const savedSubmission = { id: 'submission', score: null, feedback: null }

test('partial upload failure cleans only the newly uploaded file and keeps previous attachments', async () => {
  const { storage, uploads, removed } = storageFixture('fail.pdf')
  await assert.rejects(prepareAssignmentSubmission(storage, 'assignment', 'student',
    [oldFile, newFile, { file: { name: 'fail.pdf' } }], [link]), /fail\.pdf/)
  assert.equal(uploads.length, 1)
  assert.deepEqual(removed, uploads)
})

test('lost commit acknowledgement retries the same batch without uploading or deleting the files', async () => {
  const { storage, uploads, removed } = storageFixture()
  const batch = await prepareAssignmentSubmission(storage, 'assignment', 'student', [oldFile, newFile], [link])
  let calls = 0
  const client = {
    storage,
    async rpc(name, args) {
      assert.equal(name, 'submit_assignment')
      assert.equal(args.p_assignment_id, 'assignment')
      assert.deepEqual(args.p_items.map((i) => i.url), [oldFile.existingUrl, uploads[0], link.url])
      if (++calls === 1) throw new Error('connection lost')
      return { data: { submission: savedSubmission, items: args.p_items, existing: true } }
    },
  }
  const first = await commitAssignmentSubmission(client, batch)
  assert.equal(first.retry, batch)
  const second = await commitAssignmentSubmission(client, first.retry)
  assert.equal(second.data.items.length, 3)
  assert.equal(uploads.length, 1)
  assert.deepEqual(removed, [])
})

test('an explicit transaction rejection cleans new uploads unless an earlier commit is unconfirmed', async () => {
  const { storage, uploads, removed } = storageFixture()
  const rejected = { storage, rpc: async () => ({ status: 400, error: { code: '22023' } }) }
  const first = await prepareAssignmentSubmission(storage, 'assignment', 'student', [newFile, oldFile], [])
  const second = await prepareAssignmentSubmission(storage, 'assignment', 'student', [newFile, oldFile], [])
  assert.equal((await commitAssignmentSubmission(rejected, first)).retry, null)
  const offline = { storage, rpc: async () => ({ status: 0, error: { code: '' } }) }
  assert.equal((await commitAssignmentSubmission(offline, second)).retry, second)
  assert.ok((await commitAssignmentSubmission(rejected, second)).message)
  assert.deepEqual(removed, [uploads[0]])
})

test('a different previously committed submission stays authoritative and only unused new files are removed', async () => {
  const { storage, uploads, removed } = storageFixture()
  const batch = await prepareAssignmentSubmission(storage, 'assignment', 'student', [oldFile, newFile], [])
  const stored = {
    submission: { ...savedSubmission, score: 10 },
    items: [{ id: 'previous', type: 'file', url: oldFile.existingUrl, label: oldFile.label }],
    existing: true,
  }
  const result = await commitAssignmentSubmission({ storage, rpc: async () => ({ data: stored }) }, batch)
  assert.deepEqual(result.data, stored)
  assert.deepEqual(removed, uploads)
})
