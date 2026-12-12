import { getFileExtension } from './security.js'

export async function removeUnusedSubmissionUploads(storage, paths) {
  if (!paths.length) return
  try {
    const { error } = await storage.from('submission-files').remove(paths)
    if (error) console.warn('Could not remove unused submission uploads', error)
  } catch (error) {
    console.warn('Could not remove unused submission uploads', error)
  }
}

export async function prepareAssignmentSubmission(storage, assignmentId, studentId, files, links) {
  const uploaded = []
  const results = await Promise.allSettled(files.map(async (entry) => {
    if (entry.existingUrl) return { type: 'file', url: entry.existingUrl, label: entry.label }

    const name = entry.file.name
    const path = `${assignmentId}/${studentId}/${crypto.randomUUID()}.${getFileExtension(name)}`
    const { error } = await storage.from('submission-files').upload(path, entry.file)
    if (error) throw error
    uploaded.push(path)
    return { type: 'file', url: path, label: name }
  }))

  const failedFiles = files.filter((_, i) => results[i].status === 'rejected')
  if (failedFiles.length) {
    await removeUnusedSubmissionUploads(storage, uploaded)
    throw new Error(`อัปโหลดไม่สำเร็จ: ${failedFiles.map((entry) => entry.file.name).join(', ')} ลองใหม่อีกครั้ง`)
  }

  const items = [
    ...results.map((result) => result.value),
    ...links.map((entry) => ({ type: 'link', url: entry.url, label: entry.label })),
  ]
  return { assignmentId, items, uploaded, uncertain: false }
}

export async function commitAssignmentSubmission(client, batch) {
  let response
  try {
    response = await client.rpc('submit_assignment', {
      p_assignment_id: batch.assignmentId,
      p_items: batch.items,
    })
  } catch (error) {
    response = { error }
  }

  const { data, error, status } = response
  if (error || !data?.submission?.id || !Array.isArray(data.items)) {
    // PostgREST client errors with a database/API code confirm this request
    // was rejected. A lost response to an earlier request can still mean it committed.
    const rejected = status >= 400 && status < 500 && /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(error?.code ?? '')
    if (rejected && !batch.uncertain) {
      await removeUnusedSubmissionUploads(client.storage, batch.uploaded)
      return { message: 'บันทึกการส่งงานไม่สำเร็จ กรุณาลองอีกครั้ง', retry: null }
    }
    batch.uncertain = true
    return { message: 'ยังยืนยันผลการส่งไม่ได้ กดส่งอีกครั้งเพื่อตรวจสอบ', retry: batch }
  }

  if (data.existing) {
    const savedPaths = new Set(data.items.filter((item) => item.type === 'file').map((item) => item.url))
    await removeUnusedSubmissionUploads(client.storage, batch.uploaded.filter((path) => !savedPaths.has(path)))
  }
  return { data }
}
