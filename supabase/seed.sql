-- supabase/seed.sql
-- Invented demo data for DropoutRadar. No real people, schools or phone numbers.
-- Safe to run again: it deletes the demo school first, and everything under it goes too.
-- Run in Supabase → SQL Editor after 001_init.sql and 002_assessments.sql.

begin;

-- 0. Start clean
delete from public.school where name = 'Shapla Model High School';

-- 1. School
insert into public.school (name, district, plan)
values ('Shapla Model High School', 'Gazipur', 'school');

-- 2. Staff (logins are linked in Step 4)
insert into public.staff (school_id, name, is_head_teacher)
select s.id, v.name, v.head
from public.school s,
     (values ('Mahmuda Akter',  true),
             ('Rafiqul Islam',  false),
             ('Nasrin Sultana', false),
             ('Kamrul Hasan',   false),
             ('Farzana Haque',  false)) as v(name, head)
where s.name = 'Shapla Model High School';

-- 3. Class 8 Section A, Class Teacher Rafiqul Islam
insert into public.classroom (school_id, class_level, section, class_teacher_id)
select s.id, 8, 'A', t.id
from public.school s
join public.staff t on t.school_id = s.id and t.name = 'Rafiqul Islam'
where s.name = 'Shapla Model High School';

-- 4. Six subjects
insert into public.subject (school_id, name)
select s.id, v.name
from public.school s,
     (values ('Bangla'), ('English'), ('Mathematics'), ('Science'),
             ('Bangladesh and Global Studies'), ('ICT')) as v(name)
where s.name = 'Shapla Model High School';

-- 5. Who teaches what in 8-A
insert into public.teaching (staff_id, class_id, subject_id)
select t.id, c.id, su.id
from (values ('Rafiqul Islam',  'Bangla'),
             ('Rafiqul Islam',  'Bangladesh and Global Studies'),
             ('Nasrin Sultana', 'English'),
             ('Kamrul Hasan',   'Mathematics'),
             ('Kamrul Hasan',   'ICT'),
             ('Farzana Haque',  'Science')) as v(teacher, subject)
join public.school s     on s.name = 'Shapla Model High School'
join public.staff t      on t.school_id = s.id and t.name = v.teacher
join public.subject su   on su.school_id = s.id and su.name = v.subject
join public.classroom c  on c.school_id = s.id and c.class_level = 8 and c.section = 'A';

-- 6. Twenty students. Phone numbers start with 010, which no Bangladeshi operator uses.
insert into public.student (class_id, roll, name, guardian_name, guardian_phone, repeating_class)
select c.id, v.roll, v.name, v.guardian, '01000-0000' || lpad(v.roll::text, 2, '0'), v.repeating
from (values ( 1, 'Arif Hossain',     'Delwar Hossain',  false),
             ( 2, 'Nabila Rahman',    'Shahana Rahman',  false),
             ( 3, 'Tanvir Ahmed',     'Jamal Ahmed',     false),
             ( 4, 'Mim Akter',        'Rokeya Begum',    false),
             ( 5, 'Sadia Islam',      'Nurul Islam',     false),
             ( 6, 'Rakib Hasan',      'Mosharraf Hasan', false),
             ( 7, 'Jannatul Ferdous', 'Abdul Karim',     true),
             ( 8, 'Imran Kabir',      'Humayun Kabir',   false),
             ( 9, 'Farhan Chowdhury', 'Selina Chowdhury',false),
             (10, 'Tasnim Jahan',     'Monir Uddin',     false),
             (11, 'Shuvo Das',        'Gopal Das',       false),
             (12, 'Riya Malek',       'Abdul Malek',     false),
             (13, 'Rahim Malek',      'Abdul Malek',     false),
             (14, 'Mehedi Hasan',     'Shirin Akter',    false),
             (15, 'Lamia Sultana',    'Kamal Uddin',     false),
             (16, 'Sabbir Rahman',    'Habibur Rahman',  false),
             (17, 'Nusaiba Anjum',    'Ferdousi Begum',  false),
             (18, 'Sajid Mia',        'Rahima Khatun',   false),
             (19, 'Puja Roy',         'Shyamal Roy',     false),
             (20, 'Ayesha Siddika',   'Bashir Ahmed',    true)) as v(roll, name, guardian, repeating)
join public.school s    on s.name = 'Shapla Model High School'
join public.classroom c on c.school_id = s.id and c.class_level = 8 and c.section = 'A';

-- 7. Weekly records: absences and fees, entered by the Class Teacher.
--    w = week number: 0 = 8 Nov ... 5 = 13 Dec (latest). "Last 10 school days" = weeks 4 and 5.
with demo as (
  select st.id as student_id, st.roll, c.class_teacher_id
  from public.student st
  join public.classroom c on c.id = st.class_id
  join public.school s    on s.id = c.school_id
  where s.name = 'Shapla Model High School' and c.class_level = 8 and c.section = 'A'
), weeks as (
  select d::date as week_start, (d::date - date '2026-11-08') / 7 as w
  from generate_series(date '2026-11-08', date '2026-12-13', interval '7 days') as d
), facts as (
  select demo.*, weeks.*,
    case
      when roll = 3  and w >= 4 then 2      -- Tanvir: every Monday, plus Tuesdays lately
      when roll = 3             then 1
      when roll = 14 and w = 4  then 1      -- Mehedi: 3 unexplained in the last 10 days
      when roll = 14 and w = 5  then 2
      when (roll + w) % 9 = 0   then 1      -- everyone else: an occasional single day
      else 0
    end as unexplained,
    case when roll = 16 and w >= 4 then 2 else 0 end as excused   -- Sabbir: 4 days sick leave
  from demo cross join weeks
)
insert into public.weekly_record
  (student_id, week_start, unexplained_absences, excused_absences, absent_days,
   fee_months_due, entered_by, source, entered_at)
select student_id, week_start, unexplained, excused,
  case
    when roll = 3  and w >= 4 then 'Mo,Tu'
    when roll = 3             then 'Mo'
    when roll = 14 and w = 4  then 'We'
    when roll = 14 and w = 5  then 'Su,Mo'
    when roll = 16 and w = 4  then 'Su,Mo'
    when roll = 16 and w = 5  then 'Tu,We'
    when unexplained = 1      then (array['Su','Mo','Tu','We','Th'])[roll % 5 + 1]
  end,
  case                                              -- months of fees due
    when roll = 3          then (case when w >= 4 then 3 when w >= 2 then 2 else 1 end)
    when roll in (12, 13)  then (case when w >= 4 then 2 else 1 end)   -- the Malek siblings
    when roll = 14         then (case when w >= 4 then 3 else 2 end)
    when roll % 7 = 0      then 1
    else 0
  end,
  class_teacher_id, 'typed',
  ((week_start + 4)::timestamp + time '15:00') at time zone 'Asia/Dhaka'   -- Thursday 3 PM, Dhaka
from facts;

-- 8. One Excel import: Farzana uploaded the Science CT 3 marks from a file.
insert into public.import_file (uploaded_by, file_name, rows_saved, rows_rejected, uploaded_at)
select t.id, 'class8A_science_CT3_2026-12-17.xlsx', 20, 0, timestamptz '2026-12-17 14:00+06'
from public.staff t
join public.school s on s.id = t.school_id
where s.name = 'Shapla Model High School' and t.name = 'Farzana Haque';

-- 9. Homework and tests, each created ONCE with its total marks.
--    Homework: 3 a week per subject (Sunday, Monday, Tuesday) = HW 1 ... HW 18.
--    Class tests: on the Thursday of the 2nd, 4th and 6th week = CT 1, CT 2, CT 3.
--    Totals per subject: homework out of 10 (Mathematics 20, ICT 5); tests out of 50 (ICT 25).
with subj as (
  select su.id as subject_id, su.name as subject, te.staff_id, te.class_id, v.hw_total, v.test_total
  from public.subject su
  join public.school s    on s.id = su.school_id
  join public.teaching te on te.subject_id = su.id
  join (values ('Bangla', 10, 50), ('English', 10, 50), ('Mathematics', 20, 50),
               ('Science', 10, 50), ('Bangladesh and Global Studies', 10, 50), ('ICT', 5, 25))
       as v(name, hw_total, test_total) on v.name = su.name
  where s.name = 'Shapla Model High School'
), weeks as (
  select d::date as week_start, (d::date - date '2026-11-08') / 7 as w
  from generate_series(date '2026-11-08', date '2026-12-13', interval '7 days') as d
), imp as (
  select id from public.import_file where file_name = 'class8A_science_CT3_2026-12-17.xlsx'
)
insert into public.assessment
  (class_id, subject_id, kind, title, given_on, total_marks, created_by, source, import_id, created_at)
select class_id, subject_id, 'homework', 'HW ' || (w * 3 + n), week_start + (n - 1), hw_total,
       staff_id, 'typed', null,
       ((week_start + (n - 1))::timestamp + time '08:00') at time zone 'Asia/Dhaka'
from subj cross join weeks cross join generate_series(1, 3) as n
union all
select class_id, subject_id, 'test', 'CT ' || (w + 1) / 2, week_start + 4, test_total,
       staff_id,
       case when subject = 'Science' and w = 5 then 'excel' else 'typed' end,
       case when subject = 'Science' and w = 5 then (select id from imp) end,
       case when subject = 'Science' and w = 5 then timestamptz '2026-12-17 14:00+06'
            else ((week_start + 4)::timestamp + time '08:00') at time zone 'Asia/Dhaka' end
from subj cross join weeks
where w in (1, 3, 5);

-- 10. Results: one row per student per homework or test, entered by the subject's teacher.
with levels (roll, level) as (
  -- Each student's usual score in %
  values (1, 62), (2, 69), (3, 76), (4, 83), (5, 60), (6, 67), (7, 74), (8, 81), (9, 58), (10, 65),
         (11, 72), (12, 79), (13, 56), (14, 63), (15, 70), (16, 77), (17, 84), (18, 61), (19, 68), (20, 75)
), offsets (subject, offset_pct) as (
  -- Some subjects go a little better or worse for everyone
  values ('Bangla', 2), ('English', 0), ('Mathematics', -2), ('Science', 1),
         ('Bangladesh and Global Studies', 3), ('ICT', -1)
), missed (roll, subject, title) as (
  -- The register: who did NOT hand in which homework (ordinary students, once each)
  values (1, 'English', 'HW 8'),       (2, 'Mathematics', 'HW 4'),   (3, 'Mathematics', 'HW 14'),
         (4, 'Bangla', 'HW 1'),        (4, 'Science', 'HW 15'),      (6, 'ICT', 'HW 11'),
         (7, 'Science', 'HW 10'),      (8, 'Bangla', 'HW 16'),       (10, 'ICT', 'HW 4'),
         (11, 'English', 'HW 3'),      (12, 'Science', 'HW 5'),      (13, 'Mathematics', 'HW 13'),
         (14, 'English', 'HW 17'),     (15, 'Bangladesh and Global Studies', 'HW 7'),
         (16, 'ICT', 'HW 14'),         (17, 'English', 'HW 12'),     (18, 'Bangla', 'HW 9'),
         (19, 'Science', 'HW 1'),      (20, 'Bangla', 'HW 11')
), demo as (
  select st.id as student_id, st.roll, st.class_id
  from public.student st
  join public.classroom c on c.id = st.class_id
  join public.school s    on s.id = c.school_id
  where s.name = 'Shapla Model High School' and c.class_level = 8 and c.section = 'A'
), a as (
  select a.id, a.class_id, a.kind, a.title, a.given_on, a.total_marks, a.source, a.import_id,
         su.name as subject, te.staff_id
  from public.assessment a
  join public.subject su  on su.id = a.subject_id
  join public.teaching te on te.subject_id = a.subject_id and te.class_id = a.class_id
), plan as (
  select demo.student_id, demo.roll, a.*,
    case
      when a.kind = 'homework' and exists (select 1 from missed m
           where m.roll = demo.roll and m.subject = a.subject and m.title = a.title) then false
      -- Farhan: from 22 Nov he hands in only the Sunday homework, and only in the weeks of 29 Nov and 13 Dec
      when a.kind = 'homework' and demo.roll = 9 and a.given_on >= date '2026-11-22'
           and a.given_on not in (date '2026-11-29', date '2026-12-13') then false
      else true
    end as submitted,
    case                                   -- the % this student scores on it
      when a.kind = 'homework' and demo.roll = 5 then 93          -- Sadia: excellent homework ...
      when a.kind = 'homework' and demo.roll = 9 then 62
      when a.kind = 'homework' then least(100, l.level + 5 + o.offset_pct)
      when demo.roll = 5 then 41 + o.offset_pct                    -- ... but tests around 41
      when demo.roll = 9 then 86 + o.offset_pct                    -- Farhan: high tests
      when demo.roll = 7  and a.title = 'CT 3' then 53 + o.offset_pct   -- Jannatul: fell
      when demo.roll = 7  then 75 + o.offset_pct
      when demo.roll = 10 and a.title = 'CT 3' then 58 + o.offset_pct   -- Tasnim: fell
      when demo.roll = 10 then 70 + o.offset_pct
      when demo.roll = 18 and a.subject in ('Mathematics', 'English') then 28   -- Sajid: fails 2
      when demo.roll = 18 then 50 + o.offset_pct
      else l.level + o.offset_pct
    end as target_pct
  from demo
  join levels l  on l.roll = demo.roll
  join a         on a.class_id = demo.class_id
  join offsets o on o.subject = a.subject
)
insert into public.assessment_result
  (assessment_id, student_id, status, marks, entered_by, source, import_id, entered_at)
select id, student_id,
  case when submitted then 'submitted' else 'not_submitted' end,
  case when submitted then round(total_marks * target_pct / 100) end,   -- whole marks, e.g. 7 of 10
  staff_id, source, import_id,
  case when source = 'excel' then timestamptz '2026-12-17 14:00+06'
       else ((given_on - extract(dow from given_on)::int + 4)::timestamp + time '14:00')
            at time zone 'Asia/Dhaka' end                                -- Thursday 2 PM, Dhaka
from plan;

-- 11. Link the demo logins (created in Supabase → Authentication). Does nothing if they don't exist yet.
update public.staff s set user_id = u.id
from auth.users u,
     (values ('Mahmuda Akter',  'head.teacher@shapla.test'),
             ('Rafiqul Islam',  'class.teacher@shapla.test'),
             ('Nasrin Sultana', 'english.teacher@shapla.test')) as v(name, email)
where s.name = v.name and u.email = v.email
  and s.school_id = (select id from public.school where name = 'Shapla Model High School');

commit;