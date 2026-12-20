// lib/ai/history.ts
// The student's last 6 weeks as short facts, for the AI to reason about: absences by day, fees,
// homework week by week, and tests and homework per subject. Our code writes every fact in
// English and Bangla, so no number on the screen is ever written by the AI.
// No name, roll, phone number or homework title is in here.

import { addDays } from "../dates";
import { DAY_NAME, readDays, type Day, type DayMark } from "../entry";
import { indexResults, percentOf } from "../risk/from-records";
import { oneDecimal } from "../risk/rules";
import type { ClassRows, StudentRow, WeeklyRow } from "../rows";
import type { Text } from "./lists";

export const DAY_BN: Record<Day, string> = { Su: "রবিবার", Mo: "সোমবার", Tu: "মঙ্গলবার", We: "বুধবার", Th: "বৃহস্পতিবার" };
export const SUBJECT_BN: Record<string, string> = {
  Bangla: "বাংলা",
  English: "ইংরেজি",
  Mathematics: "গণিত",
  Science: "বিজ্ঞান",
  "Bangladesh and Global Studies": "বাংলাদেশ ও বিশ্বপরিচয়",
  ICT: "তথ্য ও যোগাযোগ প্রযুক্তি",
};

// money = this fact shows late fees, so a reason about money may point to it (see check.ts)
export type HistoryFact = Text & { money?: boolean };

// The same six weeks as numbers, for clues.ts
export type SixWeeks = {
  weeks: WeeklyRow[]; // oldest first
  perWeek: { given: number; handed: number }[]; // homework
  subjects: { name: string; tests: number[]; homework: number | null }[]; // percents, oldest test first
};

export function historyFacts(rows: ClassRows, student: StudentRow, asOf: string): { facts: HistoryFact[]; six: SixWeeks } {
  const subjects: SixWeeks["subjects"] = [];
  const out: HistoryFact[] = [];
  const weeks = rows.weekly
    .filter((w) => w.student_id === student.id && w.week_start <= asOf)
    .sort((a, b) => a.week_start.localeCompare(b.week_start))
    .slice(-6);
  const n = weeks.length;

  if (n > 0) {
    // "Monday 6 times, Tuesday 2 times"
    const byDay = (mark: DayMark): Text => {
      const count = new Map<Day, number>();
      for (const w of weeks) {
        for (const [d, m] of Object.entries(readDays(w)) as [Day, DayMark][]) if (m === mark) count.set(d, (count.get(d) ?? 0) + 1);
      }
      const days = (Object.keys(DAY_NAME) as Day[]).filter((d) => count.has(d));
      if (days.length === 0) return { en: "", bn: "" };
      return {
        en: ` (${days.map((d) => `${DAY_NAME[d]} ${count.get(d)} time${count.get(d) === 1 ? "" : "s"}`).join(", ")})`,
        bn: ` (${days.map((d) => `${DAY_BN[d]} ${count.get(d)} বার`).join(", ")})`,
      };
    };

    if (weeks.some((w) => w.unexplained_absences > 0)) {
      const list = weeks.map((w) => w.unexplained_absences).join(", ");
      const days = byDay("absent");
      const total = weeks.reduce((sum, w) => sum + w.unexplained_absences, 0);
      out.push({
        en: `Unexplained absences in the last ${n} weeks: ${total} day${total === 1 ? "" : "s"} in total${days.en}. Week by week, oldest first: ${list}`,
        bn: `শেষ ${n} সপ্তাহে কারণ না জানিয়ে অনুপস্থিত: মোট ${total} দিন${days.bn}। প্রতি সপ্তাহে, পুরোনো থেকে নতুন: ${list}`,
      });
    } else {
      out.push({ en: `No unexplained absences in the last ${n} weeks`, bn: `শেষ ${n} সপ্তাহে কারণ না জানিয়ে অনুপস্থিতি নেই` });
    }

    const excused = weeks.reduce((sum, w) => sum + w.excused_absences, 0);
    if (excused > 0) {
      const days = byDay("excused");
      out.push({
        en: `Excused absent days in the last ${n} weeks: ${excused}${days.en}`,
        bn: `শেষ ${n} সপ্তাহে কারণ জানিয়ে অনুপস্থিত: ${excused} দিন${days.bn}`,
      });
    }

    if (weeks.some((w) => w.fee_months_due > 0)) {
      const list = weeks.map((w) => w.fee_months_due).join(", ");
      out.push({
        en: `Months of school fees late in each of the last ${n} weeks, oldest first: ${list}`,
        bn: `শেষ ${n} সপ্তাহে স্কুলের বেতন কত মাস বাকি, পুরোনো থেকে নতুন: ${list}`,
        money: weeks[n - 1].fee_months_due > 0,
      });
    } else {
      out.push({ en: `No school fees late in the last ${n} weeks`, bn: `শেষ ${n} সপ্তাহে স্কুলের বেতন বাকি নেই` });
    }
  }

  // Homework and tests up to the end of this week. AB (absent that day) is left out, as in our rules.
  const mine = indexResults(rows.results).get(student.id) ?? new Map();
  const taken = rows.assessments
    .filter((a) => a.given_on <= addDays(asOf, 6))
    .sort((a, b) => a.given_on.localeCompare(b.given_on) || a.title.localeCompare(b.title, "en", { numeric: true }))
    .flatMap((a) => {
      const r = mine.get(a.id);
      return r && r.status !== "absent" ? [{ a, r, pct: percentOf(r, a) }] : [];
    });

  const perWeek = weeks.flatMap((w) => {
    const hw = taken.filter((x) => x.a.kind === "homework" && x.a.given_on >= w.week_start && x.a.given_on <= addDays(w.week_start, 6));
    return hw.length ? [{ given: hw.length, handed: hw.filter((x) => x.pct !== null).length }] : [];
  });
  if (perWeek.length > 1) {
    out.push({
      en: `Homework handed in week by week, oldest first: ${perWeek.map((w) => `${w.handed} of ${w.given}`).join(", ")}`,
      bn: `প্রতি সপ্তাহে জমা দেওয়া বাড়ির কাজ, পুরোনো থেকে নতুন: ${perWeek.map((w) => `${w.given}টির মধ্যে ${w.handed}টি`).join(", ")}`,
    });
  }

  for (const subject of rows.subjects) {
    const own = taken.filter((x) => x.a.subject_id === subject.id);
    const tests = own.filter((x) => x.a.kind === "test" && x.pct !== null).slice(-4);
    const hw = own.filter((x) => x.a.kind === "homework");
    const done = hw.flatMap((x) => (x.pct === null ? [] : [x.pct]));
    subjects.push({ name: subject.name, tests: tests.map((t) => t.pct!), homework: done.length ? done.reduce((s, x) => s + x, 0) / done.length : null });
    const en: string[] = [];
    const bn: string[] = [];
    if (tests.length) {
      const list = tests.map((t) => `${oneDecimal(t.pct!)}%`).join(", ");
      en.push(`tests ${list}${tests.length > 1 ? " (oldest first)" : ""}`);
      bn.push(`পরীক্ষা ${list}${tests.length > 1 ? " (পুরোনো থেকে নতুন)" : ""}`);
    }
    if (hw.length) {
      const avg = done.length ? `${oneDecimal(done.reduce((s, x) => s + x, 0) / done.length)}%` : "";
      en.push(`homework ${done.length} of ${hw.length} handed in${avg && `, average ${avg}`}`);
      bn.push(`বাড়ির কাজ ${hw.length}টির মধ্যে ${done.length}টি জমা${avg && `, গড় ${avg}`}`);
    }
    if (en.length) out.push({ en: `${subject.name}: ${en.join("; ")}`, bn: `${SUBJECT_BN[subject.name] ?? subject.name}: ${bn.join("; ")}` });
  }
  return { facts: out, six: { weeks, perWeek, subjects } };
}
