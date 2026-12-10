-- ============================================================
-- แก้สิทธิ์เปิดดู/ลบไฟล์แนบประกาศ (ann-*) และรูปภาพใน Quiz (quiz-*) บน bucket: assignment-files
-- สาเหตุที่กดเปิดไฟล์แล้วได้ 400 Bad Request: policy SELECT เดิมของ assignment-files ผูกอยู่กับตาราง assignment_attachments เท่านั้น
-- วิธีใช้: กด Ctrl+A คัดลอกทั้งหมดไปวางใน Supabase Dashboard -> SQL Editor -> Run
-- ============================================================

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
