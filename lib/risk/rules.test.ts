import { expect, test } from "vitest";
import type { StudentWeek } from "../types";
import { scoreStudent } from "./rules";

const fine: StudentWeek = {
  absencesLast10: 0,
  previousMark: 80,
  currentMark: 80,
  failedSubjects: 0,
  feeMonthsLate: 0,
  repeatingGrade: false,
};

const points = (change: Partial<StudentWeek>) =>
  scoreStudent({ ...fine, ...change }).points;

test("a student with no warning signs is green", () => {
  expect(scoreStudent(fine).level).toBe("green");
});

test("absence counts from 3 days", () => {
  expect(points({ absencesLast10: 2 })).toBe(0);
  expect(points({ absencesLast10: 3 })).toBe(1);
});

test("a mark drop counts from 15%", () => {
  expect(points({ currentMark: 69 })).toBe(0);
  expect(points({ currentMark: 68 })).toBe(1);
});

test("failing counts from 2 subjects", () => {
  expect(points({ failedSubjects: 1 })).toBe(0);
  expect(points({ failedSubjects: 2 })).toBe(1);
});

test("a mark drop and failed subjects give only 1 point", () => {
  expect(points({ currentMark: 50, failedSubjects: 3 })).toBe(1);
});

test("fees count from 2 months late", () => {
  expect(points({ feeMonthsLate: 1 })).toBe(0);
  expect(points({ feeMonthsLate: 2 })).toBe(1);
});

test("two signs make a student red", () => {
  expect(scoreStudent({ ...fine, absencesLast10: 5, repeatingGrade: true }).level).toBe("red");
});