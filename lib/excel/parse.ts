// lib/excel/parse.ts
// Reads our fixed Excel template (already turned into rows of cells), with no AI and no guessing.
// The weekly template (one subject, one week: up to 3 homeworks and 0 or 1 CT):
//   a few lines of help                              ← anything above "Roll" is skipped
//   row "Roll | Name | HW 19 | HW 20 | HW 21 | CT 4"  ← one column per homework or test
//   row "Type |  | HW | HW | HW | CT"                 ← says outright which is a test
//   row "Date given |  | 13/12/2026 | ..."            ← the day each one was given
//   row "Total marks |  | 10 | 10 | 10 | 50"          ← filled once
//   rows "1 | Arif Hossain | 8 | NS | AB | 41"        ← a mark, NS, AB, or empty (not marked yet)
// Older files without the Type and Date rows still work: the type is read from the title and
// the date comes from the import page.
// Problems are kept as small as possible:
//   a whole column left empty      → "not given this week", skipped quietly
//   a column with a broken header  → only that column is left out
//   one bad box                    → only that box is left out; the student's other marks are saved
//   a bad roll number              → that row is left out

import { checkMark } from "../entry";

export type Kind = "homework" | "test";
export type Column = { title: string; kind: Kind; total: number; date: string | null }; // date null = use the page's date
export type Cell = { status: "submitted"; marks: number } | { status: "not_submitted"; marks: null } | { status: "absent"; marks: null } | null; // null = not saved
export type GoodRow = { roll: number; studentId: string; cells: Cell[] };
export type Problem = { row: number; roll: string; reason: string };
export type CellProblem = { row: number; roll: number; title: string; reason: string };
export type ColumnNote = { title: string; reason: string };
export type Parsed =
  | { ok: false; error: string }
  | {
      ok: true;
      columns: Column[]; // only the columns that will be saved
      notGiven: string[]; // columns left completely empty
      columnProblems: ColumnNote[]; // columns left out, and why
      warnings: ColumnNote[]; // saved, but worth a look (e.g. a date on a Friday)
      good: GoodRow[];
      rejected: Problem[]; // whole rows left out
      cellProblems: CellProblem[]; // single boxes left out
      notFilled: { roll: number; title: string }[]; // empty boxes in a column that was given
    };

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

// Old files only: "CT 4", "Test 2", "Class test", "Exam" are tests
export function kindOf(title: string): Kind {
  return /^(ct|test|class test|exam)\b/i.test(title) ? "test" : "homework";
}

function kindFromType(v: string): Kind | null {
  if (/^(hw|homework)$/i.test(v)) return "homework";
  if (/^(ct|test|class test)$/i.test(v)) return "test";
  return null;
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

// A date box → "2026-12-15", or null if it is not a real date.
// Excel keeps a typed date as a serial number (days since 30 Dec 1899); typed text is day/month/year.
export function readDate(v: unknown): string | null {
  if (typeof v === "number") {
    if (!Number.isInteger(v) || v < 36526 || v > 73051) return null; // 2000 to 2099
    return new Date(Date.UTC(1899, 11, 30) + v * 86_400_000).toISOString().slice(0, 10);
  }
  const t = text(v);
  let y: number, m: number, d: number;
  let match = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null; // e.g. 31/02
  return iso(y, m, d);
}

export function parseSheet(cells: unknown[][], students: { id: string; roll: number }[], today: string): Parsed {
  const headerAt = cells.findIndex((r) => /^roll/i.test(text(r?.[0])));
  if (headerAt === -1) return { ok: false, error: 'No header row found. The first column must start with "Roll".' };
  const header = cells[headerAt];

  // Up to two optional rows (Type, Date given), then Total marks
  let typeRow: unknown[] | null = null;
  let dateRow: unknown[] | null = null;
  let totalsRow: unknown[] | null = null;
  let at = headerAt + 1;
  for (; at < cells.length && at <= headerAt + 3; at++) {
    const label = text(cells[at]?.[0]);
    if (/^type/i.test(label) && !typeRow) typeRow = cells[at];
    else if (/^date/i.test(label) && !dateRow) dateRow = cells[at];
    else if (/^total/i.test(label)) {
      totalsRow = cells[at];
      break;
    } else break;
  }
  if (!totalsRow) {
    return { ok: false, error: 'Under the "Roll" header the rows must be Type, Date given, then "Total marks". Nothing was saved.' };
  }
  const firstStudentRow = at + 1;

  // Which columns have at least one box filled in (a column left empty = not given this week)
  const used = (c: number) => cells.slice(firstStudentRow).some((r) => text(r?.[c]) !== "");

  const columns: Column[] = [];
  const colIndex: number[] = [];
  const notGiven: string[] = [];
  const columnProblems: ColumnNote[] = [];
  const warnings: ColumnNote[] = [];
  const titles = new Set<string>();
  for (let c = 2; c < header.length; c++) {
    const title = text(header[c]);
    if (!title) {
      if (used(c)) columnProblems.push({ title: `Column ${c + 1}`, reason: "has marks but no title in the Roll row" });
      continue;
    }
    if (titles.has(title.toLowerCase())) return { ok: false, error: `"${title}" appears twice in the header. Nothing was saved.` };
    titles.add(title.toLowerCase());
    if (!used(c)) {
      notGiven.push(title);
      continue;
    }

    let kind: Kind = kindOf(title);
    if (typeRow) {
      const t = text(typeRow[c]);
      const k = kindFromType(t);
      if (!k) {
        columnProblems.push({ title, reason: t ? `Type "${t}" must be HW or CT` : "Type is empty: write HW or CT" });
        continue;
      }
      kind = k;
    }

    let date: string | null = null;
    if (dateRow) {
      const raw = dateRow[c];
      if (text(raw) === "") {
        columnProblems.push({ title, reason: "Date given is empty: write the day it was given, e.g. 15/12/2026" });
        continue;
      }
      date = readDate(raw);
      if (!date) {
        columnProblems.push({ title, reason: `Date given "${text(raw)}" is not a date: write day/month/year, e.g. 15/12/2026` });
        continue;
      }
      if (date > today) {
        columnProblems.push({ title, reason: `Date given ${date} is in the future` });
        continue;
      }
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (weekday === 5 || weekday === 6) {
        warnings.push({ title, reason: `the date ${date} is a ${weekday === 5 ? "Friday" : "Saturday"}. Check day and month are not swapped` });
      }
    }

    const totalText = text(totalsRow[c]);
    const total = Number(totalText);
    if (!/^\d+(\.\d{1,2})?$/.test(totalText) || total <= 0) {
      columnProblems.push({ title, reason: `has no valid total marks (found "${totalText || "empty"}")` });
      continue;
    }

    columns.push({ title, kind, total, date });
    colIndex.push(c);
  }
  if (columns.length === 0 && columnProblems.length === 0) {
    return { ok: false, error: "No marks found: every homework and test column is empty." };
  }

  const byRoll = new Map(students.map((s) => [s.roll, s.id]));
  const seen = new Set<number>();
  const good: GoodRow[] = [];
  const rejected: Problem[] = [];
  const cellProblems: CellProblem[] = [];
  const notFilled: { roll: number; title: string }[] = [];

  for (let r = firstStudentRow; r < cells.length; r++) {
    const row = cells[r] ?? [];
    const rollText = text(row[0]);
    const rest = colIndex.map((c) => text(row[c]));
    if (!rollText && rest.every((x) => !x)) continue; // a blank line
    const sheetRow = r + 1; // as Excel numbers it

    const roll = Number(rollText);
    if (!/^\d+$/.test(rollText)) {
      rejected.push({ row: sheetRow, roll: rollText, reason: `roll "${rollText || "empty"}" is not a number` });
      continue;
    }
    const studentId = byRoll.get(roll);
    if (!studentId) {
      rejected.push({ row: sheetRow, roll: rollText, reason: `no student with roll ${roll} in this class` });
      continue;
    }
    if (seen.has(roll)) {
      rejected.push({ row: sheetRow, roll: rollText, reason: `roll ${roll} appears twice; only the first row is used` });
      continue;
    }
    seen.add(roll);

    const out: Cell[] = columns.map((col, i) => {
      const check = checkMark(rest[i], col.total, col.kind);
      if (check.kind === "error") {
        cellProblems.push({ row: sheetRow, roll, title: col.title, reason: check.message });
        return null;
      }
      if (check.kind === "empty") {
        notFilled.push({ roll, title: col.title });
        return null;
      }
      if (check.kind === "not_submitted") return { status: "not_submitted", marks: null };
      if (check.kind === "absent") return { status: "absent", marks: null };
      return { status: "submitted", marks: check.marks };
    });
    if (out.some((c) => c !== null)) good.push({ roll, studentId, cells: out });
  }

  return { ok: true, columns, notGiven, columnProblems, warnings, good, rejected, cellProblems, notFilled };
}

// ---------- The template ----------

export const HELP_LINES = [
  "How to fill in each box:",
  "   a number = the marks (0 is a real mark)",
  "   NS = homework not handed in (counts against the student). Not used for a CT.",
  "   AB = absent that day (not counted against the student). Use AB for a missed CT.",
  "   empty = not marked yet. Leave a whole column empty if that homework or CT was not given this week.",
  "Date given: day/month/year, e.g. 15/12/2026. You may rename a title; keep Type as HW or CT.",
];

// The rows of an empty weekly template for one class and subject
export function templateRows(
  heading: string,
  students: { roll: number; name: string }[],
  columns: { title: string; kind: Kind; total: number | "" }[],
): (string | number)[][] {
  return [
    [heading],
    ...HELP_LINES.map((l) => [l]),
    [],
    ["Roll", "Name", ...columns.map((c) => c.title)],
    ["Type", "", ...columns.map((c) => (c.kind === "test" ? "CT" : "HW"))],
    ["Date given", "", ...columns.map(() => "")],
    ["Total marks", "", ...columns.map((c) => c.total)],
    ...students.map((s) => [s.roll, s.name, ...columns.map(() => "")]),
  ];
}
