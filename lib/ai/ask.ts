// lib/ai/ask.ts
// The only place that talks to the AI (OpenRouter, server only). askChecked is shared with the note reader (note.ts).
// askAi is step 2 of the AI explanation:
// The AI gets the numbered facts from brief.ts and writes its own reasons and one action.
// It is never shown our ready-made list (lists.ts), and gets no name, roll or phone number.

import type { Brief } from "./brief";
import { checkAnswer, readJson, type Answer } from "./check";

// Free models are often busy, or write something our checks refuse. At most 4 requests per click:
//   1. our chosen models, in this order (OpenRouter moves on to the next one by itself when one is busy)
//   2. if that fails: OpenRouter's free router, which uses any free model that is available
//   3. if an answer fails our checks: the same choice once more, told what was wrong
// Every model must allow "thinking" to be switched off: with it on, free models used all their
// space to think and sent back an empty answer, or took longer than our limit.
// Whatever model answers, our checks are the same. Change the models here only.
export const TRIES = [
  { models: ["google/gemma-4-31b-it:free", "nvidia/nemotron-3.5-super-vl:free", "google/gemma-4-26b-a4b-it:free"] },
  { model: "openrouter/free" },
];
const STOP = [401, 402, 403]; // wrong key or no credit: asking again would not help
const MAX_REQUESTS = 4;
const WAIT_MS = 55_000; // for all requests together
const WAIT_ONE_MS = 25_000; // for one request, so a slow model leaves time for the next

// The words a teacher in Bangladesh would use, so the AI does not guess a wrong one
const BANGLA_WORDS =
  "student = শিক্ষার্থী, guardian = অভিভাবক, family = পরিবার, home = বাড়ি, absent = অনুপস্থিত, homework = বাড়ির কাজ, test = পরীক্ষা, marks = নম্বর, average = গড়, gap between two numbers = ব্যবধান, gap in understanding = বোঝার ঘাটতি, miss a lesson = পাঠ বাদ পড়া, unpaid fees = বেতন বাকি, lesson = পাঠ, topic = বিষয়, school fees = স্কুলের বেতন, pay fees = বেতন দেওয়া, ill for a short time = অল্প কয়েক দিন অসুস্থ, hand in = জমা দেওয়া, recently = সম্প্রতি, repeating the class = একই শ্রেণিতে আবার পড়া, Sunday = রবিবার, Monday = সোমবার, Tuesday = মঙ্গলবার, Wednesday = বুধবার, Thursday = বৃহস্পতিবার";

export function buildPrompt(brief: Brief): string {
  const warnings = new Set(brief.patterns.map((p) => p.fact));
  const line = (f: Brief["facts"][number]) => `${f.id}: ${f.en}`;
  return `One student's school records are below. A teacher will read your answer before talking with the student.
Work out what could explain these records.

WARNING SIGNS found by the school's own rules:
${brief.facts.filter((f) => warnings.has(f.id)).map(line).join("\n")}

WHAT STANDS OUT in the last weeks:
${brief.facts.filter((f) => f.clue).map(line).join("\n")}

THE DETAILS behind it:
${brief.facts.filter((f) => !warnings.has(f.id) && !f.clue).map(line).join("\n")}

HOW TO THINK:
- Start from the warning signs and from what stands out. Ask: what one thing could cause these together, at that time?
- Every reason must agree with ALL of what stands out. If marks stayed the same, it is not a learning problem. If no weekday stands out, it is not about certain days.
- Prefer a reason that explains two or more facts together, but do not force it: a short illness can explain absences, not unpaid fees.
- If marks are good, homework is not "too hard" for the student.
- The reason must fit this student, not just any student.
- One or two absences in 6 weeks are normal: do not build a reason on them.
- A fact that stayed normal also helps: it can make a reason less likely.

WRITE:
- 2 possible reasons, the most likely first. Add a third only if the facts really support it. They must be different causes from different parts of the student's life (for example one about home and one about school), not the same cause in other words.
- A reason says WHY, in a way the teacher can ask about. A reason that only says the family has trouble paying is not useful: the teacher already knows the fees are late. Say what may have changed at home, or what the late fees may do to the student.
- If what stands out says two things changed in the same week, your first reason must explain both together and point to both facts.
- Do not repeat the records in a reason: no "while the fees are unpaid" at the end, unless the fees are the cause.
- Each reason is one sentence of at most 25 words, with the ids of the 1 to 3 facts it rests on.
- 1 action: the first thing to do, in one sentence. It should help find out which reason is true. Speak to the teacher: start with a verb in English ("Ask …", "Talk with …") and end with করুন, বলুন or জানুন in Bangla. Never write "the teacher should" or উচিত.
- Everything in simple English and in simple, natural Bangla (Bangladesh). Both must say the same thing.

RULES:
- A reason is a possibility, never a fact: use "may" or "might" in English, and হয়তো or পারে in Bangla.
- Use the numbers to think, but do not write them in your sentences. Our app shows the exact facts below each reason.
- Never blame the student or the family. Never say the student will fail or leave school.
- Do not guess about abuse, marriage, pregnancy, drugs or a medical diagnosis.
- Mention money only if you point to a fact that shows late school fees.
- Say "the student" or "they", never he or she.
- Do not mention colours, risk levels, scores or fact ids inside the sentences.
- Bangla words to use: ${BANGLA_WORDS}.
- Write whole Bangla sentences, with no English words inside. Say "may" at the end of the verb, like "ভয় পেতে পারে", and for "may not" write "বুঝতে না-ও পারে".
- Say the fees are unpaid (বেতন বাকি). Do not say the family did not or could not pay.

Return only this JSON:
{"reasons": [{"en": "...", "bn": "...", "facts": ["F1", "F2"]}], "action": {"en": "...", "bn": "..."}}`;
}

export type Asked<T = Answer> = { ok: true; answer: T; model: string } | { ok: false; problem: string };
type Check<T> = (raw: unknown) => { ok: true; answer: T } | { ok: false; problem: string };

export const askAi = (brief: Brief, apiKey: string, tries: object[] = TRIES): Promise<Asked> =>
  askChecked(buildPrompt(brief), (raw) => checkAnswer(raw, brief), apiKey, tries);

// Sends one prompt, and gives back only an answer that passed our check
export async function askChecked<T>(prompt: string, check: Check<T>, apiKey: string, tries: object[] = TRIES): Promise<Asked<T>> {
  const all = AbortSignal.timeout(WAIT_MS);
  const messages = [
    { role: "system", content: "You are a careful, experienced adviser to school teachers in Bangladesh. Return valid JSON only." },
    { role: "user", content: prompt },
  ];
  const problems: string[] = []; // every problem goes to the server log
  let at = 0; // which of the tries
  let corrected = false;
  for (let n = 0; n < MAX_REQUESTS && at < tries.length && !all.aborted; n++) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Title": "DropoutRadar" },
        signal: AbortSignal.any([all, AbortSignal.timeout(WAIT_ONE_MS)]),
        body: JSON.stringify({
          ...tries[at],
          messages,
          response_format: { type: "json_object" },
          reasoning: { enabled: false },
          temperature: corrected ? 0.7 : 0.3, // after a refused answer: more freedom, or it writes the same again
          max_tokens: 4000,
        }),
      });
      if (!res.ok) {
        problems.push(`OpenRouter answered ${res.status}`);
        if (STOP.includes(res.status)) break;
        at += 1;
        continue;
      }
      const data = (await res.json()) as { model?: string; choices?: { message?: { content?: unknown } }[] };
      const text = data.choices?.[0]?.message?.content;
      if (typeof text !== "string" || !text.trim()) {
        problems.push(`empty answer from ${data.model}`);
        at += 1;
        continue;
      }
      const checked = check(readJson(text));
      if (checked.ok) return { ...checked, model: data.model ?? "openrouter" };
      problems.push(`failed our check: ${checked.problem}`);
      if (corrected) {
        at += 1; // it could not fix it: let another model try
        continue;
      }
      corrected = true;
      messages.push({ role: "assistant", content: text });
      messages.push({ role: "user", content: `That answer cannot be used: ${checked.problem}. Fix it, follow every rule, and return the whole JSON again.` });
    } catch (e) {
      problems.push(e instanceof Error ? e.name : "unknown error");
      at += 1;
    }
  }
  return { ok: false, problem: problems.join(", then ") };
}
