// Several keys and two AI services, with invented keys and answers: no real request is sent.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { askChecked } from "./ask";
import { keysFor } from "./keys";

type Reply = { status?: number; headers?: Record<string, string>; body?: string; text?: string; after?: number };
let sent: { key: string; service: string; model: string; at: number }[] = [];
let start = 0;

// Invents both services. Every test names its own keys, because a key that failed keeps resting.
function play(answer: (key: string, service: string, n: number) => Reply) {
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const key = new Headers(init.headers).get("Authorization")!.replace("Bearer ", "");
    const service = url.includes("openrouter") ? "OpenRouter" : "Gemini";
    const body = JSON.parse(String(init.body));
    const r = answer(key, service, sent.length);
    sent.push({ key, service, model: body.model ?? "our models", at: Date.now() - start });
    return new Promise<Response>((resolve, reject) => {
      const text = r.text ?? '{"fine":true}';
      const shape = { model: `${service}-model`, choices: [{ message: { content: text } }] };
      const end = () => resolve(new Response(r.body ?? JSON.stringify(shape), { status: r.status ?? 200, headers: r.headers }));
      const timer = setTimeout(end, r.after ?? 0);
      const stopped = () => {
        clearTimeout(timer);
        reject(init.signal!.reason);
      };
      if (init.signal?.aborted) stopped();
      else init.signal?.addEventListener("abort", stopped);
    });
  });
}
const keys = (openrouter: string[], gemini: string[] = []) => {
  openrouter.forEach((k, i) => vi.stubEnv(`OPENROUTER_API_KEY_${i + 1}`, k));
  gemini.forEach((k, i) => vi.stubEnv(`GEMINI_API_KEY_${i + 1}`, k));
};
const check = (raw: unknown) => ((raw as { fine?: boolean } | null)?.fine ? { ok: true as const, answer: "good" } : { ok: false as const, problem: "not fine" });
// Asks, and plays the clock forward so no test really waits
async function ask(turn = 0) {
  start = Date.now();
  let took = 0;
  const p = askChecked("question", check, turn).then((r) => ((took = Date.now() - start), r));
  await vi.advanceTimersByTimeAsync(30_000);
  return { ...(await p), took };
}
const asked = () => sent.map((s) => s.key);

beforeEach(() => {
  sent = [];
  vi.useFakeTimers();
  // AbortSignal.timeout uses the real clock, so give it the invented one
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const c = new AbortController();
    setTimeout(() => c.abort(new DOMException("time is up", "TimeoutError")), ms);
    return c.signal;
  });
  for (const n of ["OPENROUTER_API_KEY", "GEMINI_API_KEY"]) vi.stubEnv(n, "");
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("keys are found by name; empty and double ones are skipped", () => {
  vi.stubEnv("OPENROUTER_API_KEY", "a");
  keys([" b ", "", "a", "c"]);
  expect(keysFor("OPENROUTER_API_KEY")).toEqual(["a", "b", "c"]);
});

test("six clicks use all six keys once, and the services take turns", async () => {
  keys(["o1", "o2", "o3"], ["g1", "g2", "g3"]);
  play(() => ({}));
  for (let turn = 0; turn < 6; turn++) expect((await ask(turn)).ok).toBe(true);
  expect(asked()).toEqual(["o1", "g1", "o2", "g2", "o3", "g3"]);
});

test("a wrong, blocked or used-up key: the next key is asked at once, and the bad one rests", async () => {
  const day = { "X-RateLimit-Reset": String(Date.now() + 3_600_000) };
  const cases: [string, Reply][] = [["401", { status: 401 }], ["402", { status: 402 }], ["403", { status: 403 }], ["429", { status: 429, headers: day }]];
  for (const [name, reply] of cases) {
    sent = [];
    keys([`bad${name}`, `good${name}`]);
    play((key) => (key.startsWith("bad") ? reply : {}));
    const r = await ask();
    expect(r.ok).toBe(true);
    expect(r.took).toBeLessThan(100); // no waiting
    expect(asked()).toEqual([`bad${name}`, `good${name}`]);
    expect(sent[1].model).toBe("our models"); // the same model, only another key
    await ask();
    expect(asked()).toEqual([`bad${name}`, `good${name}`, `good${name}`]);
  }
});

test("Gemini: a used-up key and a wrong key (400) move on to the next key", async () => {
  keys([], ["gFull", "gWrong", "gGood"]);
  play((key) => (key === "gFull" ? { status: 429 } : key === "gWrong" ? { status: 400, body: '{"error":{"message":"API key not valid."}}' } : {}));
  expect((await ask()).ok).toBe(true);
  expect(asked()).toEqual(["gFull", "gWrong", "gGood"]);
});

test("a rested key is used again later", async () => {
  keys(["tired"]);
  play((_k, _s, n) => (n === 0 ? { status: 401 } : {}));
  expect(await ask()).toMatchObject({ ok: false, problem: "OpenRouter answered 401" });
  expect(await ask()).toMatchObject({ ok: false, problem: "OpenRouter: no key can be used now" });
  expect(sent).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect((await ask()).ok).toBe(true);
});

test("a busy model: another model, not another key", async () => {
  keys(["busy1", "busy2"]);
  play((_k, _s, n) => (n === 0 ? { status: 429 } : {}));
  expect((await ask()).ok).toBe(true);
  expect(sent.map((s) => [s.key, s.model])).toEqual([["busy1", "our models"], ["busy1", "openrouter/free"]]);
});

test("one service is down: the other answers at once", async () => {
  for (const turn of [0, 1]) {
    sent = [];
    keys([`down-o${turn}`], [`down-g${turn}`]);
    const down = turn === 0 ? "OpenRouter" : "Gemini";
    play((_k, service) => (service === down ? { status: 503 } : {}));
    const r = await ask(turn);
    expect(r.ok).toBe(true);
    expect(r.took).toBeLessThan(100); // no waiting
    expect(sent.at(-1)!.service).not.toBe(down);
  }
});

test("a slow service: the other starts after 6 seconds, and the first good answer is used", async () => {
  keys(["slow-o"], ["slow-g"]);
  play((_k, service) => ({ after: service === "OpenRouter" ? 11_000 : 2_000 }));
  expect(await ask()).toMatchObject({ ok: true, model: "Gemini-model", took: 8_000 });
  expect(sent.map((s) => s.at)).toEqual([0, 6_000]);
  // The first one may still win after the other has started
  sent = [];
  play((_k, service) => ({ after: service === "OpenRouter" ? 7_000 : 5_000 }));
  expect(await ask()).toMatchObject({ ok: true, model: "OpenRouter-model", took: 7_000 });
});

test("nobody answers: we stop after 20 seconds, with few requests", async () => {
  keys(["dead-o1", "dead-o2"], ["dead-g1", "dead-g2"]);
  play(() => ({ after: 600_000 }));
  expect(await ask()).toMatchObject({ ok: false, took: 20_000 });
  expect(sent.length).toBe(4);
});

test("bad answers from everyone stop at 3 requests for each service", async () => {
  keys(["silly-o"], ["silly-g"]);
  play(() => ({ text: "{}" }));
  expect((await ask()).ok).toBe(false);
  expect(sent).toHaveLength(6);
});

test("no keys at all: no request, and a key never reaches the log text", async () => {
  play(() => ({ status: 401 }));
  expect(await ask()).toMatchObject({ ok: false, problem: "no AI key is set" });
  keys(["secret-key"]);
  const r = await ask();
  expect(JSON.stringify(r)).not.toContain("secret-key");
});
