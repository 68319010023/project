-- Run before deploying the student assignment submission form.
CREATE OR REPLACE FUNCTION public.submit_assignment(p_assignment_id uuid, p_items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_student_id uuid := auth.uid();
  v_submission public.assignment_submissions%ROWTYPE;
  v_existing boolean := false;
  v_items jsonb;
BEGIN
  IF v_student_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.assignments a
    JOIN public.classroom_enrollments e ON e.classroom_id = a.classroom_id
    WHERE a.id = p_assignment_id AND e.student_id = v_student_id AND e.status = 'accepted'
  ) THEN
    RAISE EXCEPTION 'ไม่มีสิทธิ์ส่งการบ้านนี้' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'รายการแนบไม่ถูกต้อง' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 10 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_items) AS input(item)
    WHERE coalesce(item->>'type', '') NOT IN ('file', 'link')
      OR jsonb_typeof(item->'label') IS DISTINCT FROM 'string' OR btrim(item->>'label') = ''
      OR jsonb_typeof(item->'url') IS DISTINCT FROM 'string'
      OR (item->>'type' = 'link' AND item->>'url' !~* '^https?://[^[:space:]]+')
      OR (item->>'type' = 'file' AND (
        split_part(item->>'url', '/', 1) <> p_assignment_id::text
        OR split_part(item->>'url', '/', 2) <> v_student_id::text
        OR cardinality(string_to_array(item->>'url', '/')) <> 3
        OR split_part(item->>'url', '/', 3) IN ('', '.', '..')
      ))
  ) THEN
    RAISE EXCEPTION 'รายการไฟล์หรือลิงก์ส่งงานไม่ถูกต้อง' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.assignment_submissions (assignment_id, student_id, submitted_at)
  VALUES (p_assignment_id, v_student_id, now())
  ON CONFLICT (assignment_id, student_id) DO NOTHING
  RETURNING * INTO v_submission;

  IF NOT FOUND THEN
    -- Older clients could leave an empty, ungraded header. Serialize repairs
    -- of that row, then recheck its items after obtaining the lock.
    SELECT s.* INTO v_submission FROM public.assignment_submissions s
    WHERE s.assignment_id = p_assignment_id AND s.student_id = v_student_id
      AND s.score IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.submission_items i WHERE i.submission_id = s.id)
    FOR UPDATE;

    IF FOUND AND NOT EXISTS (
      SELECT 1 FROM public.submission_items i WHERE i.submission_id = v_submission.id
    ) THEN
      UPDATE public.assignment_submissions SET submitted_at = now()
      WHERE id = v_submission.id RETURNING * INTO STRICT v_submission;
    ELSE
      SELECT s.* INTO STRICT v_submission FROM public.assignment_submissions s
      WHERE s.assignment_id = p_assignment_id AND s.student_id = v_student_id;
      v_existing := true;
    END IF;
  END IF;

  IF NOT v_existing THEN
    INSERT INTO public.submission_items (submission_id, type, url, label)
    SELECT v_submission.id, i.type, i.url, i.label
    FROM jsonb_populate_recordset(NULL::public.submission_items, p_items) AS i;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'type', i.type, 'url', i.url, 'label', i.label, 'created_at', i.created_at
  ) ORDER BY i.created_at, i.id), '[]'::jsonb) INTO v_items
  FROM public.submission_items i WHERE i.submission_id = v_submission.id;

  RETURN jsonb_build_object(
    'submission', jsonb_build_object('id', v_submission.id, 'submitted_at', v_submission.submitted_at,
                                      'score', v_submission.score, 'feedback', v_submission.feedback),
    'items', v_items, 'existing', v_existing
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_assignment(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_assignment(uuid, jsonb) TO authenticated;
