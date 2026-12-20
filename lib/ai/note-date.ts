// lib/ai/note-date.ts
// Turns the day a family promised ("১০ তারিখের পর", "আগামী রবিবার") into a date.
// The AI only points to the words in the note. Our code works out the date, because AI models
// often count days wrongly. If we cannot read the words, the answer is null and the teacher picks the day.

import { addDays } from "../dates";

export const tidy = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();
const toDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6));

const NUMBERS: [string, number][] = (
  [["এক", 1], ["দুই", 2], ["তিন", 3], ["চার", 4], ["পাঁচ", 5], ["ছয়", 6], ["সাত", 7], ["আট", 8], ["নয়", 9], ["দশ", 10], ["পনেরো", 15], ["বিশ", 20]] as [string, number][]
).map(([w, n]) => [tidy(w), n]);
const WEEKDAYS = [["রবিবার", "রোববার", "sunday"], ["সোমবার", "monday"], ["মঙ্গলবার", "tuesday"], ["বুধবার", "wednesday"], ["বৃহস্পতিবার", "thursday"], ["শুক্রবার", "friday"], ["শনিবার", "saturday"]].map((l) => l.map(tidy));
const MONTHS = [["জানুয়ারি", "january"], ["ফেব্রুয়ারি", "february"], ["মার্চ", "march"], ["এপ্রিল", "april"], ["মে", "may"], ["জুন", "june"], ["জুলাই", "july"], ["আগস্ট", "august"], ["সেপ্টেম্বর", "september"], ["অক্টোবর", "october"], ["নভেম্বর", "november"], ["ডিসেম্বর", "december"]].map((l) => l.map(tidy));

const FURTHEST = 92; // days. A promise later than this is more likely a misreading

// year and month may run over (month 12 = January of the next year). null if that month has no such day.
function makeDate(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month, day));
  return d.getUTCDate() === day ? d.toISOString().slice(0, 10) : null;
}

// words = the promise as written in the note; from = the day the note was written
export function promisedDate(words: string, from: string): string | null {
  let t = toDigits(tidy(words)).toLowerCase();
  for (const [w, n] of NUMBERS) t = t.replace(new RegExp(`(^| )${w}(?= (তারিখ|দিন|সপ্তাহ))`, "g"), `$1${n}`);
  const [year, month] = [Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1];
  const tokens = t.split(/[\s,।.]+/);
  const ok = (d: string | null) => (d && d >= from && d <= addDays(from, FURTHEST) ? d : null);

  if (tokens.includes(tidy("গত")) || tokens.includes("last")) return null; // the past is not a promise

  // "১০ জানুয়ারি"
  for (const [m, names] of MONTHS.entries()) {
    const i = tokens.findIndex((w) => names.some((n) => w === n || (n.length > 3 && w.startsWith(n))));
    if (i < 0) continue;
    const day = Number([tokens[i - 1], tokens[i + 1]].map((w) => w?.match(/^\d{1,2}/)?.[0]).find(Boolean) ?? 0);
    if (day) return ok(makeDate(year, m, day)) ?? ok(makeDate(year + 1, m, day));
  }
  // "১০ তারিখ": the next 10th, or the 10th of next month if the note says so
  const date = t.match(/(\d{1,2}) ?(?:ই|শে|রা|ঠা|লা)? ?তারিখ/);
  if (date) {
    const first = /(আগামী|পরের|সামনের) মাস/.test(t) ? 1 : 0;
    for (let i = first; i <= first + 2; i++) {
      const d = ok(makeDate(year, month + i, Number(date[1])));
      if (d) return d;
    }
    return null;
  }
  // "৩ দিন পর", "১ সপ্তাহের মধ্যে"
  const after = t.match(/(\d{1,2}) ?(দিন|সপ্তাহ)/);
  if (after) return ok(addDays(from, Number(after[1]) * (after[2] === "দিন" ? 1 : 7)));
  // "আগামীকাল", "পরশু". Whole words: "সকাল" (morning) ends in কাল too
  if (tokens.some((w) => /^(আগামীকাল|কাল|কালকে|tomorrow)$/.test(w))) return addDays(from, 1);
  if (tokens.includes("পরশু")) return addDays(from, 2);
  // "রবিবার": the next one after the note
  const weekday = WEEKDAYS.findIndex((names) => names.some((n) => t.includes(n)));
  if (weekday >= 0) {
    const today = new Date(`${from}T00:00:00Z`).getUTCDay();
    return addDays(from, (weekday - today + 7) % 7 || 7);
  }
  return null;
}
