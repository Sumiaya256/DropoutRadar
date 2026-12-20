// lib/dashboard.ts
// Numbers for the dashboard charts: counts and averages only, no AI.

import type { ClassRows } from "./rows";
import type { Level, RuleId } from "./types";
import { indexResults, percentOf, scoreClass, subjectTests, weeksWithRecords } from "./risk/from-records";
import { addDays } from "./dates";

export type WeekCount = { week: string; red: number; amber: number; green: number };

// 1. Red / Amber / Green for each of the last 6 weeks with records
export function levelTrend(rows: ClassRows, last = 6): WeekCount[] {
  return weeksWithRecords(rows.weekly)
    .slice(-last)
    .map((week) => {
      const scored = scoreClass(rows, week);
      const n = (l: Level) => scored.filter((s) => s.risk.level === l).length;
      return { week, red: n("red"), amber: n("amber"), green: n("green") };
    });
}

// 2. How many students each rule flags this week
export function ruleCounts(rows: ClassRows, asOf: string): Record<RuleId, number> {
  const out: Record<RuleId, number> = { absence: 0, marks: 0, fees: 0, repeating: 0 };
  for (const s of scoreClass(rows, asOf)) for (const h of s.risk.hits) out[h.rule] += 1;
  return out;
}

// 3. Unexplained and excused absences per student per week
export function attendanceGrid(rows: ClassRows, last = 6) {
  const weeks = weeksWithRecords(rows.weekly).slice(-last);
  return {
    weeks,
    students: rows.students.map((s) => ({
      student: s,
      cells: weeks.map((w) => {
        const r = rows.weekly.find((x) => x.student_id === s.id && x.week_start === w);
        return r ? { unexplained: r.unexplained_absences, excused: r.excused_absences } : null;
      }),
    })),
  };
}

// 4. Each student's homework average, and the average of each subject's latest test
//    (the same test number as the marks rule and the "homework high, tests low" note)
export function homeworkVsTestPoints(rows: ClassRows, asOf: string, subjectIds?: string[]) {
  const lastDay = addDays(asOf, 6);
  const index = indexResults(rows.results);
  return rows.students.flatMap((s) => {
    const mine = index.get(s.id);
    if (!mine) return [];
    const hw: number[] = [];
    const test = subjectTests(rows, s.id, asOf, index).flatMap((t) =>
      t.latest && (!subjectIds || subjectIds.includes(t.subjectId)) ? [t.latest.percent] : [],
    );
    for (const a of rows.assessments) {
      if (a.kind !== "homework" || a.given_on > lastDay || (subjectIds && !subjectIds.includes(a.subject_id))) continue;
      const r = mine.get(a.id);
      const p = r ? percentOf(r, a) : null;
      if (p !== null) hw.push(p);
    }
    if (!hw.length || !test.length) return [];
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    return [{ student: s, homework: avg(hw), test: avg(test) }];
  });
}

// 5. Per subject: average of the latest test and how many students are below 33%
export function subjectSummary(rows: ClassRows, asOf: string) {
  const index = indexResults(rows.results);
  const per = new Map<string, { subject: string; pcts: number[] }>();
  for (const s of rows.students) {
    for (const t of subjectTests(rows, s.id, asOf, index)) {
      if (!t.latest) continue;
      const v = per.get(t.subjectId) ?? { subject: t.subject, pcts: [] };
      v.pcts.push(t.latest.percent);
      per.set(t.subjectId, v);
    }
  }
  return [...per.values()]
    .map((v) => ({
      subject: v.subject,
      average: v.pcts.reduce((a, b) => a + b, 0) / v.pcts.length,
      failing: v.pcts.filter((p) => p < 33).length,
      students: v.pcts.length,
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject));
}
