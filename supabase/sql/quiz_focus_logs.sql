-- ============================================================
-- ระบบตรวจจับการสลับแท็บ/หน้าต่างระหว่างทำแบบทดสอบ (Quiz Focus Logs)
-- วิธีใช้: กด Ctrl+A คัดลอกทั้งหมดไปวางใน Supabase Dashboard -> SQL Editor -> Run
-- ============================================================

-- 1) ตารางเก็บประวัติการออกจากหน้าข้อสอบของนักเรียนแต่ละคนต่อ 1 แบบทดสอบ
CREATE TABLE IF NOT EXISTS public.quiz_focus_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  leave_count integer NOT NULL DEFAULT 0,
  total_away_sec integer NOT NULL DEFAULT 0,
  events jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_left_at timestamptz,
  last_notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quiz_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_quiz_focus_logs_quiz_id
  ON public.quiz_focus_logs (quiz_id);

-- 2) เปิด RLS: อ่านได้เฉพาะครูเจ้าของห้อง และนักเรียนดูของตัวเองได้ (เขียน/ลบตรงๆ ไม่ได้ ต้องผ่าน RPC)
ALTER TABLE public.quiz_focus_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quiz_focus_logs_teacher_select" ON public.quiz_focus_logs;
CREATE POLICY "quiz_focus_logs_teacher_select"
  ON public.quiz_focus_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      JOIN public.classrooms c ON c.id = q.classroom_id
      WHERE q.id = quiz_focus_logs.quiz_id
        AND c.teacher_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "quiz_focus_logs_student_select" ON public.quiz_focus_logs;
CREATE POLICY "quiz_focus_logs_student_select"
  ON public.quiz_focus_logs
  FOR SELECT
  TO authenticated
  USING (student_id = auth.uid());

-- 3) ฟังก์ชัน RPC บันทึกเหตุการณ์สลับแท็บ/หน้าต่าง + ส่งแจ้งเตือนเข้ากระดิ่งครูแบบ Realtime
CREATE OR REPLACE FUNCTION public.log_quiz_focus_event(
  p_quiz_id uuid,
  p_action text DEFAULT 'leave',
  p_reason text DEFAULT 'tab_switch',
  p_duration_sec integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user_id uuid := auth.uid();
  v_quiz record;
  v_quiz_found boolean := false;
  v_enrolled boolean := false;
  v_submitted boolean := false;
  v_reason text;
  v_dur integer;
  v_row record;
  v_row_found boolean := false;
  v_prev_notified_at timestamptz;
  v_should_notify boolean := false;
  v_notified boolean := false;
  v_teacher_notif boolean := true;
  v_student_name text;
  v_notif_title text;
  v_notif_body text;
  v_notif_link text;
  v_events jsonb;
  v_last_idx integer;
  v_last_event jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('logged', false, 'reason', 'unauthorized');
  END IF;

  FOR v_quiz IN
    SELECT q.id, q.title, q.due_date, q.classroom_id, c.teacher_id
    FROM public.quizzes q
    JOIN public.classrooms c ON c.id = q.classroom_id
    WHERE q.id = p_quiz_id
    LIMIT 1
  LOOP
    v_quiz_found := true;
  END LOOP;

  IF NOT v_quiz_found THEN
    RETURN jsonb_build_object('logged', false, 'reason', 'not_found');
  END IF;

  -- ไม่บันทึกและไม่แจ้งเตือนเมื่อข้อสอบหมดเวลาส่งแล้ว
  IF v_quiz.due_date IS NOT NULL AND now() > v_quiz.due_date THEN
    RETURN jsonb_build_object('logged', false, 'reason', 'expired');
  END IF;

  -- ตรวจว่าเป็นนักเรียนที่อยู่ในห้องเรียนนี้จริง
  v_enrolled := EXISTS (
    SELECT 1
    FROM public.classroom_enrollments
    WHERE classroom_id = v_quiz.classroom_id
      AND student_id = v_user_id
      AND status = 'accepted'
  );

  IF NOT v_enrolled THEN
    RETURN jsonb_build_object('logged', false, 'reason', 'not_enrolled');
  END IF;

  -- ถ้าส่งข้อสอบไปแล้ว ไม่บันทึกและไม่แจ้งเตือน
  v_submitted := EXISTS (
    SELECT 1
    FROM public.quiz_submissions
    WHERE quiz_id = p_quiz_id
      AND student_id = v_user_id
  );

  IF v_submitted THEN
    RETURN jsonb_build_object('logged', false, 'reason', 'already_submitted');
  END IF;

  -- โหมดอัปเดตระยะเวลาตอนนักเรียนกลับมาหน้าข้อสอบ
  IF p_action = 'return' THEN
    v_dur := LEAST(GREATEST(COALESCE(p_duration_sec, 1), 1), 3600);

    FOR v_row IN
      SELECT id, leave_count, total_away_sec, events
      FROM public.quiz_focus_logs
      WHERE quiz_id = p_quiz_id AND student_id = v_user_id
      FOR UPDATE
    LOOP
      v_row_found := true;
    END LOOP;

    IF NOT v_row_found THEN
      RETURN jsonb_build_object('logged', false, 'reason', 'no_active_leave');
    END IF;

    v_events := COALESCE(v_row.events, '[]'::jsonb);
    v_last_idx := jsonb_array_length(v_events) - 1;
    IF v_last_idx >= 0 THEN
      v_last_event := (v_events -> v_last_idx) || jsonb_build_object('duration_sec', v_dur);
      v_events := jsonb_set(v_events, ARRAY[v_last_idx::text], v_last_event, false);
    END IF;

    UPDATE public.quiz_focus_logs
    SET total_away_sec = v_row.total_away_sec + v_dur,
        events = v_events,
        updated_at = now()
    WHERE id = v_row.id;

    RETURN jsonb_build_object(
      'logged', true,
      'leave_count', v_row.leave_count,
      'total_away_sec', v_row.total_away_sec + v_dur
    );
  END IF;

  -- โหมดบันทึกการออกจากหน้าข้อสอบ (leave)
  v_reason := CASE WHEN p_reason = 'window_blur' THEN 'window_blur' ELSE 'tab_switch' END;

  v_prev_notified_at := (
    SELECT last_notified_at
    FROM public.quiz_focus_logs
    WHERE quiz_id = p_quiz_id AND student_id = v_user_id
  );

  INSERT INTO public.quiz_focus_logs (
    quiz_id, student_id, leave_count, total_away_sec, events, last_left_at, updated_at
  )
  VALUES (
    p_quiz_id,
    v_user_id,
    1,
    0,
    jsonb_build_array(jsonb_build_object('at', now(), 'reason', v_reason, 'duration_sec', NULL)),
    now(),
    now()
  )
  ON CONFLICT (quiz_id, student_id) DO UPDATE
  SET leave_count = public.quiz_focus_logs.leave_count + 1,
      events = (
        SELECT COALESCE(jsonb_agg(elem ORDER BY ord ASC), '[]'::jsonb)
        FROM (
          SELECT elem, ord
          FROM jsonb_array_elements(
            COALESCE(public.quiz_focus_logs.events, '[]'::jsonb) ||
            jsonb_build_array(jsonb_build_object('at', now(), 'reason', v_reason, 'duration_sec', NULL))
          ) WITH ORDINALITY AS t(elem, ord)
          ORDER BY ord DESC
          LIMIT 50
        ) sub
      ),
      last_left_at = now(),
      updated_at = now();

  FOR v_row IN
    SELECT id, leave_count, total_away_sec
    FROM public.quiz_focus_logs
    WHERE quiz_id = p_quiz_id AND student_id = v_user_id
    LIMIT 1
  LOOP
    v_row_found := true;
  END LOOP;

  -- ส่งแจ้งเตือนเข้ากระดิ่งครู: ครั้งแรกทันที + ครั้งที่ 3, 5, 10 หรือเว้นอย่างน้อย 60 วินาที
  v_should_notify :=
    v_row.leave_count IN (1, 3, 5, 10)
    OR v_prev_notified_at IS NULL
    OR (now() - v_prev_notified_at) >= interval '60 seconds';

  IF v_should_notify AND v_quiz.teacher_id IS NOT NULL THEN
    v_teacher_notif := COALESCE(
      (SELECT notifications_enabled FROM public.profiles WHERE id = v_quiz.teacher_id),
      true
    );

    IF v_teacher_notif THEN
      v_student_name := COALESCE(
        NULLIF(
          (SELECT TRIM(
            COALESCE(regexp_replace(COALESCE(name, ''), '^(นางสาว|นาย|นาง)([^\s])', '\1 \2'), '') ||
            CASE WHEN COALESCE(lastname, '') <> '' THEN ' ' || lastname ELSE '' END
          ) FROM public.profiles WHERE id = v_user_id),
          ''
        ),
        'นักเรียน'
      );

      v_notif_title := v_student_name || ' สลับออกจากหน้าข้อสอบ';
      v_notif_body := 'แบบทดสอบ "' || COALESCE(v_quiz.title, 'แบบทดสอบ') || '" (ครั้งที่ ' || v_row.leave_count || ')';
      v_notif_link := '/classroom/' || v_quiz.classroom_id || '/quiz/' || v_quiz.id || '/submissions';

      BEGIN
        INSERT INTO public.notifications (user_id, type, title, body, link, is_read)
        VALUES (v_quiz.teacher_id, 'quiz_focus_alert', v_notif_title, v_notif_body, v_notif_link, false);
        v_notified := true;
      EXCEPTION
        WHEN check_violation THEN
          BEGIN
            INSERT INTO public.notifications (user_id, type, title, body, link, is_read)
            VALUES (v_quiz.teacher_id, 'new_submission', v_notif_title, v_notif_body, v_notif_link, false);
            v_notified := true;
          EXCEPTION WHEN OTHERS THEN
            v_notified := false;
          END;
        WHEN OTHERS THEN
          v_notified := false;
      END;

      IF v_notified THEN
        UPDATE public.quiz_focus_logs
        SET last_notified_at = now()
        WHERE id = v_row.id;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'logged', true,
    'leave_count', v_row.leave_count,
    'total_away_sec', v_row.total_away_sec,
    'notified', v_notified
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.log_quiz_focus_event(uuid, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_quiz_focus_event(uuid, text, text, integer) TO authenticated;

-- 4) เปิด Realtime ให้ตาราง quiz_focus_logs เพื่อให้หน้าครูอัปเดตสดทันทีที่นักเรียนสลับแท็บ
DO $rt$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.quiz_focus_logs;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $rt$;
