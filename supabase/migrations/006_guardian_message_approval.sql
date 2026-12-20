-- supabase/migrations/006_guardian_message_approval.sql
-- Which Bangla message a teacher approved, for which guardian, and when (Sumiaya's design).
-- A row is a fixed record: the app can add one and read it, but never change or delete it.
-- Nothing is sent: SMS is demo only.
--
-- Run once in Supabase → SQL Editor, after 005_absent_and_days_entered.sql.

begin;

create table public.guardian_message_approval (
  id               uuid primary key default gen_random_uuid(),
  assessment_id    uuid not null references public.risk_assessment (id) on delete cascade,
  student_id       uuid not null references public.student (id) on delete cascade,
  recipient_name   text,
  recipient_phone  text not null check (length(trim(recipient_phone)) > 0),
  -- One Bangla SMS holds at most 70 characters.
  body_bn          text not null check (length(trim(body_bn)) > 0 and char_length(body_bn) <= 70),
  -- deferrable: checked at the end, like entered_by in 001, so seed.sql can still delete the whole demo school
  approved_by      uuid not null default public.current_staff_id()
                   references public.staff (id) deferrable initially deferred,
  approved_at      timestamptz not null default now()
);

create index guardian_message_approval_student on public.guardian_message_approval (student_id, approved_at desc);

alter table public.guardian_message_approval enable row level security;
revoke all on public.guardian_message_approval from anon, authenticated;

create policy "Full overview can read" on public.guardian_message_approval
  for select to authenticated using (public.has_full_access(student_id));

-- Only the Class Teacher or Head Teacher, only for this student's own week,
-- and only to the phone number saved for this student.
create policy "Class Teacher approves" on public.guardian_message_approval
  for insert to authenticated
  with check (
    public.manages_student(student_id)
    and approved_by = public.current_staff_id()
    and public.student_of_risk(assessment_id) = student_id
    and exists (
      select 1 from public.student st
      where st.id = guardian_message_approval.student_id
        and trim(st.guardian_phone) = guardian_message_approval.recipient_phone
    )
  );

-- Who and when fill themselves: the app may not write approved_by or approved_at.
-- No update and no delete, so a saved approval stays as it was.
grant select on public.guardian_message_approval to authenticated;
grant insert (assessment_id, student_id, recipient_name, recipient_phone, body_bn)
  on public.guardian_message_approval to authenticated;

commit;
