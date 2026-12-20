import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { scoreClass } from "../risk/from-records";
import { seedClass } from "../test/seed-fixture";
import { askAi, buildPrompt } from "./ask";
import { buildBrief, type Brief } from "./brief";
import { backupFor, checkAnswer, numbersIn, readJson, readSaved, toSaved } from "./check";
import { ACTIONS, PATTERNS, REASONS } from "./lists";

const rows = seedClass();
const WEEK = "2026-12-13";
const briefOf = (roll: number): Brief | null => {
  const s = rows.students.find((x) => x.roll === roll)!;
  return buildBrief(rows, s, WEEK);
};
const mehedi = briefOf(14)!;

// A good answer for Mehedi (F1 = absences, F2 = fees); each test breaks one thing in it
const good = {
  reasons: [
    { en: "The student may feel uneasy about coming to school because the fees are unpaid.", bn: "স্কুলের বেতন বাকি থাকায় শিক্ষার্থী হয়তো স্কুলে আসতে সংকোচ বোধ করে।", facts: ["F1", "F2"] },
    { en: "The student may have been ill lately, as the absences are recent.", bn: "অনুপস্থিতি সাম্প্রতিক, তাই শিক্ষার্থী অসুস্থ থাকতে পারে।", facts: ["F1"] },
  ],
  action: { en: "Talk with the student in private and ask what makes it hard to come to school.", bn: "শিক্ষার্থীর সঙ্গে একান্তে কথা বলে জানুন, স্কুলে আসতে কী সমস্যা হচ্ছে।" },
};
const problem = (change: object, brief = mehedi) => {
  const r = checkAnswer({ ...good, ...change }, brief);
  return r.ok ? "ok" : r.problem;
};
// Change only the second reason (the one about illness)
const second = (change: object) => problem({ reasons: [good.reasons[0], { ...good.reasons[1], ...change }] });

test("which patterns each demo student shows", () => {
  const shown = rows.students.flatMap((s) => {
    const b = briefOf(s.roll);
    return b ? [[s.roll, ...b.patterns.map((p) => p.id)]] : [];
  });
  expect(shown).toEqual([
    [3, "absences", "fees"],
    [5, "homework_high_tests_low"],
    [7, "homework_high_tests_low", "falling_no_absences", "repeating"],
    [9, "tests_high_homework_missing"],
    [10, "falling_no_absences"],
    [12, "fees"],
    [13, "fees"],
    [14, "absences", "fees"],
    [18, "failing"],
    [20, "repeating"],
  ]);
});

test("every Red or Amber student has something the AI can explain", () => {
  for (const s of scoreClass(rows, WEEK)) if (s.risk.level !== "green") expect(briefOf(s.student.roll)).not.toBeNull();
});

test("Mehedi's evidence, in English and Bangla", () => {
  expect(mehedi.patterns.map((p) => p.evidence)).toEqual([
    { en: "Absent without explanation 3 of the last 10 school days", bn: "শেষ ১০ স্কুল দিনের মধ্যে ৩ দিন কারণ না জানিয়ে অনুপস্থিত" },
    { en: "School fees 3 months late", bn: "স্কুলের বেতন ৩ মাস বাকি" },
  ]);
});

test("a test average says which tests it is made of, in both languages", () => {
  expect(briefOf(7)!.patterns.map((p) => p.evidence).slice(0, 2)).toEqual([
    {
      en: "Homework average so far 79.2%, but the newest test in each subject averages 54.0%: 25.2 points lower",
      bn: "এ পর্যন্ত বাড়ির কাজের গড় ৭৯.২%, কিন্তু প্রতিটি বিষয়ের সর্বশেষ পরীক্ষার গড় ৫৪.০%: ২৫.২ পয়েন্ট কম",
    },
    {
      en: "The average of the newest test in each subject fell from 76.3% to 54.0%: 22.3 points lower, a drop of 29.3% of the earlier average",
      bn: "প্রতিটি বিষয়ের সর্বশেষ পরীক্ষার গড় ৭৬.৩% থেকে কমে ৫৪.০% হয়েছে: ২২.৩ পয়েন্ট কম, অর্থাৎ আগের গড়ের ২৯.৩% কমেছে",
    },
  ]);
});

test("the AI also gets the last 6 weeks, in both languages", () => {
  const tanvir = briefOf(3)!;
  const en = tanvir.facts.map((f) => f.en);
  expect(en).toContain("Unexplained absences in the last 6 weeks: 8 days in total (Monday 6 times, Tuesday 2 times). Week by week, oldest first: 1, 1, 1, 1, 2, 2");
  expect(en).toContain("Months of school fees late in each of the last 6 weeks, oldest first: 1, 1, 2, 2, 3, 3");
  expect(tanvir.facts.map((f) => f.bn).join()).toContain("মোট ৮ দিন (সোমবার ৬ বার, মঙ্গলবার ২ বার)। প্রতি সপ্তাহে, পুরোনো থেকে নতুন: ১, ১, ১, ১, ২, ২");
  expect(briefOf(9)!.facts.map((f) => f.en)).toContain("Homework handed in week by week, oldest first: 18 of 18, 18 of 18, 0 of 18, 6 of 18, 0 of 18, 6 of 18");
  expect(briefOf(5)!.facts.map((f) => f.en)).toContain("Mathematics: tests 40.0%, 40.0%, 40.0% (oldest first); homework 18 of 18 handed in, average 95.0%");
});

test("homework from a later week is not in the facts", () => {
  const later = { ...rows.assessments[0], id: "later", given_on: "2026-12-20" };
  const more = { ...rows, assessments: [...rows.assessments, later], results: [...rows.results, { assessment_id: "later", student_id: "s14", status: "submitted" as const, marks: 1 }] };
  expect(buildBrief(more, rows.students[13], WEEK)!.facts).toEqual(mehedi.facts);
});

test("our list offers money reasons only when fees are late", () => {
  const absent = (fees: number) => ({
    ...rows,
    weekly: rows.weekly.map((w) => (w.student_id === "s1" ? { ...w, unexplained_absences: 2, absent_days: "Su,Mo", fee_months_due: fees } : w)),
  });
  expect(buildBrief(absent(0), rows.students[0], WEEK)!.reasons).not.toContain("money_worries");
  expect(buildBrief(absent(2), rows.students[0], WEEK)!.reasons).toContain("money_worries");
});

test("every pattern has 2+ reasons and an action, all in both languages", () => {
  for (const p of Object.values(PATTERNS)) {
    expect(p.reasons.length).toBeGreaterThanOrEqual(2);
    expect(p.actions.length).toBeGreaterThanOrEqual(1);
  }
  for (const t of [...Object.values(REASONS), ...Object.values(ACTIONS)]) {
    expect(t.en).toMatch(/^[A-Z]/);
    expect(t.bn).toMatch(/[\u0980-\u09ff]/);
  }
});

test("a good answer passes", () => expect(problem({})).toBe("ok"));

test("a number must be in the student's facts, in both languages and as a word", () => {
  expect(second({ en: "They may have been ill for 3 of the 10 days." })).toBe("ok");
  expect(second({ en: "They may have been ill for 8 of the 10 days." })).toBe("reason 2, en: the number 8 is not in the facts");
  expect(second({ en: "They may have been ill for eight days lately." })).toBe("reason 2, en: the number 8 is not in the facts");
  expect(second({ bn: "শিক্ষার্থী ৫ দিন অসুস্থ থাকতে পারে।" })).toBe("reason 2, bn: the number 5 is not in the facts");
  expect(second({ bn: "শিক্ষার্থী পাঁচ দিন অসুস্থ থাকতে পারে।" })).toBe("reason 2, bn: the number 5 is not in the facts");
  expect(second({ en: "They may have been ill 3% of the time." })).toBe("reason 2, en: the number 3 is not in the facts");
});

test("small counts up to 3 are fine, a percent is always checked", () => {
  const sadia = briefOf(5)!;
  expect(second({ en: "They may have been ill for two weeks." })).toBe("ok");
  expect(checkAnswer({ ...good, reasons: good.reasons.map((r, i) => ({ en: `They may be tired, ${i + 1}% of the time.`, bn: r.bn, facts: ["F1"] })) }, sadia).ok).toBe(false);
});

test("every reason points to real facts", () => {
  expect(second({ facts: ["F99"] })).toBe("reason 2: points to no real fact");
  expect(second({ facts: [] })).toBe("reason 2: points to no real fact");
  expect(problem({ reasons: [good.reasons[0]] })).toBe("needs 2 or 3 reasons");
  expect(problem({ reasons: [good.reasons[0], good.reasons[0]] })).toBe("the same reason twice");
});

test("a bad reason is dropped and the good ones are kept", () => {
  const bad = { ...good.reasons[1], bn: "শিক্ষার্থীর নম্বরের সংসার বেশি হতে পারে।" };
  const r = checkAnswer({ ...good, reasons: [good.reasons[0], bad, good.reasons[1]] }, mehedi);
  expect(r.ok && r.answer.reasons).toEqual(good.reasons);
});

test("a reason is a possibility, never a fact", () => {
  expect(second({ en: "The student was ill during the last two weeks." })).toContain("reason 2, en:");
  expect(second({ en: "The student was ill lately." })).toBe('reason 2, en: must say "may" or "might"');
  expect(second({ bn: "শিক্ষার্থী অসুস্থ ছিল।" })).toBe("reason 2, bn: must say হয়তো or পারে");
  expect(second({ bn: "শরীরের ব্যাপারে শিক্ষার্থী চিন্তিত ছিল।" })).toBe("reason 2, bn: must say হয়তো or পারে");
});

test("money only with a late-fees fact", () => {
  expect(second({ en: "The family may have money worries." })).toBe("reason 2: talks about money without a late-fees fact");
  expect(second({ en: "The family may have money worries.", facts: ["F2"] })).toBe("ok");
  expect(checkAnswer({ ...good, reasons: good.reasons.map((r) => ({ ...r, en: "They may be tired.", bn: "শিক্ষার্থী বাড়িতে আর্থিক চাপে থাকতে পারে।" })) }, briefOf(5)!).ok).toBe(false);
});

test("the wrong Bangla word from 20 Dec is refused, with the right one named", () => {
  expect(second({ bn: "পরীক্ষা ও বাড়ির কাজের সংসার বেশি হতে পারে।" })).toContain("wrong Bangla word (সংসার), use ব্যবধান");
  expect(second({ bn: "শিক্ষার্থী बीमार থাকতে পারে।" })).toBe("reason 2, bn: letters from another language");
});

test("the weak Bangla and the action about the teacher from 20 Dec are refused", () => {
  expect(second({ en: "The family may be having difficulty paying school fees.", bn: "পরিবার স্কুলের বেতন বাকি রাখার সমস্যার মধ্যে থাকতে পারে।", facts: ["F2"] })).toContain("wrong Bangla word (বাকি রাখার)");
  const fees = { en: "The family may have trouble paying school fees recently.", facts: ["F2"] };
  expect(second({ ...fees, bn: "পরিবার সম্প্রতি স্কুলের বেতন দিতে কষ্ট পেতে পারে।" })).toContain("wrong Bangla word (দিতে কষ্ট পে)");
  expect(second({ ...fees, bn: "সম্প্রতি স্কুলের বেতন দিতে পরিবারের কষ্ট হতে পারে।" })).toBe("ok");
  const action = (change: object) => problem({ action: { ...good.action, ...change } });
  expect(action({ en: "The teacher should speak with the guardian about the absences and unpaid fees." })).toContain("action, en: speak to the teacher");
  expect(action({ bn: "শিক্ষককে অনুপস্থিতি এবং বেতন বাকি নিয়ে অভিভাবকের সাথে কথা বলা উচিত।" })).toContain("action, bn: speak to the teacher");
  // Asking another teacher is a real action, and so is asking how the teacher can help
  expect(action({ en: "Ask the guardian how the teacher can help with the absences." })).toBe("ok");
  expect(action({ en: "Ask the subject teacher what the student finds hard.", bn: "শিক্ষার্থীর কী কঠিন লাগে, বিষয় শিক্ষককে জিজ্ঞাসা করুন।" })).toBe("ok");
});

test("a misspelled Bangla word with two vowel signs in a row is refused", () => {
  expect(second({ bn: "শিক্ষার্থী সম্প্রেে অসুস্থ থাকতে পারে।" })).toContain("misspelled Bangla word");
  expect(second({ bn: "শিক্ষার্থী সম্প্রতি অসুস্থ থাকতে পারে।" })).toBe("ok");
});

test("the weekday is the same in both languages", () => {
  const monday = { en: "They may have a problem at home on Mondays.", bn: "সোমবার বাড়িতে সমস্যা থাকতে পারে।" };
  const tanvir = (change: object) => problem({ reasons: [good.reasons[0], { ...good.reasons[1], ...monday, ...change }] }, briefOf(3)!);
  expect(tanvir({})).toBe("ok");
  expect(tanvir({ bn: "বুধবার বাড়িতে সমস্যা থাকতে পারে।" })).toContain("must be in both languages");
  expect(tanvir({ en: "They may have a problem at home on Wednesdays.", bn: "বুধবার বাড়িতে সমস্যা থাকতে পারে।" })).toBe("reason 2: the day that stands out is Monday");
});

const clues = (roll: number) => briefOf(roll)!.facts.filter((f) => f.clue).map((f) => f.en);

test("what stands out, in plain words", () => {
  expect(clues(14)).toEqual([
    "All unexplained absences are in the last 2 weeks; there were none in the 4 weeks before",
    "The absences are on different weekdays: no single day stands out",
    "School fees went from 2 to 3 months late in the same week the absences began",
    "Test marks stayed about the same in every subject",
    "Homework is handed in regularly every week",
  ]);
  expect(clues(3)).toContain("Most of these absences are on a Monday");
  expect(clues(3)).toContain("School fees went from 2 to 3 months late in the same week the absences became more frequent");
  expect(clues(5)).toContain("Homework marks are far above test marks in every subject, not just one");
  expect(clues(7)).toContain("Test marks went down in every subject");
  expect(clues(9)).toContain("Homework was handed in normally at first, then much less in the last 4 weeks");
});

test("a reason that says the opposite of what stands out is dropped (Mehedi's answer of 20 Dec)", () => {
  expect(second({ en: "The student may be absent on certain days because of a regular responsibility at home." })).toBe("reason 2: no weekday stands out in the records");
  expect(second({ en: "The student may have missed some lessons in one subject, creating a gap in understanding." })).toBe("reason 2: a learning problem does not fit, because test marks are steady");
  expect(problem({ reasons: [good.reasons[0], { en: "The student may find the Monday lessons hard to understand.", bn: "সোমবার পাঠ বুঝতে শিক্ষার্থীর কষ্ট হতে পারে।", facts: ["F1"] }] }, briefOf(3)!)).toBe("ok");
  expect(problem({ reasons: [good.reasons[1], { en: "The student might find the homework too hard.", bn: "বাড়ির কাজ শিক্ষার্থীর কঠিন লাগতে পারে।", facts: ["F1"] }] }, briefOf(9)!)).toContain("learning problem does not fit");
  // For Sadia the tests are the problem, so the same kind of reason fits
  const s = { en: "The student may not understand the topics when working alone.", bn: "একা কাজ করার সময় শিক্ষার্থী বিষয়গুলো বুঝতে না-ও পারে।", facts: ["F1"] };
  expect(problem({ reasons: [s, { ...s, en: "They may be nervous in tests.", bn: "পরীক্ষায় শিক্ষার্থী ভয় পেতে পারে।" }] }, briefOf(5)!)).toBe("ok");
});

test("blame, predictions, sensitive guesses, colours and he/she are refused", () => {
  const word = (en: string) => second({ en });
  expect(word("The student may be lazy these days.")).toContain("word not allowed (lazy)");
  expect(word("The student may drop out of school soon.")).toContain("word not allowed (drop out)");
  expect(word("There may be violence at home.")).toContain("word not allowed (violence)");
  expect(word("They may be in the Red group now.")).toContain("word not allowed (Red)");
  expect(word("He may have been ill lately.")).toContain("word not allowed (He)");
  expect(second({ bn: "শিক্ষার্থী পড়ায় ফাঁকি দিচ্ছে, এমন হতে পারে।" })).toContain("word not allowed (ফাঁকি)");
  expect(second({ bn: "শিক্ষার্থীর বিয়ে ঠিক হয়ে থাকতে পারে।" })).toContain("word not allowed");
  expect(problem({ action: { ...good.action, en: "Suspend the student from class." } })).toContain("action, en: word not allowed");
});

test("the wrong language, or no text, is refused", () => {
  expect(second({ bn: good.reasons[1].en })).toBe("reason 2, bn: wrong language");
  expect(second({ en: undefined })).toBe("reason 2, en: no text");
  expect(problem({ action: "talk" })).toBe("action, en: no text");
  expect(checkAnswer(null, mehedi).ok).toBe(false);
});

test("numbers are read from English and Bangla", () => {
  expect(numbersIn("a gap of 50.5 points, 92.5% and 42 percent")).toEqual({ percents: [92.5, 42], others: [50.5] });
  expect(numbersIn("৯২.৫% এবং ৪২ শতাংশ, ব্যবধান ৫০.৫ শতাংশ পয়েন্ট, তিনটি বিষয়")).toEqual({ percents: [92.5, 42], others: [50.5, 3] });
});

test("the ready-made text comes from our list and passes the same checks, for every student", () => {
  const ours = new Set<string>(Object.values(REASONS).map((r) => r.en));
  for (const s of rows.students) {
    const b = briefOf(s.roll);
    if (!b) continue;
    const { kind, ...answer } = backupFor(b);
    expect(kind).toBe("backup");
    expect(answer.reasons.every((r) => ours.has(r.en))).toBe(true);
    expect([s.roll, checkAnswer(answer, b)]).toEqual([s.roll, { ok: true, answer }]);
  }
});

test("the AI is never shown our list, nor a name, roll or phone number", () => {
  for (const s of rows.students) {
    const b = briefOf(s.roll);
    if (!b) continue;
    const p = buildPrompt(b);
    for (const t of [...Object.values(REASONS), ...Object.values(ACTIONS)]) {
      expect(p).not.toContain(t.en);
      expect(p).not.toContain(t.bn);
    }
    for (const word of s.name.split(" ")) expect(p).not.toContain(word);
    expect(p).not.toMatch(/\broll\b|phone/i);
  }
  expect(buildPrompt(mehedi)).toContain("F1: Absent without explanation 3 of the last 10 school days");
});

test("a saved answer comes back, until the records change", () => {
  const r = checkAnswer(good, mehedi);
  if (!r.ok) throw new Error(r.problem);
  const saved = toSaved(r.answer, mehedi, "some-model", "2026-12-20T05:00:00Z");
  expect(readSaved(saved, mehedi)).toEqual({ ...r.answer, kind: "ai", model: "some-model", at: "2026-12-20T05:00:00Z" });
  expect(readSaved(saved, briefOf(5)!)).toBe("changed");
  expect(readSaved(saved.replace("been ill lately", "been lazy lately"), mehedi)).toBeNull();
  expect(readSaved('{"facts":"x","reasons":["illness"],"action":"talk"}', mehedi)).toBeNull(); // the older kind, from our list
  expect(readSaved(null, mehedi)).toBeNull();
});

test("fact ids copied into a sentence are taken out, and the other checks still work", () => {
  const ids = (t: { en: string; bn: string }) => ({ ...t, en: `${t.en} [F1, F2]`, bn: `${t.bn} (F1)` });
  const r = checkAnswer({ reasons: good.reasons.map(ids), action: ids(good.action) }, mehedi);
  expect(r.ok && r.answer).toEqual(good);
  expect(second({ en: "The student may have been ill for 9 days. [F1]" })).toContain("the number 9 is not in the facts");
});

test("JSON is found even inside ``` marks", () => {
  expect(readJson('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
  expect(readJson("Sorry, I cannot help.")).toBeNull();
});

// ===== The AI call itself, with an invented OpenRouter (two services and several keys: keys.test.ts) =====
beforeEach(() => vi.stubEnv("OPENROUTER_API_KEY", "k"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
// Plays the given answers one after another, and keeps what was sent
function play(...answers: { status?: number; content?: unknown }[]) {
  const sent: { model?: string; messages: { role: string; content: string }[] }[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const a = answers[Math.min(sent.length, answers.length - 1)];
    sent.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ model: "some/model:free", choices: [{ message: { content: a.content } }] }), { status: a.status ?? 200 });
  });
  return sent;
}
const ok = { content: JSON.stringify(good) };
const bad = { content: JSON.stringify({ ...good, reasons: [] }) };

test("AI call: a good answer uses one request", async () => {
  const sent = play(ok);
  expect(await askAi(mehedi, 0)).toMatchObject({ ok: true, model: "some/model:free" });
  expect(sent).toHaveLength(1);
});

test("AI call: thinking is off, so the model does not use all its space to think", async () => {
  const sent = play(ok);
  await askAi(mehedi, 0);
  expect(sent[0]).toMatchObject({ reasoning: { enabled: false } });
});

test("AI call: a refused answer gets one more chance, told what was wrong, then another model", async () => {
  let sent = play(bad, ok);
  expect((await askAi(mehedi, 0)).ok).toBe(true);
  expect(sent).toHaveLength(2);
  expect(sent[1].messages.at(-1)!.content).toContain("needs 2 or 3 reasons");
  sent = play(bad, bad, ok);
  expect((await askAi(mehedi, 0)).ok).toBe(true);
  expect(sent.map((b) => b.model ?? "our models")).toEqual(["our models", "our models", "openrouter/free"]);
  sent = play(bad);
  expect((await askAi(mehedi, 0)).ok).toBe(false);
  expect(sent).toHaveLength(3);
});

test("AI call: a busy model or an empty answer moves on to the free router", async () => {
  for (const first of [{ status: 429 }, { status: 400 }, { content: null }, { content: " " }]) {
    const sent = play(first, ok);
    expect((await askAi(mehedi, 0)).ok).toBe(true);
    expect(sent.map((b) => b.model ?? "our models")).toEqual(["our models", "openrouter/free"]);
  }
  const sent = play({ status: 429 });
  expect(await askAi(mehedi, 0)).toEqual({ ok: false, problem: "OpenRouter answered 429, then OpenRouter answered 429" });
  expect(sent).toHaveLength(2);
});

test("AI call: no internet", async () => {
  vi.stubGlobal("fetch", async () => { throw new TypeError("no internet"); });
  expect(await askAi(mehedi, 0)).toEqual({ ok: false, problem: "OpenRouter: TypeError, then OpenRouter: TypeError" });
});
