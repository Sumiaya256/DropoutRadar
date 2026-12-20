import { expect, test } from "vitest";
import type { StudentWeek } from "../types";
import { scoreStudent } from "./rules";

const fine: StudentWeek = {
  unexplainedAbsencesLast10: 0,
  excusedAbsencesLast10: 0,
  previousPercent: 80,
  currentPercent: 80,
  failedSubjects: 0,
  feeMonthsLate: 0,
  repeatingClass: false,
};

const check = (change: Partial<StudentWeek>) => scoreStudent({ ...fine, ...change });
const points = (change: Partial<StudentWeek>) => check(change).points;

test("a student with no warning signs is green", () => {
  expect(scoreStudent(fine).level).toBe("green");
});

test("unexplained absence counts from 3 days", () => {
  expect(points({ unexplainedAbsencesLast10: 2 })).toBe(0);
  expect(points({ unexplainedAbsencesLast10: 3 })).toBe(1);
});

test("excused leave adds no points but gives the teacher a note", () => {
  const week = check({ excusedAbsencesLast10: 6 });
  expect(week.points).toBe(0);
  expect(week.level).toBe("green");
  expect(week.notes).toHaveLength(1);
});

test("a short excused leave gives no note", () => {
  expect(check({ excusedAbsencesLast10: 2 }).notes).toHaveLength(0);
});

test("a test result drop counts from 15%", () => {
  expect(points({ currentPercent: 69 })).toBe(0);
  expect(points({ currentPercent: 68 })).toBe(1);
});

test("with no earlier test, the drop rule is skipped", () => {
  expect(points({ previousPercent: null, currentPercent: 10 })).toBe(0);
});

test("failing counts from 2 subjects", () => {
  expect(points({ failedSubjects: 1 })).toBe(0);
  expect(points({ failedSubjects: 2 })).toBe(1);
});

test("a result drop and failed subjects give only 1 point", () => {
  expect(points({ currentPercent: 50, failedSubjects: 3 })).toBe(1);
});

test("fees count from 2 months late", () => {
  expect(points({ feeMonthsLate: 1 })).toBe(0);
  expect(points({ feeMonthsLate: 2 })).toBe(1);
});

test("two signs make a student red", () => {
  expect(check({ unexplainedAbsencesLast10: 5, repeatingClass: true }).level).toBe("red");
});
test("with no test yet, the drop rule is skipped", () => {
  expect(points({ previousPercent: 70, currentPercent: null })).toBe(0);
});

test("labels are short and use one decimal", () => {
  const r = check({ previousPercent: 76 + 1 / 3, currentPercent: 54 });
  expect(r.reasons).toEqual(["Tests fell: 76.3% → 54.0%"]);
  expect(r.hits[0].detail).toBe("Newest test in each subject, average: 54.0%. The tests before: 76.3%. That is 22.3 points lower: a drop of 29.3% of the earlier average (rule: 15% or more of it)");
});
