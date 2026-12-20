// lib/ai/check.ts
// Step 3 of the AI explanation, done by our code: every answer is checked before a teacher sees it.
//   · 2 or 3 different reasons, each pointing to real facts of this student
//   · each reason says "may" (হয়তো / পারে): a possibility, never a conclusion
//   · any number is in this student's facts (English and Bangla digits). Small counts up to 3 are free,
//     like "in two subjects"; a percent is always checked
//   · the same weekdays in English and in Bangla
//   · it does not say the opposite of what stands out: no "certain days" when no weekday repeats, and no
//     "does not understand" when marks are steady
//   · money is mentioned only with a fact that shows late fees
//   · no blame, no "will drop out", no guesses about abuse, marriage or illness names, no colours, no he/she
//   · the action speaks to the teacher ("Speak with …", করুন / বলুন), not about the teacher
//   · right language and length, and no Bangla word we know the AI gets wrong
// What code cannot check: whether a reason is wise, or every Bangla word is right. The teacher decides.
// A reason that fails is dropped and the others are kept. With fewer than 2 good reasons, or no good action,
// the AI is asked once more; after that the ready-made text from our list (lists.ts) is shown.

import { factsKey, type Brief } from "./brief";
import { DAY_NAME, type Day } from "../entry";
import { DAY_BN } from "./history";
import { ACTIONS, PATTERNS, REASONS, type ReasonId, type Text } from "./lists";

export type Reason = Text & { facts: string[] }; // facts = the ids it rests on, e.g. ["F1", "F4"]
export type Answer = { reasons: Reason[]; action: Text };
export type Suggestion = Answer & { kind: "ai" | "backup"; model?: string; at?: string };
type Checked = { ok: true; answer: Answer } | { ok: false; problem: string };

const tidy = (s: string) => s.normalize("NFC");
const BN_DIGITS = /[০-৯]/g;

const EN_WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
// "নয়" (nine) is left out: it almost always means "is not"
const BN_WORDS: Record<string, number> = { দুই: 2, তিন: 3, চার: 4, পাঁচ: 5, ছয়: 6, সাত: 7, আট: 8, দশ: 10 };
const BN_NUMBER_WORDS = new Map(Object.entries(BN_WORDS).map(([w, n]) => [tidy(w), n]));
const BN_PERCENT = tidy("শতাংশ");
const BN_POINT = tidy("পয়েন্ট");

// Every number in a text, split into percents and other numbers
export function numbersIn(text: string): { percents: number[]; others: number[] } {
  const t = tidy(text).replace(BN_DIGITS, (d) => String(d.charCodeAt(0) - 0x09e6)).toLowerCase();
  const percents: number[] = [];
  const others: number[] = [];
  const percentAfter = new RegExp(`^\\s*(%|percent\\b|per cent\\b|${BN_PERCENT}(?!\\s*${BN_POINT}))`);
  for (const m of t.matchAll(/\d+(?:\.\d+)?/g)) {
    (percentAfter.test(t.slice(m.index + m[0].length)) ? percents : others).push(Number(m[0]));
  }
  for (const w of t.match(/[a-z]+/g) ?? []) if (Object.hasOwn(EN_WORDS, w)) others.push(EN_WORDS[w]);
  for (const w of t.match(/[\u0980-\u09ff]+/g) ?? []) {
    const n = BN_NUMBER_WORDS.get(w.replace(/(টি|টা)$/, ""));
    if (n !== undefined) others.push(n);
  }
  return { percents, others };
}

const BANNED_EN =
  /\b(cheat\w*|copy|copying|copied|lazy|laziness|careless\w*|dishonest\w*|irresponsible|stupid|dumb|fault|blam\w+|neglect\w*|punish\w*|drop(s|ped|ping)?[ -]?outs?|will fail|red|amber|green|he|she|him|his|her|hers)\b/i;
const BANNED_BN = [
  "নকল", "প্রতারণা", "অলস", "আলসে", "ফাঁকি", "বোকা", "দায়িত্বহীন", "দায়িত্বজ্ঞানহীন", "অসৎ", "দোষ", "শাস্তি", "অবহেলা",
  "ঝরে পড়", "ঝরে যা", "ড্রপআউট",
].map(tidy);
// Guesses a school tool must not make
const SENSITIVE_EN =
  /\b(abus\w*|violen\w*|beat(en|ing|s)?|marri\w*|pregnan\w*|drugs?|addict\w*|depress\w*|adhd|autis\w*|dyslexi\w*|expel\w*|suspen\w*|detention|scold\w*|threat\w*)\b/i;
const SENSITIVE_BN = [
  "নির্যাতন", "মারধর", "বিয়ে", "বিবাহ", "গর্ভ", "মাদক", "নেশা", "বিষণ্ন", "বিষণ্ণ", "অটিজম", "বহিষ্কার", "বরখাস্ত", "বকাঝকা", "ধমক", "হুমকি",
].map(tidy);
// Words the AI has used wrongly. [wrong, what to write]. Add a line here when you find another one.
const WRONG_BN = [
  ["সংসার", "ব্যবধান for a gap, পরিবার for a family"],
  ["বোঝার ব্যবধান", "বোঝার ঘাটতি"],
  ["মিস কর", "বাদ পড়া"],
  ["পরিশোধন", "দেওয়া for paying"],
  ["না হতে পারে", "না-ও and then the verb"],
  ["বাকি রাখার", "বেতন দিতে কষ্ট হতে পারে for trouble paying"],
  ["দিতে কষ্ট পে", "দিতে কষ্ট হতে পারে"], // কষ্ট পাওয়া = to feel hurt
].map(([w, use]) => [tidy(w), use]);

// The teacher reads the action, so it is an instruction to them
const ABOUT_TEACHER_EN = /^(first,? )?(the |a |their )?(class |subject )?teacher (should|must|needs to|has to|can|could|may|will)\b/i;
const SHOULD_BN = new RegExp(`${tidy("উচিত")}[\\s।.]*$`); // only at the end of the sentence

const MAY_EN = /\b(may|might|could|perhaps|possibly|maybe)\b/i;
// Whole words only: "ব্যাপারে" (about) ends in পারে too
const MAY_BN = new Set(["হয়তো", "হয়ত", "পারে", "পারেন", "সম্ভবত"].map(tidy));
const saysMay = (bn: string) => (tidy(bn).match(/[\u0980-\u09ff]+/g) ?? []).some((w) => MAY_BN.has(w));
const MONEY_EN = /\b(money|fees?|financ\w*|afford\w*|poverty|poor famil\w*|income|unpaid|cost\w*|debts?)\b/i;
const MONEY_BN = ["টাকা", "আর্থিক", "অর্থনৈতিক", "বেতন", "দারিদ্র", "অভাবী"].map(tidy);
const talksMoney = (t: Text) => MONEY_EN.test(t.en) || MONEY_BN.some((w) => tidy(t.bn).includes(w));

const COLOUR_BN = new Set(["লাল", "সবুজ", "হলুদ", "অ্যাম্বার"].map(tidy));

// The first blaming, predicting or sensitive word in a text, or null. Also used for guardian messages (lib/guardian-message.ts).
export function blockedWord(text: string): string | null {
  const t = tidy(text);
  return (
    [BANNED_EN, SENSITIVE_EN].map((r) => t.match(r)?.[0]).find(Boolean) ??
    [...BANNED_BN, ...SENSITIVE_BN].find((w) => t.includes(w)) ??
    (t.match(/[\u0980-\u09ff]+/g) ?? []).find((w) => COLOUR_BN.has(w)) ??
    null
  );
}

function checkText(text: unknown, lang: "en" | "bn", allowed: ReturnType<typeof numbersIn>): string | null {
  if (typeof text !== "string") return `${lang}: no text`;
  const t = tidy(text).trim();
  if (t.length < 12 || t.length > 400) return `${lang}: too short or too long`;
  const bn = (t.match(/[\u0980-\u09ff]/g) ?? []).length;
  const latin = (t.match(/[a-z]/gi) ?? []).length;
  if (lang === "en" ? bn > 0 || latin === 0 : bn === 0 || latin > bn * 0.1) return `${lang}: wrong language`;
  // Letters of any other script (Hindi, Chinese, Arabic …) inside the sentence
  if (/\p{L}/u.test(t.replace(/[\p{Script=Latin}\p{Script=Bengali}]/gu, ""))) return `${lang}: letters from another language`;
  const bad = blockedWord(t);
  if (bad) return `${lang}: word not allowed (${bad})`;
  const wrongWord = WRONG_BN.find(([w]) => t.includes(w));
  if (wrongWord) return `${lang}: wrong Bangla word (${wrongWord[0]}), use ${wrongWord[1]}`;
  // Two vowel signs in a row ("সম্প্রেে") is never a real Bangla word
  const broken = t.match(/[\u0980-\u09ff]*[\u09be-\u09cc]{2}[\u0980-\u09ff]*/)?.[0];
  if (broken) return `${lang}: misspelled Bangla word (${broken})`;
  const used = numbersIn(t);
  const wrong = used.percents.find((n) => !allowed.percents.includes(n)) ?? used.others.find((n) => n > 3 && !allowed.others.includes(n));
  if (wrong !== undefined) return `${lang}: the number ${wrong} is not in the facts`;
  return null;
}

// "Thursday" in English must be বৃহস্পতিবার in Bangla: the AI once wrote বুধবার (Wednesday)
function daysDiffer(t: Text): string | null {
  const bn = tidy(t.bn);
  for (const d of Object.keys(DAY_NAME) as Day[]) {
    if (new RegExp(`\\b${DAY_NAME[d]}`, "i").test(t.en) !== bn.includes(tidy(DAY_BN[d]))) return `${DAY_NAME[d]} (${DAY_BN[d]}) must be in both languages`;
  }
  return null;
}

const DAY_PATTERN_EN = /\b(certain|specific|particular|fixed|same) (week|school )?days?\b|\bregular\b(?! attendance)|\b(every|each|once a) week\b|\bweekly\b/i;
const LEARNING_EN =
  /\b(not|hard|difficult\w*|trouble|struggl\w*|problems?)\b.{0,40}\b(understand\w*|topics?|lessons?|subjects?|learning)\b|\bgaps? in\b|\bhomework\b.{0,20}\b(hard|difficult)\b/i;

// Does the reason say the opposite of what our code found in the records?
function contradicts(en: string, brief: Brief): string | null {
  const named = (Object.keys(DAY_NAME) as Day[]).find((d) => d !== brief.day && new RegExp(`\\b${DAY_NAME[d]}`, "i").test(en));
  if (named || (!brief.day && DAY_PATTERN_EN.test(en))) return brief.day ? `the day that stands out is ${DAY_NAME[brief.day]}` : "no weekday stands out in the records";
  // "Finds Monday's lessons hard" can explain Monday absences, so a named day is allowed
  const onTheDay = brief.day !== null && en.includes(DAY_NAME[brief.day]);
  if (!brief.learningFits && !onTheDay && LEARNING_EN.test(en)) return "a learning problem does not fit, because test marks are steady";
  return null;
}

// Some models copy the fact ids into the sentence: "… at home. [F1, F2]". The app shows the facts below
// the reason anyway, so the ids are taken out. Every check still reads the sentence that is left.
const FACT_IDS = /\s*[[(]\s*F\d+(\s*,\s*F\d+)*\s*[\])]/g;
function withoutIds(x: unknown): Record<string, unknown> {
  const one = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const clean = (t: unknown) => (typeof t === "string" ? t.replace(FACT_IDS, "") : t);
  return { ...one, en: clean(one.en), bn: clean(one.bn) };
}

// The reason if it is fine, or a text that says what is wrong
function checkReason(x: unknown, brief: Brief, known: Map<string, Brief["facts"][number]>, allowed: ReturnType<typeof numbersIn>): Reason | string {
  const one = withoutIds(x);
  const facts = [...new Set(Array.isArray(one.facts) ? (one.facts as unknown[]) : [])].filter((id): id is string => known.has(id as string)).slice(0, 3);
  if (facts.length === 0) return ": points to no real fact";
  const problem = checkText(one.en, "en", allowed) ?? checkText(one.bn, "bn", allowed);
  if (problem) return `, ${problem}`;
  const text = { en: (one.en as string).trim(), bn: (one.bn as string).trim() };
  const days = daysDiffer(text);
  if (days) return `: ${days}`;
  if (!MAY_EN.test(text.en)) return ', en: must say "may" or "might"';
  if (!saysMay(text.bn)) return ", bn: must say হয়তো or পারে";
  const opposite = contradicts(text.en, brief);
  if (opposite) return `: ${opposite}`;
  if (talksMoney(text) && !facts.some((id) => known.get(id)!.money)) return ": talks about money without a late-fees fact";
  return { ...text, facts };
}

export function checkAnswer(raw: unknown, brief: Brief): Checked {
  const fail = (problem: string): Checked => ({ ok: false, problem });
  if (!raw || typeof raw !== "object") return fail("not an answer");
  const r = raw as Record<string, unknown>;
  const known = new Map(brief.facts.map((f) => [f.id, f]));

  // A number is fine if it is anywhere in this student's facts
  const allowed = numbersIn(brief.facts.map((f) => f.en).join(" ; "));
  if (!Array.isArray(r.reasons) || r.reasons.length < 2) return fail("needs 2 or 3 reasons");
  const reasons: Reason[] = [];
  const problems: string[] = [];
  for (const [i, x] of (r.reasons as unknown[]).entries()) {
    const res = checkReason(x, brief, known, allowed);
    if (typeof res === "string") problems.push(`reason ${i + 1}${res}`);
    else if (reasons.some((y) => y.en.toLowerCase() === res.en.toLowerCase() || tidy(y.bn) === tidy(res.bn))) problems.push("the same reason twice");
    else reasons.push(res);
  }
  if (reasons.length < 2) return fail(problems.join("; "));

  const a = withoutIds(r.action);
  const problem = checkText(a.en, "en", allowed) ?? checkText(a.bn, "bn", allowed);
  if (problem) return fail(`action, ${problem}`);
  const action = { en: (a.en as string).trim(), bn: (a.bn as string).trim() };
  if (ABOUT_TEACHER_EN.test(action.en)) return fail('action, en: speak to the teacher, start with a verb like "Ask" or "Talk with"');
  if (SHOULD_BN.test(tidy(action.bn))) return fail("action, bn: speak to the teacher, end with a verb like করুন, বলুন or জানুন, without উচিত");
  const days = daysDiffer(action);
  if (days) return fail(`action: ${days}`);
  if (talksMoney(action) && !brief.facts.some((f) => f.money)) return fail("action: talks about money, but no fees are late");

  return { ok: true, answer: { reasons: reasons.slice(0, 3), action } };
}

// The AI's reply is text. Take the JSON out of it, even with ``` marks or a sentence around it.
export function readJson(text: string): unknown {
  const from = text.indexOf("{");
  const to = text.lastIndexOf("}");
  if (from < 0 || to < from) return null;
  try {
    return JSON.parse(text.slice(from, to + 1));
  } catch {
    return null;
  }
}

// The ready-made text: no AI, the reasons and action from our own list (lists.ts).
// One reason per pattern first, then more up to 3.
export function backupFor(brief: Brief): Suggestion {
  const picked: { id: ReasonId; fact: string }[] = [];
  for (let i = 0; i < 4 && picked.length < 3; i++) {
    for (const p of brief.patterns) {
      const id = PATTERNS[p.id].reasons.filter((x) => brief.reasons.includes(x))[i];
      if (id && picked.length < 3 && !picked.some((x) => x.id === id)) picked.push({ id, fact: p.fact });
    }
  }
  const feeFact = brief.facts.find((f) => f.money)?.id;
  const action = PATTERNS[brief.patterns[0].id].actions.find((a) => brief.actions.includes(a))!;
  return {
    kind: "backup",
    reasons: picked.map(({ id, fact }) => ({
      ...REASONS[id],
      facts: id === "money_worries" && feeFact ? [...new Set([fact, feeFact])] : [fact],
    })),
    action: ACTIONS[action],
  };
}

// ===== Saving: one AI answer per student and week, as text in risk_assessment.ai_explanation =====
// Only AI answers are saved, never the ready-made text. v 2 = the AI wrote the reasons itself;
// older answers (without v) chose them from our list, so they are not shown any more.

export function toSaved(answer: Answer, brief: Brief, model: string, at: string): string {
  return JSON.stringify({ v: 2, written_by: "ai", facts: factsKey(brief), ...answer, model, at });
}

// "changed" = the records are no longer the ones the AI saw. A saved answer is checked again before it is shown.
export function readSaved(text: string | null | undefined, brief: Brief): Suggestion | "changed" | null {
  if (!text) return null;
  const raw = readJson(text) as Record<string, unknown> | null;
  if (!raw || raw.v !== 2) return null;
  if (raw.facts !== factsKey(brief)) return "changed";
  const res = checkAnswer(raw, brief);
  if (!res.ok) return null;
  return { ...res.answer, kind: "ai", model: String(raw.model ?? ""), at: String(raw.at ?? "") };
}
