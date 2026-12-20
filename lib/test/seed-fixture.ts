// lib/test/seed-fixture.ts
// The same invented Class 8-A as supabase/seed.sql, rebuilt in code so tests can check our
// rules without a database. If seed.sql changes, change this file the same way.

import { addDays } from "../dates";
import type { AssessmentRow, ClassRows, ResultRow, StudentRow, WeeklyRow } from "../rows";

const CLASS = "class-8a";
export const WEEKS = [0, 1, 2, 3, 4, 5].map((w) => addDays("2026-11-08", 7 * w)); // 8 Nov ... 13 Dec

const SUBJECTS: [string, number, number, number][] = [
  // name, homework total, test total, offset %
  ["Bangla", 10, 50, 2],
  ["English", 10, 50, 0],
  ["Mathematics", 20, 50, -2],
  ["Science", 10, 50, 1],
  ["Bangladesh and Global Studies", 10, 50, 3],
  ["ICT", 5, 25, -1],
];

const NAMES = [
  "Arif Hossain", "Nabila Rahman", "Tanvir Ahmed", "Mim Akter", "Sadia Islam", "Rakib Hasan",
  "Jannatul Ferdous", "Imran Kabir", "Farhan Chowdhury", "Tasnim Jahan", "Shuvo Das", "Riya Malek",
  "Rahim Malek", "Mehedi Hasan", "Lamia Sultana", "Sabbir Rahman", "Nusaiba Anjum", "Sajid Mia",
  "Puja Roy", "Ayesha Siddika",
];
const LEVEL = [62, 69, 76, 83, 60, 67, 74, 81, 58, 65, 72, 79, 56, 63, 70, 77, 84, 61, 68, 75];
const MISSED = new Set([
  "1|English|HW 8", "2|Mathematics|HW 4", "3|Mathematics|HW 14", "4|Bangla|HW 1", "4|Science|HW 15",
  "6|ICT|HW 11", "7|Science|HW 10", "8|Bangla|HW 16", "10|ICT|HW 4", "11|English|HW 3",
  "12|Science|HW 5", "13|Mathematics|HW 13", "14|English|HW 17",
  "15|Bangladesh and Global Studies|HW 7", "16|ICT|HW 14", "17|English|HW 12", "18|Bangla|HW 9",
  "19|Science|HW 1", "20|Bangla|HW 11",
]);

function unexplained(roll: number, w: number): number {
  if (roll === 3) return w >= 4 ? 2 : 1;
  if (roll === 14 && w === 4) return 1;
  if (roll === 14 && w === 5) return 2;
  return (roll + w) % 9 === 0 ? 1 : 0;
}
function fees(roll: number, w: number): number {
  if (roll === 3) return w >= 4 ? 3 : w >= 2 ? 2 : 1;
  if (roll === 12 || roll === 13) return w >= 4 ? 2 : 1;
  if (roll === 14) return w >= 4 ? 3 : 2;
  return roll % 7 === 0 ? 1 : 0;
}

function absentDays(roll: number, w: number): string | null {
  if (roll === 3) return w >= 4 ? "Mo,Tu" : "Mo";
  if (roll === 14 && w >= 4) return w === 4 ? "We" : "Su,Mo";
  if (roll === 16 && w >= 4) return w === 4 ? "Su,Mo" : "Tu,We";
  return unexplained(roll, w) === 1 ? ["Su", "Mo", "Tu", "We", "Th"][roll % 5] : null;
}

export function seedClass(): ClassRows {
  const students: StudentRow[] = NAMES.map((name, i) => ({
    id: `s${i + 1}`,
    class_id: CLASS,
    roll: i + 1,
    name,
    guardian_name: null,
    guardian_phone: null,
    repeating_class: i + 1 === 7 || i + 1 === 20,
  }));

  const weekly: WeeklyRow[] = students.flatMap((s) =>
    WEEKS.map((week_start, w) => ({
      student_id: s.id,
      week_start,
      unexplained_absences: unexplained(s.roll, w),
      excused_absences: s.roll === 16 && w >= 4 ? 2 : 0,
      absent_days: absentDays(s.roll, w),
      fee_months_due: fees(s.roll, w),
    })),
  );

  const subjects = SUBJECTS.map(([name]) => ({ id: `sub-${name}`, name }));
  const assessments: AssessmentRow[] = [];
  for (const [name, hw, ct] of SUBJECTS) {
    WEEKS.forEach((week, w) => {
      for (const n of [1, 2, 3]) {
        assessments.push({
          id: `${name}|HW ${w * 3 + n}`, class_id: CLASS, subject_id: `sub-${name}`,
          kind: "homework", title: `HW ${w * 3 + n}`, given_on: addDays(week, n - 1), total_marks: hw,
        });
      }
      if (w === 1 || w === 3 || w === 5) {
        assessments.push({
          id: `${name}|CT ${(w + 1) / 2}`, class_id: CLASS, subject_id: `sub-${name}`,
          kind: "test", title: `CT ${(w + 1) / 2}`, given_on: addDays(week, 4), total_marks: ct,
        });
      }
    });
  }

  const offset = new Map(SUBJECTS.map(([name, , , off]) => [name, off]));
  const results: ResultRow[] = [];
  for (const s of students) {
    for (const a of assessments) {
      const subject = a.subject_id.slice(4);
      const off = offset.get(subject)!;
      let submitted = true;
      if (a.kind === "homework") {
        if (MISSED.has(`${s.roll}|${subject}|${a.title}`)) submitted = false;
        if (s.roll === 9 && a.given_on >= "2026-11-22" && a.given_on !== "2026-11-29" && a.given_on !== "2026-12-13") {
          submitted = false;
        }
      }
      let t: number;
      if (a.kind === "homework") t = s.roll === 5 ? 93 : s.roll === 9 ? 62 : Math.min(100, LEVEL[s.roll - 1] + 5 + off);
      else if (s.roll === 5) t = 41 + off;
      else if (s.roll === 9) t = 86 + off;
      else if (s.roll === 7) t = a.title === "CT 3" ? 53 + off : 75 + off;
      else if (s.roll === 10) t = a.title === "CT 3" ? 58 + off : 70 + off;
      else if (s.roll === 18) t = subject === "Mathematics" || subject === "English" ? 28 : 50 + off;
      else t = LEVEL[s.roll - 1] + off;
      results.push({
        assessment_id: a.id,
        student_id: s.id,
        status: submitted ? "submitted" : "not_submitted",
        marks: submitted ? Math.round((a.total_marks * t) / 100) : null,
      });
    }
  }

  return { students, weekly, assessments, results, subjects };
}
