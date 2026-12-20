// lib/guardian-message.ts
// The Bangla SMS to a guardian: ready-made texts and checks (texts and idea from Sumiaya's version).
// No AI here: the AI's possible reasons are for the teacher only and never go to a guardian.
// The text stays general on purpose. Marks, fees and absences are for the talk with the teacher,
// because anyone holding the phone can read an SMS.

import { blockedWord } from "./ai/check";
import type { RuleId } from "./types";

export const SMS_LIMIT = 70; // one Bangla SMS (a longer text is charged as 2 or more)

// One text for each combination of warning signs. Every one fits one SMS (checked in the test).
const READY: Record<string, string> = {
  absence: "উপস্থিতি নিয়ে কথা বলা দরকার। অনুগ্রহ করে শিক্ষকের সঙ্গে যোগাযোগ করুন।",
  marks: "পড়াশোনায় সহায়তা প্রয়োজন। অনুগ্রহ করে শিক্ষকের সঙ্গে কথা বলুন।",
  fees: "সন্তানের সহায়তার বিষয়ে শিক্ষকের সঙ্গে কথা বলুন। আমরা পাশে আছি।",
  repeating: "পড়াশোনার অগ্রগতি নিয়ে শিক্ষকের সঙ্গে একটু কথা বলুন। ধন্যবাদ।",
  "absence+fees": "উপস্থিতি ও সহায়তা নিয়ে শিক্ষকের সঙ্গে কথা বলুন। আমরা পাশে আছি।",
  "absence+marks": "উপস্থিতি ও পড়াশোনা নিয়ে শিক্ষকের সঙ্গে দ্রুত কথা বলুন। ধন্যবাদ।",
  "absence+repeating": "উপস্থিতি ও অগ্রগতি নিয়ে শিক্ষকের সঙ্গে একটু কথা বলুন। ধন্যবাদ।",
  "fees+marks": "পড়াশোনা ও সহায়তা নিয়ে শিক্ষকের সঙ্গে কথা বলুন। আমরা পাশে আছি।",
  "fees+repeating": "অগ্রগতি ও সহায়তা নিয়ে শিক্ষকের সঙ্গে কথা বলুন। আমরা পাশে আছি।",
  "marks+repeating": "পড়াশোনার অগ্রগতি ও সহায়তা নিয়ে শিক্ষকের সঙ্গে কথা বলুন।",
  "absence+fees+marks": "উপস্থিতি ও পড়াশোনায় সহায়তা দরকার। শিক্ষকের সঙ্গে কথা বলুন।",
  "absence+fees+repeating": "উপস্থিতি ও অগ্রগতি নিয়ে শিক্ষকের সঙ্গে কথা বলুন। আমরা পাশে আছি।",
  "absence+marks+repeating": "উপস্থিতি ও পড়াশোনা নিয়ে শিক্ষকের সঙ্গে দ্রুত যোগাযোগ করুন।",
  "fees+marks+repeating": "পড়াশোনার অগ্রগতিতে সহায়তা দরকার। শিক্ষকের সঙ্গে কথা বলুন।",
  "absence+fees+marks+repeating": "শিক্ষার্থীর সহায়তায় আপনার সঙ্গে কথা বলা জরুরি। শিক্ষকের সাথে মিলুন।",
};
// No warning sign, only a homework or test note
const GENERAL = "শিক্ষার্থীর কিছু সহায়তা লাগতে পারে। শিক্ষকের সঙ্গে কথা বলুন।";

export const READY_TEXTS = { ...READY, general: GENERAL };

export function readyText(rules: RuleId[]): string {
  return READY[[...new Set(rules)].sort().join("+")] ?? GENERAL;
}

// Length the way a phone counts it
export const smsLength = (text: string): number => text.trim().length;

const tidy = (s: string) => s.normalize("NFC").replace(/[\u200c\u200d]/g, "");

// Fees and leaving school. Whole words only, with the usual endings: "ফি" and "ফির" (of the fee) are stopped,
// but "ফিরে" (back) and "অফিসে" (at the office) only contain the same letters and are fine.
const PRIVATE_BN = ["ফি", "ফিস", "বেতন", "বকেয়া", "টাকা", "পাওনা"];
const LEAVING_BN = ["ছেড়ে", "ছাড়ে", "ছাড়বে", "ছাড়া", "ঝরে"];
const ENDINGS = ["", "র", "এর", "ের", "য়ের", "তে", "ও", "ই", "টা", "টি", "টার", "টির", "গুলো"];
const whole = (words: string[]) => new Set(words.flatMap((w) => ENDINGS.map((e) => tidy(w + e))));
const MONEY = whole(PRIVATE_BN);
const LEAVING = whole(LEAVING_BN);
const SCHOOL = tidy("স্কুল");
const MONEY_EN = /\b(fees?|money|taka|tk|bdt|payments?|dues|unpaid)\b/i;

// Everything that must be fixed before the teacher can approve, in plain words. [] = fine.
// The teacher still reads it: code cannot judge the tone of a message.
export function messageProblems(text: string): string[] {
  const t = tidy(text).trim();
  if (!t) return ["The message is empty."];
  const out: string[] = [];
  const over = smsLength(text) - SMS_LIMIT;
  if (over > 0) out.push(`Too long for one SMS: remove ${over} character${over === 1 ? "" : "s"}.`);
  const bangla = (t.match(/[\u0980-\u09ff]/g) ?? []).length;
  if (bangla <= (t.match(/[a-z]/gi) ?? []).length) out.push("Write the message in Bangla.");
  if (/\d|[০-৯]/.test(t)) out.push("Leave out numbers: discuss marks, absences and amounts in person.");

  const words = t.match(/[\u0980-\u09ff]+/g) ?? [];
  const money = words.find((w) => MONEY.has(w)) ?? t.match(MONEY_EN)?.[0];
  if (money) out.push(`Leave out “${money}”: discuss fees in person, not by SMS.`);
  // "স্কুল ছেড়ে" = leave school. The same verb is fine in other sentences.
  const leaving = words.find((w, i) => LEAVING.has(w) && words.slice(Math.max(0, i - 2), i).some((x) => x.startsWith(SCHOOL)));
  const blocked = blockedWord(t) ?? leaving;
  if (blocked) out.push(`Leave out “${blocked}”: it can sound like blame or a prediction.`);
  return out;
}
