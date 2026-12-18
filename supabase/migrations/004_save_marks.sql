-- supabase/migrations/004_save_marks.sql
-- One function that saves homework or test marks ALL-OR-NOTHING:
-- creates (or updates) each homework/test with its total marks, then every student's result.
-- Used by the weekly entry page (typed) and the Excel import (file name given).
-- If any row breaks a rule (marks above the total, a student from another class, not your
-- subject), Postgres throws an error and NOTHING from this call is saved: no half-saved files.
--
-- security invoker: the function runs as the logged-in teacher, so every rule in
-- 003_policies.sql still applies to each insert and update inside it.
-- Run once in Supabase → SQL Editor, after 003_policies.sql.

begin;

create function public.save_marks(
  p_class     uuid,
  p_subject   uuid,
  p_items     jsonb,               -- [{kind, title, given_on, total_marks, results: [{student_id, status, marks}]}]
  p_file_name text default null,   -- set only for an Excel import
  p_rejected  int  default 0       -- rows the import page could not read (listed to the teacher)
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_import     uuid;
  v_source     text := 'typed';
  v_item       jsonb;
  v_assessment uuid;
  v_count      int;
  v_saved      int := 0;
begin
  if not public.teaches_subject(p_class, p_subject) then
    raise exception 'You do not teach this subject in this class' using errcode = '42501';
  end if;

  if p_file_name is not null then
    insert into public.import_file (file_name, rows_saved, rows_rejected)
    values (p_file_name, 0, greatest(p_rejected, 0))
    returning id into v_import;
    v_source := 'excel';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    -- The homework or test, created once with its total marks (or its total and date updated)
    insert into public.assessment (class_id, subject_id, kind, title, given_on, total_marks, source, import_id)
    values (p_class, p_subject, v_item->>'kind', v_item->>'title',
            (v_item->>'given_on')::date, (v_item->>'total_marks')::numeric, v_source, v_import)
    on conflict on constraint one_title_per_subject
      do update set total_marks = excluded.total_marks, given_on = excluded.given_on
    returning id into v_assessment;

    -- Every student's result: not submitted, or marks (the trigger from 002 refuses marks above the total)
    insert into public.assessment_result (assessment_id, student_id, status, marks, source, import_id)
    select v_assessment, (r->>'student_id')::uuid, r->>'status', (r->>'marks')::numeric, v_source, v_import
    from jsonb_array_elements(v_item->'results') as r
    on conflict on constraint one_result_per_student
      do update set status = excluded.status, marks = excluded.marks,
                    source = excluded.source, import_id = excluded.import_id;
    get diagnostics v_count = row_count;
    v_saved := v_saved + v_count;
  end loop;

  if v_import is not null then
    update public.import_file set rows_saved = v_saved where id = v_import;
  end if;

  return jsonb_build_object('saved', v_saved, 'import_id', v_import);
end;
$$;

revoke execute on function public.save_marks(uuid, uuid, jsonb, text, int) from public, anon;
grant execute on function public.save_marks(uuid, uuid, jsonb, text, int) to authenticated;

commit;
