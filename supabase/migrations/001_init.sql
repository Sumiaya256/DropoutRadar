-- supabase/migrations/001_init.sql
-- DropoutRadar database structure: the 13 tables from docs/diagrams.md (ERD).
-- Run once in Supabase → SQL Editor. Everything sits inside one transaction
-- (begin … commit): if any line fails, nothing is saved, so you can fix it
-- and run the whole file again.
-- Who-can-see-what rules (policies) come in 002_policies.sql with the logins (Step 4).

begin;

-- ===== School and people =====

create table public.school (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  district    text,
  plan        text not null default 'school' check (plan in ('school', 'network')),
  created_at  timestamptz not null default now()
);

create table public.staff (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references public.school (id) on delete cascade,
  -- The Supabase login. Empty until Step 4 links the demo accounts.
  user_id          uuid unique references auth.users (id) on delete set null,
  name             text not null,
  is_head_teacher  boolean not null default false,
  phone            text,
  created_at       timestamptz not null default now()
);

create table public.classroom (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.school (id) on delete cascade,
  class_level       int  not null check (class_level between 6 and 10),
  section           text not null,
  class_teacher_id  uuid references public.staff (id) on delete set null,
  created_at        timestamptz not null default now(),
  unique (school_id, class_level, section)
);

create table public.subject (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.school (id) on delete cascade,
  name        text not null,
  created_at  timestamptz not null default now(),
  unique (school_id, name)
);

-- Who teaches which subject in which class. The three columns together are the key.
create table public.teaching (
  staff_id    uuid not null references public.staff (id) on delete cascade,
  class_id    uuid not null references public.classroom (id) on delete cascade,
  subject_id  uuid not null references public.subject (id) on delete cascade,
  primary key (staff_id, class_id, subject_id)
);

create table public.student (
  id               uuid primary key default gen_random_uuid(),
  class_id         uuid not null references public.classroom (id) on delete cascade,
  roll             int  not null check (roll > 0),
  name             text not null,
  guardian_name    text,
  guardian_phone   text,
  repeating_class  boolean not null default false,
  enrolled         boolean not null default true,
  created_at       timestamptz not null default now(),
  unique (class_id, roll)
);

-- ===== Weekly data, each row with provenance (who, how, when) =====

create table public.import_file (
  id             uuid primary key default gen_random_uuid(),
  uploaded_by    uuid not null references public.staff (id) on delete cascade,
  file_name      text not null,
  rows_saved     int  not null default 0 check (rows_saved >= 0),
  rows_rejected  int  not null default 0 check (rows_rejected >= 0),
  uploaded_at    timestamptz not null default now()
);

-- One row per student per week (the week starts on Sunday).
create table public.weekly_record (
  id                    uuid primary key default gen_random_uuid(),
  student_id            uuid not null references public.student (id) on delete cascade,
  week_start            date not null,
  unexplained_absences  int  not null default 0 check (unexplained_absences between 0 and 6),
  excused_absences      int  not null default 0 check (excused_absences between 0 and 6),
  absent_days           text,
  fee_months_due        int  not null default 0 check (fee_months_due between 0 and 12),
  entered_by            uuid not null references public.staff (id) deferrable initially deferred,
  source                text not null default 'typed' check (source in ('typed', 'excel')),
  import_id             uuid references public.import_file (id) on delete cascade,
  entered_at            timestamptz not null default now(),
  unique (student_id, week_start),
  check (unexplained_absences + excused_absences <= 6),
  check ((source = 'excel') = (import_id is not null))
);

-- One row per student per subject per week. Blank test_pct = no test that week.
create table public.subject_record (
  id                  uuid primary key default gen_random_uuid(),
  student_id          uuid not null references public.student (id) on delete cascade,
  subject_id          uuid not null references public.subject (id) on delete cascade,
  week_start          date not null,
  homework_given      int  not null default 0 check (homework_given >= 0),
  homework_submitted  int  not null default 0 check (homework_submitted >= 0),
  homework_score_pct  numeric(5,2) check (homework_score_pct between 0 and 100),
  test_pct            numeric(5,2) check (test_pct between 0 and 100),
  entered_by          uuid not null references public.staff (id) deferrable initially deferred,
  source              text not null default 'typed' check (source in ('typed', 'excel')),
  import_id           uuid references public.import_file (id) on delete cascade,
  entered_at          timestamptz not null default now(),
  unique (student_id, subject_id, week_start),
  check (homework_submitted <= homework_given),
  check ((source = 'excel') = (import_id is not null))
);

-- ===== Results and actions (filled by our code from Step 6 on) =====

create table public.risk_assessment (
  id              uuid primary key default gen_random_uuid(),
  student_id      uuid not null references public.student (id) on delete cascade,
  week_start      date not null,
  points          int  not null check (points between 0 and 4),
  level           text not null check (level in ('green', 'amber', 'red')),
  reasons         jsonb not null default '[]'::jsonb,
  notes           jsonb not null default '[]'::jsonb,
  ai_explanation  text,
  rules_version   text not null default 'v1',
  created_by      uuid references public.staff (id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (student_id, week_start),
  -- The colour must match the points: 0 green, 1 amber, 2+ red.
  check (level = case when points = 0 then 'green' when points = 1 then 'amber' else 'red' end)
);

create table public.message (
  id             uuid primary key default gen_random_uuid(),
  assessment_id  uuid not null references public.risk_assessment (id) on delete cascade,
  channel        text not null check (channel in ('sms', 'voice')),
  body_bn        text not null,
  audio_url      text,
  status         text not null default 'draft' check (status in ('draft', 'sent', 'failed')),
  sent_at        timestamptz,
  created_at     timestamptz not null default now(),
  -- One Bangla SMS holds at most 70 characters.
  check (channel <> 'sms' or char_length(body_bn) <= 70)
);

create table public.follow_up (
  id             uuid primary key default gen_random_uuid(),
  assessment_id  uuid not null references public.risk_assessment (id) on delete cascade,
  staff_id       uuid not null references public.staff (id) on delete cascade,
  step           text not null check (step in ('message_sent', 'guardian_called_back', 'home_visit', 'attendance_check')),
  status         text not null default 'to_do' check (status in ('to_do', 'done')),
  due_date       date not null default (current_date + 7),
  done_at        timestamptz,
  note           text,
  created_at     timestamptz not null default now(),
  check ((status = 'done') = (done_at is not null))
);

create table public.access_request (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.student (id) on delete cascade,
  requested_by  uuid not null references public.staff (id) on delete cascade,
  reason        text,
  status        text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  decided_by    uuid references public.staff (id) on delete set null,
  requested_at  timestamptz not null default now(),
  decided_at    timestamptz,
  check ((status = 'pending') = (decided_at is null))
);

-- A teacher can have only one open (pending) request per student at a time.
create unique index one_open_request_per_teacher
  on public.access_request (student_id, requested_by) where status = 'pending';

-- ===== Lock the door =====
-- Row-level security on for every table: with no policies yet, nobody gets rows
-- through the app. Logged-out visitors (anon) get no rights at all.

alter table public.school          enable row level security;
alter table public.staff           enable row level security;
alter table public.classroom       enable row level security;
alter table public.subject         enable row level security;
alter table public.teaching        enable row level security;
alter table public.student         enable row level security;
alter table public.import_file     enable row level security;
alter table public.weekly_record   enable row level security;
alter table public.subject_record  enable row level security;
alter table public.risk_assessment enable row level security;
alter table public.message         enable row level security;
alter table public.follow_up       enable row level security;
alter table public.access_request  enable row level security;

revoke all on all tables in schema public from anon, authenticated;

commit;