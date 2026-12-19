import { expect, test } from "vitest";
import { HELP_LINES, kindOf, parseSheet, readDate, templateRows } from "./parse";

const students = [1, 2, 3].map((roll) => ({ id: `s${roll}`, roll }));
const TODAY = "2026-12-18";

// The weekly template's top part, as the file would have it
const top = (titles: string[], types: string[], dates: unknown[], totals: unknown[]) => [
  ["DropoutRadar · Class 8-A · English"],
  ...HELP_LINES.map((l) => [l]),
  [],
  ["Roll", "Name", ...titles],
  ["Type", "", ...types],
  ["Date given", "", ...dates],
  ["Total marks", "", ...totals],
];

test("a full week: 3 homeworks and a CT, with NS, AB, 0 and an empty box", () => {
  const p = parseSheet(
    [
      ...top(["HW 19", "HW 20", "HW 21", "CT 4"], ["HW", "HW", "HW", "CT"], ["13/12/2026", "15/12/2026", 46372, "17/12/2026"], [10, 10, 10, 50]),
      [1, "Arif", 8, "NS", "ab", 41],
      [2, "Nabila", 0, 9, "", "AB"],
      [3, "Tanvir", 10, 10, 10, 50],
    ],
    students,
    TODAY,
  );
  if (!p.ok) throw new Error(p.error);
  expect(p.columns).toEqual([
    { title: "HW 19", kind: "homework", total: 10, date: "2026-12-13" },
    { title: "HW 20", kind: "homework", total: 10, date: "2026-12-15" },
    { title: "HW 21", kind: "homework", total: 10, date: "2026-12-16" }, // Excel serial 46372 = 16 Dec 2026
    { title: "CT 4", kind: "test", total: 50, date: "2026-12-17" },
  ]);
  expect(p.good[0].cells).toEqual([
    { status: "submitted", marks: 8 },
    { status: "not_submitted", marks: null },
    { status: "absent", marks: null },
    { status: "submitted", marks: 41 },
  ]);
  expect(p.good[1].cells).toEqual([{ status: "submitted", marks: 0 }, { status: "submitted", marks: 9 }, null, { status: "absent", marks: null }]);
  expect(p.notFilled).toEqual([{ roll: 2, title: "HW 21" }]);
  expect(p.cellProblems).toEqual([]);
  expect(p.rejected).toEqual([]);
});

test("one bad box loses only that box, not the student's other marks", () => {
  const p = parseSheet(
    [
      ...top(["HW 1", "HW 2", "HW 3"], ["HW", "HW", "HW"], ["13/12/2026", "14/12/2026", "15/12/2026"], [10, 10, 10]),
      [1, "Arif", 8, "N/A", 9],
      [2, "Bina", 7, "-", "absent"],
    ],
    students,
    TODAY,
  );
  if (!p.ok) throw new Error(p.error);
  expect(p.good.map((g) => g.cells)).toEqual([
    [{ status: "submitted", marks: 8 }, null, { status: "submitted", marks: 9 }],
    [{ status: "submitted", marks: 7 }, null, null],
  ]);
  expect(p.cellProblems).toEqual([
    { row: 13, roll: 1, title: "HW 2", reason: '"N/A" is not allowed: use a mark, NS (not handed in), AB (absent), or leave it empty' },
    { row: 14, roll: 2, title: "HW 2", reason: '"-" is not allowed: use a mark, NS (not handed in), AB (absent), or leave it empty' },
    { row: 14, roll: 2, title: "HW 3", reason: '"absent" is not allowed: use a mark, NS (not handed in), AB (absent), or leave it empty' },
  ]);
});

test("a week with no CT: the empty CT column is skipped, not refused", () => {
  const p = parseSheet(
    [...top(["HW 1", "CT 4"], ["HW", "CT"], ["13/12/2026", ""], [10, ""]), [1, "Arif", 8, ""], [2, "Bina", 7, ""]],
    students,
    TODAY,
  );
  if (!p.ok) throw new Error(p.error);
  expect(p.columns.map((c) => c.title)).toEqual(["HW 1"]);
  expect(p.notGiven).toEqual(["CT 4"]);
  expect(p.notFilled).toEqual([]);
});

test("NS on a CT is refused for that box: a missed CT is AB", () => {
  const p = parseSheet([...top(["CT 4"], ["CT"], ["17/12/2026"], [50]), [1, "Arif", "NS"], [2, "Bina", 30]], students, TODAY);
  if (!p.ok) throw new Error(p.error);
  expect(p.cellProblems).toEqual([{ row: 13, roll: 1, title: "CT 4", reason: "NS is for homework. For a test, use AB (absent) or a mark" }]);
  expect(p.good.map((g) => g.roll)).toEqual([2]);
});

test("Type decides homework or test, whatever the title says", () => {
  const p = parseSheet(
    [...top(["Quiz 1", "Weekly test 2"], ["CT", "HW"], ["16/12/2026", "17/12/2026"], [20, 10]), [1, "Arif", 15, 8]],
    students,
    TODAY,
  );
  if (!p.ok) throw new Error(p.error);
  expect(p.columns.map((c) => c.kind)).toEqual(["test", "homework"]);
});

test("broken column headers leave out only that column", () => {
  const p = parseSheet(
    [
      ...top(["HW 1", "HW 2", "HW 3", "HW 4", "HW 5"], ["HW", "Quiz", "HW", "HW", "HW"], ["13/12/2026", "14/12/2026", "", "31/02/2026", "13/12/2027"], [10, 10, 10, 10, ""]),
      [1, "Arif", 8, 8, 8, 8, 8],
    ],
    students,
    TODAY,
  );
  if (!p.ok) throw new Error(p.error);
  expect(p.columns.map((c) => c.title)).toEqual(["HW 1"]);
  expect(p.columnProblems).toEqual([
    { title: "HW 2", reason: 'Type "Quiz" must be HW or CT' },
    { title: "HW 3", reason: "Date given is empty: write the day it was given, e.g. 15/12/2026" },
    { title: "HW 4", reason: 'Date given "31/02/2026" is not a date: write day/month/year, e.g. 15/12/2026' },
    { title: "HW 5", reason: "Date given 2027-12-13 is in the future" },
  ]);
});

test("a date on a Friday is saved with a warning (day and month swapped?)", () => {
  // 12/04/2026 read as 12 April 2026, a Sunday: no warning. 11/12/2026 = Friday 11 Dec.
  const p = parseSheet([...top(["HW 1", "HW 2"], ["HW", "HW"], ["12/04/2026", "11/12/2026"], [10, 10]), [1, "Arif", 5, 5]], students, TODAY);
  if (!p.ok) throw new Error(p.error);
  expect(p.warnings).toEqual([{ title: "HW 2", reason: "the date 2026-12-11 is a Friday. Check day and month are not swapped" }]);
  expect(p.columns).toHaveLength(2);
});

test("wrong rolls still leave out the whole row", () => {
  const p = parseSheet(
    [...top(["HW 1"], ["HW"], ["13/12/2026"], [10]), ["x", "?", 5], [9, "Nobody", 5], [1, "Arif", 5], [1, "Arif again", 6]],
    students,
    TODAY,
  );
  if (!p.ok) throw new Error(p.error);
  expect(p.rejected).toEqual([
    { row: 13, roll: "x", reason: 'roll "x" is not a number' },
    { row: 14, roll: "9", reason: "no student with roll 9 in this class" },
    { row: 16, roll: "1", reason: "roll 1 appears twice; only the first row is used" },
  ]);
});

test("an older file (no Type or Date row) still works: type from the title, no date", () => {
  const p = parseSheet([["Roll", "Name", "HW 19", "CT 4"], ["Total marks", "", 10, 50], [1, "Arif", 8, 41]], students, TODAY);
  if (!p.ok) throw new Error(p.error);
  expect(p.columns).toEqual([
    { title: "HW 19", kind: "homework", total: 10, date: null },
    { title: "CT 4", kind: "test", total: 50, date: null },
  ]);
});

test("clear errors for a file that is not our template", () => {
  expect(parseSheet([["Name", "Marks"]], students, TODAY)).toEqual({ ok: false, error: 'No header row found. The first column must start with "Roll".' });
  expect(parseSheet([["Roll", "Name", "HW 1"], [1, "Arif", 5]], students, TODAY).ok).toBe(false);
  expect(parseSheet([...top(["HW 1"], ["HW"], [""], [10]), [1, "Arif", ""]], students, TODAY)).toEqual({
    ok: false,
    error: "No marks found: every homework and test column is empty.",
  });
});

test("dates: Excel serials and day/month/year text", () => {
  expect(readDate(46372)).toBe("2026-12-16");
  expect(readDate("15/12/2026")).toBe("2026-12-15");
  expect(readDate("5.1.2027")).toBe("2027-01-05");
  expect(readDate("2026-12-15")).toBe("2026-12-15");
  expect(readDate("12/15/2026")).toBeNull(); // month 15
  expect(readDate("tomorrow")).toBeNull();
});

test("old titles: CT and Test columns are tests", () => {
  expect(kindOf("CT 4")).toBe("test");
  expect(kindOf("HW 3")).toBe("homework");
});

test("the template: heading, help, header, Type, Date, Total, one row per student", () => {
  const rows = templateRows("Heading", [{ roll: 1, name: "Arif" }], [
    { title: "HW 19", kind: "homework", total: 10 },
    { title: "CT 4", kind: "test", total: 50 },
  ]);
  expect(rows.slice(-5)).toEqual([
    ["Roll", "Name", "HW 19", "CT 4"],
    ["Type", "", "HW", "CT"],
    ["Date given", "", "", ""],
    ["Total marks", "", 10, 50],
    [1, "Arif", "", ""],
  ]);
  expect(rows[0]).toEqual(["Heading"]);
  expect(rows).toHaveLength(1 + HELP_LINES.length + 1 + 5);
});
