import { expect, test } from "vitest";
import { seedClass } from "../test/seed-fixture";
import { homeworkVsTest } from "./homework-vs-test";

const rows = seedClass();
const gapsOf = (roll: number) => homeworkVsTest(rows, `s${roll}`, "2026-12-13");

test("Sadia (5): homework high, tests low, with exact numbers", () => {
  const g = gapsOf(5);
  expect(g.map((x) => x.kind)).toEqual(["homework_high_tests_low"]);
  expect(g[0].text).toBe("Homework average 92.5% but tests average 42.0%: a gap of 50.5 points");
});

test("Farhan (9): tests high, homework missing, with exact numbers", () => {
  const g = gapsOf(9);
  expect(g.map((x) => x.kind)).toEqual(["tests_high_homework_missing"]);
  expect(g[0].text).toBe("Tests average 86.7% but only 48 of 108 homework handed in (44.4%)");
});

test("nobody else in the class gets a gap note", () => {
  const others = rows.students.filter((s) => s.roll !== 5 && s.roll !== 9);
  for (const s of others) expect(homeworkVsTest(rows, s.id, "2026-12-13")).toEqual([]);
});

test("AB (absent that day) is not missing homework: Farhan with 40 of his 60 misses marked AB", () => {
  let left = 40;
  const changed = {
    ...rows,
    results: rows.results.map((r) => {
      const a = rows.assessments.find((x) => x.id === r.assessment_id)!;
      if (r.student_id === "s9" && a.kind === "homework" && r.status === "not_submitted" && left > 0) {
        left -= 1;
        return { ...r, status: "absent" as const };
      }
      return r;
    }),
  };
  // 108 given − 40 absent = 68 given; 48 handed in → 70.6%, still under 75%
  expect(homeworkVsTest(changed, "s9", "2026-12-13")[0].text).toBe("Tests average 86.7% but only 48 of 68 homework handed in (70.6%)");
});
