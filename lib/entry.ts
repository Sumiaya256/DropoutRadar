// lib/entry.ts
// Pure helpers for the weekly entry page, kept apart so they can be tested.

import type { WeeklyRow } from "./rows";
import { SCHOOL_DAYS } from "./dates";

export type DayMark = "present" | "absent" | "excused";
export type Day = (typeof SCHOOL_DAYS)[number];

// absent_days "Mo,Tu,We-E" → Mo, Tu unexplained; We excused.
// Older rows (the seed) list excused days without "-E": the first N plain days are the
// unexplained ones (N = unexplained_absences), any plain days after that are excused.
export function readDays(row: Pick<WeeklyRow, "absent_days" | "unexplained_absences"> | undefined): Record<Day, DayMark> {
  const marks = Object.fromEntries(SCHOOL_DAYS.map((d) => [d, "present"])) as Record<Day, DayMark>;
  if (!row?.absent_days) return marks;
  let plainLeft = row.unexplained_absences;
  for (const raw of row.absent_days.split(",").map((t) => t.trim())) {
    const excused = raw.endsWith("-E");
    const day = (excused ? raw.slice(0, -2) : raw) as Day;
    if (!SCHOOL_DAYS.includes(day)) continue;
    if (excused) marks[day] = "excused";
    else if (plainLeft > 0) {
      marks[day] = "absent";
      plainLeft -= 1;
    } else marks[day] = "excused";
  }
  return marks;
}

export function writeDays(marks: Record<Day, DayMark>): { absent_days: string | null; unexplained: number; excused: number } {
  const tokens: string[] = [];
  let unexplained = 0;
  let excused = 0;
  for (const d of SCHOOL_DAYS) {
    if (marks[d] === "absent") {
      tokens.push(d);
      unexplained += 1;
    } else if (marks[d] === "excused") {
      tokens.push(`${d}-E`);
      excused += 1;
    }
  }
  return { absent_days: tokens.length ? tokens.join(",") : null, unexplained, excused };
}

// Tap a day: present → absent (unexplained) → excused → present
export function nextMark(m: DayMark): DayMark {
  return m === "present" ? "absent" : m === "absent" ? "excused" : "present";
}

// A typed mark: "" = not filled in, "NS" = not submitted, else a number from 0 to the total
export type MarkCheck =
  | { kind: "empty" }
  | { kind: "not_submitted" }
  | { kind: "marks"; marks: number }
  | { kind: "error"; message: string };

export function checkMark(text: string, total: number): MarkCheck {
  const t = text.trim();
  if (t === "") return { kind: "empty" };
  if (/^ns$/i.test(t)) return { kind: "not_submitted" };
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { kind: "error", message: `"${t}" is not a number (use NS for not submitted)` };
  const marks = Number(t);
  if (marks > total) return { kind: "error", message: `${marks} is more than the total ${total}` };
  return { kind: "marks", marks };
}

// "HW 18" → "HW 19"; "CT 3" → "CT 4"; nothing yet → "HW 1" / "CT 1"
export function nextTitle(kind: "homework" | "test", titles: string[]): string {
  const prefix = kind === "homework" ? "HW" : "CT";
  const nums = titles.map((t) => t.match(new RegExp(`^${prefix}\\s*(\\d+)$`))?.[1]).filter(Boolean).map(Number);
  return `${prefix} ${nums.length ? Math.max(...nums) + 1 : 1}`;
}
