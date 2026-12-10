// supabase/functions/_shared/localAnalytics.ts
// เครื่องยนต์วิเคราะห์สถิติและโหมดสำรอง (Hybrid Rule-Based Analytics + Zero-Crash Fallback)
// ทำงานบนเซิร์ฟเวอร์โดยตรง (< 5ms) ทั้งเสริมข้อมูลให้ LLM และรับช่วงต่ออัตโนมัติหาก AI ภายนอกล่มทุกค่าย

export type StudentWorkRow = {
  kind: "assignment" | "quiz";
  title: string;
  status: "graded" | "waiting" | "missing";
  pct: number | null;
  scoreText?: string;
  late: boolean;
  dateMs: number;
  feedback?: string | null;
};

export type TrendDirection = "improving" | "stable" | "declining" | "insufficient";
export type RiskLevel = "low" | "medium" | "high" | "unknown";

export type StudentMetrics = {
  totalCount: number;
  submittedCount: number;
  gradedCount: number;
  missingCount: number;
  lateCount: number;
  avgScorePct: number | null;
  assignmentAvgPct: number | null;
  quizAvgPct: number | null;
  submissionRate: number | null;
  onTimeRate: number | null;
  trend: TrendDirection;
  trendDelta: number | null;
  riskScore: number;
  riskLevel: RiskLevel;
};

const avg = (nums: number[]): number | null =>
  nums.length > 0 ? Math.round(nums.reduce((s, n) => s + n, 0) / nums.length) : null;

export function computeStudentMetrics(rows: StudentWorkRow[]): StudentMetrics {
  const totalCount = rows.length;
  const submitted = rows.filter((r) => r.status !== "missing");
  const graded = rows.filter((r) => r.status === "graded" && r.pct !== null);
  const missingCount = rows.filter((r) => r.status === "missing").length;
  const lateCount = rows.filter((r) => r.late).length;

  const avgScorePct = avg(graded.map((r) => r.pct as number));
  const assignmentAvgPct = avg(
    graded.filter((r) => r.kind === "assignment").map((r) => r.pct as number),
  );
  const quizAvgPct = avg(
    graded.filter((r) => r.kind === "quiz").map((r) => r.pct as number),
  );

  const submissionRate = totalCount > 0 ? Math.round((submitted.length / totalCount) * 100) : null;
  const onTimeRate = submitted.length > 0
    ? Math.round(((submitted.length - lateCount) / submitted.length) * 100)
    : null;

  // คำนวณแนวโน้มคะแนนจากลำดับเวลา (ต้องมีงานที่ตรวจแล้วอย่างน้อย 3 ชิ้น)
  let trend: TrendDirection = "insufficient";
  let trendDelta: number | null = null;
  if (graded.length >= 3) {
    const ordered = [...graded].sort((a, b) => a.dateMs - b.dateMs);
    const mid = Math.floor(ordered.length / 2);
    const firstAvg = ordered.slice(0, mid).reduce((s, r) => s + (r.pct as number), 0) / mid;
    const recentSlice = ordered.slice(mid);
    const secondAvg = recentSlice.reduce((s, r) => s + (r.pct as number), 0) / recentSlice.length;
    trendDelta = Math.round(secondAvg - firstAvg);
    if (trendDelta >= 6) trend = "improving";
    else if (trendDelta <= -6) trend = "declining";
    else trend = "stable";
  }

  // สูตรคำนวณดัชนีความเสี่ยง (At-Risk Score 0-100)
  let riskScore = 0;
  let riskLevel: RiskLevel = "unknown";
  if (totalCount > 0) {
    const missingPenalty = (missingCount / totalCount) * 50;
    const scorePenalty = avgScorePct !== null && avgScorePct < 80
      ? Math.min(35, ((80 - avgScorePct) / 50) * 35)
      : 0;
    const latePenalty = (lateCount / totalCount) * 15;
    const trendAdjust = trend === "declining" ? 12 : trend === "improving" ? -5 : 0;

    riskScore = Math.max(0, Math.min(100, Math.round(missingPenalty + scorePenalty + latePenalty + trendAdjust)));
    riskLevel = riskScore >= 50 ? "high" : riskScore >= 22 ? "medium" : "low";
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
  };
}

const TREND_TH: Record<TrendDirection, string> = {
  improving: "แนวโน้มดีขึ้น",
  stable: "ทรงตัว",
  declining: "แนวโน้มลดลง",
  insufficient: "ข้อมูลยังไม่พอวัดแนวโน้ม",
};

const RISK_TH: Record<RiskLevel, string> = {
  low: "ปกติ",
  medium: "ควรติดตาม",
  high: "เสี่ยงสูง (ควรดูแลใกล้ชิด)",
  unknown: "ยังไม่มีข้อมูล",
};

export function metricsToPromptJson(m: StudentMetrics) {
  return {
    จำนวนงานที่นับรวม: m.totalCount,
    ส่งแล้ว: m.submittedCount,
    ตรวจแล้ว: m.gradedCount,
    ค้างส่งเลยกำหนด: m.missingCount,
    ส่งล่าช้า: m.lateCount,
    อัตราส่งงาน_เปอร์เซ็นต์: m.submissionRate,
    อัตราส่งตรงเวลา_เปอร์เซ็นต์: m.onTimeRate,
    คะแนนเฉลี่ยรวม_เปอร์เซ็นต์: m.avgScorePct,
    คะแนนเฉลี่ยการบ้าน_เปอร์เซ็นต์: m.assignmentAvgPct,
    คะแนนเฉลี่ยแบบทดสอบ_เปอร์เซ็นต์: m.quizAvgPct,
    แนวโน้มคะแนน: TREND_TH[m.trend],
    ระดับความเสี่ยงเบื้องต้น: `${RISK_TH[m.riskLevel]} (${m.riskScore}/100)`,
  };
}

export type ConfidenceAssessment = {
  confidence: number; // 0.00 - 1.00
  reason: string;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

// คำนวณคะแนนความมั่นใจแบบ Hybrid (อิงปริมาณข้อมูลจริง + ความครบถ้วนการตรวจ + ค่าจาก LLM)
export function computeStudentConfidence(
  rows: StudentWorkRow[],
  m: StudentMetrics,
  opts?: { llmConfidence?: number | null; isFallback?: boolean },
): ConfidenceAssessment {
  if (m.totalCount === 0) {
    return { confidence: 0, reason: "ยังไม่มีข้อมูลงานที่ใช้ประเมินได้" };
  }

  // 1. คะแนนจากจำนวนงานทั้งหมด (กันไม่ให้ AI มั่นใจเกินจริงเมื่อข้อมูลมีแค่ 1-2 ชิ้น)
  const volumeScore =
    m.totalCount === 1
      ? 0.36
      : m.totalCount === 2
        ? 0.52
        : m.totalCount <= 4
          ? 0.74
          : m.totalCount <= 7
            ? 0.87
            : 0.95;

  // 2. ความครบถ้วนของการตรวจคะแนน
  const gradedRatio = m.gradedCount / m.totalCount;
  const coverageFactor = 0.62 + 0.38 * gradedRatio;

  // 3. โบนัสเล็กน้อยเมื่อครูเขียน feedback ประกอบ (ข้อมูลเชิงคุณภาพช่วยวิเคราะห์แม่นขึ้น)
  const hasFeedback = rows.some((r) => !!(r.feedback && r.feedback.trim()));
  const dataScore = Math.min(0.96, volumeScore * coverageFactor + (hasFeedback ? 0.04 : 0));

  let finalScore = dataScore;
  const rawLlm = Number(opts?.llmConfidence);
  if (!opts?.isFallback && Number.isFinite(rawLlm) && rawLlm > 0 && rawLlm <= 1) {
    // ถ่วงน้ำหนักข้อมูลจริง 65% + การประเมินของ AI 35% (ไม่ยอมให้ AI ประเมินเกินเพดานข้อมูลจริงมากนัก)
    const boundedLlm = Math.min(rawLlm, dataScore + 0.08);
    finalScore = 0.65 * dataScore + 0.35 * boundedLlm;
  } else if (opts?.isFallback) {
    // โหมดสถิติสำรองไม่ได้อ่านความหมายเชิงลึกของ feedback จึงลดเพดานเล็กน้อยอย่างโปร่งใส
    finalScore = Math.min(0.8, dataScore * 0.88);
  }

  finalScore = round2(Math.max(0.15, Math.min(0.96, finalScore)));

  const reason = m.totalCount < 3
    ? `ข้อมูลยังมีน้อย (${m.totalCount} ชิ้น, ตรวจแล้ว ${m.gradedCount} ชิ้น) ผลวิเคราะห์เป็นแนวทางเบื้องต้น`
    : m.gradedCount === 0
      ? `อ้างอิงจากสถิติการส่ง ${m.totalCount} ชิ้น (ยังไม่มีงานที่ตรวจคะแนน)`
      : `อ้างอิงจากงาน ${m.totalCount} ชิ้น (ตรวจแล้ว ${m.gradedCount} ชิ้น${hasFeedback ? " พร้อมฟีดแบ็กครู" : ""})`;

  return { confidence: finalScore, reason };
}

export function buildFallbackStudentAnalysis(rows: StudentWorkRow[], m: StudentMetrics) {
  const weaknesses: { topic: string; evidence: string }[] = [];
  const strengths: string[] = [];
  const suggestions: string[] = [];

  // 1. ประเด็นงานค้างส่ง / ส่งช้า
  const missingItems = rows.filter((r) => r.status === "missing");
  if (missingItems.length > 0) {
    const sample = missingItems.slice(0, 3).map((r) => `"${r.title}"`).join(", ");
    weaknesses.push({
      topic: "วินัยการส่งงาน (มีงานค้างส่งเลยกำหนด)",
      evidence: `ยังไม่ได้ส่ง ${missingItems.length} ชิ้น ได้แก่ ${sample}${missingItems.length > 3 ? " และอื่นๆ" : ""}`,
    });
    suggestions.push(`ติดตามงานค้างส่ง ${missingItems.length} ชิ้น โดยเริ่มจากงานที่ใกล้ที่สุดหรือมีคะแนนสูงก่อน`);
  }

  // 2. งานที่ได้คะแนนต่ำ (< 60%)
  const lowGraded = rows
    .filter((r) => r.status === "graded" && r.pct !== null && r.pct < 60)
    .sort((a, b) => (a.pct ?? 100) - (b.pct ?? 100));

  for (const item of lowGraded.slice(0, 2)) {
    weaknesses.push({
      topic: `${item.kind === "quiz" ? "แบบทดสอบ" : "การบ้าน"}: ${item.title}`,
      evidence: `ได้คะแนน ${item.scoreText ?? `${item.pct}%`} (${item.pct}%)${item.feedback ? ` · ครูระบุ: ${item.feedback.slice(0, 80)}` : ""}`,
    });
  }
  if (lowGraded.length > 0) {
    suggestions.push(`ทบทวนเนื้อหาในหัวข้อ "${lowGraded[0].title}" และให้แบบฝึกหัดเสริมทีละขั้น`);
  }

  // 3. เปรียบเทียบการบ้าน vs แบบทดสอบ
  if (m.assignmentAvgPct !== null && m.quizAvgPct !== null) {
    const gap = m.assignmentAvgPct - m.quizAvgPct;
    if (gap >= 15) {
      weaknesses.push({
        topic: "คะแนนแบบทดสอบต่ำกว่าการบ้านอย่างเห็นได้ชัด",
        evidence: `การบ้านเฉลี่ย ${m.assignmentAvgPct}% แต่แบบทดสอบเฉลี่ย ${m.quizAvgPct}%`,
      });
      suggestions.push("ฝึกทำโจทย์แบบจับเวลาหรือทบทวนความเข้าใจด้วยตนเองเพิ่มเติมก่อนสอบ");
    } else if (gap <= -15) {
      strengths.push(`ทำแบบทดสอบได้ดี (เฉลี่ย ${m.quizAvgPct}%) สูงกว่าคะแนนการบ้าน (${m.assignmentAvgPct}%)`);
    }
  }

  // 4. ส่งล่าช้าหลายครั้ง
  if (m.lateCount >= 2) {
    weaknesses.push({
      topic: "การบริหารเวลาในการส่งงาน",
      evidence: `ส่งงานล่าช้า ${m.lateCount} จาก ${m.submittedCount} ชิ้นที่ส่งแล้ว`,
    });
    if (suggestions.length < 3) {
      suggestions.push("ช่วยวางแผนแบ่งเวลาทำงานล่วงหน้าก่อนวันกำหนดส่งอย่างน้อย 1–2 วัน");
    }
  }

  // 5. จุดแข็งที่อิงจากตัวเลขจริง
  if (m.missingCount === 0 && m.submittedCount > 0) {
    strengths.push(`ส่งงานครบทุกชิ้นที่ถึงกำหนด (${m.submittedCount}/${m.totalCount} ชิ้น)`);
  }
  if (m.onTimeRate !== null && m.onTimeRate >= 85 && m.submittedCount >= 2) {
    strengths.push(`ส่งงานตรงเวลาสม่ำเสมอ (${m.onTimeRate}%)`);
  }
  const highGraded = rows
    .filter((r) => r.status === "graded" && r.pct !== null && r.pct >= 80)
    .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0));
  if (highGraded.length > 0) {
    strengths.push(
      `ทำคะแนนได้ดีใน "${highGraded[0].title}" (${highGraded[0].pct}%)${highGraded.length > 1 ? ` และอีก ${highGraded.length - 1} ชิ้น` : ""}`,
    );
  }
  if (m.trend === "improving" && m.trendDelta !== null) {
    strengths.push(`คะแนนมีแนวโน้มพัฒนาขึ้น (+${m.trendDelta}% เทียบช่วงแรกกับช่วงล่าสุด)`);
  }

  // 6. เติมข้อเสนอแนะหากยังไม่มี
  if (suggestions.length === 0) {
    if (m.avgScorePct !== null && m.avgScorePct >= 80) {
      suggestions.push("รักษามาตรฐานการเรียนได้ดีเยี่ยม สามารถมอบหมายโจทย์ท้าทายเพิ่มเติมเพื่อต่อยอด");
    } else {
      suggestions.push("ติดตามความคืบหน้าอย่างต่อเนื่องและให้ข้อเสนอแนะรายชิ้นเมื่อตรวจงานถัดไป");
    }
  }

  // 7. สรุปภาพรวม
  const smallSample = m.totalCount < 3;
  const parts: string[] = [];
  if (smallSample) {
    parts.push(`ข้อมูลยังมีน้อย (${m.totalCount} ชิ้น) จึงเป็นการประเมินเบื้องต้น`);
  }
  if (m.avgScorePct !== null) {
    parts.push(`คะแนนเฉลี่ยอยู่ที่ ${m.avgScorePct}% (${TREND_TH[m.trend]})`);
  } else {
    parts.push("ยังไม่มีงานที่ตรวจคะแนนครบ");
  }
  parts.push(
    m.missingCount > 0
      ? `ส่งงานแล้ว ${m.submittedCount}/${m.totalCount} ชิ้น (ค้างส่ง ${m.missingCount} ชิ้น)`
      : `ส่งงานครบ ${m.submittedCount}/${m.totalCount} ชิ้น`,
  );

  const conf = computeStudentConfidence(rows, m, { isFallback: true });

  return {
    result: {
      summary: parts.join(" · "),
      weaknesses: weaknesses.slice(0, 3),
      strengths: strengths.slice(0, 3),
      suggestions: suggestions.slice(0, 3),
      based_on: {
        total: m.totalCount,
        graded: m.gradedCount,
      },
      confidence: conf.confidence,
      confidence_reason: conf.reason,
      source: "local_analytics",
    },
    confidence: conf.confidence,
  };
}

// ---------- สรุปภาพรวมห้องเรียน (Classroom Analytics + Fallback) ----------
export type ClassroomStatItem = {
  ประเภท: string;
  ชื่องาน: string;
  เลยกำหนดแล้ว: boolean;
  ส่งแล้วกี่คน: number;
  ยังไม่ส่งกี่คน: number;
  อัตราส่งเป็นเปอร์เซ็นต์: number | null;
  ส่งล่าช้ากี่คน: number;
  คะแนนเฉลี่ยเป็นเปอร์เซ็นต์: number | null;
  ตรวจแล้วกี่คน: number;
};

export type ClassroomMetrics = {
  avgSubmissionRate: number | null;
  avgScorePct: number | null;
  overdueWithMissing: ClassroomStatItem[];
  lowScoreItems: ClassroomStatItem[];
  ungradedTotal: number;
  healthScore: number;
};

export function computeClassroomMetrics(
  _memberCount: number,
  items: ClassroomStatItem[],
): ClassroomMetrics {
  const subRates = items
    .map((i) => i.อัตราส่งเป็นเปอร์เซ็นต์)
    .filter((v): v is number => v !== null);
  const scores = items
    .map((i) => i.คะแนนเฉลี่ยเป็นเปอร์เซ็นต์)
    .filter((v): v is number => v !== null);

  const avgSubmissionRate = avg(subRates);
  const avgScorePct = avg(scores);
  const overdueWithMissing = items
    .filter((i) => i.เลยกำหนดแล้ว && i.ยังไม่ส่งกี่คน > 0)
    .sort((a, b) => b.ยังไม่ส่งกี่คน - a.ยังไม่ส่งกี่คน);
  const lowScoreItems = items
    .filter((i) => i.คะแนนเฉลี่ยเป็นเปอร์เซ็นต์ !== null && i.คะแนนเฉลี่ยเป็นเปอร์เซ็นต์ < 65)
    .sort((a, b) => (a.คะแนนเฉลี่ยเป็นเปอร์เซ็นต์ ?? 100) - (b.คะแนนเฉลี่ยเป็นเปอร์เซ็นต์ ?? 100));
  const ungradedTotal = items.reduce(
    (sum, i) => sum + Math.max(0, i.ส่งแล้วกี่คน - i.ตรวจแล้วกี่คน),
    0,
  );

  const subPart = avgSubmissionRate ?? 70;
  const scorePart = avgScorePct ?? 70;
  const healthScore = Math.round(subPart * 0.5 + scorePart * 0.5);

  return {
    avgSubmissionRate,
    avgScorePct,
    overdueWithMissing,
    lowScoreItems,
    ungradedTotal,
    healthScore,
  };
}

export function computeClassroomConfidence(
  memberCount: number,
  items: ClassroomStatItem[],
  _m: ClassroomMetrics,
  opts?: { llmConfidence?: number | null; isFallback?: boolean },
): ConfidenceAssessment {
  if (memberCount <= 0 || items.length === 0) {
    return { confidence: 0, reason: "ยังไม่มีนักเรียนหรืองานในห้องเรียน" };
  }

  const sizeScore = memberCount < 5 ? 0.42 : memberCount < 15 ? 0.78 : 0.94;
  const itemScore =
    items.length === 1
      ? 0.48
      : items.length <= 3
        ? 0.72
        : items.length <= 6
          ? 0.86
          : 0.95;

  const scoredItems = items.filter((i) => i.คะแนนเฉลี่ยเป็นเปอร์เซ็นต์ !== null).length;
  const gradedRatio = scoredItems / items.length;
  const coverageFactor = 0.68 + 0.32 * gradedRatio;

  const dataScore = Math.min(0.95, (sizeScore * 0.55 + itemScore * 0.45) * coverageFactor);

  let finalScore = dataScore;
  const rawLlm = Number(opts?.llmConfidence);
  if (!opts?.isFallback && Number.isFinite(rawLlm) && rawLlm > 0 && rawLlm <= 1) {
    const boundedLlm = Math.min(rawLlm, dataScore + 0.08);
    finalScore = 0.65 * dataScore + 0.35 * boundedLlm;
  } else if (opts?.isFallback) {
    finalScore = Math.min(0.8, dataScore * 0.88);
  }

  finalScore = round2(Math.max(0.18, Math.min(0.95, finalScore)));

  const reason = memberCount < 5
    ? `จำนวนนักเรียนน้อย (${memberCount} คน, ${items.length} งาน) ข้อมูลอาจยังไม่สะท้อนแนวโน้มทั้งห้อง`
    : `คำนวณจากนักเรียน ${memberCount} คน และงาน ${items.length} ชิ้น (มีคะแนนเฉลี่ยแล้ว ${scoredItems}/${items.length} ชิ้น)`;

  return { confidence: finalScore, reason };
}

export function buildFallbackClassroomSummary(
  classroomName: string,
  memberCount: number,
  items: ClassroomStatItem[],
  m: ClassroomMetrics,
) {
  const concerns: string[] = [];
  const suggestions: string[] = [];
  const smallClass = memberCount < 5;

  for (const item of m.overdueWithMissing.slice(0, 2)) {
    concerns.push(
      `${item.ประเภท} "${item.ชื่องาน}" เลยกำหนดแล้ว ยังไม่ส่ง ${item.ยังไม่ส่งกี่คน} คน (ส่งแล้ว ${item.ส่งแล้วกี่คน}/${memberCount} คน)`,
    );
  }
  if (m.lowScoreItems.length > 0 && concerns.length < 3) {
    const low = m.lowScoreItems[0];
    concerns.push(
      `${low.ประเภท} "${low.ชื่องาน}" คะแนนเฉลี่ยค่อนข้างต่ำ (${low.คะแนนเฉลี่ยเป็นเปอร์เซ็นต์}%)`,
    );
  }
  if (m.ungradedTotal > 0 && concerns.length < 3) {
    concerns.push(`มีงานที่นักเรียนส่งแล้วรอตรวจอยู่ ${m.ungradedTotal} รายการ`);
  }

  if (m.overdueWithMissing.length > 0) {
    suggestions.push(
      `ติดตามนักเรียนที่ค้างส่งใน "${m.overdueWithMissing[0].ชื่องาน}" เพื่อลดงานค้างสะสม`,
    );
  }
  if (m.lowScoreItems.length > 0) {
    suggestions.push(
      `ทบทวนเนื้อหาสำคัญของ "${m.lowScoreItems[0].ชื่องาน}" เพิ่มเติมในคาบถัดไป`,
    );
  }
  if (m.ungradedTotal > 0 && suggestions.length < 3) {
    suggestions.push(`ตรวจให้คะแนนงานที่ค้างตรวจ (${m.ungradedTotal} รายการ) เพื่อให้นักเรียนได้รับฟีดแบ็กไวขึ้น`);
  }
  if (suggestions.length === 0) {
    suggestions.push("ภาพรวมการส่งงานและคะแนนอยู่ในเกณฑ์ดี สามารถเดินหน้าบทเรียนถัดไปได้ตามแผน");
  }

  const summary = smallClass
    ? `ห้อง "${classroomName}" มีนักเรียน ${memberCount} คน (น้อยกว่า 5 คน ข้อมูลน้อยเกินกว่าจะสรุปแนวโน้มทั้งห้อง) จากงานทั้งหมด ${items.length} ชิ้น${m.overdueWithMissing.length ? ` มี ${m.overdueWithMissing.length} ชิ้นที่เลยกำหนดและยังมีคนค้างส่ง` : " ยังไม่พบงานค้างส่งที่เลยกำหนด"}`
    : `ห้อง "${classroomName}" (${memberCount} คน, ${items.length} งาน) มีอัตราส่งงานเฉลี่ย ${m.avgSubmissionRate ?? "-"}%${m.avgScorePct !== null ? ` และคะแนนเฉลี่ย ${m.avgScorePct}%` : " และยังมีบางงานที่ตรวจไม่ครบ"}${m.overdueWithMissing.length ? ` ควรจับตางานเลยกำหนด ${m.overdueWithMissing.length} ชิ้น` : ""}`;

  const conf = computeClassroomConfidence(memberCount, items, m, { isFallback: true });

  return {
    summary,
    concerns: concerns.slice(0, 3),
    suggestions: suggestions.slice(0, 3),
    confidence: conf.confidence,
    confidence_reason: conf.reason,
    source: "local_analytics",
  };
}

// ---------- ค้นหาคำตอบจากเนื้อหาห้องเรียน (Tutor Chat Fallback) ----------
export type TutorFallbackAnnouncement = {
  title: string;
  content: string | null;
  attachments: string[];
};

export type TutorFallbackContext = {
  classroomName: string;
  focusedAssignment: {
    title: string;
    description: string | null;
    due_date: string | null;
    attachments: string[];
  } | null;
  focusedAnnouncement?: TutorFallbackAnnouncement | null;
  assignments: {
    title: string;
    description: string | null;
    due_date: string | null;
    attachments: string[];
  }[];
  announcements?: TutorFallbackAnnouncement[];
  quizzes?: { title: string; due_date: string | null }[];
};

function tokenizeQuery(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function fmtThaiDue(due: string | null): string {
  if (!due) return "ไม่ระบุกำหนดส่ง";
  const d = new Date(due);
  if (Number.isNaN(d.getTime())) return due;
  return d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
}

export function buildFallbackTutorReply(userMessage: string, ctx: TutorFallbackContext): string {
  const lines: string[] = [
    "ตอนนี้บริการ AI ภายนอกตอบสนองช้าชั่วคราว ฉันจึงค้นหาข้อมูลที่เกี่ยวข้องจากเนื้อหาในห้องเรียนให้ก่อนครับ:",
  ];

  // หากกำลังโฟกัสสื่อการสอน/ประกาศชิ้นเดียว ให้แสดงข้อมูลสื่อนั้นตรงๆ
  if (ctx.focusedAnnouncement) {
    const ann = ctx.focusedAnnouncement;
    lines.push("");
    lines.push(`**สื่อการสอนที่เลือก:** ${ann.title}`);
    if (ann.content?.trim()) {
      const body = ann.content.trim();
      lines.push(`**เนื้อหาจากครู:** ${body.length > 400 ? body.slice(0, 400) + "..." : body}`);
    }
    if (ann.attachments.length > 0) {
      lines.push(`**สื่อ/ไฟล์ประกอบ:** ${ann.attachments.slice(0, 4).join(", ")}`);
    }
    lines.push("");
    lines.push("ลองอ่านรายละเอียดและสื่อประกอบด้านบน หรือส่งคำถามใหม่อีกครั้งในอีกสักครู่เพื่อให้ AI ติวเตอร์ช่วยอธิบายเพิ่มเติมนะครับ");
    return lines.join("\n");
  }

  const tokens = tokenizeQuery(userMessage);
  const scoredAssignments = ctx.assignments
    .map((a) => {
      const hay = `${a.title} ${a.description ?? ""} ${a.attachments.join(" ")}`.toLowerCase();
      let score = 0;
      for (const t of tokens) {
        if (hay.includes(t)) score += a.title.toLowerCase().includes(t) ? 3 : 1;
      }
      if (ctx.focusedAssignment && a.title === ctx.focusedAssignment.title) score += 5;
      return { item: a, score };
    })
    .sort((a, b) => b.score - a.score);

  const scoredAnnouncements = (ctx.announcements ?? [])
    .map((ann) => {
      const hay = `${ann.title} ${ann.content ?? ""} ${ann.attachments.join(" ")}`.toLowerCase();
      let score = 0;
      for (const t of tokens) {
        if (hay.includes(t)) score += ann.title.toLowerCase().includes(t) ? 3 : 1;
      }
      return { item: ann, score };
    })
    .sort((a, b) => b.score - a.score);

  const bestAssignScore = scoredAssignments[0]?.score ?? 0;
  const bestAnnScore = scoredAnnouncements[0]?.score ?? 0;

  if (ctx.focusedAssignment) {
    const a = ctx.focusedAssignment;
    lines.push("");
    lines.push(`**การบ้านที่เลือก:** ${a.title} (กำหนดส่ง: ${fmtThaiDue(a.due_date)})`);
    if (a.description?.trim()) {
      const desc = a.description.trim();
      lines.push(`**รายละเอียดจากครู:** ${desc.length > 350 ? desc.slice(0, 350) + "..." : desc}`);
    }
    if (a.attachments.length > 0) {
      lines.push(`**เอกสารประกอบ:** ${a.attachments.slice(0, 4).join(", ")}`);
    }
  } else if (bestAnnScore > bestAssignScore && bestAnnScore > 0) {
    const ann = scoredAnnouncements[0].item;
    lines.push("");
    lines.push(`**สื่อการสอนที่เกี่ยวข้อง:** ${ann.title}`);
    if (ann.content?.trim()) {
      const body = ann.content.trim();
      lines.push(`**เนื้อหาจากครู:** ${body.length > 350 ? body.slice(0, 350) + "..." : body}`);
    }
    if (ann.attachments.length > 0) {
      lines.push(`**สื่อ/ไฟล์ประกอบ:** ${ann.attachments.slice(0, 4).join(", ")}`);
    }
  } else if (scoredAssignments[0]?.item) {
    const topMatch = scoredAssignments[0].item;
    lines.push("");
    lines.push(`**การบ้านที่เกี่ยวข้อง:** ${topMatch.title} (กำหนดส่ง: ${fmtThaiDue(topMatch.due_date)})`);
    if (topMatch.description?.trim()) {
      const desc = topMatch.description.trim();
      lines.push(`**รายละเอียดจากครู:** ${desc.length > 350 ? desc.slice(0, 350) + "..." : desc}`);
    }
    if (topMatch.attachments.length > 0) {
      lines.push(`**เอกสารประกอบ:** ${topMatch.attachments.slice(0, 4).join(", ")}`);
    }
  } else if (scoredAnnouncements[0]?.item) {
    const ann = scoredAnnouncements[0].item;
    lines.push("");
    lines.push(`**สื่อการสอนในห้อง "${ctx.classroomName}":** ${ann.title}`);
    if (ann.content?.trim()) {
      const body = ann.content.trim();
      lines.push(`**เนื้อหาจากครู:** ${body.length > 350 ? body.slice(0, 350) + "..." : body}`);
    }
  }

  lines.push("");
  lines.push("ลองอ่านรายละเอียดและเอกสารประกอบด้านบน หรือส่งคำถามใหม่อีกครั้งในอีกสักครู่เพื่อให้ AI ติวเตอร์ช่วยอธิบายเพิ่มเติมนะครับ");
  return lines.join("\n");
}
