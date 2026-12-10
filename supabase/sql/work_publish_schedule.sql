-- ============================================================
-- ระบบฉบับร่าง (Draft) และตั้งเวลาปล่อยล่วงหน้า (Schedule) สำหรับการบ้านและ Quiz
-- วิธีใช้: กด Ctrl+A คัดลอกทั้งหมดไปวางใน Supabase Dashboard -> SQL Editor -> Run
-- ============================================================

-- 1) เพิ่มคอลัมน์สถานะการเผยแพร่ (ข้อมูลเก่าทุกชิ้นจะเป็น is_published = true, publish_at = NULL อัตโนมัติ)
ALTER TABLE public.assignments
  ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS publish_at timestamptz NULL;

ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS is_published boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS publish_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS idx_assignments_publish
  ON public.assignments (classroom_id, is_published, publish_at);

CREATE INDEX IF NOT EXISTS idx_quizzes_publish
  ON public.quizzes (classroom_id, is_published, publish_at);

-- 2) ล็อกระดับ Database ด้วย RESTRICTIVE RLS Policy
--    นักเรียนจะมองไม่เห็นงาน/Quiz ที่เป็นฉบับร่าง หรือยังไม่ถึงเวลา publish_at (ต่อให้เดา URL ตรงก็เข้าไม่ได้)
--    ครูเจ้าของห้องและแอดมินยังคงมองเห็นทั้งหมดตามปกติ โดยไม่กระทบ policy เดิม

DROP POLICY IF EXISTS "assignments_hide_unpublished_from_students" ON public.assignments;
CREATE POLICY "assignments_hide_unpublished_from_students"
  ON public.assignments
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    (assignments.is_published = true AND (assignments.publish_at IS NULL OR assignments.publish_at <= now()))
    OR EXISTS (
      SELECT 1 FROM public.classrooms c
      WHERE c.id = assignments.classroom_id AND c.teacher_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "assignment_attachments_hide_unpublished_from_students" ON public.assignment_attachments;
CREATE POLICY "assignment_attachments_hide_unpublished_from_students"
  ON public.assignment_attachments
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.assignments a
      LEFT JOIN public.classrooms c ON c.id = a.classroom_id
      WHERE a.id = assignment_attachments.assignment_id
        AND (
          (a.is_published = true AND (a.publish_at IS NULL OR a.publish_at <= now()))
          OR c.teacher_id = auth.uid()
          OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
        )
    )
  );

DROP POLICY IF EXISTS "quizzes_hide_unpublished_from_students" ON public.quizzes;
CREATE POLICY "quizzes_hide_unpublished_from_students"
  ON public.quizzes
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    (quizzes.is_published = true AND (quizzes.publish_at IS NULL OR quizzes.publish_at <= now()))
    OR EXISTS (
      SELECT 1 FROM public.classrooms c
      WHERE c.id = quizzes.classroom_id AND c.teacher_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "quiz_questions_hide_unpublished_from_students" ON public.quiz_questions;
CREATE POLICY "quiz_questions_hide_unpublished_from_students"
  ON public.quiz_questions
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      LEFT JOIN public.classrooms c ON c.id = q.classroom_id
      WHERE q.id = quiz_questions.quiz_id
        AND (
          (q.is_published = true AND (q.publish_at IS NULL OR q.publish_at <= now()))
          OR c.teacher_id = auth.uid()
          OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
        )
    )
  );

-- 3) ฟังก์ชัน RPC สำหรับครูเปลี่ยนสถานะการเผยแพร่ (ใช้ตอนแก้ไขงาน หรือกดปุ่ม "เผยแพร่เลย")
CREATE OR REPLACE FUNCTION public.set_work_publish_state(
  p_kind text,
  p_work_id uuid,
  p_is_published boolean,
  p_publish_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_work record;
  v_found boolean := false;
  v_was_visible boolean := false;
  v_now_visible boolean := false;
  v_clean_publish_at timestamptz;
  v_link text;
  v_title text;
  v_body text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'กรุณาเข้าสู่ระบบก่อนดำเนินการ';
  END IF;

  IF p_kind NOT IN ('assignment', 'quiz') THEN
    RAISE EXCEPTION 'ประเภทงานไม่ถูกต้อง';
  END IF;

  v_clean_publish_at := CASE WHEN p_is_published THEN p_publish_at ELSE NULL END;

  IF p_kind = 'assignment' THEN
    FOR v_work IN
      SELECT a.id, a.title, a.classroom_id, a.is_published, a.publish_at, c.teacher_id, c.name AS classroom_name
      FROM public.assignments a
      JOIN public.classrooms c ON c.id = a.classroom_id
      WHERE a.id = p_work_id
      LIMIT 1
    LOOP
      v_found := true;
    END LOOP;
  ELSE
    FOR v_work IN
      SELECT q.id, q.title, q.classroom_id, q.is_published, q.publish_at, c.teacher_id, c.name AS classroom_name
      FROM public.quizzes q
      JOIN public.classrooms c ON c.id = q.classroom_id
      WHERE q.id = p_work_id
      LIMIT 1
    LOOP
      v_found := true;
    END LOOP;
  END IF;

  IF NOT v_found THEN
    RAISE EXCEPTION 'ไม่พบงานที่ต้องการแก้ไข';
  END IF;

  IF v_work.teacher_id <> v_user_id THEN
    RAISE EXCEPTION 'คุณไม่มีสิทธิ์แก้ไขงานในห้องเรียนนี้';
  END IF;

  v_was_visible := v_work.is_published AND (v_work.publish_at IS NULL OR v_work.publish_at <= now());
  v_now_visible := p_is_published AND (v_clean_publish_at IS NULL OR v_clean_publish_at <= now());

  IF p_kind = 'assignment' THEN
    UPDATE public.assignments
    SET is_published = p_is_published,
        publish_at = v_clean_publish_at
    WHERE id = p_work_id;
  ELSE
    UPDATE public.quizzes
    SET is_published = p_is_published,
        publish_at = v_clean_publish_at
    WHERE id = p_work_id;
  END IF;

  -- ถ้าเพิ่งเปลี่ยนจากฉบับร่าง/ตั้งเวลา -> เผยแพร่ทันที ส่งแจ้งเตือนให้นักเรียนในห้อง
  IF NOT v_was_visible AND v_now_visible THEN
    v_title := CASE WHEN p_kind = 'quiz' THEN 'มีแบบทดสอบใหม่ในห้องเรียน' ELSE 'มีการบ้านใหม่ในห้องเรียน' END;
    v_body := COALESCE(v_work.title, '') || ' · ' || COALESCE(v_work.classroom_name, '');
    v_link := CASE
      WHEN p_kind = 'quiz' THEN '/classroom/' || v_work.classroom_id || '/quiz/' || v_work.id
      ELSE '/classroom/' || v_work.classroom_id || '/assignment/' || v_work.id
    END;

    BEGIN
      INSERT INTO public.notifications (user_id, type, title, body, link, is_read)
      SELECT e.student_id, 'new_assignment', v_title, v_body, v_link, false
      FROM public.classroom_enrollments e
      JOIN public.profiles p ON p.id = e.student_id
      WHERE e.classroom_id = v_work.classroom_id
        AND e.status = 'accepted'
        AND COALESCE(p.notifications_enabled, true) = true;
    EXCEPTION WHEN OTHERS THEN
      -- ไม่ให้การแจ้งเตือนขัดขวางการเผยแพร่งาน
      NULL;
    END;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'is_published', p_is_published,
    'publish_at', v_clean_publish_at
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.set_work_publish_state(text, uuid, boolean, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_work_publish_state(text, uuid, boolean, timestamptz) TO authenticated;
