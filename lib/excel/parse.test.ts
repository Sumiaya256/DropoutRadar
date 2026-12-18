import { expect, test } from "vitest";
import { kindOf, parseSheet, templateRows } from "./parse";

const students = [1, 2, 3].map((roll) => ({ id: `s${roll}`, roll }));

test("a correct sheet: every row saved, NS and 0 kept apart", () => {
  const p = parseSheet(
    [
      ["Roll", "Name", "HW 19", "CT 4"],
      ["Total marks", "", 10, 50],
      [1, "Arif", 8, 41],
      [2, "Nabila", "NS", 0],
      [3, "Tanvir", 10, 50],
    ],
    students,
  );
  if (!p.ok) throw new Error(p.error);
  expect(p.columns).toEqual([
    { title: "HW 19", kind: "homework", total: 10 },
    { title: "CT 4", kind: "test", total: 50 },
  ]);
  expect(p.good).toHaveLength(3);
  expect(p.good[1].cells).toEqual([{ status: "not_submitted", marks: null }, { status: "submitted", marks: 0 }]);
  expect(p.rejected).toEqual([]);
});

test("the plan's bad inputs: blank cell, mark above the total, wrong roll", () => {
  const p = parseSheet(
    [
      ["Roll", "Name", "HW 19"],
      ["Total marks", "", 10],
      [1, "Arif", ""],
      [2, "Nabila", 11],
      [9, "Nobody", 5],
      [3, "Tanvir", 7],
    ],
    students,
  );
  if (!p.ok) throw new Error(p.error);
  expect(p.good.map((g) => g.roll)).toEqual([1, 3]);
  expect(p.notFilled).toEqual([{ roll: 1, title: "HW 19" }]);
  expect(p.rejected).toEqual([
    { row: 4, roll: "2", reason: "HW 19: 11 is more than the total 10" },
    { row: 5, roll: "9", reason: "no student with roll 9 in this class" },
  ]);
});

test("a missing total stops everything", () => {
  const p = parseSheet([["Roll", "Name", "HW 19"], ["Total marks", "", ""], [1, "Arif", 5]], students);
  expect(p.ok).toBe(false);
});

test("no header row is a clear error", () => {
  expect(parseSheet([["Name", "Marks"]], students)).toEqual({
    ok: false,
    error: 'No header row found. The first column must start with "Roll".',
  });
});

test("CT and Test columns are tests, everything else homework", () => {
  expect(kindOf("CT 4")).toBe("test");
  expect(kindOf("Test 2")).toBe("test");
  expect(kindOf("HW 3")).toBe("homework");
});

test("the template has the header, the totals row and one row per student", () => {
  expect(templateRows([{ roll: 1, name: "Arif" }], ["HW 19"], [10])).toEqual([
    ["Roll", "Name", "HW 19"],
    ["Total marks", "", 10],
    [1, "Arif", ""],
  ]);
});
