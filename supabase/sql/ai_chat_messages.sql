-- supabase/sql/ai_chat_messages.sql
-- สร้าง/ยืนยันตารางเก็บประวัติแชท AI ติวเตอร์ และ RLS policy ให้นักเรียนอ่าน/ลบแชทของตัวเองได้
-- รันซ้ำได้อย่างปลอดภัยใน Supabase SQL Editor

CREATE TABLE IF NOT EXISTS public.ai_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id uuid NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_chat_messages_room_student_created
  ON public.ai_chat_messages (classroom_id, student_id, created_at DESC);

ALTER TABLE public.ai_chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "students_select_own_ai_chat_messages" ON public.ai_chat_messages;
CREATE POLICY "students_select_own_ai_chat_messages"
  ON public.ai_chat_messages
  FOR SELECT
  TO authenticated
  USING (student_id = auth.uid());

DROP POLICY IF EXISTS "students_delete_own_ai_chat_messages" ON public.ai_chat_messages;
CREATE POLICY "students_delete_own_ai_chat_messages"
  ON public.ai_chat_messages
  FOR DELETE
  TO authenticated
  USING (student_id = auth.uid());
