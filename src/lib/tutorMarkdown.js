// src/lib/tutorMarkdown.js
// แปลงข้อความ Markdown จาก AI เป็นโครงสร้าง block + inline token แบบปลอดภัย (ไม่ใช้ v-html จึงไม่เสี่ยง XSS)
// รองรับ: หัวข้อ (#-###), ตาราง (|...|), เส้นคั่น (---), อ้างอิง (> ...), รายการจุด/ตัวเลข, code block (```), **หนา**, *เอียง*, `โค้ด`

export function parseInline(line) {
  const str = String(line ?? '')
  const segments = []
  const regex = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g
  let lastIndex = 0
  let match

  while ((match = regex.exec(str)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: str.slice(lastIndex, match.index) })
    }
    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      segments.push({ type: 'bold', text: token.slice(2, -2) })
    } else if (token.startsWith('`') && token.endsWith('`')) {
      segments.push({ type: 'code', text: token.slice(1, -1) })
    } else if (token.startsWith('*') && token.endsWith('*')) {
      segments.push({ type: 'italic', text: token.slice(1, -1) })
    }
    lastIndex = regex.lastIndex
  }

  if (lastIndex < str.length) {
    segments.push({ type: 'text', text: str.slice(lastIndex) })
  }
  return segments.length ? segments : [{ type: 'text', text: str }]
}

function isHorizontalRule(trimmed) {
  return /^(?:[-*_]\s*){3,}$/.test(trimmed)
}

function isTableRow(trimmed) {
  if (!trimmed.includes('|')) return false
  const stripped = trimmed.replace(/^\|/, '').replace(/\|$/, '')
  return stripped.includes('|')
}

function isTableSeparator(trimmed) {
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false
  const cells = splitTableCells(trimmed)
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c))
}

function splitTableCells(trimmed) {
  const stripped = trimmed.replace(/^\|/, '').replace(/\|$/, '')
  return stripped.split('|').map((cell) => cell.trim())
}

function findNextNonEmptyIndex(lines, startIdx) {
  for (let i = startIdx; i < lines.length; i++) {
    if (lines[i].trim() !== '') return i
  }
  return -1
}

export function parseBlocks(content) {
  const rawLines = String(content ?? '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let inCode = false
  let codeLang = ''
  let codeBuf = []

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i]
    const trimmed = raw.trim()

    if (trimmed.startsWith('```')) {
      if (!inCode) {
        inCode = true
        codeLang = trimmed.slice(3).trim()
        codeBuf = []
      } else {
        blocks.push({ kind: 'codeblock', lang: codeLang, code: codeBuf.join('\n') })
        inCode = false
        codeLang = ''
        codeBuf = []
      }
      continue
    }

    if (inCode) {
      codeBuf.push(raw)
      continue
    }

    if (!trimmed) {
      // กัน spacer ซ้อนหลายชั้นติดกัน
      if (blocks.length > 0 && blocks[blocks.length - 1].kind !== 'spacer') {
        blocks.push({ kind: 'spacer' })
      }
      continue
    }

    // เส้นคั่นแนวนอน --- / *** / ___
    if (isHorizontalRule(trimmed)) {
      if (blocks.length > 0 && blocks[blocks.length - 1].kind === 'spacer') {
        blocks.pop()
      }
      blocks.push({ kind: 'hr' })
      continue
    }

    // ตาราง Markdown (รองรับกรณีมีบรรทัดว่างคั่นระหว่างแถวจากบางโมเดล)
    if (isTableRow(trimmed)) {
      const sepIdx = findNextNonEmptyIndex(rawLines, i + 1)
      if (sepIdx !== -1 && isTableSeparator(rawLines[sepIdx].trim())) {
        const headers = splitTableCells(trimmed).map((cell) => parseInline(cell))
        const colCount = headers.length
        const rows = []
        let cursor = sepIdx + 1

        while (cursor < rawLines.length) {
          const lineTrim = rawLines[cursor].trim()
          if (!lineTrim) {
            const peekIdx = findNextNonEmptyIndex(rawLines, cursor + 1)
            if (peekIdx !== -1 && isTableRow(rawLines[peekIdx].trim()) && !isTableSeparator(rawLines[peekIdx].trim())) {
              cursor = peekIdx
              continue
            }
            break
          }
          if (!isTableRow(lineTrim) || isTableSeparator(lineTrim)) break

          const rawCells = splitTableCells(lineTrim)
          const normalized = Array.from({ length: colCount }, (_, ci) => parseInline(rawCells[ci] ?? ''))
          rows.push(normalized)
          cursor++
        }

        if (blocks.length > 0 && blocks[blocks.length - 1].kind === 'spacer') {
          blocks.pop()
        }
        blocks.push({ kind: 'table', headers, rows })
        i = cursor - 1
        continue
      }
    }

    // หัวข้อ #, ##, ###
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.*)$/)
    if (headingMatch) {
      blocks.push({ kind: 'heading', level: headingMatch[1].length, tokens: parseInline(headingMatch[2]) })
      continue
    }

    // กล่องอ้างอิง > ...
    const quoteMatch = trimmed.match(/^>\s?(.*)$/)
    if (quoteMatch) {
      blocks.push({ kind: 'quote', tokens: parseInline(quoteMatch[1]) })
      continue
    }

    // รายการจุด -, *, •
    if (/^[-*•]\s+/.test(trimmed)) {
      blocks.push({ kind: 'bullet', tokens: parseInline(trimmed.replace(/^[-*•]\s+/, '')) })
      continue
    }

    // รายการตัวเลขปกติ: "1. ข้อความ"
    const numMatch = trimmed.match(/^(\d+\.)\s+(.*)$/)
    if (numMatch) {
      blocks.push({ kind: 'numbered', num: numMatch[1], tokens: parseInline(numMatch[2]) })
      continue
    }

    // กรณีโมเดลขึ้นบรรทัดใหม่หลังเลขข้อ (เช่น "1." อยู่บรรทัดเดียวแล้วเนื้อหาอยู่บรรทัดถัดไป)
    const orphanNum = trimmed.match(/^(\d+\.)$/)
    if (orphanNum) {
      const nextIdx = findNextNonEmptyIndex(rawLines, i + 1)
      if (nextIdx !== -1) {
        const nextTrim = rawLines[nextIdx].trim()
        if (
          !isHorizontalRule(nextTrim) &&
          !isTableRow(nextTrim) &&
          !nextTrim.startsWith('```') &&
          !/^\d+\.$/.test(nextTrim)
        ) {
          blocks.push({ kind: 'numbered', num: orphanNum[1], tokens: parseInline(nextTrim) })
          i = nextIdx
          continue
        }
      }
    }

    blocks.push({ kind: 'text', tokens: parseInline(raw) })
  }

  if (inCode && codeBuf.length > 0) {
    blocks.push({ kind: 'codeblock', lang: codeLang, code: codeBuf.join('\n') })
  }

  while (blocks.length > 0 && blocks[blocks.length - 1].kind === 'spacer') {
    blocks.pop()
  }

  return blocks
}
