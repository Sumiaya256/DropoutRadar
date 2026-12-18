// lib/excel/parse.ts
// Reads our fixed Excel template (already turned into rows of cells), with no AI and no guessing:
//   row "Roll | Name | HW 19 | HW 20 | CT 4"   ← one column per homework or test
//   row "Total marks |  | 10 | 10 | 50"        ← filled once
//   rows "1 | Arif Hossain | 8 | NS | 41"      ← a number, NS (not submitted), or empty (not filled in)
// Students are matched by roll number. A row with any problem is left out and listed with the reason.

import { checkMark } from "../entry";

export type Column = { title: string; kind: "homework" | "test"; total: number };
export type GoodRow = {
  roll: number;
  studentId: string;
  cells: ({ status: "submitted"; marks: number } | { status: "not_submitted"; marks: null } | null)[]; // null = not filled in
};
export type Problem = { row: number; roll: string; reason: string };
export type Parsed =
  | { ok: false; error: string }
  | { ok: true; columns: Column[]; good: GoodRow[]; rejected: Problem[]; notFilled: { roll: number; title: string }[] };

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export function kindOf(title: string): "homework" | "test" {
  return /^(ct|test|class test|exam)\b/i.test(title) ? "test" : "homework";
}

export function parseSheet(cells: unknown[][], students: { id: string; roll: number }[]): Parsed {
  const headerAt = cells.findIndex((r) => /^roll/i.test(text(r[0])));
  if (headerAt === -1) return { ok: false, error: 'No header row found. The first column must start with "Roll".' };
  const header = cells[headerAt];
  const totalsRow = cells[headerAt + 1] ?? [];
  if (!/^total/i.test(text(totalsRow[0]))) {
    return { ok: false, error: 'The row under the header must be "Total marks", with each total filled in once.' };
  }

  // Columns from the 3rd onward (the 2nd is the name)
  const columns: Column[] = [];
  const colIndex: number[] = [];
  for (let c = 2; c < header.length; c++) {
    const title = text(header[c]);
    if (!title) continue;
    const totalText = text(totalsRow[c]);
    const total = Number(totalText);
    if (!/^\d+(\.\d{1,2})?$/.test(totalText) || total <= 0) {
      return { ok: false, error: `"${title}" has no valid total marks (found "${totalText || "empty"}"). Nothing was saved.` };
    }
    if (columns.some((x) => x.title.toLowerCase() === title.toLowerCase())) {
      return { ok: false, error: `"${title}" appears twice in the header. Nothing was saved.` };
    }
    columns.push({ title, kind: kindOf(title), total });
    colIndex.push(c);
  }
  if (columns.length === 0) return { ok: false, error: "No homework or test columns found after Roll and Name." };

  const byRoll = new Map(students.map((s) => [s.roll, s.id]));
  const seen = new Set<number>();
  const good: GoodRow[] = [];
  const rejected: Problem[] = [];
  const notFilled: { roll: number; title: string }[] = [];

  for (let r = headerAt + 2; r < cells.length; r++) {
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

    const out: GoodRow["cells"] = [];
    const errors: string[] = [];
    columns.forEach((col, i) => {
      const check = checkMark(rest[i], col.total);
      if (check.kind === "error") errors.push(`${col.title}: ${check.message}`);
      else if (check.kind === "empty") {
        out.push(null);
        notFilled.push({ roll, title: col.title });
      } else if (check.kind === "not_submitted") out.push({ status: "not_submitted", marks: null });
      else out.push({ status: "submitted", marks: check.marks });
    });
    if (errors.length) rejected.push({ row: sheetRow, roll: rollText, reason: errors.join("; ") });
    else good.push({ roll, studentId, cells: out });
  }

  return { ok: true, columns, good, rejected, notFilled };
}

// The rows of an empty template for one class and subject
export function templateRows(students: { roll: number; name: string }[], titles: string[], totals: (number | "")[]): (string | number)[][] {
  return [
    ["Roll", "Name", ...titles],
    ["Total marks", "", ...totals],
    ...students.map((s) => [s.roll, s.name, ...titles.map(() => "")]),
  ];
}
