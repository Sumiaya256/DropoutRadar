import { expect, test } from "vitest";
import { seedClass } from "./test/seed-fixture";
import { homeworkVsTestPoints, levelTrend, ruleCounts, subjectSummary } from "./dashboard";

const rows = seedClass();

test("the latest week of the trend is 3 Red, 5 Amber, 12 Green", () => {
  const trend = levelTrend(rows);
  expect(trend).toHaveLength(6);
  expect(trend[5]).toEqual({ week: "2026-12-13", red: 3, amber: 5, green: 12 });
});

test("rules this week: fees flag 4, marks 3, repeating 2, absence 2", () => {
  // fees: 3, 12, 13, 14 · marks: 7, 10, 18 · repeating: 7, 20 · absence: 3, 14
  expect(ruleCounts(rows, "2026-12-13")).toEqual({ absence: 2, marks: 3, fees: 4, repeating: 2 });
});

test("Sajid (18) fails English and Mathematics, nobody else fails", () => {
  const s = subjectSummary(rows, "2026-12-13");
  expect(s.filter((x) => x.failing > 0).map((x) => [x.subject, x.failing])).toEqual([
    ["English", 1],
    ["Mathematics", 1],
  ]);
});

test("the scatter has all 20 students", () => {
  expect(homeworkVsTestPoints(rows, "2026-12-13")).toHaveLength(20);
});
