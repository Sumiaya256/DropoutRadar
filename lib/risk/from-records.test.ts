import { describe, expect, test } from "vitest";
import { seedClass } from "../test/seed-fixture";
import { factsFor, latestWeek, scoreClass } from "./from-records";

// Expected values were worked out separately with a Python script that repeats seed.sql.
const rows = seedClass();
const asOf = latestWeek(rows.weekly)!;
const scored = scoreClass(rows, asOf);
const rollsAt = (level: string) => scored.filter((s) => s.risk.level === level).map((s) => s.student.roll).sort((a, b) => a - b);
const byRoll = (roll: number) => scored.find((s) => s.student.roll === roll)!;

describe("the seeded Class 8-A, latest week", () => {
  test("the latest week is 13 Dec 2026", () => {
    expect(asOf).toBe("2026-12-13");
  });

  test("3 Red, 5 Amber, 12 Green with the planned rolls", () => {
    expect(rollsAt("red")).toEqual([3, 7, 14]);
    expect(rollsAt("amber")).toEqual([10, 12, 13, 18, 20]);
    expect(rollsAt("green")).toHaveLength(12);
  });

  test("Tanvir (3): absent 4 of 10, fees 3 months", () => {
    expect(byRoll(3).risk.reasons).toEqual(["Absent 4 of last 10 days", "Fees 3 months late"]);
  });

  test("Jannatul (7): test fell 76.3% → 54.0% (29.3%), repeating", () => {
    const j = byRoll(7);
    expect(j.facts.previousPercent).toBeCloseTo(76.3333, 3);
    expect(j.facts.currentPercent).toBeCloseTo(54, 6);
    expect(j.risk.reasons).toEqual(["Tests fell: 76.3% → 54.0%", "Repeating the class"]);
  });

  test("Mehedi (14): absent 3 of 10, fees 3 months", () => {
    expect(byRoll(14).risk.reasons).toEqual(["Absent 3 of last 10 days", "Fees 3 months late"]);
  });

  test("the five Amber reasons", () => {
    expect(byRoll(10).risk.reasons).toEqual(["Tests fell: 70.7% → 58.7%"]);
    expect(byRoll(12).risk.reasons).toEqual(["Fees 2 months late"]);
    expect(byRoll(13).risk.reasons).toEqual(["Fees 2 months late"]);
    expect(byRoll(18).risk.reasons).toEqual(["Failed 2 subjects"]);
    expect(byRoll(20).risk.reasons).toEqual(["Repeating the class"]);
  });

  test("Sabbir (16): 4 days excused leave is a note, not a point", () => {
    const s = byRoll(16);
    expect(s.risk.level).toBe("green");
    expect(s.facts.excusedAbsencesLast10).toBe(4);
    expect(s.risk.notes[0]).toContain("4 days of excused leave");
  });

  test("a week earlier (6 Dec), Tanvir has 3 absences and Jannatul has no drop yet", () => {
    const tanvir = factsFor(rows, rows.students[2], "2026-12-06").facts;
    expect(tanvir.unexplainedAbsencesLast10).toBe(3); // 1 (29 Nov) + 2 (6 Dec)
    const jannatul = factsFor(rows, rows.students[6], "2026-12-06").facts;
    expect(jannatul.currentPercent).toBeCloseTo(jannatul.previousPercent!, 6);
  });
});
