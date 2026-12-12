-- Run against an empty disposable PostgreSQL database:
-- psql -X -v ON_ERROR_STOP=1 -f tests/sql/submit_assignment.sql <database>
BEGIN;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT current_setting('test.student_id')::uuid $$;
CREATE TABLE assignments (
  id uuid PRIMARY KEY, classroom_id uuid NOT NULL, is_published boolean DEFAULT true, publish_at timestamptz
);
CREATE TABLE classroom_enrollments (classroom_id uuid, student_id uuid, status text);
CREATE TABLE assignment_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), assignment_id uuid REFERENCES assignments,
  student_id uuid NOT NULL, submitted_at timestamptz NOT NULL, score numeric, feedback text,
  UNIQUE (assignment_id, student_id)
);
CREATE TYPE attachment_type AS ENUM ('file', 'link');
CREATE TABLE submission_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), submission_id uuid REFERENCES assignment_submissions ON DELETE CASCADE,
  type attachment_type NOT NULL, url text NOT NULL, label text NOT NULL, created_at timestamptz DEFAULT now(),
  CONSTRAINT simulated_item_write_failure CHECK (label <> 'rejected by database')
);
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT SELECT ON assignments, classroom_enrollments TO authenticated;
GRANT SELECT, INSERT, UPDATE ON assignment_submissions, submission_items TO authenticated;

\ir ../../supabase/sql/submit_assignment.sql

SELECT set_config('test.student_id', '20000000-0000-4000-8000-000000000001', true);
INSERT INTO assignments (id, classroom_id) VALUES
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001');
INSERT INTO classroom_enrollments VALUES ('10000000-0000-4000-8000-000000000001', auth.uid(), 'accepted');
SET LOCAL plpgsql.check_asserts = on;
SET LOCAL ROLE authenticated;
DO $test$
DECLARE
  work_id uuid := '30000000-0000-4000-8000-000000000001';
  legacy_work_id uuid := '30000000-0000-4000-8000-000000000002';
  attachments jsonb := jsonb_build_array(
    jsonb_build_object('type', 'file', 'url', work_id::text || '/' || auth.uid()::text || '/work.pdf', 'label', 'work.pdf'),
    jsonb_build_object('type', 'link', 'url', 'https://example.org/notes', 'label', 'Notes')
  );
  first_result jsonb;
  retry_result jsonb;
  legacy_id uuid;
BEGIN
  BEGIN
    PERFORM public.submit_assignment(work_id, jsonb_set(attachments, '{1,label}', '"rejected by database"'));
    RAISE EXCEPTION 'Expected the second item to fail';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  ASSERT NOT EXISTS (SELECT FROM assignment_submissions), 'Partial submission header survived';
  ASSERT NOT EXISTS (SELECT FROM submission_items), 'Partial attachment survived';

  first_result := public.submit_assignment(work_id, attachments);
  ASSERT first_result->'existing' = 'false';
  ASSERT jsonb_array_length(first_result->'items') = 2;
  retry_result := public.submit_assignment(work_id, attachments);
  ASSERT retry_result->'existing' = 'true';
  ASSERT retry_result->'submission' = first_result->'submission';
  ASSERT retry_result->'items' = first_result->'items';
  ASSERT (SELECT count(*) FROM submission_items) = 2;

  UPDATE assignment_submissions SET score = 9, feedback = 'Reviewed' WHERE assignment_id = work_id;
  retry_result := public.submit_assignment(work_id, jsonb_build_array(attachments->1));
  ASSERT retry_result->'items' = first_result->'items', 'Second client replaced submitted work';
  ASSERT retry_result->'submission'->>'score' = '9', 'Existing grade changed';

  INSERT INTO assignment_submissions (assignment_id, student_id, submitted_at)
    VALUES (legacy_work_id, auth.uid(), now() - interval '1 day') RETURNING id INTO legacy_id;
  retry_result := public.submit_assignment(legacy_work_id, jsonb_build_array(attachments->1));
  ASSERT (retry_result->'submission'->>'id')::uuid = legacy_id;
  ASSERT jsonb_array_length(retry_result->'items') = 1, 'Empty legacy submission was not repaired';
END;
$test$;
ROLLBACK;
