"use client";

// components/note-reader.tsx
// Under a finished follow-up step with a note: "Read this note with AI".
// The AI suggests what the family said, with the words from the note that show it. The teacher confirms or
// corrects it, and only then is it saved. If the AI is busy, the teacher chooses without it.

import { useState } from "react";
import { IconSparkles } from "@tabler/icons-react";
import { Button, inputClass } from "./ui";
import { supabase } from "@/lib/supabase";
import { NOTE_REASONS, readingFor, type NoteReason, type Reading, type SavedReading } from "@/lib/ai/note";
import { shortDate } from "@/lib/dates";

type Draft = Reading & { ai: NoteReason | null; model: string | null };
const BY_HAND: Draft = { reason: "unclear", words: "", promise: null, date: null, ai: null, model: null };

export function NoteReader({ followUpId, note, saved, onSaved }: { followUpId: string; note: string; saved: unknown; onSaved: () => Promise<void> }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const done = readingFor(saved, note);

  async function ask() {
    setBusy(true);
    setMessage("");
    try {
      const { data } = await supabase.auth.getSession();
      const res = await fetch("/api/ai/note", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
        body: JSON.stringify({ followUpId }),
      });
      const reply = (await res.json().catch(() => ({}))) as { reading?: Reading | null; model?: string; error?: string };
      if (!res.ok) throw new Error(reply.error ?? "The server did not answer.");
      if (reply.reading) setDraft({ ...reply.reading, ai: reply.reading.reason, model: reply.model ?? null });
      else {
        setDraft(BY_HAND);
        setMessage("The AI had no usable answer. Choose the reason yourself.");
      }
    } catch (e) {
      setDraft(BY_HAND);
      setMessage(e instanceof TypeError ? "No connection to the AI. Choose the reason yourself." : `${e instanceof Error ? e.message : e} You can choose the reason yourself.`);
    } finally {
      setBusy(false);
    }
  }

  async function confirm(d: Draft) {
    setBusy(true);
    setMessage("");
    // The quoted words belong to the AI's choice. If the teacher picked another reason, they no longer fit
    const reading: SavedReading = { ...d, words: d.reason === d.ai ? d.words : "", note, at: new Date().toISOString() };
    const { data, error } = await supabase.from("follow_up").update({ note_reading: reading }).eq("id", followUpId).select("id");
    if (error || !data?.length) setMessage(`Not saved${error ? `: ${error.message}` : ". Reload the page and try again."}`);
    else {
      try {
        await onSaved();
        setDraft(null);
      } catch {
        setMessage("Saved, but the page could not refresh. Reload it.");
      }
    }
    setBusy(false);
  }

  const box = "mt-1.5 max-w-xl rounded-lg bg-brand-soft px-3 py-2 text-sm";
  const next = (reason: NoteReason) => (
    <p className="mt-1.5">
      <span className="font-medium">Next step: </span>
      {NOTE_REASONS[reason].next.en}
      <span className="block text-muted" lang="bn">
        {NOTE_REASONS[reason].next.bn}
      </span>
    </p>
  );

  return (
    <div aria-live="polite">
      {draft ? (
        <div className={box}>
          <p className="flex items-center gap-1 text-xs font-medium text-brand-dark">
            {draft.ai && <IconSparkles size={14} aria-hidden />}
            {draft.ai ? "AI-suggested · please check" : "Your choice · no AI"}
          </p>
          {draft.ai && draft.words && (
            <p className="mt-1">
              From the note: <q>{draft.words}</q>
            </p>
          )}
          <div className="mt-1.5 flex flex-wrap items-end gap-3">
            <label className="flex w-full max-w-xs flex-col gap-1 text-xs text-muted">
              The family said
              <select value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value as NoteReason })} className={`${inputClass} w-full py-1 text-sm text-ink`}>
                {Object.entries(NOTE_REASONS).map(([id, r]) => (
                  <option key={id} value={id}>
                    {r.label.en} · {r.label.bn}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Promised day{draft.promise ? ` (“${draft.promise}”)` : " (if any)"}
              <input type="date" value={draft.date ?? ""} onChange={(e) => setDraft({ ...draft, date: e.target.value || null })} className={`${inputClass} py-1 text-sm text-ink`} />
            </label>
          </div>
          {next(draft.reason)}
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button onClick={() => confirm(draft)} disabled={busy} className="py-1">
              {busy ? "Saving…" : "Confirm"}
            </Button>
            <button type="button" onClick={() => setDraft(null)} disabled={busy} className="text-xs text-brand">
              Cancel
            </button>
          </div>
        </div>
      ) : done ? (
        <div className={box}>
          <p>
            <span className="font-medium">The family said: {NOTE_REASONS[done.reason].label.en}</span> <span lang="bn">· {NOTE_REASONS[done.reason].label.bn}</span>
            {done.date && ` · promised day ${shortDate(done.date)}`}
          </p>
          {next(done.reason)}
          <p className="mt-1 text-xs text-muted">
            {done.ai === null
              ? "Chosen by the teacher, without AI"
              : done.ai === done.reason
                ? "Suggested by AI, confirmed by the teacher"
                : `AI suggested “${NOTE_REASONS[done.ai].label.en}”, corrected by the teacher`}{" "}
            ·{" "}
            <button type="button" onClick={() => setDraft(done)} className="text-brand">
              Change
            </button>
          </p>
        </div>
      ) : (
        <button type="button" onClick={ask} disabled={busy} className="mt-1 mr-3 inline-flex items-center gap-1 text-xs font-medium text-brand disabled:opacity-60">
          <IconSparkles size={14} aria-hidden />
          {busy ? "Reading… this can take about 20 seconds" : "Read this note with AI"}
        </button>
      )}
      {message && (
        <p role="alert" className="mt-1 text-xs text-red">
          {message}
        </p>
      )}
    </div>
  );
}
