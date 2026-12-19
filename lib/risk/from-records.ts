// lib/risk/from-records.ts
// Turns saved rows into the facts our 4 rules read, for one week ("as of").
//   last 10 school days = this week's record + last week's record
//   fees = this week's record (or the latest one before it)
//   test % = marks ÷ total marks; overall = average over subjects of each subject's latest test;
//   previous = the same for each subject's test before that; failed = latest test below 33%
//   a test marked AB (absent on test day; older rows: "not submitted") is left out, never counted as 0:
//   the attendance rule already counts that day

import { addDays } from "../dates";
import type { AssessmentRow, ClassRows, ResultRow, StudentRow, WeeklyRow } from "../rows";
import type { Risk, StudentWeek } from "../types";
import { scoreStudent } from "./rules";
import { homeworkVsTest } from "../patterns/homework-vs-test";

export type SubjectTest = {
  subjectId: string;
  subject: string;
  latest: { title: string; givenOn: string; percent: number } | null;
  previous: { title: string; givenOn: string; percent: number } | null;
};

export type StudentResult = {
  student: StudentRow;
  facts: StudentWeek;
  risk: Risk;
  tests: SubjectTest[];
};

// The newest week that has any weekly record, or null if none yet
export function latestWeek(weekly: WeeklyRow[]): string | null {
  let best: string | null = null;
  for (const w of weekly) if (best === null || w.week_start > best) best = w.week_start;
  return best;
}

export function weeksWithRecords(weekly: WeeklyRow[]): string[] {
  return [...new Set(weekly.map((w) => w.week_start))].sort();
}

export function percentOf(result: ResultRow, assessment: AssessmentRow): number | null {
  if (result.status !== "submitted" || result.marks === null) return null;
  return (Number(result.marks) / Number(assessment.total_marks)) * 100;
}

function average(xs: number[]): number | null {
  return xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length;
}

// Results grouped by student, then by assessment id, so lookups are fast
export function indexResults(results: ResultRow[]): Map<string, Map<string, ResultRow>> {
  const byStudent = new Map<string, Map<string, ResultRow>>();
  for (const r of results) {
    let m = byStudent.get(r.student_id);
    if (!m) byStudent.set(r.student_id, (m = new Map()));
    m.set(r.assessment_id, r);
  }
  return byStudent;
}

export function subjectTests(
  rows: ClassRows,
  studentId: string,
  asOf: string,
  index = indexResults(rows.results),
): SubjectTest[] {
  const lastDay = addDays(asOf, 6);
  const mine = index.get(studentId) ?? new Map<string, ResultRow>();
  const out: SubjectTest[] = [];
  for (const subject of rows.subjects) {
    const taken = rows.assessments
      .filter((a) => a.kind === "test" && a.subject_id === subject.id && a.given_on <= lastDay)
      .sort((a, b) => a.given_on.localeCompare(b.given_on) || a.title.localeCompare(b.title, "en", { numeric: true }))
      .flatMap((a) => {
        const r = mine.get(a.id);
        const pct = r ? percentOf(r, a) : null;
        return pct === null ? [] : [{ title: a.title, givenOn: a.given_on, percent: pct }];
      });
    if (taken.length === 0) continue;
    out.push({
      subjectId: subject.id,
      subject: subject.name,
      latest: taken[taken.length - 1],
      previous: taken.length >= 2 ? taken[taken.length - 2] : null,
    });
  }
  return out;
}

export function factsFor(
  rows: ClassRows,
  student: StudentRow,
  asOf: string,
  index = indexResults(rows.results),
): { facts: StudentWeek; tests: SubjectTest[] } {
  const lastWeek = addDays(asOf, -7);
  const mine = rows.weekly.filter((w) => w.student_id === student.id && w.week_start <= asOf);
  const recent = mine.filter((w) => w.week_start >= lastWeek);
  const newest = mine.reduce<WeeklyRow | null>((best, w) => (!best || w.week_start > best.week_start ? w : best), null);

  const tests = subjectTests(rows, student.id, asOf, index);
  const current = average(tests.flatMap((t) => (t.latest ? [t.latest.percent] : [])));
  const previous = average(tests.flatMap((t) => (t.previous ? [t.previous.percent] : [])));

  return {
    tests,
    facts: {
      unexplainedAbsencesLast10: recent.reduce((n, w) => n + w.unexplained_absences, 0),
      excusedAbsencesLast10: recent.reduce((n, w) => n + w.excused_absences, 0),
      previousPercent: previous,
      currentPercent: current,
      failedSubjects: tests.filter((t) => t.latest && t.latest.percent < 33).length,
      feeMonthsLate: newest ? newest.fee_months_due : 0,
      repeatingClass: student.repeating_class,
    },
  };
}

// The whole class, scored. Homework / test gaps are added as notes (no points).
export function scoreClass(rows: ClassRows, asOf: string): StudentResult[] {
  const index = indexResults(rows.results);
  return rows.students
    .map((student) => {
      const { facts, tests } = factsFor(rows, student, asOf, index);
      const risk = scoreStudent(facts);
      const gaps = homeworkVsTest(rows, student.id, asOf, index);
      return { student, facts, tests, risk: { ...risk, notes: [...risk.notes, ...gaps.map((g) => g.text)] } };
    })
    .sort((a, b) => b.risk.points - a.risk.points || a.student.roll - b.student.roll);
}
