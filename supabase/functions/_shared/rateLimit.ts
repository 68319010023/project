// supabase/functions/_shared/rateLimit.ts
// Rate limit เบาๆ อิงจากตาราง ai_usage_log ที่มีอยู่แล้ว (ไม่ต้องสร้างตารางเพิ่ม)

type RateLimitOpts = {
  userId: string;
  feature: string;
  classroomId?: string;
  cooldownSeconds?: number;
  maxPerHour?: number;
};

type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number; message: string };

export async function checkAiRateLimit(
  admin: any,
  opts: RateLimitOpts,
): Promise<RateLimitResult> {
  const { userId, feature, classroomId, cooldownSeconds = 0, maxPerHour = 0 } = opts;

  try {
    const nowMs = Date.now();

    if (cooldownSeconds > 0) {
      let q = admin
        .from("ai_usage_log")
        .select("created_at")
        .eq("user_id", userId)
        .eq("feature", feature)
        .order("created_at", { ascending: false })
        .limit(1);
      if (classroomId) q = q.eq("classroom_id", classroomId);

      const { data: latest, error } = await q;
      if (error) {
        console.error("rateLimit cooldown query error:", error.message);
      } else if (latest?.[0]?.created_at) {
        const elapsedSec = (nowMs - new Date(latest[0].created_at).getTime()) / 1000;
        if (elapsedSec < cooldownSeconds) {
          const wait = Math.max(1, Math.ceil(cooldownSeconds - elapsedSec));
          return {
            allowed: false,
            retryAfterSeconds: wait,
            message: `กรุณารอสักครู่ (${wait} วินาที) แล้วลองใหม่อีกครั้ง`,
          };
        }
      }
    }

    if (maxPerHour > 0) {
      const hourAgoIso = new Date(nowMs - 60 * 60 * 1000).toISOString();
      const { count, error } = await admin
        .from("ai_usage_log")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("feature", feature)
        .gte("created_at", hourAgoIso);

      if (error) {
        console.error("rateLimit hourly query error:", error.message);
      } else if ((count ?? 0) >= maxPerHour) {
        return {
          allowed: false,
          retryAfterSeconds: 60,
          message: "ใช้งาน AI เกินโควตาต่อชั่วโมงแล้ว กรุณารอสักครู่แล้วลองใหม่",
        };
      }
    }
  } catch (e) {
    // ถ้า query มีปัญหาชั่วคราว ไม่บล็อกผู้ใช้ แต่บันทึก log ไว้ตรวจ
    console.error("rateLimit unexpected error:", String(e));
  }

  return { allowed: true };
}
