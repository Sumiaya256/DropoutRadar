// lib/ai/clues.ts
// What stands out in the last 6 weeks, in plain words: when the absences began, whether one weekday
// repeats, what happened to fees, tests and homework at the same time.
// Our code finds these, because small AI models miss patterns in rows of numbers like "0, 0, 0, 0, 1, 2".
// The AI builds its reasons on them, and check.ts drops a reason that says the opposite.

import { DAY_NAME, readDays, type Day } from "../entry";
import { DAY_BN, SUBJECT_BN, type HistoryFact, type SixWeeks } from "./history";

export type Clues = {
  facts: HistoryFact[];
  day: Day | null; // the weekday most absences fall on, or null when no day stands out
  marksSteady: boolean; // no subject went down by 5 points or more
};

const sum = (list: number[]) => list.reduce((s, x) => s + x, 0);
const andEn = (list: string[]) => (list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
const andBn = (list: string[]) => (list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} ও ${list.at(-1)}`);

export function findClues({ weeks, perWeek, subjects }: SixWeeks): Clues {
  const facts: HistoryFact[] = [];
  const n = weeks.length;

  // Absences: when, and on which day
  const absent = weeks.map((w) => w.unexplained_absences);
  const total = sum(absent);
  const before = sum(absent.slice(0, -2));
  const recent = total - before;
  let day: Day | null = null;
  if (total === 1 || total === 2) {
    facts.push({ en: `Only ${total} unexplained absence${total === 1 ? "" : "s"} in these weeks, so there is no pattern in the absences`, bn: `এই সপ্তাহগুলোতে মাত্র ${total} দিন কারণ না জানিয়ে অনুপস্থিত, তাই অনুপস্থিতিতে কোনো ধরন নেই` });
  }
  if (total >= 3) {
    if (n >= 4 && before === 0) {
      facts.push({ en: `All unexplained absences are in the last 2 weeks; there were none in the ${n - 2} weeks before`, bn: `কারণ না জানিয়ে সব অনুপস্থিতি শেষ 2 সপ্তাহে; আগের ${n - 2} সপ্তাহে একটিও ছিল না` });
    } else if (n >= 4 && recent / 2 >= (1.5 * before) / (n - 2)) {
      facts.push({ en: "The student was absent in earlier weeks too, but more often in the last 2 weeks", bn: "শিক্ষার্থী আগের সপ্তাহগুলোতেও অনুপস্থিত ছিল, তবে শেষ 2 সপ্তাহে আরও বেশি" });
    } else {
      facts.push({ en: "The unexplained absences are spread over these weeks, not only recent", bn: "কারণ না জানিয়ে অনুপস্থিতি শুধু সম্প্রতি নয়, এই সপ্তাহগুলো জুড়ে ছড়িয়ে আছে" });
    }

    const count = new Map<Day, number>();
    for (const w of weeks) for (const [d, mark] of Object.entries(readDays(w)) as [Day, string][]) if (mark === "absent") count.set(d, (count.get(d) ?? 0) + 1);
    const known = sum([...count.values()]);
    const [top, times] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    if (top && times >= 3 && times / known >= 0.6) {
      day = top;
      facts.push({ en: `Most of these absences are on a ${DAY_NAME[top]}`, bn: `এই অনুপস্থিতির বেশির ভাগই ${DAY_BN[top]}` });
    } else if (known >= 3) {
      facts.push({ en: "The absences are on different weekdays: no single day stands out", bn: "অনুপস্থিতিগুলো সপ্তাহের বিভিন্ন দিনে: কোনো একটি দিন আলাদা করে চোখে পড়ে না" });
    }
  }

  // Fees: did they grow, and did absences grow in the same week?
  const fees = weeks.map((w) => w.fee_months_due);
  const rise = fees.findLastIndex((x, i) => i > 0 && x > fees[i - 1]);
  if (rise > 0 && fees[n - 1] > 0) {
    const [from, to] = [fees[rise - 1], fees[rise]];
    const together = total >= 3 && absent[rise] > absent[rise - 1];
    const began = sum(absent.slice(0, rise)) === 0;
    facts.push({
      en: `School fees went from ${from} to ${to} months late${together ? ` in the same week the absences ${began ? "began" : "became more frequent"}` : " during these weeks"}`,
      bn: `স্কুলের বেতন বাকি ${from} মাস থেকে বেড়ে ${to} মাস হয়েছে${together ? `, ঠিক যে সপ্তাহে অনুপস্থিতি ${began ? "শুরু হয়েছে" : "বেড়েছে"}` : " এই সপ্তাহগুলোর মধ্যে"}`,
      money: true,
    });
  }

  // Tests: first against last, subject by subject
  const tested = subjects.filter((s) => s.tests.length >= 2);
  const fell = tested.filter((s) => s.tests[0] - s.tests.at(-1)! >= 5);
  const rose = tested.filter((s) => s.tests.at(-1)! - s.tests[0] >= 5);
  const names = (list: typeof subjects) => ({ en: andEn(list.map((s) => s.name)), bn: andBn(list.map((s) => SUBJECT_BN[s.name] ?? s.name)) });
  if (tested.length > 0) {
    if (fell.length === tested.length) facts.push({ en: "Test marks went down in every subject", bn: "সব বিষয়েই পরীক্ষার নম্বর কমেছে" });
    else if (fell.length > 0) facts.push({ en: `Test marks went down in ${names(fell).en}, but not in the other subjects`, bn: `${names(fell).bn} বিষয়ে পরীক্ষার নম্বর কমেছে, অন্য বিষয়ে কমেনি` });
    else if (rose.length > 0) facts.push({ en: `Test marks went up in ${names(rose).en} and did not go down in any subject`, bn: `${names(rose).bn} বিষয়ে পরীক্ষার নম্বর বেড়েছে, কোনো বিষয়ে কমেনি` });
    else facts.push({ en: "Test marks stayed about the same in every subject", bn: "সব বিষয়েই পরীক্ষার নম্বর প্রায় একই আছে" });
  }

  // Homework: did it stop at some point?
  const share = perWeek.map((w) => w.handed / w.given);
  const stop = share.findIndex((_, i) => i > 0 && share.slice(0, i).every((x) => x >= 0.8) && share.slice(i).every((x) => x <= 0.6));
  if (share.length >= 3 && stop > 0) {
    const left = share.length - stop;
    facts.push({ en: `Homework was handed in normally at first, then much less in the last ${left} week${left === 1 ? "" : "s"}`, bn: `শুরুতে বাড়ির কাজ ঠিকমতো জমা হতো, শেষ ${left} সপ্তাহে অনেক কমে গেছে` });
  } else if (share.length >= 3 && share.every((x) => x >= 0.8)) {
    facts.push({ en: "Homework is handed in regularly every week", bn: "প্রতি সপ্তাহেই বাড়ির কাজ নিয়মিত জমা হয়" });
  }

  // Homework far above tests: everywhere, or only in some subjects?
  const both = subjects.filter((s) => s.homework !== null && s.tests.length > 0);
  const gap = both.filter((s) => s.homework! - s.tests.at(-1)! >= 20);
  if (both.length > 1 && gap.length > 0) {
    if (gap.length === both.length) facts.push({ en: "Homework marks are far above test marks in every subject, not just one", bn: "শুধু একটি নয়, সব বিষয়েই বাড়ির কাজের নম্বর পরীক্ষার নম্বরের চেয়ে অনেক বেশি" });
    else facts.push({ en: `Homework marks are far above test marks in ${names(gap).en}`, bn: `${names(gap).bn} বিষয়ে বাড়ির কাজের নম্বর পরীক্ষার নম্বরের চেয়ে অনেক বেশি` });
  }

  return { facts, day, marksSteady: tested.length > 0 && fell.length === 0 };
}
