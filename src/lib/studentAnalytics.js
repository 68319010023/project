// src/lib/studentAnalytics.js
// เครื่องยนต์วิเคราะห์สถิติการเรียนรายบุคคลฝั่ง Client (Hybrid Analytics)
// ทำงานทันทีในเบราว์เซอร์ (< 1ms) โดยไม่ต้องรอ AI ภายนอก

const avg = (nums) =>
  nums.length > 0 ? Math.round(nums.reduce((s, n) => s + n, 0) / nums.length) : null

export function computeStudentAnalytics(rows) {
  const counted = (rows ?? []).filter((r) => r.status !== 'upcoming')
  const totalCount = counted.length
  const submitted = counted.filter((r) => r.submitted)
  const graded = counted.filter((r) => r.status === 'graded' && r.pct !== null)
  const missingCount = counted.filter((r) => r.status === 'missing').length
  const lateCount = counted.filter((r) => r.late).length

  const avgScorePct = avg(graded.map((r) => r.pct))
  const assignmentAvgPct = avg(graded.filter((r) => r.kind === 'assignment').map((r) => r.pct))
  const quizAvgPct = avg(graded.filter((r) => r.kind === 'quiz').map((r) => r.pct))

  const submissionRate = totalCount > 0 ? Math.round((submitted.length / totalCount) * 100) : null
  const onTimeRate =
    submitted.length > 0 ? Math.round(((submitted.length - lateCount) / submitted.length) * 100) : null

  // คำนวณแนวโน้มคะแนนเทียบช่วงแรกกับช่วงล่าสุด (ต้องมีงานตรวจแล้วอย่างน้อย 3 ชิ้น)
  let trend = 'insufficient'
  let trendDelta = null
  if (graded.length >= 3) {
    const ordered = [...graded].sort((a, b) => (a.dateMs ?? 0) - (b.dateMs ?? 0))
    const mid = Math.floor(ordered.length / 2)
    const firstAvg = ordered.slice(0, mid).reduce((s, r) => s + r.pct, 0) / mid
    const recent = ordered.slice(mid)
    const secondAvg = recent.reduce((s, r) => s + r.pct, 0) / recent.length
    trendDelta = Math.round(secondAvg - firstAvg)
    if (trendDelta >= 6) trend = 'improving'
    else if (trendDelta <= -6) trend = 'declining'
    else trend = 'stable'
  }

  // สูตรคำนวณดัชนีความเสี่ยง (At-Risk Score 0-100)
  let riskScore = 0
  let riskLevel = 'unknown'
  if (totalCount > 0) {
    const missingPenalty = (missingCount / totalCount) * 50
    const scorePenalty =
      avgScorePct !== null && avgScorePct < 80 ? Math.min(35, ((80 - avgScorePct) / 50) * 35) : 0
    const latePenalty = (lateCount / totalCount) * 15
    const trendAdjust = trend === 'declining' ? 12 : trend === 'improving' ? -5 : 0

    riskScore = Math.max(
      0,
      Math.min(100, Math.round(missingPenalty + scorePenalty + latePenalty + trendAdjust)),
    )
    riskLevel = riskScore >= 50 ? 'high' : riskScore >= 22 ? 'medium' : 'low'
  }

  return {
    totalCount,
    submittedCount: submitted.length,
    gradedCount: graded.length,
    missingCount,
    lateCount,
    avgScorePct,
    assignmentAvgPct,
    quizAvgPct,
    submissionRate,
    onTimeRate,
    trend,
    trendDelta,
    riskScore,
    riskLevel,
  }
}

export const RISK_META = {
  low: {
    label: 'ปกติ',
    desc: 'ส่งงานและคะแนนอยู่ในเกณฑ์ดี',
    badgeClass: 'bg-[#c8e6c9] text-dark',
  },
  medium: {
    label: 'ควรติดตาม',
    desc: 'เริ่มมีคะแนนต่ำหรืองานค้างบางส่วน',
    badgeClass: 'bg-[#fff0d6] text-dark',
  },
  high: {
    label: 'เสี่ยงสูง',
    desc: 'ควรพูดคุยและช่วยเหลือใกล้ชิด',
    badgeClass: 'bg-[#ffcdd2] text-danger-text',
  },
  unknown: {
    label: 'รอข้อมูล',
    desc: 'ยังไม่มีงานที่ถึงกำหนดส่ง',
    badgeClass: 'bg-gray-light text-gray',
  },
}

export const TREND_META = {
  improving: { label: 'ดีขึ้น', badgeClass: 'text-green-dark' },
  stable: { label: 'ทรงตัว', badgeClass: 'text-dark' },
  declining: { label: 'ลดลง', badgeClass: 'text-danger-text' },
  insufficient: { label: 'รอข้อมูลเพิ่ม', badgeClass: 'text-gray' },
}
