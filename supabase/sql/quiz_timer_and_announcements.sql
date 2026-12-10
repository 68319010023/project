-- ============================================================
-- 1) ระบบจับเวลาทำข้อสอบ + สุ่มลำดับข้อ/ตัวเลือก (Quiz Timer & Shuffle)
-- 2) ระบบประกาศและสื่อการสอนในห้องเรียน (Classroom Announcements & Materials)
-- วิธีใช้: กด Ctrl+A คัดลอกทั้งหมดไปวางใน Supabase Dashboard -> SQL Editor -> Run
-- ============================================================

-- ==================== PART A: Quiz Timer & Shuffle ====================

ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS time_limit_minutes integer NULL,
  ADD COLUMN IF NOT EXISTS shuffle_questions boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS shuffle_choices boolean NOT NULL DEFAULT false;

-- บันทึกเวลาเริ่มทำข้อสอบฝั่งเซิร์ฟเวอร์ (กันนักเรียนกด F5 หรือเปลี่ยนเบราว์เซอร์เพื่อรีเซ็ตเวลา)
CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quiz_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz_id
  ON public.quiz_attempts (quiz_id);

ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quiz_attempts_student_select" ON public.quiz_attempts;
CREATE POLICY "quiz_attempts_student_select"
  ON public.quiz_attempts
  FOR SELECT
  TO authenticated
  USING (student_id = auth.uid());

DROP POLICY IF EXISTS "quiz_attempts_teacher_select" ON public.quiz_attempts;
CREATE POLICY "quiz_attempts_teacher_select"
  ON public.quiz_attempts
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      JOIN public.classrooms c ON c.id = q.classroom_id
      WHERE q.id = quiz_attempts.quiz_id
        AND c.teacher_id = auth.uid()
    )
  );

-- RPC เริ่มจับเวลาทำข้อสอบ (บันทึกครั้งแรกครั้งเดียว และคืนค่า started_at + server_now)
CREATE OR REPLACE FUNCTION public.start_quiz_attempt(p_quiz_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_quiz record;
  v_found boolean := false;
  v_enrolled boolean := false;
  v_submitted boolean := false;
  v_started_at timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthorized');
  END IF;

  FOR v_quiz IN
    SELECT q.id, q.classroom_id, q.due_date, q.time_limit_minutes,
           COALESCE(q.is_published, true) AS is_published, q.publish_at
    FROM public.quizzes q
    WHERE q.id = p_quiz_id
    LIMIT 1
  LOOP
    v_found := true;
  END LOOP;

  IF NOT v_found THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  IF NOT v_quiz.is_published OR (v_quiz.publish_at IS NOT NULL AND v_quiz.publish_at > now()) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_published');
  END IF;

  IF v_quiz.due_date IS NOT NULL AND now() > v_quiz.due_date THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'expired');
  END IF;

  v_enrolled := EXISTS (
    SELECT 1
    FROM public.classroom_enrollments
    WHERE classroom_id = v_quiz.classroom_id
      AND student_id = v_user_id
      AND status = 'accepted'
  );

  IF NOT v_enrolled THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_enrolled');
  END IF;

  v_submitted := EXISTS (
    SELECT 1
    FROM public.quiz_submissions
    WHERE quiz_id = p_quiz_id
      AND student_id = v_user_id
  );

  IF v_submitted THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_submitted');
  END IF;

  INSERT INTO public.quiz_attempts (quiz_id, student_id, started_at)
  VALUES (p_quiz_id, v_user_id, now())
  ON CONFLICT (quiz_id, student_id) DO NOTHING;

  v_started_at := (
    SELECT started_at
    FROM public.quiz_attempts
    WHERE quiz_id = p_quiz_id AND student_id = v_user_id
  );

  RETURN jsonb_build_object(
    'ok', true,
    'started_at', v_started_at,
    'time_limit_minutes', v_quiz.time_limit_minutes,
    'server_now', now()
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.start_quiz_attempt(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_quiz_attempt(uuid) TO authenticated;

-- RPC สำหรับครูตั้งค่าเวลาสอบและโหมดสุ่มของ Quiz
CREATE OR REPLACE FUNCTION public.set_quiz_options(
  p_quiz_id uuid,
  p_time_limit_minutes integer DEFAULT NULL,
  p_shuffle_questions boolean DEFAULT false,
  p_shuffle_choices boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn2$
DECLARE
  v_user_id uuid := auth.uid();
  v_teacher_id uuid;
  v_clean_minutes integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'กรุณาเข้าสู่ระบบก่อนดำเนินการ';
  END IF;

  v_teacher_id := (
    SELECT c.teacher_id
    FROM public.quizzes q
    JOIN public.classrooms c ON c.id = q.classroom_id
    WHERE q.id = p_quiz_id
  );

  IF v_teacher_id IS NULL THEN
    RAISE EXCEPTION 'ไม่พบแบบทดสอบนี้';
  END IF;

  IF v_teacher_id <> v_user_id THEN
    RAISE EXCEPTION 'คุณไม่มีสิทธิ์แก้ไขแบบทดสอบในห้องเรียนนี้';
  END IF;

  v_clean_minutes := CASE
    WHEN p_time_limit_minutes IS NULL OR p_time_limit_minutes <= 0 THEN NULL
    ELSE LEAST(GREATEST(p_time_limit_minutes, 1), 300)
  END;

  UPDATE public.quizzes
  SET time_limit_minutes = v_clean_minutes,
      shuffle_questions = COALESCE(p_shuffle_questions, false),
      shuffle_choices = COALESCE(p_shuffle_choices, false)
  WHERE id = p_quiz_id;

  RETURN jsonb_build_object(
    'ok', true,
    'time_limit_minutes', v_clean_minutes,
    'shuffle_questions', COALESCE(p_shuffle_questions, false),
    'shuffle_choices', COALESCE(p_shuffle_choices, false)
  );
END;
$fn2$;

REVOKE ALL ON FUNCTION public.set_quiz_options(uuid, integer, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_quiz_options(uuid, integer, boolean, boolean) TO authenticated;

-- ==================== PART B: Announcements & Materials ====================

CREATE TABLE IF NOT EXISTS public.classroom_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id uuid NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  is_pinned boolean NOT NULL DEFAULT false,
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_classroom_announcements_room
  ON public.classroom_announcements (classroom_id, is_pinned DESC, created_at DESC);

ALTER TABLE public.classroom_announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "classroom_announcements_select" ON public.classroom_announcements;
CREATE POLICY "classroom_announcements_select"
  ON public.classroom_announcements
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.classrooms c
      WHERE c.id = classroom_announcements.classroom_id AND c.teacher_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.classroom_enrollments e
      WHERE e.classroom_id = classroom_announcements.classroom_id
        AND e.student_id = auth.uid()
        AND e.status = 'accepted'
    )
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "classroom_announcements_teacher_insert" ON public.classroom_announcements;
CREATE POLICY "classroom_announcements_teacher_insert"
  ON public.classroom_announcements
  FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.classrooms c
      WHERE c.id = classroom_announcements.classroom_id AND c.teacher_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "classroom_announcements_teacher_update" ON public.classroom_announcements;
CREATE POLICY "classroom_announcements_teacher_update"
  ON public.classroom_announcements
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.classrooms c
      WHERE c.id = classroom_announcements.classroom_id AND c.teacher_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.classrooms c
      WHERE c.id = classroom_announcements.classroom_id AND c.teacher_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "classroom_announcements_teacher_delete" ON public.classroom_announcements;
CREATE POLICY "classroom_announcements_teacher_delete"
  ON public.classroom_announcements
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.classrooms c
      WHERE c.id = classroom_announcements.classroom_id AND c.teacher_id = auth.uid()
    )
  );

-- RPC แจ้งเตือนนักเรียนเมื่อครูโพสต์ประกาศ/สื่อการสอนใหม่
CREATE OR REPLACE FUNCTION public.notify_classroom_announcement(p_announcement_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn3$
DECLARE
  v_user_id uuid := auth.uid();
  v_ann record;
  v_found boolean := false;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  FOR v_ann IN
    SELECT a.id, a.title, a.classroom_id, c.teacher_id, c.name AS classroom_name
    FROM public.classroom_announcements a
    JOIN public.classrooms c ON c.id = a.classroom_id
    WHERE a.id = p_announcement_id
    LIMIT 1
  LOOP
    v_found := true;
  END LOOP;

  IF NOT v_found OR v_ann.teacher_id <> v_user_id THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  BEGIN
    INSERT INTO public.notifications (user_id, type, title, body, link, is_read)
    SELECT e.student_id,
           'announcement',
           'ประกาศใหม่ในห้องเรียน',
           COALESCE(v_ann.title, '') || ' · ' || COALESCE(v_ann.classroom_name, ''),
           '/classroom/' || v_ann.classroom_id || '?tab=announcements',
           false
    FROM public.classroom_enrollments e
    JOIN public.profiles p ON p.id = e.student_id
    WHERE e.classroom_id = v_ann.classroom_id
      AND e.status = 'accepted'
      AND COALESCE(p.notifications_enabled, true) = true;
  EXCEPTION
    WHEN check_violation THEN
      BEGIN
        INSERT INTO public.notifications (user_id, type, title, body, link, is_read)
        SELECT e.student_id,
               'new_assignment',
               'ประกาศใหม่ในห้องเรียน',
               COALESCE(v_ann.title, '') || ' · ' || COALESCE(v_ann.classroom_name, ''),
               '/classroom/' || v_ann.classroom_id || '?tab=announcements',
               false
        FROM public.classroom_enrollments e
        JOIN public.profiles p ON p.id = e.student_id
        WHERE e.classroom_id = v_ann.classroom_id
          AND e.status = 'accepted'
          AND COALESCE(p.notifications_enabled, true) = true;
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    WHEN OTHERS THEN
      NULL;
  END;

  RETURN jsonb_build_object('ok', true);
END;
$fn3$;

REVOKE ALL ON FUNCTION public.notify_classroom_announcement(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.notify_classroom_announcement(uuid) TO authenticated;
