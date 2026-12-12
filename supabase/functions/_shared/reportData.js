// Used by both the teacher views and Edge Functions so the displayed and saved reports
// use the same row set. Each query must select id and request an exact count.
export async function readReportRows(makeQuery) {
  const rows = []
  const ids = new Set()
  let total
  do {
    const { data, count, error } = await makeQuery().order('id').range(rows.length, rows.length + 499)
    if (error) throw error
    if (!Array.isArray(data) || !Number.isSafeInteger(count) || count < 0 ||
        (total !== undefined && total !== count) || rows.length + data.length > count ||
        (!data.length && rows.length < count)) {
      throw new Error('โหลดข้อมูลรายงานไม่ครบ กรุณาลองใหม่')
    }
    total = count
    for (const row of data) {
      if (row.id == null || ids.has(row.id)) throw new Error('ข้อมูลรายงานเปลี่ยนแปลง กรุณาลองใหม่')
      ids.add(row.id)
      rows.push(row)
    }
  } while (rows.length < total)
  return rows
}

const workColumns = 'id, title, due_date, max_score, created_at'

export async function readClassroomWork(client, table, classroomId, {
  columns = workColumns + ', is_published, publish_at',
  legacyColumns = workColumns,
  order = 'id',
  ascending = true,
} = {}) {
  const read = (fields) => readReportRows(() => {
    const query = client.from(table).select(fields, { count: 'exact' }).eq('classroom_id', classroomId)
    return order === 'id' ? query : query.order(order, { ascending })
  })
  try {
    return await read(columns)
  } catch (error) {
    if (error?.code !== '42703') throw error
    return read(legacyColumns)
  }
}

// Joining the parent limits the query to one classroom without putting every work ID in the URL.
export function readClassroomSubmissions(client, table, classroomId, columns, studentId = null) {
  const parent = table === 'assignment_submissions' ? 'assignments' : 'quizzes'
  return readReportRows(() => {
    const query = client.from(table)
      .select(`id, ${columns}, ${parent}!inner(classroom_id)`, { count: 'exact' })
      .eq(`${parent}.classroom_id`, classroomId)
    return studentId ? query.eq('student_id', studentId) : query
  })
}
