-- supabase/migrations/003_policies.sql
-- Who may see and change what, by role. Logged-out visitors (anon) still get nothing.
--   Head Teacher:    whole school
--   Class Teacher:   own section (absences, fees, all subjects, colours, follow-ups, approvals)
--   Subject Teacher: own subject in own classes only; more only after an approved access request

begin;

-- ===== 1. Helper functions: "who is logged in, and what may they do?" =====
-- security definer: they read the tables directly, so a rule on a table can call them
-- without looping back into itself. search_path = '': every name is written in full.

create function public.current_staff_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.staff s where s.user_id = auth.uid()
$$;

create function public.current_school_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.school_id from public.staff s where s.user_id = auth.uid()
$$;

-- Class Teacher of this class, or Head Teacher of its school
create function public.manages_class(p_class uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.classroom c
    join public.staff me on me.user_id = auth.uid()
    where c.id = p_class
      and (c.class_teacher_id = me.id or (me.is_head_teacher and c.school_id = me.school_id))
  )
$$;

create function public.manages_student(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.manages_class((select st.class_id from public.student st where st.id = p_student))
$$;

-- Teaches this subject in this class
create function public.teaches_subject(p_class uuid, p_subject uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.teaching t
    join public.staff me on me.id = t.staff_id
    where me.user_id = auth.uid() and t.class_id = p_class and t.subject_id = p_subject
  )
$$;

create function public.teaches_assessment(p_assessment uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.assessment a
    where a.id = p_assessment and public.teaches_subject(a.class_id, a.subject_id)
  )
$$;

-- Full overview of a student: manages them, or has an approved access request
create function public.has_full_access(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.manages_student(p_student) or exists (
    select 1 from public.access_request ar
    join public.staff me on me.id = ar.requested_by
    where me.user_id = auth.uid() and ar.student_id = p_student and ar.status = 'approved'
  )
$$;

-- May see the student's name at all: full access, or teaches any subject in their class
create function public.can_see_student(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.has_full_access(p_student) or exists (
    select 1 from public.student st
    join public.teaching t on t.class_id = st.class_id
    join public.staff me   on me.id = t.staff_id
    where st.id = p_student and me.user_id = auth.uid()
  )
$$;

create function public.student_of_risk(p_assessment uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select ra.student_id from public.risk_assessment ra where ra.id = p_assessment
$$;

revoke execute on function
  public.current_staff_id(), public.current_school_id(), public.manages_class(uuid),
  public.manages_student(uuid), public.teaches_subject(uuid, uuid), public.teaches_assessment(uuid),
  public.has_full_access(uuid), public.can_see_student(uuid), public.student_of_risk(uuid)
from public, anon;
grant execute on function
  public.current_staff_id(), public.current_school_id(), public.manages_class(uuid),
  public.manages_student(uuid), public.teaches_subject(uuid, uuid), public.teaches_assessment(uuid),
  public.has_full_access(uuid), public.can_see_student(uuid), public.student_of_risk(uuid)
to authenticated;

-- ===== 2. "Who entered it" fills itself from the login =====
alter table public.weekly_record     alter column entered_by   set default public.current_staff_id();
alter table public.assessment        alter column created_by   set default public.current_staff_id();
alter table public.assessment_result alter column entered_by   set default public.current_staff_id();
alter table public.import_file       alter column uploaded_by  set default public.current_staff_id();
alter table public.risk_assessment   alter column created_by   set default public.current_staff_id();
alter table public.follow_up         alter column staff_id     set default public.current_staff_id();
alter table public.access_request    alter column requested_by set default public.current_staff_id();

-- When a teacher edits a saved row, record who edited it and when.
create function public.stamp_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.current_staff_id() is not null then
    new.entered_by := public.current_staff_id();
  end if;
  new.entered_at := now();
  return new;
end;
$$;

create trigger stamp_edit before update on public.weekly_record
  for each row execute function public.stamp_edit();
create trigger stamp_edit before update on public.assessment_result
  for each row execute function public.stamp_edit();

-- ===== 3. The rules (policies), table by table =====

-- School structure: anyone on the staff of the same school can read it.
create policy "Same school can read" on public.school
  for select to authenticated using (id = public.current_school_id());
create policy "Same school can read" on public.staff
  for select to authenticated using (school_id = public.current_school_id());
create policy "Same school can read" on public.classroom
  for select to authenticated using (school_id = public.current_school_id());
create policy "Same school can read" on public.subject
  for select to authenticated using (school_id = public.current_school_id());
create policy "Same school can read" on public.teaching
  for select to authenticated using (exists (
    select 1 from public.classroom c
    where c.id = teaching.class_id and c.school_id = public.current_school_id()));

-- Students: only teachers connected to the student's class.
create policy "Connected teachers can read" on public.student
  for select to authenticated using (public.can_see_student(id));

-- Absences and fees: full overview only; only the Class Teacher (or Head) saves them.
create policy "Full overview can read" on public.weekly_record
  for select to authenticated using (public.has_full_access(student_id));
create policy "Class Teacher saves" on public.weekly_record
  for insert to authenticated
  with check (public.manages_student(student_id) and entered_by = public.current_staff_id());
create policy "Class Teacher edits" on public.weekly_record
  for update to authenticated using (public.manages_student(student_id))
  with check (public.manages_student(student_id) and entered_by = public.current_staff_id());

-- Import files: the uploader, and the Head Teacher of the same school.
create policy "Uploader or Head can read" on public.import_file
  for select to authenticated using (
    import_file.uploaded_by = public.current_staff_id() or exists (
      select 1 from public.staff s join public.staff me on me.user_id = auth.uid()
      where s.id = import_file.uploaded_by and me.is_head_teacher and s.school_id = me.school_id));
create policy "Uploader saves" on public.import_file
  for insert to authenticated with check (uploaded_by = public.current_staff_id());
create policy "Uploader edits" on public.import_file
  for update to authenticated using (uploaded_by = public.current_staff_id())
  with check (uploaded_by = public.current_staff_id());

-- Homework and tests: anyone in the school sees titles and totals;
-- only the teacher of that subject in that class creates or edits them.
create policy "Same school can read" on public.assessment
  for select to authenticated using (exists (
    select 1 from public.classroom c
    where c.id = assessment.class_id and c.school_id = public.current_school_id()));
create policy "Subject teacher creates" on public.assessment
  for insert to authenticated
  with check (public.teaches_subject(class_id, subject_id) and created_by = public.current_staff_id());
create policy "Subject teacher edits" on public.assessment
  for update to authenticated using (public.teaches_subject(class_id, subject_id))
  with check (public.teaches_subject(class_id, subject_id));

-- Results: own subject, or the full overview. Only the subject's teacher saves them.
create policy "Own subject or full overview can read" on public.assessment_result
  for select to authenticated
  using (public.teaches_assessment(assessment_id) or public.has_full_access(student_id));
create policy "Subject teacher saves" on public.assessment_result
  for insert to authenticated
  with check (public.teaches_assessment(assessment_id) and entered_by = public.current_staff_id());
create policy "Subject teacher edits" on public.assessment_result
  for update to authenticated using (public.teaches_assessment(assessment_id))
  with check (public.teaches_assessment(assessment_id) and entered_by = public.current_staff_id());

-- Colours: full overview only (Subject Teachers see no colours until approved).
create policy "Full overview can read" on public.risk_assessment
  for select to authenticated using (public.has_full_access(student_id));
create policy "Class Teacher saves" on public.risk_assessment
  for insert to authenticated with check (public.manages_student(student_id));
create policy "Class Teacher edits" on public.risk_assessment
  for update to authenticated using (public.manages_student(student_id))
  with check (public.manages_student(student_id));

-- Guardian messages and follow-ups: same as colours.
create policy "Full overview can read" on public.message
  for select to authenticated using (public.has_full_access(public.student_of_risk(assessment_id)));
create policy "Class Teacher saves" on public.message
  for insert to authenticated with check (public.manages_student(public.student_of_risk(assessment_id)));
create policy "Class Teacher edits" on public.message
  for update to authenticated using (public.manages_student(public.student_of_risk(assessment_id)))
  with check (public.manages_student(public.student_of_risk(assessment_id)));

create policy "Full overview can read" on public.follow_up
  for select to authenticated using (public.has_full_access(public.student_of_risk(assessment_id)));
create policy "Class Teacher saves" on public.follow_up
  for insert to authenticated
  with check (public.manages_student(public.student_of_risk(assessment_id)) and staff_id = public.current_staff_id());
create policy "Class Teacher edits" on public.follow_up
  for update to authenticated using (public.manages_student(public.student_of_risk(assessment_id)))
  with check (public.manages_student(public.student_of_risk(assessment_id)));

-- Access requests: a Subject Teacher asks; the Class Teacher (or Head) decides.
create policy "Asker or Class Teacher can read" on public.access_request
  for select to authenticated
  using (requested_by = public.current_staff_id() or public.manages_student(student_id));
create policy "Teacher of the class asks" on public.access_request
  for insert to authenticated
  with check (requested_by = public.current_staff_id() and status = 'pending'
              and decided_by is null and public.can_see_student(student_id));
create policy "Class Teacher decides" on public.access_request
  for update to authenticated using (public.manages_student(student_id))
  with check (public.manages_student(student_id) and decided_by = public.current_staff_id());

-- ===== 4. Open the door for logged-in teachers only (the rules above still apply) =====
grant select on public.school, public.staff, public.classroom, public.subject,
                public.teaching, public.student to authenticated;
grant select, insert, update on public.weekly_record, public.import_file, public.assessment,
                public.assessment_result, public.risk_assessment, public.message,
                public.follow_up, public.access_request to authenticated;
-- No delete from the app yet, and still nothing at all for anon.

commit;