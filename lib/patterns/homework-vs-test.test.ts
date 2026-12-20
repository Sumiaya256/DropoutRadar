import { expect, test } from "vitest";
import { seedClass } from "../test/seed-fixture";
import { homeworkVsTest } from "./homework-vs-test";

const rows = seedClass();
const gapsOf = (roll: number) => homeworkVsTest(rows, `s${roll}`, "2026-12-13");

test("Sadia (5): homework high, tests low, with exact numbers", () => {
  const g = gapsOf(5);
  expect(g.map((x) => x.kind)).toEqual(["homework_high_tests_low"]);
  expect(g[0].text).toBe("Homework average so far 92.5%, but the newest test in each subject averages 42.0%: 50.5 points lower");
});

test("Farhan (9): tests high, homework missing, with exact numbers", () => {
  const g = gapsOf(9);
  expect(g.map((x) => x.kind)).toEqual(["tests_high_homework_missing"]);
  expect(g[0].text).toBe("All tests so far average 86.7%, but only 48 of 108 homework handed in (44.4%)");
});

test("Jannatul (7): latest tests 25+ points below homework", () => {
  const g = gapsOf(7);
  expect(g.map((x) => x.kind)).toEqual(["homework_high_tests_low"]);
  expect(g[0].text).toBe("Homework average so far 79.2%, but the newest test in each subject averages 54.0%: 25.2 points lower");
});

test("nobody else in the class gets a gap note", () => {
  const others = rows.students.filter((s) => ![5, 7, 9].includes(s.roll));
  for (const s of others) expect(homeworkVsTest(rows, s.id, "2026-12-13")).toEqual([]);
});

// Farhan with some of his 60 missing homeworks marked AB (absent that day) instead of NS
function farhanWithAbsent(n: number) {
  let left = n;
  const results = rows.results.map((r) => {
    const a = rows.assessments.find((x) => x.id === r.assessment_id)!;
    if (r.student_id === "s9" && a.kind === "homework" && r.status === "not_submitted" && left > 0) {
      left -= 1;
      return { ...r, status: "absent" as const };
    }
    return r;
  });
  return homeworkVsTest({ ...rows, results }, "s9", "2026-12-13");
}

test("AB (absent that day) is not missing homework", () => {
  // 108 given − 10 absent = 98; 48 handed in → 49.0%, still fewer than half
  expect(farhanWithAbsent(10)[0].text).toBe("All tests so far average 86.7%, but only 48 of 98 homework handed in (49.0%)");
  // 108 − 12 = 96; 48 is exactly half, so no note
  expect(farhanWithAbsent(12)).toEqual([]);
});
