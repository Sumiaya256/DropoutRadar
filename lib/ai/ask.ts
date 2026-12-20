// lib/ai/ask.ts
// The only place that talks to the AI (OpenRouter and Gemini, server only). askChecked is shared with the note reader (note.ts).
// askAi is step 2 of the AI explanation:
// The AI gets the numbered facts from brief.ts and writes its own reasons and one action.
// It is never shown our ready-made list (lists.ts), and gets no name, roll or phone number.

import type { Brief } from "./brief";
import { checkAnswer, readJson, type Answer } from "./check";
import { inTurn, isKeyProblem, isResting, nextTurn, services, type Service } from "./keys";

// How we ask, without a long wait (keys and models: keys.ts):
//   1. ask OpenRouter or Gemini; clicks take turns, so no key gets all the requests
//   2. no good answer after 6 seconds, or it gave up: ask the other service too
//   3. the first answer that passes our checks is used, and the other request is stopped
//   4. no good answer after 20 seconds: the teacher gets our ready-made text
// Whatever model answers, our checks are the same.
const WAIT_MS = 20_000; // for everything together
const WAIT_ONE_MS = 12_000; // for one request, so a slow model leaves time for the next
const HELP_AFTER_MS = 6_000; // then the other service starts too
const MAX_REQUESTS = 3; // for each service and click; a key that does not work is not counted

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
- 1 action: the first thing to do, in one sentence. It should help find out which reason is true. Speak to the teacher. "en" starts with an English verb ("Ask …", "Talk with …") and has no Bangla letters. "bn" ends with করুন, বলুন or জানুন. Never write "the teacher should" or উচিত.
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

export const askAi = (brief: Brief, turn?: number): Promise<Asked> =>
  askChecked(buildPrompt(brief), (raw) => checkAnswer(raw, brief), turn);

// Sends one prompt, and gives back only an answer that passed our check
export async function askChecked<T>(prompt: string, check: Check<T>, turn = nextTurn()): Promise<Asked<T>> {
  const all = services();
  if (all.length === 0) return { ok: false, problem: "no AI key is set" };
  const line = inTurn(all, turn);
  const keyTurn = Math.floor(turn / all.length);
  const problems: string[] = []; // every problem goes to the server log, never a key
  const done = new AbortController(); // stops the slower service when we have an answer
  const stop = AbortSignal.any([done.signal, AbortSignal.timeout(WAIT_MS)]);

  const good = (r: Good<T> | null) => r ?? Promise.reject(new Error("no answer"));
  // Asks the service at this place in the line, and the next one when help is needed
  const askFrom = (place: number): Promise<Good<T> | null> => {
    const answer = askService(line[place], keyTurn, prompt, check, stop, problems);
    if (place + 1 === line.length) return answer;
    const help = helpNeeded(answer, stop).then((yes) => (yes ? askFrom(place + 1) : null));
    return Promise.any([answer.then(good), help.then(good)]).catch(() => null); // null = nobody had a good answer
  };
  const answer = await askFrom(0);
  done.abort();
  return answer ?? { ok: false, problem: problems.join(", then ") || "no answer in time" };
}

type Good<T> = { ok: true; answer: T; model: string };

// Yes as soon as this service gives up, or after 6 seconds. No when it has an answer or time is up.
function helpNeeded(service: Promise<unknown>, stop: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(!stop.aborted), HELP_AFTER_MS);
    service.then((answer) => {
      clearTimeout(timer);
      resolve(!answer && !stop.aborted);
    });
  });
}

// One service: its keys and its models. Gives null when it has no good answer.
async function askService<T>(s: Service, keyTurn: number, prompt: string, check: Check<T>, stop: AbortSignal, problems: string[]): Promise<Good<T> | null> {
  const keys = inTurn(s.keys, keyTurn).filter((k) => !isResting(k));
  if (keys.length === 0) problems.push(`${s.name}: no key can be used now`);
  const messages = [
    { role: "system", content: "You are a careful, experienced adviser to school teachers in Bangladesh. Return valid JSON only." },
    { role: "user", content: prompt },
  ];
  let key = 0; // which of the keys
  let at = 0; // which of the models
  let corrected = false;
  for (let n = 0; n < MAX_REQUESTS && key < keys.length && at < s.tries.length && !stop.aborted; n++) {
    try {
      const res = await fetch(s.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${keys[key]}`, "Content-Type": "application/json", "X-Title": "DropoutRadar" },
        signal: AbortSignal.any([stop, AbortSignal.timeout(WAIT_ONE_MS)]),
        body: JSON.stringify({
          ...s.tries[at],
          messages,
          temperature: corrected ? 0.7 : 0.3, // after a refused answer: more freedom, or it writes the same again
          max_tokens: 4000,
        }),
      });
      if (!res.ok) {
        problems.push(`${s.name} answered ${res.status}`);
        if (await isKeyProblem(s, keys[key], res)) {
          key += 1; // the same question with the next key
          n -= 1;
        } else at += 1;
        continue;
      }
      const data = (await res.json()) as { model?: string; choices?: { message?: { content?: unknown } }[] };
      const text = data.choices?.[0]?.message?.content;
      const model = data.model ?? s.name;
      if (typeof text !== "string" || !text.trim()) {
        problems.push(`empty answer from ${model}`);
        at += 1;
        continue;
      }
      const checked = check(readJson(text));
      if (checked.ok) return { ...checked, model };
      problems.push(`${s.name} failed our check: ${checked.problem}`);
      if (corrected) {
        at += 1; // it could not fix it: let another model try
        continue;
      }
      corrected = true;
      messages.push({ role: "assistant", content: text });
      messages.push({ role: "user", content: `That answer cannot be used: ${checked.problem}. Fix it, follow every rule, and return the whole JSON again.` });
    } catch (e) {
      if (stop.aborted) break; // time is up, or the other service has answered
      problems.push(`${s.name}: ${e instanceof Error ? e.name : "unknown error"}`);
      at += 1;
    }
  }
  return null;
}
