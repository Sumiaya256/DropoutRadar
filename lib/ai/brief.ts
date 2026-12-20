// lib/ai/brief.ts
// Step 1 of the AI explanation, done by our code: everything the AI may know about one student.
//   patterns = the warning signs and gaps our rules found, with exact numbers
//   facts    = the same patterns, what stands out (clues.ts) and the last 6 weeks (history.ts), numbered F1, F2 … so that each
//              reason the AI writes can point to the facts behind it
//   reasons, actions = our own list, used ONLY for the ready-made text. The AI never sees it.
// The brief holds no name, roll number or phone number.

import { homeworkVsTest } from "../patterns/homework-vs-test";
import { factsFor } from "../risk/from-records";
import { marksFell, oneDecimal } from "../risk/rules";
import type { ClassRows, StudentRow } from "../rows";
import type { Day } from "../entry";
import { findClues } from "./clues";
import { historyFacts } from "./history";
import { PATTERNS, type ActionId, type PatternId, type ReasonId, type Text } from "./lists";

export type Fact = Text & { id: string; money?: boolean; clue?: boolean }; // clue = from clues.ts

export type Brief = {
  patterns: { id: PatternId; evidence: Text; fact: string }[]; // fact = its number in facts, e.g. "F1"
  facts: Fact[];
  day: Day | null; // the weekday that stands out in the absences, if any
  learningFits: boolean; // false = marks are steady and no test is a problem, so "does not understand" does not fit
  reasons: ReasonId[]; // our list for this student: ready-made text only
  actions: ActionId[];
};

const BN = "০১২৩৪৫৬৭৮৯";
// "54.0" → "৫৪.০"
export const toBangla = (s: string | number): string => String(s).replace(/[0-9]/g, (d) => BN[Number(d)]);

export function buildBrief(rows: ClassRows, student: StudentRow, asOf: string): Brief | null {
  const { facts: f } = factsFor(rows, student, asOf);
  const gaps = homeworkVsTest(rows, student.id, asOf);
  const patterns: Brief["patterns"] = [];
  const add = (id: PatternId, en: string, bn: string) =>
    patterns.push({ id, evidence: { en, bn: toBangla(bn) }, fact: `F${patterns.length + 1}` });
  const pct = (n: number) => `${oneDecimal(n)}%`;

  for (const g of gaps) {
    if (g.kind === "homework_high_tests_low") {
      const [hw, test] = [g.homeworkAverage!, g.testAverage!];
      add(g.kind, g.text, `এ পর্যন্ত বাড়ির কাজের গড় ${pct(hw)}, কিন্তু প্রতিটি বিষয়ের সর্বশেষ পরীক্ষার গড় ${pct(test)}: ${oneDecimal(hw - test)} পয়েন্ট কম`);
    } else {
      const share = pct((g.handedIn / g.given) * 100);
      add(g.kind, g.text, `এ পর্যন্ত সব পরীক্ষার গড় ${pct(g.testAverage!)}, কিন্তু ${g.given}টির মধ্যে ${g.handedIn}টি বাড়ির কাজ জমা হয়েছে (${share})`);
    }
  }

  const fell = marksFell(f);
  const absent = f.unexplainedAbsencesLast10 >= 3;
  if (fell) {
    const [prev, cur] = [f.previousPercent!, f.currentPercent!];
    const drop = pct(((prev - cur) / prev) * 100);
    const points = oneDecimal(prev - cur);
    const en = `The average of the newest test in each subject fell from ${pct(prev)} to ${pct(cur)}: ${points} points lower, a drop of ${drop} of the earlier average`;
    const bn = `প্রতিটি বিষয়ের সর্বশেষ পরীক্ষার গড় ${pct(prev)} থেকে কমে ${pct(cur)} হয়েছে: ${points} পয়েন্ট কম, অর্থাৎ আগের গড়ের ${drop} কমেছে`;
    if (absent) {
      add(
        "falling_with_absences",
        `${en}, with ${f.unexplainedAbsencesLast10} unexplained absences in the last 10 school days`,
        `${bn}, আর শেষ 10 স্কুল দিনে ${f.unexplainedAbsencesLast10} দিন কারণ না জানিয়ে অনুপস্থিত`,
      );
    } else add("falling_no_absences", en, bn);
  }
  if (f.failedSubjects >= 2) {
    add("failing", `Newest test below 33% in ${f.failedSubjects} subjects`, `${f.failedSubjects}টি বিষয়ে সর্বশেষ পরীক্ষায় 33%-এর কম`);
  }
  if (absent && !fell) {
    add(
      "absences",
      `Absent without explanation ${f.unexplainedAbsencesLast10} of the last 10 school days`,
      `শেষ 10 স্কুল দিনের মধ্যে ${f.unexplainedAbsencesLast10} দিন কারণ না জানিয়ে অনুপস্থিত`,
    );
  }
  if (f.feeMonthsLate >= 2) add("fees", `School fees ${f.feeMonthsLate} months late`, `স্কুলের বেতন ${f.feeMonthsLate} মাস বাকি`);
  if (f.repeatingClass) add("repeating", "Repeating the class this year", "এ বছর একই শ্রেণিতে আবার পড়ছে");

  if (patterns.length === 0) return null;

  const feesLate = f.feeMonthsLate >= 1;
  const offered = patterns.map((p) => PATTERNS[p.id]);
  const facts: Fact[] = patterns.map((p) => ({ id: p.fact, ...p.evidence, money: p.id === "fees" }));
  const history = historyFacts(rows, student, asOf);
  const clues = findClues(history.six);
  for (const c of clues.facts) facts.push({ ...c, bn: toBangla(c.bn), id: `F${facts.length + 1}`, clue: true });
  for (const h of history.facts) facts.push({ ...h, bn: toBangla(h.bn), id: `F${facts.length + 1}` });
  const testTrouble = patterns.some((p) => !["absences", "fees", "tests_high_homework_missing"].includes(p.id));
  return {
    patterns,
    facts,
    day: clues.day,
    learningFits: testTrouble || !clues.marksSteady,
    reasons: [...new Set(offered.flatMap((p) => p.reasons))].filter((r) => r !== "money_worries" || feesLate),
    actions: [...new Set(offered.flatMap((p) => p.actions))].filter((a) => a !== "fee_talk" || feesLate),
  };
}

// The facts as one line of text. A saved answer keeps it, so we can tell when the numbers have changed.
export function factsKey(b: Brief): string {
  return b.facts.map((x) => `${x.id}: ${x.en}`).join(" | ");
}
