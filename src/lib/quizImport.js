// src/lib/quizImport.js
// ตัวช่วยนำเข้าข้อสอบฝั่ง Frontend (ไม่ใช้ AI): CSV, TXT และ PDF (ผ่าน pdfjs-dist + Regex)

export const MAX_QUIZ_IMPORT_QUESTIONS = 50
export const MAX_QUIZ_PDF_SIZE = 6 * 1024 * 1024 // 6 MB
export const MAX_QUIZ_CSV_SIZE = 2 * 1024 * 1024 // 2 MB

const THAI_CHOICE_LETTERS = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ']
const ENG_CHOICE_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f']
const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙'

function toArabicDigits(str) {
  return String(str ?? '').replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d)))
}

// ---------- 1. CSV Parser (RFC-4180) ----------
export function parseCsvRows(rawText) {
  const text = String(rawText ?? '').replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\r' && next === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      i++
    } else if (ch === '\n' || ch === '\r') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''))
}

function normalizeHeaderKey(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
}

function mapChoiceColumn(key) {
  const numMatch = key.match(/^(?:choice|option|ตัวเลือก|ช้อยส์|ข้อเลือก)([1-6])$/)
  if (numMatch) return Number(numMatch[1]) - 1

  const thaiIdx = THAI_CHOICE_LETTERS.indexOf(key)
  if (thaiIdx >= 0) return thaiIdx

  const engIdx = ENG_CHOICE_LETTERS.indexOf(key)
  if (engIdx >= 0) return engIdx

  return -1
}

function normalizeQuestionType(rawType, hasChoices) {
  const t = String(rawType ?? '').trim().toLowerCase()
  if (['essay', 'อัตนัย', 'เขียนตอบ', 'เติมคำ', 'short', 'long', 'text'].includes(t)) {
    return 'essay'
  }
  if (['mc', 'mcq', 'ปรนัย', 'เลือกตอบ', 'ตัวเลือก', 'multiplechoice', 'multiple_choice'].includes(t)) {
    return 'mc'
  }
  return hasChoices ? 'mc' : 'essay'
}

export function resolveCorrectIndex(rawAnswer, choices) {
  if (rawAnswer === null || rawAnswer === undefined) return null

  if (typeof rawAnswer === 'number' && Number.isInteger(rawAnswer)) {
    return rawAnswer >= 0 && rawAnswer < choices.length ? rawAnswer : null
  }

  const str = toArabicDigits(String(rawAnswer)).trim()
  if (!str) return null

  // 1) เทียบข้อความตรงกับตัวเลือก
  const exactIdx = choices.findIndex((c) => c.trim().toLowerCase() === str.toLowerCase())
  if (exactIdx >= 0) return exactIdx

  // ตัดคำว่า "ข้อ " / วงเล็บ / จุด เช่น "ข้อ ข.", "B)", "2."
  const cleaned = str
    .replace(/^ข้อ\s*/i, '')
    .replace(/^[(\[]?\s*([ก-ฉa-fA-F1-6])\s*[).:\]]?$/, '$1')
    .toLowerCase()

  const thaiIdx = THAI_CHOICE_LETTERS.indexOf(cleaned)
  if (thaiIdx >= 0 && thaiIdx < choices.length) return thaiIdx

  const engIdx = ENG_CHOICE_LETTERS.indexOf(cleaned)
  if (engIdx >= 0 && engIdx < choices.length) return engIdx

  if (/^[1-6]$/.test(cleaned)) {
    const idx = Number(cleaned) - 1
    if (idx >= 0 && idx < choices.length) return idx
  }

  return null
}

// แปลงรายการคำถามดิบเป็นรูปแบบมาตรฐานของ QuizModal
export function normalizeImportedQuestions(rawList) {
  const warnings = []
  const normalized = []

  const list = Array.isArray(rawList) ? rawList : []
  if (list.length > MAX_QUIZ_IMPORT_QUESTIONS) {
    warnings.push(`ไฟล์มี ${list.length} ข้อ ระบบนำเข้าสูงสุด ${MAX_QUIZ_IMPORT_QUESTIONS} ข้อแรก`)
  }

  for (const item of list.slice(0, MAX_QUIZ_IMPORT_QUESTIONS)) {
    const questionText = String(item?.question ?? '').trim()
    if (!questionText) continue

    const rawChoices = Array.isArray(item?.choices)
      ? item.choices.map((c) => String(c ?? '').trim()).filter(Boolean).slice(0, 6)
      : []

    const type = normalizeQuestionType(item?.type, rawChoices.length >= 2)
    const rawPoints = Number(item?.points)
    const points = Number.isFinite(rawPoints) && rawPoints >= 1 ? Math.round(rawPoints) : 1

    if (type === 'essay') {
      normalized.push({
        tempId: crypto.randomUUID(),
        type: 'essay',
        question: questionText,
        choices: ['', ''],
        correctIndex: null,
        points,
      })
      continue
    }

    const choices = [...rawChoices]
    while (choices.length < 2) choices.push('')

    const correctSource =
      item?.correct_index !== undefined ? item.correct_index : item?.correct_answer
    const correctIndex = resolveCorrectIndex(correctSource, choices)

    normalized.push({
      tempId: crypto.randomUUID(),
      type: 'mc',
      question: questionText,
      choices,
      correctIndex,
      points,
    })
  }

  const mcCount = normalized.filter((q) => q.type === 'mc').length
  const essayCount = normalized.filter((q) => q.type === 'essay').length
  const missingAnswerCount = normalized.filter(
    (q) => q.type === 'mc' && (q.correctIndex === null || !q.choices[q.correctIndex]?.trim())
  ).length

  return {
    questions: normalized,
    stats: {
      total: normalized.length,
      mc: mcCount,
      essay: essayCount,
      missingAnswerCount,
    },
    warnings,
  }
}

export function parseQuizCsv(csvText) {
  const rows = parseCsvRows(csvText)
  if (rows.length < 2) {
    throw new Error('ไฟล์ CSV ต้องมีแถวหัวคอลัมน์และคำถามอย่างน้อย 1 ข้อ')
  }

  const headers = rows[0].map(normalizeHeaderKey)
  const colIndex = {
    type: -1,
    question: -1,
    correct: -1,
    points: -1,
    choices: {},
  }

  headers.forEach((h, i) => {
    if (['type', 'ประเภท', 'ชนิด', 'รูปแบบ'].includes(h)) colIndex.type = i
    else if (['question', 'คำถาม', 'โจทย์', 'ข้อคำถาม'].includes(h)) colIndex.question = i
    else if (['correct', 'correctanswer', 'answer', 'เฉลย', 'คำตอบ', 'คำตอบที่ถูก'].includes(h)) colIndex.correct = i
    else if (['points', 'point', 'score', 'คะแนน'].includes(h)) colIndex.points = i
    else {
      const cIdx = mapChoiceColumn(h)
      if (cIdx >= 0) colIndex.choices[cIdx] = i
    }
  })

  if (colIndex.question === -1) {
    throw new Error('ไม่พบคอลัมน์ "question" หรือ "คำถาม" ในหัวตาราง CSV')
  }

  const choiceSlots = Object.keys(colIndex.choices)
    .map(Number)
    .sort((a, b) => a - b)

  const rawQuestions = []
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r]
    const question = (cells[colIndex.question] ?? '').trim()
    if (!question) continue

    const choices = choiceSlots
      .map((slot) => (cells[colIndex.choices[slot]] ?? '').trim())
      .filter(Boolean)

    rawQuestions.push({
      type: colIndex.type >= 0 ? cells[colIndex.type] : '',
      question,
      choices,
      correct_answer: colIndex.correct >= 0 ? cells[colIndex.correct] : null,
      points: colIndex.points >= 0 ? cells[colIndex.points] : 1,
    })
  }

  const result = normalizeImportedQuestions(rawQuestions)
  if (result.questions.length === 0) {
    throw new Error('ไม่พบข้อคำถามที่อ่านได้ในไฟล์ CSV')
  }
  return result
}

// ---------- 2. Local PDF Text Extractor (pdfjs-dist แบบ lazy-load) ----------
export async function extractPdfText(file) {
  const [pdfjsLib, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])

  pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default

  const buffer = await file.arrayBuffer()
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) })
  const pdf = await loadingTask.promise

  const pageTexts = []
  const maxPages = Math.min(pdf.numPages, 30)

  for (let p = 1; p <= maxPages; p++) {
    const page = await pdf.getPage(p)
    const content = await page.getTextContent()

    // จัดกลุ่มข้อความตามแกน Y เพื่อให้ได้บรรทัดตรงกับหน้ากระดาษจริง
    const lineGroups = []
    for (const item of content.items) {
      if (!('str' in item)) continue
      const str = item.str
      if (!str) continue
      const x = item.transform?.[4] ?? 0
      const y = item.transform?.[5] ?? 0

      let group = lineGroups.find((g) => Math.abs(g.y - y) <= 3.5)
      if (!group) {
        group = { y, items: [] }
        lineGroups.push(group)
      }
      group.items.push({ x, str, width: item.width ?? 0 })
    }

    // เรียงจากบนลงล่าง (Y มาก -> น้อย) และซ้ายไปขวา (X น้อย -> มาก)
    lineGroups.sort((a, b) => b.y - a.y)
    const lines = lineGroups.map((g) => {
      g.items.sort((a, b) => a.x - b.x)
      let line = ''
      let prevEnd = null
      for (const it of g.items) {
        if (prevEnd !== null) {
          const gap = it.x - prevEnd
          if (gap > 14) line += '   '
          else if (gap > 2.5 && !line.endsWith(' ') && !it.str.startsWith(' ')) line += ' '
        }
        line += it.str
        prevEnd = it.x + it.width
      }
      return line.trim()
    }).filter(Boolean)

    pageTexts.push(lines.join('\n'))
  }

  return pageTexts.join('\n\n')
}

// ---------- 3. Local Exam Text / PDF Regex Parser (ไม่ใช้ AI) ----------
function extractInlinePoints(text) {
  const normalized = toArabicDigits(text)
  const match = normalized.match(/[(\[]\s*(\d+)\s*(?:คะแนน|pts?|points?)\s*[)\]]/i)
  if (!match) return { text: text.trim(), points: null }
  const cleaned = text
    .replace(/[(\[]\s*[0-9๐-๙]+\s*(?:คะแนน|pts?|points?)\s*[)\]]/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return { text: cleaned, points: Number(match[1]) }
}

function splitInlineChoices(line) {
  // รองรับทั้ง "ก. ตัวเลือก1   ข. ตัวเลือก2" และ "A. foo   B. bar" ในบรรทัดเดียวกัน
  const parts = line.split(/(?=(?:^|\s{2,})(?:\*?\s*[ก-ฉ]|[A-Fa-f])[\s]*[.)]\s+)/)
  if (parts.length > 1) return parts.map((p) => p.trim()).filter(Boolean)

  // กรณีเว้นวรรคเดียวแต่มี ก. และ ข. อยู่ในบรรทัดเดียวกัน
  const thaiSplit = line.split(/(?=(?:^|\s)\*?\s*[ข-ฉ][.)]\s+)/)
  if (thaiSplit.length > 1 && /^\*?\s*ก[.)]\s+/.test(thaiSplit[0].trim())) {
    return thaiSplit.map((p) => p.trim()).filter(Boolean)
  }

  const engSplit = line.split(/(?=(?:^|\s)\*?\s*[B-Fb-f][.)]\s+)/)
  if (engSplit.length > 1 && /^\*?\s*[Aa][.)]\s+/.test(engSplit[0].trim())) {
    return engSplit.map((p) => p.trim()).filter(Boolean)
  }

  return [line.trim()]
}

function parseChoiceLine(segment) {
  const match = segment.match(/^(\*)?\s*([ก-ฉ]|[A-Fa-f])\s*[.)]\s+(.+)$/)
  if (!match) return null

  let isMarked = !!match[1]
  const letter = match[2].toLowerCase()
  let text = match[3].trim()

  if (/(?:\*|✓|✔|\(เฉลย\)|\[เฉลย\]|\(ถูก\))$/.test(text)) {
    isMarked = true
    text = text.replace(/\s*(?:\*|✓|✔|\(เฉลย\)|\[เฉลย\]|\(ถูก\))$/, '').trim()
  }

  return { letter, text, isMarked }
}

function parseAnswerKeyBlock(lines) {
  const map = new Map()
  const joined = toArabicDigits(lines.join(' '))
  const pairRegex = /(?:ข้อ(?:ที่)?\s*)?(\d{1,3})\s*[.):\-]\s*(?:ข้อ\s*)?([ก-ฉa-fA-F1-6])(?:\b|(?=\s|$|[.,;]))/g
  let m
  while ((m = pairRegex.exec(joined)) !== null) {
    map.set(Number(m[1]), m[2])
  }
  return map
}

export function parseQuizText(rawText) {
  const cleanedText = String(rawText ?? '').replace(/^\uFEFF/, '').trim()
  const nonWsLen = cleanedText.replace(/\s+/g, '').length

  if (nonWsLen < 15) {
    return {
      title: '',
      questions: [],
      stats: { total: 0, mc: 0, essay: 0, missingAnswerCount: 0 },
      warnings: [],
      isLikelyScanned: true,
    }
  }

  const allLines = cleanedText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

  // แยกส่วน "เฉลย" ท้ายเอกสาร (ถ้ามี)
  let answerKeyStart = -1
  for (let i = 1; i < allLines.length; i++) {
    if (/^(?:เฉลย(?:ข้อสอบ|คำตอบ)?|answer\s*key)\s*:?$/i.test(allLines[i])) {
      answerKeyStart = i
      break
    }
  }

  const bodyLines = answerKeyStart >= 0 ? allLines.slice(0, answerKeyStart) : allLines
  const answerKeyMap = answerKeyStart >= 0 ? parseAnswerKeyBlock(allLines.slice(answerKeyStart + 1)) : new Map()

  const questionStartRe = /^(?:ข้อ(?:ที่)?\s*|Q\.?\s*|Question\s*)?([0-9๐-๙]{1,3})\s*[.)]\s+(.+)$/i
  const inlineAnswerRe = /^(?:เฉลย|คำตอบ(?:ที่ถูก)?|ตอบ|answer)\s*[:：]?\s*(.+)$/i

  const titleLines = []
  const rawQuestions = []
  let current = null

  for (const line of bodyLines) {
    // 1) เช็คบรรทัดเฉลยใต้ข้อคำถาม
    const ansMatch = current ? line.match(inlineAnswerRe) : null
    if (ansMatch && current) {
      current.correct_answer = ansMatch[1].trim()
      continue
    }

    // 2) เช็คตัวเลือก (รองรับทั้งบรรทัดละ 1 ตัวเลือก และหลายตัวเลือกในบรรทัดเดียว)
    if (current) {
      const segments = splitInlineChoices(line)
      const parsedChoices = segments.map(parseChoiceLine)
      if (parsedChoices.every(Boolean)) {
        for (const pc of parsedChoices) {
          const idx = current.choices.length
          current.choices.push(pc.text)
          if (pc.isMarked && current.correct_answer === null) {
            current.correct_answer = idx
          }
        }
        continue
      }
    }

    // 3) เช็คขึ้นข้อคำถามใหม่ (เช่น "1. ...", "ข้อ 2) ...")
    const qMatch = line.match(questionStartRe)
    if (qMatch) {
      const qNum = Number(toArabicDigits(qMatch[1]))
      const { text: qText, points } = extractInlinePoints(qMatch[2])

      // กันจับบรรทัดเลขหน้า/ปี พ.ศ. ผิดเป็นข้อสอบ
      if (qNum >= 1 && qNum <= 200 && qText.length >= 2) {
        if (current) rawQuestions.push(current)
        current = {
          num: qNum,
          type: '',
          question: qText,
          choices: [],
          correct_answer: null,
          points: points ?? 1,
        }
        continue
      }
    }

    // 4) บรรทัดต่อเนื่องของคำถาม/ตัวเลือก หรือหัวกระดาษก่อนข้อที่ 1
    if (!current) {
      if (titleLines.length < 2 && line.length <= 120 && !/^คำชี้แจง|^ตอนที่/i.test(line)) {
        titleLines.push(line)
      }
    } else if (current.choices.length > 0) {
      current.choices[current.choices.length - 1] += ` ${line}`
    } else {
      const { text: extraText, points } = extractInlinePoints(line)
      if (points && current.points === 1) current.points = points
      if (extraText) current.question += `\n${extraText}`
    }
  }

  if (current) rawQuestions.push(current)

  // เติมเฉลยจากส่วน "เฉลยท้ายเอกสาร" ถ้าข้อนั้นยังไม่มีเฉลย
  for (const q of rawQuestions) {
    if (q.correct_answer === null && answerKeyMap.has(q.num)) {
      q.correct_answer = answerKeyMap.get(q.num)
    }
  }

  const normalized = normalizeImportedQuestions(rawQuestions)
  return {
    title: titleLines[0] ?? '',
    ...normalized,
    isLikelyScanned: false,
  }
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result ?? '')
      const commaIdx = result.indexOf(',')
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result)
    }
    reader.onerror = () => reject(new Error('อ่านไฟล์ไม่สำเร็จ'))
    reader.readAsDataURL(file)
  })
}
