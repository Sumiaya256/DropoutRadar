// lib/patterns/homework-vs-test.ts
// Our code spots two gaps between homework and tests, with exact numbers.
// They are notes for the teacher: no risk points, and never an accusation.
//   A: homework high but tests low  (homework average 75%+, tests 50% or lower, gap 30+ points)
//   B: tests high but homework missing (tests 70%+, fewer than 75% of homework handed in)
// AB (absent that day) is left out of both: a sick day is not missing homework.

import { addDays } from "../dates";
import type { ClassRows, ResultRow } from "../rows";
import { oneDecimal } from "../risk/rules";

export type Gap = {
  kind: "homework_high_tests_low" | "tests_high_homework_missing";
  text: string;
  homeworkAverage: number | null;
  testAverage: number | null;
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
    }
  }

  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  const hw = avg(hwPct);
  const test = avg(testPct);
  const handedIn = hwPct.length;
  const gaps: Gap[] = [];

  if (hw !== null && test !== null && hw >= 75 && test <= 50 && hw - test >= 30) {
    gaps.push({
      kind: "homework_high_tests_low",
      text: `Homework average ${oneDecimal(hw)}% but tests average ${oneDecimal(test)}%: a gap of ${oneDecimal(hw - test)} points`,
      homeworkAverage: hw,
      testAverage: test,
      handedIn,
      given,
    });
  }
  if (test !== null && given > 0 && test >= 70 && handedIn * 100 < 75 * given) {
    gaps.push({
      kind: "tests_high_homework_missing",
      text: `Tests average ${oneDecimal(test)}% but only ${handedIn} of ${given} homework handed in (${oneDecimal((handedIn / given) * 100)}%)`,
      homeworkAverage: hw,
      testAverage: test,
      handedIn,
      given,
    });
  }
  return gaps;
}
