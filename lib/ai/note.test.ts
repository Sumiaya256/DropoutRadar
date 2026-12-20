// The note reader: our checks on the AI's answer, and the promised day. Every note here is invented.
import { afterEach, expect, test, vi } from "vitest";
import { askChecked } from "./ask";
import { checkReading, cleanNote, notePrompt, readingFor, NOTE_REASONS, type SavedReading } from "./note";
import { promisedDate } from "./note-date";

const DAY = "2026-12-20"; // a Sunday
const FEES = "বাবার কাজ বন্ধ। ১০ তারিখের পর অর্ধেক বেতন দেবেন।";
const problem = (raw: unknown, note = FEES) => {
  const r = checkReading(raw, note, DAY);
  return r.ok ? null : r.problem;
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("a good answer passes, and our code works out the date", () => {
  expect(checkReading({ reason: "cannot_pay", words: "বাবার কাজ বন্ধ", promise: "১০ তারিখের পর" }, FEES, DAY)).toEqual({
    ok: true,
    answer: { reason: "cannot_pay", words: "বাবার কাজ বন্ধ", promise: "১০ তারিখের পর", date: "2027-01-10" },
  });
});

test("three different notes and one unclear note", () => {
  const ill = "জ্বর ছিল, রবিবার থেকে আসবে।";
  expect(checkReading({ reason: "illness", words: "জ্বর ছিল", promise: "রবিবার থেকে" }, ill, DAY)).toMatchObject({ ok: true, answer: { reason: "illness", date: "2026-12-27" } });
  const leave = "মা বলেছেন জানুয়ারি থেকে আর পড়াবেন না।";
  expect(checkReading({ reason: "may_leave", words: "আর পড়াবেন না", promise: null }, leave, DAY)).toMatchObject({ ok: true, answer: { reason: "may_leave", date: null } });
  expect(checkReading({ reason: "unclear", words: "কথা হয়েছে", promise: null }, "ফোনে কথা হয়েছে।", DAY)).toMatchObject({ ok: true, answer: { reason: "unclear", words: "" } });
});

test("invented answers are refused", () => {
  expect(problem({ reason: "lazy", words: "বাবার কাজ বন্ধ", promise: null })).toContain("not on the list");
  expect(problem({ reason: "toString", words: "বাবার কাজ বন্ধ", promise: null })).toContain("not on the list");
  expect(problem({ reason: "illness", words: "মায়ের অসুখ", promise: null })).toContain("not in the note");
  expect(problem({ reason: "illness", words: "", promise: null })).toContain("no words");
  expect(problem({ reason: "cannot_pay", words: "বাবার কাজ বন্ধ", promise: "১৫ তারিখ" })).toContain("promised day is not in the note");
  expect(problem(null)).toBe("not an answer");
});

test("the same letter typed in two ways still matches", () => {
  const note = "পড়া বুঝতে পারে না"; // ড় as one character
  const words = "পড\u09BCা বুঝতে"; // ড + dot
  expect(checkReading({ reason: "learning", words, promise: null }, note, DAY).ok).toBe(true);
});

test("the promised day", () => {
  const cases: [string, string | null][] = [
    ["২৫ তারিখ", "2026-12-25"],
    ["১০ তারিখের পর", "2027-01-10"],
    ["দশ তারিখে", "2027-01-10"],
    ["আগামী মাসের ২৫ তারিখ", "2027-01-25"],
    ["৫ জানুয়ারি", "2027-01-05"],
    ["জানুয়ারির ৫ তারিখ", "2027-01-05"],
    ["৩ দিন পর", "2026-12-23"],
    ["তিন দিন পরে", "2026-12-23"],
    ["এক সপ্তাহের মধ্যে", "2026-12-27"],
    ["আগামীকাল", "2026-12-21"],
    ["কাল সকালে", "2026-12-21"],
    ["পরশু", "2026-12-22"],
    ["বৃহস্পতিবার", "2026-12-24"],
    ["আগামী রবিবার", "2026-12-27"],
    ["tomorrow", "2026-12-21"],
    ["সকালে", null], // ends in কাল, but means morning
    ["গত রবিবার", null],
    ["৪০ তারিখ", null],
    ["কিছু দিন পরে", null],
    ["আগামী মাসে", null],
  ];
  expect(cases.map(([w]) => [w, promisedDate(w, DAY)])).toEqual(cases);
});

test("phone numbers and saved names never reach the AI", () => {
  const note = cleanNote("Shirin Akter called from 01700-000014 (০১৭০০০০০০১৪). Mehedi has fever for 3 days.", ["Mehedi Hasan", "Shirin Akter"]);
  expect(note).toBe("[name] [name] called from [phone] ([phone]). [name] has fever for 3 days.");
  expect(notePrompt(note)).not.toMatch(/Mehedi|Shirin|01700/);
});

test("a saved reading counts only for the note it was made from", () => {
  const saved = { reason: "cannot_pay", words: "বাবার কাজ বন্ধ", promise: null, date: null, note: FEES, ai: "cannot_pay", model: "m", at: "2026-12-20T10:00:00Z" } satisfies SavedReading;
  expect(readingFor(saved, FEES)).toEqual(saved);
  expect(readingFor(saved, "নতুন নোট")).toBeNull();
  expect(readingFor({ ...saved, reason: "other" }, FEES)).toBeNull();
  expect(readingFor(undefined, FEES)).toBeNull();
});

test("our next steps never tell a teacher to punish or send a student away", () => {
  for (const r of Object.values(NOTE_REASONS)) expect(r.next.en).not.toMatch(/punish|expel|suspend|exam/i);
});

test("the AI gets a second chance when its words are not in the note", async () => {
  vi.stubEnv("OPENROUTER_API_KEY", "note-key");
  const answers = [{ reason: "illness", words: "মায়ের অসুখ", promise: null }, { reason: "cannot_pay", words: "বাবার কাজ বন্ধ", promise: null }];
  const sent: string[] = [];
  vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => {
    sent.push(String(init.body));
    return new Response(JSON.stringify({ model: "m", choices: [{ message: { content: JSON.stringify(answers[sent.length - 1]) } }] }));
  });
  const r = await askChecked(notePrompt(FEES), (raw) => checkReading(raw, FEES, DAY), 0);
  expect(r).toMatchObject({ ok: true, answer: { reason: "cannot_pay" } });
  expect(sent).toHaveLength(2);
  expect(sent[1]).toContain("copy them exactly");
});
