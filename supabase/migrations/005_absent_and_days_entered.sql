-- supabase/migrations/005_absent_and_days_entered.sql
-- Two small changes, decided with the teacher on 18 Dec:
--
-- 1. A result can now be "absent" (code AB): the student was not in school that day.
--    · homework: left out of "handed in" (not the student's fault)
--    · test: left out of the risk rules (the attendance rule already counts that day)
--    "not_submitted" (code NS) stays: homework not handed in, which counts against the student.
--
-- 2. weekly_record remembers WHICH days were entered, so a day nobody entered is no longer
--    mistaken for "present". days_entered = "Su,Mo,Tu-H":
--      Su, Mo = entered   ·   Tu-H = no school that day (holiday)
--    NULL = an older row from the weekly grid, read as "all 5 days entered".
--
-- Run once in Supabase → SQL Editor, after 004_save_marks.sql.

begin;

-- 1. Postgres named the old check itself: <table>_<column>_check
alter table public.assessment_result drop constraint assessment_result_status_check;
alter table public.assessment_result
  add constraint result_status check (status in ('submitted', 'not_submitted', 'absent'));
-- marks_only_when_submitted (from 002) still applies: absent → no marks.

-- 2. Which school days of this week have been entered (and which were holidays)
alter table public.weekly_record add column days_entered text;
alter table public.weekly_record
  add constraint days_entered_format check (
    days_entered is null
    or days_entered ~ '^(Su|Mo|Tu|We|Th)(-H)?(,(Su|Mo|Tu|We|Th)(-H)?)*$'
  );

commit;
