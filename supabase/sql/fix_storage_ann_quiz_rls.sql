-- ============================================================
-- แก้สิทธิ์เปิดดู/ลบไฟล์แนบประกาศ (ann-*) และรูปภาพใน Quiz (quiz-*) บน bucket: assignment-files
-- สาเหตุที่กดเปิดไฟล์แล้วได้ 400 Bad Request: policy SELECT เดิมของ assignment-files ผูกอยู่กับตาราง assignment_attachments เท่านั้น
-- รันหลัง work_publish_schedule.sql บน bucket assignment-files แบบ private
-- ============================================================

BEGIN;

-- 1) ให้ครูเจ้าของห้อง, นักเรียนในห้อง และแอดมิน ขอ Signed URL เปิดดูไฟล์ ann-* และ quiz-* ได้
DROP POLICY IF EXISTS "assignment_files_select_ann_and_quiz" ON storage.objects;
CREATE POLICY "assignment_files_select_ann_and_quiz"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'assignment-files'
    AND array_length(string_to_array(name, '/'), 1) = 2
    AND (
      split_part(name, '/', 2) LIKE 'ann-%'
      OR split_part(name, '/', 2) LIKE 'quiz-%'
    )
    AND EXISTS (
      SELECT 1
      FROM public.classrooms c
      WHERE c.id::text = split_part(name, '/', 1)
        AND (
          c.teacher_id = auth.uid()
          OR EXISTS (
            SELECT 1
            FROM public.classroom_enrollments e
            WHERE e.classroom_id = c.id
              AND e.student_id = auth.uid()
              AND e.status = 'accepted'
          )
          OR EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.role = 'admin'
          )
        )
    )
  );

-- เฉพาะรูป Quiz: กฎ RESTRICTIVE ใช้ร่วมกับทุก SELECT policy ของ Storage
-- ครูต้องอ่านรูปได้ระหว่างอัปโหลด ก่อนบันทึก quiz_questions
DROP POLICY IF EXISTS "quiz_images_release_to_students" ON storage.objects;
CREATE POLICY "quiz_images_release_to_students" ON storage.objects
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    bucket_id <> 'assignment-files' OR name !~* '^[^/]+/quiz-'
    OR split_part(name, '/', 1) IN (
      SELECT c.id::text FROM public.classrooms c WHERE c.teacher_id = (SELECT auth.uid())
    )
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.role = 'admin')
    OR name IN (
      SELECT media.path
      FROM public.classroom_enrollments e
      JOIN public.quizzes q ON q.classroom_id = e.classroom_id
      JOIN public.quiz_questions qq ON qq.quiz_id = q.id
      -- quizMedia.js stores a trailing [[img:path]] in question/choice text.
      -- to_jsonb also accepts a native choices[] column and legacy {text|label} choices.
      CROSS JOIN LATERAL jsonb_array_elements(
        jsonb_build_array(qq.question) ||
        CASE WHEN jsonb_typeof(to_jsonb(qq.choices)) = 'array' THEN to_jsonb(qq.choices) ELSE '[]'::jsonb END
      ) AS part(content)
      CROSS JOIN LATERAL (
        SELECT substring(
          CASE jsonb_typeof(part.content)
            WHEN 'string' THEN part.content #>> '{}'
            WHEN 'object' THEN coalesce(part.content->>'text', part.content->>'label')
          END FROM '(?:^|\n)\[\[img:[[:blank:]]*([A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.[A-Za-z0-9]+)[[:blank:]]*\]\][[:space:]]*$'
        ) AS path
      ) AS media
      WHERE e.student_id = (SELECT auth.uid()) AND e.status = 'accepted'
        AND q.is_published AND (q.publish_at IS NULL OR q.publish_at <= now())
        AND split_part(media.path, '/', 1) = q.classroom_id::text
    )
  );

DROP POLICY IF EXISTS "quiz_images_require_login" ON storage.objects;
CREATE POLICY "quiz_images_require_login" ON storage.objects
  AS RESTRICTIVE FOR SELECT TO anon
  USING (bucket_id <> 'assignment-files' OR name !~* '^[^/]+/quiz-');

-- 2) ให้ครูเจ้าของห้องลบไฟล์ ann-* และ quiz-* ในห้องของตัวเองได้ (ตอนแก้ไข/ลบประกาศหรือ Quiz)
DROP POLICY IF EXISTS "assignment_files_delete_ann_and_quiz" ON storage.objects;
CREATE POLICY "assignment_files_delete_ann_and_quiz"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'assignment-files'
    AND array_length(string_to_array(name, '/'), 1) = 2
    AND (
      split_part(name, '/', 2) LIKE 'ann-%'
      OR split_part(name, '/', 2) LIKE 'quiz-%'
    )
    AND EXISTS (
      SELECT 1
      FROM public.classrooms c
      WHERE c.id::text = split_part(name, '/', 1)
        AND c.teacher_id = auth.uid()
    )
  );

COMMIT;
