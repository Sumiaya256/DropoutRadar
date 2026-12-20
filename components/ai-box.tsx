"use client";

// components/ai-box.tsx
// The "AI explanation" box on the student page (button and layout from Sumiaya's version).
// Shows a homework and test gap, if there is one (written by our code), then 2–3 possible reasons and one action written by the
// AI, each with the facts behind it, in English and Bangla. The label says if the ready-made text was used.
// Teacher-only: nothing here is sent to a guardian, and it never changes the colour.

import { useEffect, useState } from "react";
import { IconSparkles } from "@tabler/icons-react";
import { Button, PlainStrip, StripBox } from "./ui";
import { supabase } from "@/lib/supabase";
import type { Brief } from "@/lib/ai/brief";
import { backupFor, readSaved, type Suggestion } from "@/lib/ai/check";
import type { Text } from "@/lib/ai/lists";
import { stamp } from "@/lib/dates";

export function AiBox({ studentId, week, brief, canAsk }: { studentId: string; week: string; brief: Brief | null; canAsk: boolean }) {
  return (
    <>
      <PlainStrip
        right={
          <span className="inline-flex items-center gap-1">
            <IconSparkles size={14} aria-hidden /> Teacher only
          </span>
        }
      >
        AI explanation
      </PlainStrip>
      <StripBox className="px-4 py-3 text-sm">
        {brief ? (
          <Suggest studentId={studentId} week={week} brief={brief} canAsk={canAsk} />
        ) : (
          <p className="text-muted">No warning signs and no homework or test gap this week, so there is nothing to explain.</p>
        )}
      </StripBox>
    </>
  );
}

function Suggest({ studentId, week, brief, canAsk }: { studentId: string; week: string; brief: Brief; canAsk: boolean }) {
  // undefined = still reading, null = nobody has asked yet, "changed" = the numbers are new since the last answer
  const [shown, setShown] = useState<Suggestion | "changed" | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    supabase
      .from("risk_assessment")
      .select("ai_explanation")
      .eq("student_id", studentId)
      .eq("week_start", week)
      .maybeSingle()
      .then(({ data }) => active && setShown(readSaved(data?.ai_explanation, brief)));
    return () => {
      active = false;
    };
  }, [studentId, week, brief]);

  async function ask(again: boolean) {
    setBusy(true);
    setMessage("");
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/ai/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        body: JSON.stringify({ studentId, week, again }),
      });
      // A crashed or timed-out server does not answer in JSON: treat it like no connection
      const reply = (await res.json().catch(() => {
        throw new TypeError("no answer");
      })) as { suggestion?: Suggestion; saved?: boolean; error?: string };
      if (!res.ok || !reply.suggestion) throw new Error(reply.error ?? "Something went wrong. Try again.");
      const before = shown && shown !== "changed" && shown.kind === "ai" ? shown : null;
      if (reply.suggestion.kind === "backup" && before) {
        setMessage("The AI gave no usable answer this time, so the last one is kept.");
      } else {
        setShown(reply.suggestion);
        if (reply.suggestion.kind === "ai" && !reply.saved) setMessage("This answer could not be saved. It will be gone when you leave the page.");
      }
    } catch (e) {
      // No connection: our own text still works, because it needs no AI and no server
      if (e instanceof TypeError) setShown((s) => (s && s !== "changed" ? s : backupFor(brief)));
      setMessage(e instanceof TypeError ? "The server did not answer. Check the internet connection and try again." : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const s = shown && shown !== "changed" ? shown : null;
  const gaps = brief.patterns.filter((p) => p.id === "homework_high_tests_low" || p.id === "tests_high_homework_missing");

  return (
    <div aria-live="polite">
      {shown === undefined && <p className="text-muted">Loading…</p>}

      {(shown === null || shown === "changed") && (
        <>
          <p className="mb-3 text-muted">
            {shown === "changed" ? "The numbers have changed since the last suggestion. " : ""}
            {canAsk
              ? "The AI reads the last 6 weeks of records and writes 2 or 3 possible reasons and one action. Our code checks the answer before you see it."
              : "The Class Teacher has not asked for suggestions for these numbers yet."}
          </p>
          {canAsk && (
            <Button onClick={() => ask(false)} disabled={busy}>
              {busy ? "Thinking… this can take about 20 seconds" : "Suggest reasons"}
            </Button>
          )}
        </>
      )}

      {s && (
        <div className="space-y-4">
          <p className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${s.kind === "ai" ? "bg-brand-soft text-brand-dark" : "bg-side text-muted"}`}>
            {s.kind === "ai" ? "AI-suggested · written by the AI, checked by our code" : "Ready-made text from our list · the AI had no usable answer"}
          </p>

          {/* Warning signs are already under "Why this colour". A homework and test gap has no points, so it is shown here. */}
          {gaps.length > 0 && (
            <div>
              <h3 className="mb-1 font-semibold">What the records show</h3>
              <ul className="list-disc space-y-2 pl-5">
                {gaps.map((p) => (
                  <li key={p.id}>
                    <Both text={p.evidence} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h3 className="mb-1 font-semibold">Possible reasons to check</h3>
            <ul className="list-disc space-y-3 pl-5">
              {s.reasons.map((r) => (
                <li key={r.en}>
                  <Both text={r} />
                  <details className="mt-1 text-xs text-muted">
                    <summary className="cursor-pointer text-brand">
                      Based on {r.facts.length} fact{r.facts.length === 1 ? "" : "s"}
                    </summary>
                    <div className="mt-1 space-y-1 border-l-2 border-line pl-3">
                      {brief.facts
                        .filter((f) => r.facts.includes(f.id))
                        .map((f) => (
                          <div key={f.id}>
                            <Both text={f} />
                          </div>
                        ))}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="mb-1 font-semibold">Suggested action</h3>
            <Both text={s.action} />
          </div>

          {s.kind === "ai" && (
            <details className="text-xs">
              <summary className="cursor-pointer text-sm text-brand">See everything the AI was given</summary>
              <p className="mt-2 text-muted">{brief.facts.length} facts, written by our code from the saved records. The AI gets the English lines, without the name, roll or phone number.</p>
              <ol className="mt-2 space-y-2">
                {brief.facts.map((f) => (
                  <li key={f.id} className="flex gap-2">
                    <span className="w-7 shrink-0 text-muted">{f.id}</span>
                    <div>
                      <Both text={f} />
                    </div>
                  </li>
                ))}
              </ol>
            </details>
          )}

          <p className="rounded-lg bg-amber-bg px-3 py-2 text-amber">
            These are reasons to check, not conclusions. You decide. The colour stays the same, and nothing is sent to the guardian.
          </p>

          <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
            {s.kind === "ai" && s.at && (
              <span>
                {stamp(s.at)} · {s.model}
              </span>
            )}
            {canAsk && (
              <button type="button" onClick={() => ask(true)} disabled={busy} className="text-brand disabled:opacity-60">
                {busy ? "Thinking… this can take about 20 seconds" : s.kind === "ai" ? "Ask again" : "Try the AI again"}
              </button>
            )}
          </div>
        </div>
      )}

      {message && (
        <p role="alert" className="mt-3 text-red">
          {message}
        </p>
      )}
    </div>
  );
}

// English, with the same thing in Bangla under it
function Both({ text }: { text: Text }) {
  return (
    <>
      <span className="block">{text.en}</span>
      <span className="block text-muted" lang="bn">
        {text.bn}
      </span>
    </>
  );
}
