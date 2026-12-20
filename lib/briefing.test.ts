import { expect, test } from "vitest";
import { briefingFor, classBriefing } from "./briefing";
import { scoreClass } from "./risk/from-records";
import { seedClass } from "./test/seed-fixture";

const rows = seedClass();
const b = briefingFor(rows, "2026-12-13");

test("the summary has the demo numbers and names the most common sign", () => {
  expect(b.summary.en).toBe("8 of 20 students need attention: 3 Red and 5 Amber. Most common warning sign: late fees (4 students).");
  expect(b.summary.bn).toContain("৪ জন");
});

test("every warning sign gets an action, the most common first (fees are never left out)", () => {
  expect(b.priorities.map((p) => [p.rule, p.count])).toEqual([["fees", 4], ["marks", 3], ["absence", 2], ["repeating", 2]]);
  expect(b.priorities[0].students.map((s) => s.name)).toEqual(["Tanvir Ahmed", "Mehedi Hasan", "Riya Malek", "Rahim Malek"]);
});

test("new since the week before = was Green then, flagged now", () => {
  const before = scoreClass(rows, "2026-12-06").filter((s) => s.risk.level === "green").map((s) => s.student.name);
  const now = scoreClass(rows, "2026-12-13").filter((s) => s.risk.level !== "green").map((s) => s.student.name);
  const fresh = now.filter((n) => before.includes(n));
  expect(b.change!.en).toBe(`New since the week before: ${fresh.join(", ")}.`);
  expect(briefingFor(rows, "2026-11-08").change).toBeNull(); // the first week has nothing to compare with
});

test("a calm week and one student", () => {
  const scored = scoreClass(rows, "2026-12-13");
  const green = scored.filter((s) => s.risk.level === "green");
  expect(classBriefing(green, green)).toMatchObject({ summary: { en: "Nobody is Red or Amber this week." }, change: { en: "Nobody new since the week before." }, priorities: [] });
  const one = scored.filter((s) => s.student.name === "Sajid Mia");
  expect(classBriefing(one, null).summary.en).toBe("1 of 1 student needs attention: 0 Red and 1 Amber. Most common warning sign: falling or failed tests (1 student).");
});
