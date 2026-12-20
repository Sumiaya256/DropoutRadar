// lib/db.ts
// Reading and saving through Supabase. Row-level security (003_policies.sql) decides what
// each teacher gets back, so these functions never filter by role themselves.

import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import type { AssessmentRow, ClassRows, ResultRow, StudentRow, SubjectRow, WeeklyRow } from "./rows";
import type { Me } from "./roles";
import { classLabel } from "./roles";
import { scoreClass, latestWeek } from "./risk/from-records";

export type ClassInfo = {
  id: string;
  label: string; // "8-A"
  level: number;
  section: string;
  classTeacherId: string | null;
  managed: boolean; // Class Teacher of it, or Head Teacher
  mySubjects: SubjectRow[]; // subjects I teach in it
};

export type StaffName = { id: string; name: string };

// Supabase sends at most 1,000 rows per request, so bigger tables are read page by page.
const PAGE = 1000;
async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    all.push(...(data ?? []));
    if (!data || data.length < PAGE) return all;
  }
}

// Marks are the biggest table: asking for 5 students at a time, all at once, is faster than
// one long list read page after page.
function groupsOf<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

// The classes this teacher works with, and what they may do in each
export async function myClasses(me: Me): Promise<ClassInfo[]> {
  type Row = { id: string; class_level: number; section: string; class_teacher_id: string | null };
  const [classes, teaching] = await Promise.all([
    supabase.from("classroom").select("id, class_level, section, class_teacher_id").order("class_level").order("section"),
    supabase.from("teaching").select("class_id, subject:subject(id, name)").eq("staff_id", me.staffId),
  ]);
  const rows = check(classes) as Row[];
  const teach = (check(teaching) ?? []) as unknown as { class_id: string; subject: SubjectRow | null }[];

  return rows
    .map((c) => {
      const managed = me.role === "head" || c.class_teacher_id === me.staffId;
      const mySubjects = teach
        .filter((t) => t.class_id === c.id && t.subject)
        .map((t) => t.subject!)
        .sort((a, b) => a.name.localeCompare(b.name));
      return {
        id: c.id,
        label: classLabel(c.class_level, c.section),
        level: c.class_level,
        section: c.section,
        classTeacherId: c.class_teacher_id,
        managed,
        mySubjects,
      };
    })
    .filter((c) => c.managed || c.mySubjects.length > 0);
}

export async function loadStaffNames(): Promise<Map<string, string>> {
  const rows = check(await supabase.from("staff").select("id, name")) as StaffName[];
  return new Map(rows.map((r) => [r.id, r.name]));
}

// Excel file names this teacher may see (their own uploads; the Head Teacher sees all)
export async function loadImportNames(): Promise<Map<string, string>> {
  const rows = check(await supabase.from("import_file").select("id, file_name")) as { id: string; file_name: string }[];
  return new Map(rows.map((r) => [r.id, r.file_name]));
}

// Everything about one class: students, weekly records, homework and tests, results.
// The AI route passes its own connection (db, with the teacher's login) and one student only.
export async function loadClassRows(classId: string, db: SupabaseClient = supabase, onlyStudent?: string): Promise<ClassRows> {
  let query = db
    .from("student")
    .select("id, class_id, roll, name, guardian_name, guardian_phone, repeating_class")
    .eq("class_id", classId)
    .eq("enrolled", true);
  if (onlyStudent) query = query.eq("id", onlyStudent);
  const students = check(await query.order("roll")) as StudentRow[];
  const ids = students.map((s) => s.id);

  const [weekly, assessments, results, subjects] = await Promise.all([
    fetchAll<WeeklyRow>((a, b) =>
      db
        .from("weekly_record")
        .select("id, student_id, week_start, unexplained_absences, excused_absences, absent_days, fee_months_due, days_entered, entered_by, source, import_id, entered_at")
        .in("student_id", ids)
        .order("id")
        .range(a, b),
    ),
    fetchAll<AssessmentRow>((a, b) =>
      db
        .from("assessment")
        .select("id, class_id, subject_id, kind, title, given_on, total_marks, created_by, source, import_id, created_at")
        .eq("class_id", classId)
        .order("id")
        .range(a, b),
    ),
    Promise.all(
      groupsOf(ids, 5).map((group) =>
        fetchAll<ResultRow>((a, b) =>
          db
            .from("assessment_result")
            .select("id, assessment_id, student_id, status, marks, entered_by, source, import_id, entered_at")
            .in("student_id", group)
            .order("id")
            .range(a, b),
        ),
      ),
    ).then((groups) => groups.flat()),
    db.from("subject").select("id, name").order("name"),
  ]);

  return {
    students,
    weekly,
    assessments: assessments.map((x) => ({ ...x, total_marks: Number(x.total_marks) })),
    results: results.map((x) => ({ ...x, marks: x.marks === null ? null : Number(x.marks) })),
    subjects: (check(subjects) as SubjectRow[]).filter((s) => assessments.some((a) => a.subject_id === s.id)),
  };
}

// Save this week's colours in risk_assessment, so follow-ups have a row to attach to.
// Only the Class Teacher or Head Teacher may (row-level security), so others skip it.
// Upsert = insert, or update the row for the same student and week. The AI explanation is never touched.
export async function saveRiskAssessments(rows: ClassRows, asOf: string, db: SupabaseClient = supabase): Promise<void> {
  const scored = scoreClass(rows, asOf);
  const payload = scored.map((s) => ({
    student_id: s.student.id,
    week_start: asOf,
    points: s.risk.points,
    level: s.risk.level,
    reasons: s.risk.hits,
    notes: s.risk.notes,
    rules_version: "v1",
  }));
  if (payload.length === 0) return;
  check(await db.from("risk_assessment").upsert(payload, { onConflict: "student_id,week_start", defaultToNull: false }));
}

export type RiskRow = { id: string; student_id: string; week_start: string; level: string; points: number };

export async function loadRiskRows(studentIds: string[], weekStart: string): Promise<RiskRow[]> {
  if (studentIds.length === 0) return [];
  return check(
    await supabase
      .from("risk_assessment")
      .select("id, student_id, week_start, level, points")
      .in("student_id", studentIds)
      .eq("week_start", weekStart),
  ) as RiskRow[];
}

export { latestWeek };
