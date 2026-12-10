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

const THAI_LEGACY_AM_RESTORE = [
  [/สาหรับ/g, 'สำหรับ'],
  [/กาลัง/g, 'กำลัง'],
  [/กา(หนด|แพง|จัด|กับ|เนิด|ไร)/g, 'กำ$1'],
  [/สม่าเสมอ/g, 'สม่ำเสมอ'],
  [/กระทา/g, 'กระทำ'],
  [/ตาแหน่ง/g, 'ตำแหน่ง'],
  [/ต่า(สุด|กว่า|ลง|ที่สุด)/g, 'ต่ำ$1'],
  [/คา(ตอบ|ถาม|สั่ง|อธิบาย|นวณ|แนะ|สำคัญ|กล่าว|ใบ้|นึง|ชี้แจง)/g, 'คำ$1'],
  [/จา(ลอง|นวน|กัด|เป็น|แนก|หน่าย)/g, 'จำ$1'],
  [/สา(คัญ|เร็จ|รวจ|รอง|นัก|นวน|เนา)/g, 'สำ$1'],
  [/ทา(ให้|จาก|งาน|มุม|ได้|ไม|ซ้ำ|ซ้า|ลาย|นาย|นอง|ความ)/g, 'ทำ$1'],
  [/ซ้า/g, 'ซ้ำ'],
  [/น้า(หนัก|มัน|แข็ง|ตาล|ฝน|ทะเล|ร้อน|เย็น|พุ|ตก|ไหล|ยา|สะอาด|จืด|เค็ม)/g, 'น้ำ$1'],
  [/ห้ามนา/g, 'ห้ามนำ'],
  [/ลา(ดับ|ตัว|แสง|กล้อง|เลียง|บาก|พัง)/g, 'ลำ$1'],
  [/อานาจ/g, 'อำนาจ'],
  [/ดาเนิน/g, 'ดำเนิน'],
  [/บารุง/g, 'บำรุง'],
  [/ชานาญ/g, 'ชำนาญ'],
]

// แก้ปัญหาฟอนต์ PDF ไทยรุ่นเก่า (เช่น Angsana/Cordia) ที่แมป "า" เป็น "ำ" และแมป "ำ" เป็น " ำ"
export function fixLegacyThaiPdfText(rawText) {
  const text = String(rawText ?? '')
  // ตรวจจับเฉพาะเอกสารที่พบอาการฟอนต์เพี้ยนจริง เพื่อไม่ไปยุ่งกับเอกสารไทยปกติ
  const brokenSaraAmHits = (text.match(/[\u0E01-\u0E2E][\u0E48-\u0E4B]?[ \t]+ำ/g) || []).length
  const brokenSaraAaHits = (text.match(/(?:กำร|ควำม|ทำง|มำก|ตำม|เท่ำ|พลังงำน|อัตรำ|ขนำด|ประมำณ|หำก|ภำย|สภำพ)/g) || []).length

  if (brokenSaraAmHits < 2 && brokenSaraAaHits < 3) {
    return text
  }

  let fixed = text
    .replace(/([\u0E01-\u0E2E][\u0E48-\u0E4B]?)[ \t]+ำ/g, '$1\uE000')
    .replace(/ำ/g, 'า')
    .replace(/\uE000/g, 'ำ')

  for (const [pattern, replacement] of THAI_LEGACY_AM_RESTORE) {
    fixed = fixed.replace(pattern, replacement)
  }

  return fixed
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

  // ตัดคำว่า "ข้อ " / วงเล็บ / จุด เช่น "ข้อ ข.", "B)", "(D)", "(D) เพราะ...", "2."
  const cleaned = str
    .replace(/^ข้อ\s*/i, '')
    .replace(/^[(\[]?\s*([ก-ฉa-fA-F1-6])\s*[).:\]]?(?:\s+.*)?$/, '$1')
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

const SUPERSCRIPT_MAP = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '–': '⁻',
}

function toUnicodeSuperscript(str) {
  return [...str].map((ch) => SUPERSCRIPT_MAP[ch] ?? ch).join('')
}

// จัดกลุ่ม text items ของ PDF เป็นบรรทัด พร้อมรวมตัวยก/ตัวห้อย (เช่น L², m⁴, kg/m²) เข้าบรรทัดหลัก
export function groupPdfItemsToLines(items) {
  const rawItems = []
  for (const item of items) {
    if (!('str' in item)) continue
    const str = item.str
    if (!str) continue
    const x = item.transform?.[4] ?? 0
    const y = item.transform?.[5] ?? 0
    const h = item.height || Math.abs(item.transform?.[3] ?? 12)
    rawItems.push({ x, y, h, str, width: item.width ?? 0 })
  }

  // จัดกลุ่มบรรทัดหลักด้วยความคลาดเคลื่อนแกน Y <= 3.5px
  const lineGroups = []
  for (const it of rawItems) {
    let group = lineGroups.find((g) => Math.abs(g.y - it.y) <= 3.5)
    if (!group) {
      group = { y: it.y, maxH: it.h, items: [] }
      lineGroups.push(group)
    } else if (it.h > group.maxH) {
      group.maxH = it.h
      group.y = it.y
    }
    group.items.push(it)
  }

  // รวมกลุ่มตัวยก/ตัวห้อยขนาดเล็ก (เช่นเลขชี้กำลัง y ต่าง 3.5–6.5px และฟอนต์เล็กกว่า) เข้ากับบรรทัดหลักที่ใกล้ที่สุด
  const mergedGroups = []
  const smallGroups = []
  for (const g of lineGroups) {
    const joined = g.items.map((it) => it.str.trim()).join('')
    const isSmallMath = g.maxH <= 9.5 && joined.length > 0 && joined.length <= 12 && /^[0-9a-zA-Z+\-–,./()]+$/.test(joined)
    if (isSmallMath) smallGroups.push(g)
    else mergedGroups.push(g)
  }

  for (const sg of smallGroups) {
    let bestTarget = null
    let bestDist = Infinity
    for (const target of mergedGroups) {
      if (target.maxH < sg.maxH * 1.15) continue
      const dy = sg.y - target.y
      // ตัวยกอยู่เหนือบรรทัด 2–6.5px, ตัวห้อยอยู่ใต้บรรทัด 1–4.5px
      if (dy >= -4.5 && dy <= 6.5) {
        const dist = Math.abs(dy)
        if (dist < bestDist) {
          bestDist = dist
          bestTarget = target
        }
      }
    }

    if (bestTarget) {
      const dy = sg.y - bestTarget.y
      const isSup = dy >= 2.0
      for (const it of sg.items) {
        const trimmed = it.str.trim()
        const formatted = isSup && /^[0-9+\-–]+$/.test(trimmed) ? toUnicodeSuperscript(trimmed) : it.str
        bestTarget.items.push({ ...it, str: formatted, isAttachedScript: true })
      }
    } else {
      mergedGroups.push(sg)
    }
  }

  // เรียงจากบนลงล่าง (Y มาก -> น้อย) และซ้ายไปขวา (X น้อย -> มาก)
  mergedGroups.sort((a, b) => b.y - a.y)
  return mergedGroups.map((g) => {
    g.items.sort((a, b) => a.x - b.x)
    let line = ''
    let prevEnd = null
    for (const it of g.items) {
      if (prevEnd !== null && !it.isAttachedScript) {
        const gap = it.x - prevEnd
        if (gap > 14) line += '   '
        else if (gap > 2.5 && !line.endsWith(' ') && !it.str.startsWith(' ')) line += ' '
      }
      line += it.str
      prevEnd = it.x + it.width
    }
    return line.trim()
  }).filter(Boolean)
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
    const lines = groupPdfItemsToLines(content.items)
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
  const trimmed = line.trim()

  // กรณีตัวเลือกเป็นรูปภาพล้วน ไม่มีข้อความ เช่น "(A) (B)" หรือ "(C) (D)" หรือ "(E)"
  if (/^(?:[([]\s*[ก-ฉA-Fa-f]\s*[)\]]\s*)+$/.test(trimmed)) {
    return trimmed.match(/[([]\s*[ก-ฉA-Fa-f]\s*[)\]]/g) ?? [trimmed]
  }

  // รองรับทั้ง "ก. ตัวเลือก1   ข. ตัวเลือก2", "A. foo   B. bar", "(A) foo   (B) bar"
  const parts = trimmed.split(/(?=(?:^|\s{2,})\*?\s*(?:[([]\s*)?(?:[ก-ฉ]|[A-Fa-f])\s*[.)\]]\s+)/)
  if (parts.length > 1) return parts.map((p) => p.trim()).filter(Boolean)

  // กรณีเว้นวรรคเดียวแต่มี ก. และ ข. (หรือ (ก) และ (ข)) อยู่ในบรรทัดเดียวกัน
  const thaiSplit = trimmed.split(/(?=(?:^|\s)\*?\s*(?:[([]\s*)?[ข-ฉ]\s*[.)\]]\s+)/)
  if (thaiSplit.length > 1 && /^\*?\s*(?:[([]\s*)?ก\s*[.)\]]\s+/.test(thaiSplit[0].trim())) {
    return thaiSplit.map((p) => p.trim()).filter(Boolean)
  }

  const engSplit = trimmed.split(/(?=(?:^|\s)\*?\s*(?:[([]\s*)?[B-Fb-f]\s*[.)\]]\s+)/)
  if (engSplit.length > 1 && /^\*?\s*(?:[([]\s*)?[Aa]\s*[.)\]]\s+/.test(engSplit[0].trim())) {
    return engSplit.map((p) => p.trim()).filter(Boolean)
  }

  return [trimmed]
}

function parseChoiceLine(segment) {
  // รองรับตัวเลือกที่มีข้อความ: "A. ...", "A) ...", "(A) ...", "[A] ...", "ก. ...", "(ก) ..."
  const match = segment.match(/^(\*)?\s*(?:[([]\s*)?([ก-ฉ]|[A-Fa-f])\s*[.)\]]\s+(.+)$/)
  if (match) {
    let isMarked = !!match[1]
    const letter = match[2].toLowerCase()
    let text = match[3].trim()

    if (/(?:\*|✓|✔|\(เฉลย\)|\[เฉลย\]|\(ถูก\))$/.test(text)) {
      isMarked = true
      text = text.replace(/\s*(?:\*|✓|✔|\(เฉลย\)|\[เฉลย\]|\(ถูก\))$/, '').trim()
    }

    return { letter, text, isMarked, isImagePlaceholder: false }
  }

  // รองรับตัวเลือกรูปภาพ/กราฟที่มีเฉพาะป้าย "(A)" "(B)" ไม่มีข้อความ
  const bareMatch = segment.match(/^(\*)?\s*[([]\s*([ก-ฉ]|[A-Fa-f])\s*[)\]]$/)
  if (bareMatch) {
    const label = bareMatch[2].toUpperCase()
    return {
      letter: bareMatch[2].toLowerCase(),
      text: `[ตัวเลือก ${label} — ดูรูปในไฟล์ต้นฉบับ]`,
      isMarked: !!bareMatch[1],
      isImagePlaceholder: true,
    }
  }

  return null
}

function stripRepeatedHeadersAndPageNumbers(lines) {
  const freq = new Map()
  for (const l of lines) {
    if (l.length >= 12 && l.length <= 160) {
      freq.set(l, (freq.get(l) ?? 0) + 1)
    }
  }
  const repeatedHeaders = new Set()
  for (const [text, count] of freq.entries()) {
    if (count >= 3) repeatedHeaders.add(text)
  }

  return lines.filter((l) => {
    if (repeatedHeaders.has(l)) return false
    // ตัดเลขหน้าโดดๆ เช่น "1", "12", "- 5 -", "หน้า 3", "Page 4"
    if (/^(?:[-–—]\s*)?[0-9๐-๙]{1,3}(?:\s*[-–—])?$/.test(l)) return false
    if (/^(?:หน้า|page)\s*[0-9๐-๙]{1,3}(?:\s*(?:\/|of)\s*[0-9๐-๙]{1,3})?$/i.test(l)) return false
    return true
  })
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
  const cleanedText = fixLegacyThaiPdfText(String(rawText ?? '').replace(/^\uFEFF/, '')).trim()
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

  const rawLines = cleanedText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const firstHeaderLine = rawLines[0] ?? ''
  const allLines = stripRepeatedHeadersAndPageNumbers(rawLines)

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
  const explanationStartRe = /^(?:วิธีทำ|วิธีคิด|คำอธิบาย|เหตุผล|แนวคิด|explanation)\s*[:：]?/i

  const titleLines = []
  const rawQuestions = []
  let current = null
  let imageChoiceQuestionCount = 0

  for (const line of bodyLines) {
    // 1) เช็คขึ้นข้อคำถามใหม่ก่อนเสมอ (เช่น "1. ...", "ข้อ 2) ...") เพื่อหลุดจากโหมดคำอธิบายของข้อก่อนหน้า
    const qMatch = line.match(questionStartRe)
    if (qMatch) {
      const qNum = Number(toArabicDigits(qMatch[1]))
      const { text: qText, points } = extractInlinePoints(qMatch[2])

      // กันจับบรรทัดเลขหน้า/ปี พ.ศ./ลำดับย่อยในคำอธิบายผิดเป็นข้อสอบ
      const expectedNext = current ? current.num + 1 : 1
      const looksLikeNewQuestion =
        !current?.inExplanation || qNum === expectedNext || (qNum >= 1 && qNum <= 200 && qNum > current.num)

      if (qNum >= 1 && qNum <= 200 && qText.length >= 2 && looksLikeNewQuestion) {
        if (current) rawQuestions.push(current)
        current = {
          num: qNum,
          type: '',
          question: qText,
          choices: [],
          correct_answer: null,
          points: points ?? 1,
          inExplanation: false,
          hasImageChoice: false,
        }
        continue
      }
    }

    // 2) เช็คบรรทัดเฉลยใต้ข้อคำถาม (เช่น "ตอบ (D)", "เฉลย: ข")
    // ต้องมีตัวเลือกแล้ว หรือใช้คำขึ้นต้นที่ชัดเจน ("เฉลย"/"คำตอบที่ถูก"/"answer") เพื่อไม่ให้จับประโยคโจทย์ที่ขึ้นต้นด้วย "ตอบ..."
    const ansMatch = current && current.correct_answer === null ? line.match(inlineAnswerRe) : null
    if (ansMatch && current) {
      const hasExplicitKeyword = /^(?:เฉลย|คำตอบที่ถูก|answer)/i.test(line)
      const val = ansMatch[1].trim()
      const looksLikeChoiceAnswer =
        /^(?:ข้อ\s*)?[(\[]?\s*[ก-ฉa-fA-F1-6]\s*[).:\]]?(?:\s|$)/.test(val) ||
        /^[:：]/.test(line.replace(/^(?:เฉลย|คำตอบ(?:ที่ถูก)?|ตอบ|answer)/i, '').trim())
      if (hasExplicitKeyword || (current.choices.length > 0 && looksLikeChoiceAnswer)) {
        current.correct_answer = val
        current.inExplanation = true
        continue
      }
    }

    // 3) ถ้าอยู่ในกล่องคำอธิบายใต้ "ตอบ (X)" หรือ "วิธีทำ" แล้ว ให้ข้ามจนกว่าจะขึ้นข้อถัดไป
    if (current?.inExplanation) {
      continue
    }

    // 4) เช็คหัวข้อคำอธิบาย/วิธีทำ (ไม่ให้ไหลไปปนในตัวเลือกสุดท้าย)
    if (current && current.choices.length > 0 && explanationStartRe.test(line)) {
      current.inExplanation = true
      continue
    }

    // 5) เช็คตัวเลือก (รองรับทั้ง "A.", "A)", "(A)", "ก.", "(ก)", หลายตัวเลือกต่อบรรทัด และตัวเลือกรูปภาพ)
    if (current) {
      const segments = splitInlineChoices(line)
      const parsedChoices = segments.map(parseChoiceLine)
      if (parsedChoices.every(Boolean)) {
        for (const pc of parsedChoices) {
          const idx = current.choices.length
          current.choices.push(pc.text)
          if (pc.isImagePlaceholder) current.hasImageChoice = true
          if (pc.isMarked && current.correct_answer === null) {
            current.correct_answer = idx
          }
        }
        continue
      }
    }

    // 6) บรรทัดต่อเนื่องของคำถาม/ตัวเลือก หรือหัวกระดาษก่อนข้อที่ 1
    if (!current) {
      if (titleLines.length < 2 && line.length <= 120 && !/^คำชี้แจง|^ตอนที่|^ห้ามนำ/i.test(line)) {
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

  // เติมเฉลยจากส่วน "เฉลยท้ายเอกสาร" ถ้าข้อนั้นยังไม่มีเฉลย + นับข้อที่ตัวเลือกเป็นรูปภาพ
  for (const q of rawQuestions) {
    if (q.hasImageChoice) imageChoiceQuestionCount++
    if (q.correct_answer === null && answerKeyMap.has(q.num)) {
      q.correct_answer = answerKeyMap.get(q.num)
    }
  }

  const normalized = normalizeImportedQuestions(rawQuestions)
  if (imageChoiceQuestionCount > 0) {
    normalized.warnings.push(
      `พบ ${imageChoiceQuestionCount} ข้อที่ตัวเลือกเป็นรูปภาพ/กราฟ กรุณาตรวจสอบหรือแก้ไขข้อความตัวเลือกเพิ่มเติม`,
    )
  }

  return {
    title: titleLines[0] ?? (firstHeaderLine.length <= 80 ? firstHeaderLine : ''),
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
