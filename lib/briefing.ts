// lib/briefing.ts
// The short class briefing above the risk list (idea from Sumiaya's version).
// No AI: our code counts the warning signs and picks one set action for each,
// so the numbers are always right and it works without internet to any AI service.

import { addDays } from "./dates";
import { scoreClass, weeksWithRecords, type StudentResult } from "./risk/from-records";
import type { ClassRows } from "./rows";
import type { RuleId } from "./types";

type Text = { en: string; bn: string };
export type Priority = Text & { rule: RuleId; count: number; students: { id: string; name: string }[] };
export type Briefing = { summary: Text; change: Text | null; priorities: Priority[] };

const SIGNS: { rule: RuleId; name: Text; action: Text }[] = [
  {
    rule: "absence",
    name: { en: "unexplained absences", bn: "কারণ না জানিয়ে অনুপস্থিতি" },
    action: { en: "Ask the student and the guardian what is keeping them away.", bn: "কেন আসতে পারছে না, শিক্ষার্থী ও অভিভাবকের কাছে জানুন।" },
  },
  {
    rule: "marks",
    name: { en: "falling or failed tests", bn: "পরীক্ষায় নম্বর কমা বা ফেল" },
    action: { en: "Find the topics they missed and plan extra help.", bn: "কোন পাঠে ঘাটতি আছে দেখুন এবং বাড়তি সহায়তা দিন।" },
  },
  {
    rule: "fees",
    name: { en: "late fees", bn: "বেতন বাকি" },
    action: { en: "Talk privately about a stipend or paying in parts.", bn: "উপবৃত্তি বা কিস্তিতে বেতন দেওয়া নিয়ে আলাদা করে কথা বলুন।" },
  },
  {
    rule: "repeating",
    name: { en: "repeating the class", bn: "একই শ্রেণিতে আবার পড়া" },
    action: { en: "Ask what was hard last year and check it again.", bn: "গত বছর কী কঠিন ছিল জানুন এবং আবার দেখুন।" },
  },
];

const bnNumber = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
const students = (n: number) => `${n} student${n === 1 ? "" : "s"}`;

export function classBriefing(scored: StudentResult[], before: StudentResult[] | null): Briefing {
  const flagged = scored.filter((s) => s.risk.level !== "green");
  const red = flagged.filter((s) => s.risk.level === "red").length;
  const amber = flagged.length - red;

  // Every sign that flagged somebody, the most common first. None is left out.
  const priorities = SIGNS.map(({ rule, action }) => {
    const who = scored.filter((s) => s.risk.hits.some((h) => h.rule === rule));
    return { rule, ...action, count: who.length, students: who.map((s) => ({ id: s.student.id, name: s.student.name })) };
  })
    .filter((p) => p.count > 0)
    .sort((a, b) => b.count - a.count);

  if (flagged.length === 0) {
    return { summary: { en: "Nobody is Red or Amber this week.", bn: "এই সপ্তাহে কেউ লাল বা হলুদ তালিকায় নেই।" }, change: changeSince(scored, before), priorities };
  }

  const most = priorities.filter((p) => p.count === priorities[0].count).map((p) => SIGNS.find((s) => s.rule === p.rule)!.name);
  const n = priorities[0].count;
  return {
    summary: {
      en: `${flagged.length} of ${students(scored.length)} need${flagged.length === 1 ? "s" : ""} attention: ${red} Red and ${amber} Amber. Most common warning sign: ${most.map((m) => m.en).join(", ")} (${students(n)}).`,
      bn: `${bnNumber(scored.length)} জনের মধ্যে ${bnNumber(flagged.length)} জনের দিকে নজর দরকার: ${bnNumber(red)} জন লাল, ${bnNumber(amber)} জন হলুদ। সবচেয়ে বেশি দেখা সংকেত: ${most.map((m) => m.bn).join(", ")} (${bnNumber(n)} জন)।`,
    },
    change: changeSince(scored, before),
    priorities,
  };
}

// Who is flagged now but was Green the week before
function changeSince(scored: StudentResult[], before: StudentResult[] | null): Text | null {
  if (!before) return null;
  const wasGreen = new Set(before.filter((s) => s.risk.level === "green").map((s) => s.student.id));
  const fresh = scored.filter((s) => s.risk.level !== "green" && wasGreen.has(s.student.id));
  if (fresh.length === 0) return { en: "Nobody new since the week before.", bn: "আগের সপ্তাহের পর নতুন কেউ নেই।" };
  return {
    en: `New since the week before: ${fresh.map((s) => s.student.name).join(", ")}.`,
    bn: `আগের সপ্তাহের পর নতুন: ${bnNumber(fresh.length)} জন।`,
  };
}

// The briefing for one week. The comparison needs a record for the week just before it.
export function briefingFor(rows: ClassRows, asOf: string, scored = scoreClass(rows, asOf)): Briefing {
  const last = addDays(asOf, -7);
  return classBriefing(scored, weeksWithRecords(rows.weekly).includes(last) ? scoreClass(rows, last) : null);
}
