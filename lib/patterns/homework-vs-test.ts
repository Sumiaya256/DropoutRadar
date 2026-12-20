// lib/patterns/homework-vs-test.ts
// Our code spots two gaps between homework and tests, with exact numbers.
// They are notes for the teacher: no risk points, and never an accusation.
// Limits from the Lean Canvas (v2.2, Table 4):
//   A: homework high, tests low: homework average 80%+ and latest tests 60% or less,
//      or latest tests 25+ points below homework
//   B: tests high, homework missing: tests average 70%+ and fewer than half of homework handed in
// "Latest tests" = the average of each subject's latest test, the same number our marks rule uses.
// AB (absent that day) is left out of both: a sick day is not missing homework.

import { addDays } from "../dates";
import type { ClassRows, ResultRow } from "../rows";
import { oneDecimal } from "../risk/rules";

export type Gap = {
  kind: "homework_high_tests_low" | "tests_high_homework_missing";
  text: string;
  homeworkAverage: number | null;
  testAverage: number | null; // A: latest tests · B: all tests
  handedIn: number;
  given: number;
};

export function homeworkVsTest(
  rows: ClassRows,
  studentId: string,
  asOf: string,
  index?: Map<string, Map<string, ResultRow>>,
): Gap[] {
  const lastDay = addDays(asOf, 6);
  const mine =
    index?.get(studentId) ??
    new Map(rows.results.filter((r) => r.student_id === studentId).map((r) => [r.assessment_id, r]));

  const hwPct: number[] = [];
  const testPct: number[] = [];
  const latestBySubject = new Map<string, { on: string; title: string; pct: number }>();
  let given = 0;
  for (const a of rows.assessments) {
    if (a.given_on > lastDay) continue;
    const r = mine.get(a.id);
    if (!r) continue; // no result typed yet: not counted either way
    if (r.status === "absent") continue; // AB: absent that day, not counted either way
    const pct = r.status === "submitted" && r.marks !== null ? (Number(r.marks) / Number(a.total_marks)) * 100 : null;
    if (a.kind === "homework") {
      given += 1;
      if (pct !== null) hwPct.push(pct);
    } else if (pct !== null) {
      testPct.push(pct);
      const best = latestBySubject.get(a.subject_id);
      const newer =
        !best || a.given_on > best.on || (a.given_on === best.on && a.title.localeCompare(best.title, "en", { numeric: true }) > 0);
      if (newer) latestBySubject.set(a.subject_id, { on: a.given_on, title: a.title, pct });
    }
  }

  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  const hw = avg(hwPct);
  const test = avg(testPct);
  const latest = avg([...latestBySubject.values()].map((x) => x.pct));
  const handedIn = hwPct.length;
  const gaps: Gap[] = [];

  if (hw !== null && latest !== null && ((hw >= 80 && latest <= 60) || hw - latest >= 25)) {
    gaps.push({
      kind: "homework_high_tests_low",
      text: `Homework average so far ${oneDecimal(hw)}%, but the newest test in each subject averages ${oneDecimal(latest)}%: ${oneDecimal(hw - latest)} points lower`,
      homeworkAverage: hw,
      testAverage: latest,
      handedIn,
      given,
    });
  }
  if (test !== null && given > 0 && test >= 70 && handedIn * 2 < given) {
    gaps.push({
      kind: "tests_high_homework_missing",
      text: `All tests so far average ${oneDecimal(test)}%, but only ${handedIn} of ${given} homework handed in (${oneDecimal((handedIn / given) * 100)}%)`,
      homeworkAverage: hw,
      testAverage: test,
      handedIn,
      given,
    });
  }
  return gaps;
}
