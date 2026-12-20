// lib/ai/keys.ts
// Our AI services and their keys (server only). Idea from Sumiaya's openrouter-keys.ts.
// Several keys: if one is wrong, blocked or out of requests, the next one is used.
// Two services: OpenRouter and Gemini take turns, and each can answer when the other is down or busy.
// Another key only helps when the KEY is the problem. For a busy or slow model, ask.ts asks the other service.

export type Service = {
  name: string;
  url: string;
  keys: string[];
  tries: object[]; // the models, in order; everything here is added to the request
};

// Keys are named NAME, NAME_1, NAME_2 ... NAME_9. Empty and double ones are skipped.
export function keysFor(name: string): string[] {
  const names = [name, ...Array.from({ length: 9 }, (_, i) => `${name}_${i + 1}`)];
  return [...new Set(names.map((n) => process.env[n]?.trim() ?? "").filter(Boolean))];
}

// Change the models here only. Thinking is off or as short as possible: with it on, free models
// used all their space to think and sent back an empty answer, or took too long.
export const services = (): Service[] =>
  [
    {
      name: "OpenRouter",
      url: "https://openrouter.ai/api/v1/chat/completions",
      keys: keysFor("OPENROUTER_API_KEY"),
      tries: [
        // OpenRouter moves on to the next of these by itself when one is busy
        { models: ["google/gemma-4-31b-it:free", "nvidia/nemotron-3.5-super-vl:free", "google/gemma-4-26b-a4b-it:free"] },
        { model: "openrouter/free" }, // any free model that is available
      ].map((t) => ({ ...t, response_format: { type: "json_object" }, reasoning: { enabled: false } })),
    },
    {
      name: "Gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      keys: keysFor("GEMINI_API_KEY"),
      tries: [
        { model: "gemini-3.5-flash-lite", reasoning_effort: "minimal" },
        { model: "gemini-3.6-flash", reasoning_effort: "minimal" },
      ],
    },
  ].filter((s) => s.keys.length > 0);

// Whose turn is it? Clicks start with OpenRouter, then Gemini, and so on, and every second click with the next key.
// The start is random, because Vercel may start a new server, which forgets the count.
let turn = Math.floor(Math.random() * 1000);
export const nextTurn = () => turn++;

export function inTurn<T>(list: T[], start: number): T[] {
  const from = list.length ? start % list.length : 0;
  return [...list.slice(from), ...list.slice(0, from)];
}

// Keys that did not work rest for a while, so the next click does not waste time on them
const resting = new Map<string, number>();
export const isResting = (key: string) => (resting.get(key) ?? 0) > Date.now();
const MINUTE = 60_000;

// Is this error about the key (true) or about the model or the request (false)?
export async function isKeyProblem(service: Service, key: string, res: Response): Promise<boolean> {
  let until = 0;
  if ([401, 402, 403].includes(res.status)) until = Date.now() + 10 * MINUTE; // wrong, blocked or no credit
  else if (res.status === 429 && service.name === "Gemini") until = Date.now() + MINUTE; // Gemini counts per project
  else if (res.status === 429) {
    // OpenRouter sends this header only for the key's own limit. Without it, the model is busy.
    const reset = Number(res.headers.get("X-RateLimit-Reset"));
    if (reset > 0) until = Math.max(reset, Date.now() + MINUTE / 6);
  } else if (res.status === 400 && /api[ _]key/i.test(await res.text())) until = Date.now() + 10 * MINUTE; // a wrong Gemini key
  if (until) resting.set(key, until);
  return until > 0;
}
