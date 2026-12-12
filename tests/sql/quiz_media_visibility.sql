-- Run against an empty disposable PostgreSQL database:
-- psql -X -v ON_ERROR_STOP=1 -f tests/sql/quiz_media_visibility.sql <database>
CREATE ROLE authenticated;
CREATE ROLE anon;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT current_setting('test.actor', true) $$;
CREATE TABLE classrooms (id text PRIMARY KEY, teacher_id text);
CREATE TABLE classroom_enrollments (classroom_id text, student_id text, status text);
CREATE TABLE profiles (id text PRIMARY KEY, role text);
CREATE TABLE quizzes (id text PRIMARY KEY, classroom_id text, is_published boolean, publish_at timestamptz);
CREATE TABLE quiz_questions (quiz_id text, question text, choices jsonb, correct_answer text);
CREATE TABLE storage.objects (bucket_id text, name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA auth, storage TO authenticated, anon;
GRANT SELECT, DELETE ON storage.objects TO authenticated;
GRANT SELECT ON storage.objects TO anon;
GRANT SELECT ON classrooms, classroom_enrollments, profiles, quizzes TO authenticated;
GRANT SELECT (quiz_id, question, choices) ON quiz_questions TO authenticated;

-- A permissive rule from a prior installation must still be narrowed for quiz media.
CREATE POLICY legacy_quiz_read ON storage.objects FOR SELECT TO authenticated, anon
  USING (name LIKE '%/quiz-%');

INSERT INTO classrooms VALUES ('room', 'teacher'), ('other', 'other-teacher');
INSERT INTO classroom_enrollments VALUES
  ('room', 'student', 'accepted'), ('other', 'student', 'accepted'), ('room', 'pending', 'pending');
INSERT INTO profiles VALUES ('admin', 'admin');
INSERT INTO quizzes VALUES
  ('open', 'room', true, null), ('draft', 'room', false, null),
  ('scheduled', 'room', true, now() + interval '1 day'), ('other-quiz', 'other', true, null);
INSERT INTO quiz_questions (quiz_id, question, choices) VALUES
  ('open', E'Question\n[[img:room/quiz-question.png]]', jsonb_build_array(
    '[[img:room/quiz-choice.jpg]]'::text,
    jsonb_build_object('label', E'Legacy choice\r\n[[img: room/quiz-legacy.png ]]'),
    '[[img:room/quiz-unused.png]] plus additional text'::text
  )),
  ('draft', '[[img:room/quiz-draft.png]]', null),
  ('scheduled', '[[img:room/quiz-scheduled.png]]', null),
  ('other-quiz', '[[img:room/quiz-wrong-room.png]]', null);
INSERT INTO storage.objects SELECT 'assignment-files', 'room/' || filename FROM unnest(ARRAY[
  'quiz-question.png', 'quiz-choice.jpg', 'quiz-legacy.png', 'quiz-unused.png', 'quiz-draft.png',
  'quiz-scheduled.png', 'quiz-wrong-room.png', 'quiz-uploading.png', 'ann-lesson.pdf'
]) AS filename;
INSERT INTO storage.objects VALUES ('unrelated', 'room/quiz-example.png');

\ir ../../supabase/sql/fix_storage_ann_quiz_rls.sql

BEGIN;
SET LOCAL plpgsql.check_asserts = on;
SET LOCAL ROLE authenticated;
SELECT set_config('test.actor', 'student', true);
DO $$
BEGIN
  ASSERT (SELECT array_agg(name ORDER BY name) FROM storage.objects WHERE bucket_id = 'assignment-files') =
    ARRAY['room/ann-lesson.pdf', 'room/quiz-choice.jpg', 'room/quiz-legacy.png', 'room/quiz-question.png'];
  ASSERT EXISTS (SELECT FROM storage.objects WHERE bucket_id = 'unrelated');
END $$;
RESET ROLE;
UPDATE quizzes SET publish_at = now() - interval '1 second' WHERE id = 'scheduled';
SET LOCAL ROLE authenticated;
DO $$ BEGIN ASSERT EXISTS (SELECT FROM storage.objects WHERE name = 'room/quiz-scheduled.png'); END $$;
RESET ROLE;
UPDATE quizzes SET is_published = false WHERE id = 'scheduled';
SET LOCAL ROLE authenticated;
DO $$ BEGIN ASSERT NOT EXISTS (SELECT FROM storage.objects WHERE name = 'room/quiz-scheduled.png'); END $$;

SELECT set_config('test.actor', 'pending', true);
DO $$ BEGIN ASSERT NOT EXISTS (SELECT FROM storage.objects WHERE bucket_id = 'assignment-files'); END $$;
SELECT set_config('test.actor', 'teacher', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM storage.objects WHERE bucket_id = 'assignment-files') = 9; END $$;
SELECT set_config('test.actor', 'other-teacher', true);
DO $$ BEGIN ASSERT NOT EXISTS (SELECT FROM storage.objects WHERE bucket_id = 'assignment-files'); END $$;
SELECT set_config('test.actor', 'admin', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM storage.objects WHERE bucket_id = 'assignment-files') = 9; END $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
  ASSERT NOT EXISTS (SELECT FROM storage.objects WHERE bucket_id = 'assignment-files');
  ASSERT EXISTS (SELECT FROM storage.objects WHERE bucket_id = 'unrelated');
END $$;
ROLLBACK;
