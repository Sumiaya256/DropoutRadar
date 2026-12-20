-- supabase/migrations/007_note_reading.sql
-- What a follow-up note says, sorted by the AI and confirmed by the teacher (lib/ai/note.ts).
-- One new column on follow_up. The rules from 003_policies.sql already cover it: only the
-- Class Teacher or Head Teacher can change a follow-up.
--
-- Run once in Supabase → SQL Editor, after 006_guardian_message_approval.sql.

begin;

alter table public.follow_up
  add column note_reading jsonb
  check (note_reading is null or jsonb_typeof(note_reading) = 'object');

commit;
