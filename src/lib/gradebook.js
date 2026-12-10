// src/lib/gradebook.js
// คำนวณตารางสมุดคะแนนรวมทั้งห้องและส่งออกไฟล์ CSV ที่เปิดใน Microsoft Excel ภาษาไทยได้ทันที

import { formatFullName, getNameInitials } from './formatName.js'
import { isWorkVisibleToStudents } from './workPublish.js'

export function buildGradebook({
  members = [],
  assignments = [],
  submissions = [],
  quizzes = [],
  quizSubmissions = [],
  kindFilter = 'all',
  nowMs = Date.now(),
} = {}) {
  const rawColumns = []

  if (kindFilter === 'all' || kindFilter === 'assignment') {
    for (const a of assignments || []) {
      if (!isWorkVisibleToStudents(a, nowMs)) continue
      rawColumns.push({
        key: `assignment:${a.id}`,
        id: a.id,
        kind: 'assignment',
        title: a.title || 'การบ้าน',
        maxScore: Number(a.max_score) || 0,
        dueDate: a.due_date ?? null,
        createdAt: a.created_at ?? '',
      })
    }
  }

  if (kindFilter === 'all' || kindFilter === 'quiz') {
    for (const q of quizzes || []) {
      if (!isWorkVisibleToStudents(q, nowMs)) continue
      rawColumns.push({
        key: `quiz:${q.id}`,
        id: q.id,
        kind: 'quiz',
        title: q.title || 'แบบทดสอบ',
        maxScore: Number(q.max_score) || 0,
        dueDate: q.due_date ?? null,
        createdAt: q.created_at ?? '',
      })
    }
  }

  // เรียงจากงานแรก -> งานล่าสุด เหมือนสมุดคะแนนจริง
  const columns = rawColumns.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0))

  const aSubMap = new Map()
  for (const s of submissions || []) {
    if (s?.assignment_id && s?.student_id) {
      aSubMap.set(`${s.assignment_id}:${s.student_id}`, s)
    }
  }

  const qSubMap = new Map()
  for (const s of quizSubmissions || []) {
    if (s?.quiz_id && s?.student_id) {
      qSubMap.set(`${s.quiz_id}:${s.student_id}`, s)
    }
  }

  const totalMaxScore = columns.reduce((sum, c) => sum + c.maxScore, 0)
  const colSums = columns.map(() => 0)
  const colCounts = columns.map(() => 0)

  let totalSlots = 0
  let totalSubmittedSlots = 0

  const sortedMembers = [...(members || [])].sort((a, b) => {
    const na = formatFullName(a?.profiles?.name, a?.profiles?.lastname)
    const nb = formatFullName(b?.profiles?.name, b?.profiles?.lastname)
    return na.localeCompare(nb, 'th')
  })

  const rows = sortedMembers.map((m) => {
    const sid = m.student_id
    const fullName = formatFullName(m?.profiles?.name, m?.profiles?.lastname) || 'นักเรียน'
    const initials = getNameInitials(m?.profiles?.name, m?.profiles?.lastname)

    let earnedTotal = 0
    let gradedMaxTotal = 0
    let submittedCount = 0
    let gradedCount = 0

    const cells = columns.map((col, colIdx) => {
      totalSlots++
      const dueMs = col.dueDate ? new Date(col.dueDate).getTime() : null
      const pastDue = dueMs !== null && Number.isFinite(dueMs) && nowMs > dueMs

      if (col.kind === 'assignment') {
        const sub = aSubMap.get(`${col.id}:${sid}`)
        if (!sub?.submitted_at) {
          return { status: pastDue ? 'missing' : 'open', score: null, maxScore: col.maxScore, late: false }
        }
        submittedCount++
        totalSubmittedSlots++
        const late = dueMs !== null && Number.isFinite(dueMs) && new Date(sub.submitted_at).getTime() > dueMs
        if (sub.score !== null && sub.score !== undefined) {
          const score = Number(sub.score)
          earnedTotal += score
          gradedMaxTotal += col.maxScore
          gradedCount++
          colSums[colIdx] += score
          colCounts[colIdx] += 1
          return { status: 'graded', score, maxScore: col.maxScore, late }
        }
        return { status: 'pending', score: null, maxScore: col.maxScore, late }
      }

      const qSub = qSubMap.get(`${col.id}:${sid}`)
      if (!qSub?.submitted_at) {
        return { status: pastDue ? 'missing' : 'open', score: null, maxScore: col.maxScore, late: false }
      }
      submittedCount++
      totalSubmittedSlots++
      const late = dueMs !== null && Number.isFinite(dueMs) && new Date(qSub.submitted_at).getTime() > dueMs
      if (qSub.is_graded && qSub.score !== null && qSub.score !== undefined) {
        const score = Number(qSub.score)
        earnedTotal += score
        gradedMaxTotal += col.maxScore
        gradedCount++
        colSums[colIdx] += score
        colCounts[colIdx] += 1
        return { status: 'graded', score, maxScore: col.maxScore, late }
      }
      return { status: 'pending', score: null, maxScore: col.maxScore, late }
    })

    const percent = totalMaxScore > 0 ? Math.round((earnedTotal / totalMaxScore) * 1000) / 10 : null

    return {
      studentId: sid,
      fullName,
      initials,
      img: m?.profiles?.img ?? null,
      cells,
      earnedTotal: Math.round(earnedTotal * 100) / 100,
      gradedMaxTotal,
      totalMaxScore,
      percent,
      submittedCount,
      gradedCount,
    }
  })

  const columnAverages = columns.map((_, idx) =>
    colCounts[idx] > 0 ? Math.round((colSums[idx] / colCounts[idx]) * 10) / 10 : null
  )

  const classAvgEarned =
    rows.length > 0 ? Math.round((rows.reduce((s, r) => s + r.earnedTotal, 0) / rows.length) * 10) / 10 : null
  const classAvgPercent =
    rows.length > 0 && totalMaxScore > 0
      ? Math.round((rows.reduce((s, r) => s + (r.percent ?? 0), 0) / rows.length) * 10) / 10
      : null
  const submissionRate = totalSlots > 0 ? Math.round((totalSubmittedSlots / totalSlots) * 100) : 0

  return {
    columns,
    rows,
    summary: {
      studentCount: rows.length,
      workCount: columns.length,
      totalMaxScore,
      classAvgEarned,
      classAvgPercent,
      submissionRate,
      columnAverages,
    },
  }
}

// ป้องกัน Excel CSV Formula Injection และจัดรูปแบบตาม RFC-4180
export function escapeCsvCell(raw) {
  let str = raw === null || raw === undefined ? '' : String(raw)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildGradebookCsv({ columns = [], rows = [], summary = {} } = {}) {
  const headers = [
    'ลำดับ',
    'ชื่อ-นามสกุล',
    ...columns.map((c) => `[${c.kind === 'quiz' ? 'Quiz' : 'การบ้าน'}] ${c.title} (เต็ม ${c.maxScore})`),
    'คะแนนรวม',
    'คะแนนเต็ม',
    'ร้อยละ (%)',
    'ส่งแล้ว',
  ]

  const lines = [headers.map(escapeCsvCell).join(',')]

  rows.forEach((row, idx) => {
    const cellValues = row.cells.map((cell) => {
      if (cell.status === 'graded') return cell.score
      if (cell.status === 'pending') return 'รอตรวจ'
      if (cell.status === 'missing') return 'ไม่ส่ง'
      return '-'
    })

    const line = [
      idx + 1,
      row.fullName,
      ...cellValues,
      row.earnedTotal,
      row.totalMaxScore,
      row.percent !== null ? row.percent : '-',
      `${row.submittedCount}/${columns.length}`,
    ]
    lines.push(line.map(escapeCsvCell).join(','))
  })

  if (rows.length > 0) {
    const avgLine = [
      '',
      'ค่าเฉลี่ยทั้งห้อง',
      ...(summary.columnAverages || columns.map(() => null)).map((a) => (a !== null ? a : '-')),
      summary.classAvgEarned !== null && summary.classAvgEarned !== undefined ? summary.classAvgEarned : '-',
      summary.totalMaxScore ?? 0,
      summary.classAvgPercent !== null && summary.classAvgPercent !== undefined ? summary.classAvgPercent : '-',
      `${summary.submissionRate ?? 0}%`,
    ]
    lines.push(avgLine.map(escapeCsvCell).join(','))
  }

  // เพิ่ม UTF-8 BOM เพื่อให้เปิดใน Microsoft Excel บน Windows แล้วภาษาไทยไม่เพี้ยน
  return '\uFEFF' + lines.join('\r\n')
}

export function downloadGradebookCsv({ classroomName = 'ห้องเรียน', columns, rows, summary }) {
  const csv = buildGradebookCsv({ columns, rows, summary })
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const today = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const datePart = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`
  const safeRoom = String(classroomName || 'ห้องเรียน').replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, 40)

  const link = document.createElement('a')
  link.href = url
  link.download = `สมุดคะแนน_${safeRoom}_${datePart}.csv`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
