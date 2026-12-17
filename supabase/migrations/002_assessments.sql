-- supabase/migrations/002_assessments.sql
-- Replaces the weekly summary table (subject_record) with real homework and tests:
--   assessment        = one homework or test, created once, with its total marks
--   assessment_result = one student's result: not submitted, or marks out of that total
-- Percentages, hand-in counts and test changes are worked out by DropoutRadar's code, never typed.

begin;

drop table public.subject_record;

-- One homework or test. Total marks are entered once, here.
create table public.assessment (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classroom (id) on delete cascade,
  subject_id   uuid not null references public.subject (id) on delete cascade,
  kind         text not null check (kind in ('homework', 'test')),
  title        text not null,
  given_on     date not null,
  total_marks  numeric(6,2) not null constraint total_marks_above_zero check (total_marks > 0),
  created_by   uuid not null references public.staff (id) deferrable initially deferred,
  source       text not null default 'typed' check (source in ('typed', 'excel')),
  import_id    uuid references public.import_file (id) on delete cascade,
  created_at   timestamptz not null default now(),
  constraint one_title_per_subject unique (class_id, subject_id, kind, title),
  constraint assessment_excel_names_file check ((source = 'excel') = (import_id is not null))
);

-- One student's result. Three possibilities:
--   not_submitted (no marks) · submitted with 0 · submitted with some marks
create table public.assessment_result (
  id             uuid primary key default gen_random_uuid(),
  assessment_id  uuid not null references public.assessment (id) on delete cascade,
  student_id     uuid not null references public.student (id) on delete cascade,
  status         text not null check (status in ('submitted', 'not_submitted')),
  marks          numeric(6,2) constraint marks_not_negative check (marks >= 0),
  entered_by     uuid not null references public.staff (id) deferrable initially deferred,
  source         text not null default 'typed' check (source in ('typed', 'excel')),
  import_id      uuid references public.import_file (id) on delete cascade,
  entered_at     timestamptz not null default now(),
  constraint one_result_per_student unique (assessment_id, student_id),
  constraint marks_only_when_submitted check ((status = 'submitted') = (marks is not null)),
  constraint result_excel_names_file check ((source = 'excel') = (import_id is not null))
);

-- The student page looks results up by student.
create index assessment_result_student on public.assessment_result (student_id);

-- A check can only see its own row, but "marks ≤ total" needs the assessment row.
-- So a trigger (a small function Postgres runs automatically before every save) checks it,
-- and also that the student is in the class the homework or test was given to.
create function public.check_result_fits_assessment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  a record;
begin
  select total_marks, class_id into a from public.assessment where id = new.assessment_id;
  if new.marks > a.total_marks then
    raise exception 'Marks % are more than the total % for this homework or test',
      new.marks, a.total_marks using errcode = '23514';
  end if;
  if not exists (select 1 from public.student s
                 where s.id = new.student_id and s.class_id = a.class_id) then
    raise exception 'This student is not in the class this homework or test was given to'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger result_fits_assessment
  before insert or update on public.assessment_result
  for each row execute function public.check_result_fits_assessment();

-- If a teacher edits the total later, it may not drop below marks already given.
create function public.check_total_still_fits()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.assessment_result r
             where r.assessment_id = new.id and r.marks > new.total_marks) then
    raise exception 'Some students already have more marks than the new total %',
      new.total_marks using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger total_still_fits
  before update of total_marks on public.assessment
  for each row execute function public.check_total_still_fits();

-- Nobody calls these functions directly; Postgres runs them as triggers.
revoke execute on function public.check_result_fits_assessment() from public, anon, authenticated;
revoke execute on function public.check_total_still_fits()       from public, anon, authenticated;

-- Lock the door, like in 001.
alter table public.assessment        enable row level security;
alter table public.assessment_result enable row level security;
revoke all on public.assessment, public.assessment_result from anon, authenticated;

commit;