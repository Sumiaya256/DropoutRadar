// lib/rows.ts
// The shape of the database rows the app reads (see supabase/migrations 001–003).

export type Source = "typed" | "excel";

export type StudentRow = {
  id: string;
  class_id: string;
  roll: number;
  name: string;
  guardian_name: string | null;
  guardian_phone: string | null;
  repeating_class: boolean;
};

export type WeeklyRow = {
  id?: string;
  student_id: string;
  week_start: string; // "2026-12-13", always a Sunday
  unexplained_absences: number;
  excused_absences: number;
  absent_days: string | null; // "Mo,Tu" = unexplained days; "We-E" = an excused day
  fee_months_due: number;
  days_entered?: string | null; // "Su,Mo,Tu-H" = Su, Mo entered, Tu no school; null = all 5 entered (older rows)
  entered_by?: string;
  source?: Source;
  import_id?: string | null;
  entered_at?: string;
};

export type AssessmentRow = {
  id: string;
  class_id: string;
  subject_id: string;
  kind: "homework" | "test";
  title: string;
  given_on: string;
  total_marks: number;
  created_by?: string;
  source?: Source;
  import_id?: string | null;
  created_at?: string;
};

export type ResultRow = {
  id?: string;
  assessment_id: string;
  student_id: string;
  status: "submitted" | "not_submitted" | "absent"; // NS = homework not handed in; AB = absent that day
  marks: number | null;
  entered_by?: string;
  source?: Source;
  import_id?: string | null;
  entered_at?: string;
};

export type SubjectRow = { id: string; name: string };

// Everything about one class that the rules need
export type ClassRows = {
  students: StudentRow[];
  weekly: WeeklyRow[];
  assessments: AssessmentRow[];
  results: ResultRow[];
  subjects: SubjectRow[];
};
