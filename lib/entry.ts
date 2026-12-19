// lib/entry.ts
// Pure helpers for the weekly entry page, kept apart so they can be tested.

import type { WeeklyRow } from "./rows";
import { SCHOOL_DAYS, addDays } from "./dates";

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

// One mark, typed or from Excel:
//   ""  = not marked yet (never guessed)
//   NS  = homework not handed in (counts against the student). Not used for a test.
//   AB  = absent that day (left out: homework is not counted as missing, a test is not counted)
//   a number from 0 to the total (0 is a real mark)
export type MarkCheck =
  | { kind: "empty" }
  | { kind: "not_submitted" }
  | { kind: "absent" }
  | { kind: "marks"; marks: number }
  | { kind: "error"; message: string };

export function checkMark(text: string, total: number, type: "homework" | "test" = "homework"): MarkCheck {
  const t = text.trim();
  if (t === "") return { kind: "empty" };
  if (/^ab$/i.test(t)) return { kind: "absent" };
  if (/^ns$/i.test(t)) {
    return type === "homework" ? { kind: "not_submitted" } : { kind: "error", message: "NS is for homework. For a test, use AB (absent) or a mark" };
  }
  if (!/^\d+(\.\d{1,2})?$/.test(t)) {
    const codes = type === "homework" ? "a mark, NS (not handed in), AB (absent)" : "a mark, AB (absent)";
    return { kind: "error", message: `"${t}" is not allowed: use ${codes}, or leave it empty` };
  }
  const marks = Number(t);
  if (marks > total) return { kind: "error", message: `${marks} is more than the total ${total}` };
  return { kind: "marks", marks };
}

// What a saved result looks like in a box: "8", "NS" or "AB"
export function markText(r: { status: string; marks: number | null }): string {
  return r.status === "not_submitted" ? "NS" : r.status === "absent" ? "AB" : String(r.marks ?? "");
}

// ---------- Which days were entered ----------
// days_entered "Su,Mo,Tu-H" → Su, Mo entered; Tu entered as "no school". null → all 5 entered (older rows).

export type DaysEntered = { entered: Set<Day>; holidays: Set<Day> };

export function readEntered(row: Pick<WeeklyRow, "days_entered"> | undefined): DaysEntered {
  if (!row) return { entered: new Set(), holidays: new Set() };
  if (row.days_entered === null || row.days_entered === undefined) return { entered: new Set(SCHOOL_DAYS), holidays: new Set() };
  const entered = new Set<Day>();
  const holidays = new Set<Day>();
  for (const raw of row.days_entered.split(",").map((t) => t.trim())) {
    const holiday = raw.endsWith("-H");
    const day = (holiday ? raw.slice(0, -2) : raw) as Day;
    if (!SCHOOL_DAYS.includes(day)) continue;
    entered.add(day);
    if (holiday) holidays.add(day);
  }
  return { entered, holidays };
}

// Always in Su→Th order. Never empty: a row is only saved once at least one day is entered.
export function writeEntered({ entered, holidays }: DaysEntered): string {
  const tokens = SCHOOL_DAYS.filter((d) => entered.has(d)).map((d) => (holidays.has(d) ? `${d}-H` : d));
  if (tokens.length === 0) throw new Error("writeEntered: no day entered");
  return tokens.join(",");
}

// The school days of this week up to today (all 5 for a past week)
export function daysSoFar(weekStart: string, today: string): Day[] {
  return SCHOOL_DAYS.filter((_, i) => addDays(weekStart, i) <= today);
}

// For the whole class: days so far that nobody has entered yet, and the holidays
export function classDays(weekRows: Pick<WeeklyRow, "days_entered">[], weekStart: string, today: string): { missing: Day[]; holidays: Day[] } {
  const entered = new Set<Day>();
  const holidays = new Set<Day>();
  for (const r of weekRows) {
    const e = readEntered(r);
    e.entered.forEach((d) => entered.add(d));
    e.holidays.forEach((d) => holidays.add(d));
  }
  return {
    missing: daysSoFar(weekStart, today).filter((d) => !entered.has(d)),
    holidays: SCHOOL_DAYS.filter((d) => holidays.has(d)),
  };
}

// Full day names for messages: "We" → "Wednesday"
export const DAY_NAME: Record<Day, string> = { Su: "Sunday", Mo: "Monday", Tu: "Tuesday", We: "Wednesday", Th: "Thursday" };

// "HW 18" → "HW 19"; "CT 3" → "CT 4"; nothing yet → "HW 1" / "CT 1"
export function nextTitle(kind: "homework" | "test", titles: string[]): string {
  const prefix = kind === "homework" ? "HW" : "CT";
  const nums = titles.map((t) => t.match(new RegExp(`^${prefix}\\s*(\\d+)$`))?.[1]).filter(Boolean).map(Number);
  return `${prefix} ${nums.length ? Math.max(...nums) + 1 : 1}`;
}

// ---------- Saving one day (daily tab) ----------

export type DayFields = Pick<WeeklyRow, "absent_days" | "unexplained_absences" | "excused_absences" | "days_entered" | "fee_months_due">;

// One student's weekly row after entering one day. Other days stay as they were.
// "holiday" = no school that day: entered, never an absence.
// Fees are kept from this week's row, or carried from the latest row before it.
export function saveDay(existing: WeeklyRow | undefined, feesBefore: number, day: Day, mark: DayMark | "holiday"): DayFields {
  const marks = readDays(existing);
  const e = readEntered(existing);
  marks[day] = mark === "holiday" ? "present" : mark;
  e.entered.add(day);
  if (mark === "holiday") e.holidays.add(day);
  else e.holidays.delete(day);
  const d = writeDays(marks);
  return {
    absent_days: d.absent_days,
    unexplained_absences: d.unexplained,
    excused_absences: d.excused,
    days_entered: writeEntered(e),
    fee_months_due: existing?.fee_months_due ?? feesBefore,
  };
}

// The weekly grid enters every school day so far (never a day still to come); holidays stay.
export function weekEntered(existing: Pick<WeeklyRow, "days_entered"> | undefined, weekStart: string, today: string): string {
  const e = readEntered(existing);
  for (const d of daysSoFar(weekStart, today)) e.entered.add(d);
  return writeEntered(e);
}
